import { supabase } from '../lib/supabase';
import {
  AuditLog,
  ChitMembership,
  ChitScheme,
  CompanyMember,
  CompanyProfile,
  FinancialTransaction,
  NotificationItem,
  SyncEntityType,
  UserProfile,
} from '../types';
import { generateInstallmentSchedule, normalizePhoneNumber } from '../utils/financial';
import { storageService } from './storage';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value: string | null | undefined): value is string {
  return Boolean(value && UUID_REGEX.test(value));
}

async function getAuthenticatedCompanyId(): Promise<{ userId: string; companyId: string }> {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError) {
    throw new Error(`Authentication error: ${authError.message}`);
  }
  if (!user) {
    throw new Error('No authenticated Supabase user found.');
  }

  const { data: profile, error: profileError } = await supabase
    .from('user_profiles')
    .select('company_id')
    .eq('id', user.id)
    .eq('is_active', true)
    .maybeSingle();

  if (profileError || !profile) {
    throw new Error(
      `Could not load user profile: ${profileError?.message || 'Profile not found'}`
    );
  }

  return { userId: user.id, companyId: profile.company_id };
}

function resolveCloudId(entityType: SyncEntityType, localId: string): string | null {
  const mapping = storageService.getSyncMapping(entityType, localId);
  return mapping?.cloud_id || null;
}

function resolveLocalId(entityType: SyncEntityType, cloudId: string): string {
  const mapping = storageService.findSyncMappingByCloudId(entityType, cloudId);
  return mapping?.local_id || cloudId;
}

function isCloudNewer(cloudUpdatedAt?: string, localUpdatedAt?: string): boolean {
  if (!cloudUpdatedAt) return false;
  if (!localUpdatedAt) return true;
  return Date.parse(cloudUpdatedAt) > Date.parse(localUpdatedAt);
}

function isUniqueConflict(error: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!error) return false;
  return (
    error.code === '23505' ||
    /duplicate key|unique constraint/i.test(error.message || '')
  );
}

function logSyncFailure(
  context: {
    operation: 'pull' | 'push';
    table: string;
    userId?: string;
    companyId?: string;
    localId?: string;
    cloudId?: string | null;
  },
  error: unknown
): void {
  if (!import.meta.env.DEV) return;
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : 'Unknown Supabase error';
  console.error('[sync]', { ...context, error: message });
}

function describeSyncError(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message : fallback;
  if (
    /owner_user_id/i.test(message) &&
    /(does not exist|could not find|schema cache|column)/i.test(message)
  ) {
    return `${message} (apply supabase/migrations/20261221000001_chit_owner_isolation.sql)`;
  }
  if (
    /notifications/i.test(message) &&
    /user_id/i.test(message) &&
    /(does not exist|could not find|schema cache|column)/i.test(message)
  ) {
    return `${message} (apply supabase/migrations/20261221000001_chit_owner_isolation.sql)`;
  }
  return message;
}

// ============================================================================
// STEP 1 — Test company_members read
// ============================================================================
export async function testSupabaseMembers(): Promise<CompanyMember[]> {
  const { companyId } = await getAuthenticatedCompanyId();

  const { data: members, error: membersError } = await supabase
    .from('company_members')
    .select('*')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false });

  if (membersError) {
    throw new Error(`Could not load members: ${membersError.message}`);
  }

  return (members || []) as CompanyMember[];
}

export async function pullMembersFromSupabase(): Promise<void> {
  await testSupabaseMembers();
}

// ============================================================================
// Company & Users Sync (No duplicate audit logs on login)
// ============================================================================
export async function pushCompanyProfileToSupabase(companyId: string): Promise<void> {
  const localCompany = storageService.getCompanyProfile();
  const companyMapping = storageService.getSyncMapping('company_profile', localCompany.id);
  if (!companyMapping || companyMapping.sync_status === 'synced') return;
  if (localCompany.id !== companyId) return;

  const { error: updateError } = await supabase
    .from('company_profiles')
    .update({
      name: localCompany.name,
      registration_no: localCompany.registration_no,
      phone: localCompany.phone,
      email: localCompany.email,
      address: localCompany.address,
      currency: localCompany.currency,
      currency_symbol: localCompany.currency_symbol,
      receipt_prefix: localCompany.receipt_prefix,
      timezone: localCompany.timezone,
    })
    .eq('id', companyId);

  if (updateError) {
    logSyncFailure(
      {
        operation: 'push',
        table: 'company_profiles',
        companyId,
        localId: localCompany.id,
        cloudId: companyId,
      },
      updateError
    );
    storageService.markEntityFailed('company_profile', localCompany.id, updateError.message);
  } else {
    storageService.markEntitySynced('company_profile', localCompany.id, companyId);
  }
}

export async function syncCompanyFromSupabase(): Promise<CompanyProfile> {
  const { companyId } = await getAuthenticatedCompanyId();

  // Push pending/failed local company profile edits first if any
  await pushCompanyProfileToSupabase(companyId);

  const { data: company, error: companyError } = await supabase
    .from('company_profiles')
    .select('*')
    .eq('id', companyId)
    .maybeSingle();

  if (companyError) {
    logSyncFailure({ operation: 'pull', table: 'company_profiles', companyId, cloudId: companyId }, companyError);
    throw new Error(`Could not load company profile: ${companyError.message}`);
  }
  if (!company) {
    throw new Error('Could not load company profile: Company not found');
  }

  const syncedCompany = storageService.syncCompanyProfileFromCloud(company as CompanyProfile);

  // Pull active user profiles for this company
  const { data: users } = await supabase
    .from('user_profiles')
    .select('*')
    .eq('company_id', companyId)
    .order('created_at', { ascending: true });

  if (users && users.length > 0) {
    storageService.setUsersFromCloud(users as UserProfile[]);
  }

  return syncedCompany;
}

// ============================================================================
// STEPS 3, 4, 5 — Safe Member Sync & ID Mapping
// ============================================================================
export async function pushMembersToSupabase(companyId: string): Promise<void> {
  const localMembers = storageService.getMembers();

  for (const member of localMembers) {
    const mapping = storageService.getSyncMapping('company_member', member.id);
    const needsPush = !mapping || mapping.sync_status !== 'synced' || !mapping.cloud_id;
    if (!needsPush) continue;

    const normalizedPhone = member.phone_normalized || normalizePhoneNumber(member.phone);
    const knownCloudId = mapping?.cloud_id || (isUuid(member.id) ? member.id : null);
    const memberPayload = {
      full_name: member.full_name,
      phone: member.phone,
      phone_normalized: normalizedPhone,
      email: member.email || null,
      address: member.address || null,
      notes: member.notes || null,
      kyc_status: member.kyc_status,
      updated_at: member.updated_at || new Date().toISOString(),
    };

    try {
      if (knownCloudId) {
        const { data: existingCloudMember, error: lookupByIdError } = await supabase
          .from('company_members')
          .select('id, updated_at')
          .eq('id', knownCloudId)
          .eq('company_id', companyId)
          .maybeSingle();

        if (lookupByIdError) throw new Error(lookupByIdError.message);

        if (existingCloudMember) {
          if (isCloudNewer(existingCloudMember.updated_at, member.updated_at)) {
            storageService.markEntityFailed(
              'company_member',
              member.id,
              'Cloud member has newer changes; waiting for pull to reconcile.'
            );
            continue;
          }
          const { data, error } = await supabase
            .from('company_members')
            .update(memberPayload)
            .eq('id', existingCloudMember.id)
            .eq('company_id', companyId)
            .select('id')
            .maybeSingle();

          if (error) throw new Error(error.message);
          if (!data?.id) throw new Error('Company member update did not return the updated row.');
          storageService.markEntitySynced('company_member', member.id, data.id);
          continue;
        }
        if (mapping?.cloud_id) {
          // A previously synced member disappeared in the cloud; do not recreate it from a stale edit.
          storageService.markEntityFailed(
            'company_member',
            member.id,
            'Company member no longer exists in Supabase.'
          );
          continue;
        }
      }

      // Deduplicate by (company_id, phone_normalized) before inserting
      const { data: existingByPhone, error: lookupError } = await supabase
        .from('company_members')
        .select('id, updated_at')
        .eq('company_id', companyId)
        .eq('phone_normalized', normalizedPhone)
        .maybeSingle();

      if (lookupError) throw new Error(lookupError.message);

      if (existingByPhone) {
        if (!isCloudNewer(existingByPhone.updated_at, member.updated_at)) {
          const { error: updateError } = await supabase
            .from('company_members')
            .update({
              full_name: member.full_name,
              phone: member.phone,
              email: member.email || null,
              address: member.address || null,
              notes: member.notes || null,
              kyc_status: member.kyc_status,
              updated_at: member.updated_at || new Date().toISOString(),
            })
            .eq('id', existingByPhone.id)
            .eq('company_id', companyId);
          if (updateError) throw new Error(updateError.message);
        }
        storageService.markEntitySynced('company_member', member.id, existingByPhone.id);
        continue;
      }

      const { data: inserted, error: insertError } = await supabase
        .from('company_members')
        .insert({
          company_id: companyId,
          ...memberPayload,
          kyc_status: member.kyc_status || 'verified',
          created_at: member.created_at || new Date().toISOString(),
        })
        .select('id')
        .single();

      if (insertError) {
        if (isUniqueConflict(insertError)) {
          const { data: conflictRow, error: conflictLookupError } = await supabase
            .from('company_members')
            .select('id')
            .eq('company_id', companyId)
            .eq('phone_normalized', normalizedPhone)
            .maybeSingle();
          if (conflictLookupError) throw new Error(conflictLookupError.message);
          if (conflictRow?.id) {
            storageService.markEntitySynced('company_member', member.id, conflictRow.id);
            continue;
          }
        }
        throw new Error(insertError.message);
      }
      if (!inserted?.id) throw new Error('Company member insert did not return an ID.');
      storageService.markEntitySynced('company_member', member.id, inserted.id);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to sync member';
      logSyncFailure(
        {
          operation: 'push',
          table: 'company_members',
          companyId,
          localId: member.id,
          cloudId: mapping?.cloud_id || null,
        },
        error
      );
      storageService.markEntityFailed('company_member', member.id, msg);
    }
  }
}

export async function pullMembersAndMerge(companyId: string): Promise<void> {
  const { data: cloudMembers, error } = await supabase
    .from('company_members')
    .select('*')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false });

  if (error) {
    logSyncFailure({ operation: 'pull', table: 'company_members', companyId }, error);
    throw new Error(`Could not pull members: ${error.message}`);
  }

  const localMembers = [...storageService.getMembers()];
  const cloudMemberIds = new Set((cloudMembers || []).map((row) => String(row.id)));
  const referencedMemberIds = new Set<string>([
    ...storageService.getMemberships().map((membership) => membership.member_id),
    ...storageService
      .getTransactions()
      .filter((transaction) => Boolean(transaction.member_id))
      .map((transaction) => String(transaction.member_id)),
    ...storageService
      .getNotifications()
      .filter((notification) => Boolean(notification.member_id))
      .map((notification) => String(notification.member_id)),
    ...storageService.getShuffleWinners().map((winner) => winner.member_id),
  ]);
  const byId = new Map(localMembers.map((m) => [m.id, m]));
  const byPhone = new Map(localMembers.map((m) => [m.phone_normalized, m]));

  // Remove cached synced members that were deleted in the cloud. Keep pending local
  // records and any member still referenced by local history so SQLite FKs stay valid.
  for (const localMember of localMembers) {
    const mapping = storageService.getSyncMapping('company_member', localMember.id);
    if (
      mapping?.cloud_id &&
      !cloudMemberIds.has(mapping.cloud_id) &&
      !referencedMemberIds.has(localMember.id)
    ) {
      byId.delete(localMember.id);
      byPhone.delete(localMember.phone_normalized);
      storageService.removeSyncMapping('company_member', localMember.id);
    }
  }

  for (const row of cloudMembers || []) {
    const cloudMember: CompanyMember = {
      id: row.id,
      company_id: row.company_id,
      full_name: row.full_name,
      phone: row.phone,
      phone_normalized: row.phone_normalized,
      email: row.email ?? undefined,
      address: row.address ?? undefined,
      notes: row.notes ?? undefined,
      kyc_status: row.kyc_status,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };

    const mappedLocalId = resolveLocalId('company_member', cloudMember.id);
    const existingLocal =
      byId.get(mappedLocalId) ||
      byId.get(cloudMember.id) ||
      byPhone.get(cloudMember.phone_normalized);

    if (existingLocal) {
      const mapping = storageService.getSyncMapping('company_member', existingLocal.id);
      const isLocalPending = Boolean(mapping && mapping.sync_status !== 'synced');
      const cloudWins = !isLocalPending || isCloudNewer(cloudMember.updated_at, existingLocal.updated_at);

      if (cloudWins) {
        const merged: CompanyMember = {
          ...existingLocal,
          ...cloudMember,
          id: existingLocal.id, // preserve local ID so existing local references remain intact
        };
        byId.set(existingLocal.id, merged);
        byPhone.set(merged.phone_normalized, merged);
        storageService.markEntitySynced('company_member', existingLocal.id, cloudMember.id);
      } else {
        // Preserve the pending/failed local edit and keep its sync status so push will send it.
        storageService.linkEntityCloudId('company_member', existingLocal.id, cloudMember.id);
      }
    } else {
      byId.set(cloudMember.id, cloudMember);
      byPhone.set(cloudMember.phone_normalized, cloudMember);
      storageService.markEntitySynced('company_member', cloudMember.id, cloudMember.id);
    }
  }

  storageService.setMembersFromCloud(Array.from(byId.values()));
}

// ============================================================================
// STEP 6 — Sync Chit Schemes, Memberships & Installment Schedules
// ============================================================================
export async function pushSchemesToSupabase(
  companyId: string,
  authenticatedUserId?: string
): Promise<void> {
  const userId = authenticatedUserId || (await getAuthenticatedCompanyId()).userId;
  const localSchemes = storageService.getSchemes();

  for (const scheme of localSchemes) {
    if (scheme.owner_user_id && scheme.owner_user_id !== userId) continue;
    const mapping = storageService.getSyncMapping('chit_scheme', scheme.id);
    const needsPush =
      !mapping ||
      mapping.sync_status !== 'synced' ||
      !mapping.cloud_id;
    if (!needsPush) continue;

    const knownCloudId = mapping?.cloud_id || (isUuid(scheme.id) ? scheme.id : null);

    try {
      let cloudSchemeId: string | null = null;
      // Never send owner_user_id on update: RLS and the ownership trigger keep
      // legacy shared rows shared and prevent ownership transfer.
      const updatePayload = {
        company_id: companyId,
        name: scheme.name,
        scheme_code: scheme.scheme_code,
        start_date: scheme.start_date,
        duration_months: scheme.duration_months,
        installment_frequency: scheme.installment_frequency || 'monthly',
        monthly_installment_amount: scheme.monthly_installment_amount,
        total_pot_amount: scheme.total_pot_amount,
        total_seats: scheme.total_seats,
        due_day: scheme.due_day,
        shuffling_date: scheme.shuffling_date || null,
        planned_maturity_date: scheme.planned_maturity_date,
        notes: scheme.notes || null,
        scheme_rules: scheme.scheme_rules || null,
        currency: scheme.currency || 'INR',
        status: scheme.status || 'active',
        updated_at: scheme.updated_at || new Date().toISOString(),
      };
      const insertPayload = {
        ...updatePayload,
        // Do not send owner_user_id: the deployed chit_schemes schema does not
        // have this column. When the ownership migration is applied, PostgreSQL
        // fills it from DEFAULT auth.uid(), which still satisfies RLS.
        created_at: scheme.created_at || new Date().toISOString(),
      };

      if (knownCloudId) {
        const { data: updateData, error: updateError } = await supabase
          .from('chit_schemes')
          .update(updatePayload)
          .eq('id', knownCloudId)
          .eq('company_id', companyId)
          .select('id')
          .maybeSingle();
        if (updateError) throw new Error(updateError.message);
        if (updateData?.id) {
          cloudSchemeId = updateData.id;
        } else if (mapping?.cloud_id) {
          // A previously synced scheme disappeared in the cloud; do not resurrect it from a stale edit.
          storageService.markEntityFailed(
            'chit_scheme',
            scheme.id,
            'Chit scheme no longer exists in Supabase.'
          );
          continue;
        }
      }

      if (!cloudSchemeId) {
        const { data: existingByCode, error: lookupError } = await supabase
          .from('chit_schemes')
          .select('*')
          .eq('company_id', companyId)
          .eq('scheme_code', scheme.scheme_code)
          .maybeSingle();
        if (lookupError) throw new Error(lookupError.message);

        if (existingByCode) {
          const existingOwnerId = existingByCode.owner_user_id
            ? String(existingByCode.owner_user_id)
            : null;
          if (existingOwnerId && existingOwnerId !== userId) {
            storageService.markEntityFailed(
              'chit_scheme',
              scheme.id,
              'Scheme code already belongs to another account.'
            );
            continue;
          }
          cloudSchemeId = existingByCode.id;
          const { error: updateError } = await supabase
            .from('chit_schemes')
            .update(updatePayload)
            .eq('id', cloudSchemeId)
            .eq('company_id', companyId);
          if (updateError) throw new Error(updateError.message);
        } else {
          const { data: inserted, error: insertError } = await supabase
            .from('chit_schemes')
            .insert(insertPayload)
            .select('id')
            .single();
          if (insertError) {
            if (isUniqueConflict(insertError)) {
              const { data: conflictRow, error: conflictLookupError } = await supabase
                .from('chit_schemes')
                .select('*')
                .eq('company_id', companyId)
                .eq('scheme_code', scheme.scheme_code)
                .maybeSingle();
              if (conflictLookupError) throw new Error(conflictLookupError.message);
              if (conflictRow?.id) {
                const conflictOwnerId = conflictRow.owner_user_id
                  ? String(conflictRow.owner_user_id)
                  : null;
                if (conflictOwnerId && conflictOwnerId !== userId) {
                  storageService.markEntityFailed(
                    'chit_scheme',
                    scheme.id,
                    'Scheme code already belongs to another account.'
                  );
                  continue;
                }
                cloudSchemeId = conflictRow.id;
                const { error: conflictUpdateError } = await supabase
                  .from('chit_schemes')
                  .update(updatePayload)
                  .eq('id', cloudSchemeId)
                  .eq('company_id', companyId);
                if (conflictUpdateError) throw new Error(conflictUpdateError.message);
              } else {
                throw new Error(insertError.message);
              }
            } else {
              throw new Error(insertError.message);
            }
          } else if (!inserted?.id) {
            throw new Error('Chit scheme insert did not return an ID.');
          } else {
            cloudSchemeId = inserted.id;
          }
        }
      }

      if (cloudSchemeId) {
        storageService.markEntitySynced('chit_scheme', scheme.id, cloudSchemeId);
        await syncInstallmentSchedulesForScheme(scheme, cloudSchemeId);
      }
    } catch (error) {
      logSyncFailure(
        {
          operation: 'push',
          table: 'chit_schemes',
          userId,
          companyId,
          localId: scheme.id,
          cloudId: mapping?.cloud_id || null,
        },
        error
      );
      storageService.markEntityFailed(
        'chit_scheme',
        scheme.id,
        describeSyncError(error, 'Failed to sync chit scheme')
      );
    }
  }
}

async function syncInstallmentSchedulesForScheme(
  scheme: ChitScheme,
  cloudSchemeId: string
): Promise<void> {
  const schedule = generateInstallmentSchedule(
    scheme.start_date,
    scheme.duration_months,
    scheme.due_day,
    scheme.monthly_installment_amount,
    scheme.total_seats
  );

  const rows = schedule.map((item) => ({
    chit_id: cloudSchemeId,
    installment_no: item.installment_no,
    due_date: item.due_date,
    expected_per_member: item.expected_per_member,
    expected_total_pool: item.expected_total_pool,
    status: item.status,
  }));

  if (rows.length === 0) return;

  const { error } = await supabase
    .from('installment_schedules')
    .upsert(rows, { onConflict: 'chit_id,installment_no' });

  if (error) {
    logSyncFailure(
      {
        operation: 'push',
        table: 'installment_schedules',
        localId: scheme.id,
        cloudId: cloudSchemeId,
      },
      error
    );
  }
}

export async function deleteChitFromSupabase(localChitId: string): Promise<void> {
  const { companyId, userId } = await getAuthenticatedCompanyId();
  const localScheme = storageService.getSchemeById(localChitId);
  if (localScheme?.owner_user_id && localScheme.owner_user_id !== userId) {
    throw new Error('You can only delete chits owned by your account.');
  }
  const mapping = storageService.getSyncMapping('chit_scheme', localChitId);

  const idCandidates = new Set<string>();
  if (mapping?.cloud_id) idCandidates.add(mapping.cloud_id);
  if (isUuid(localChitId)) idCandidates.add(localChitId);
  if (localScheme && isUuid(localScheme.id)) idCandidates.add(localScheme.id);

  let cloudChitId: string | null = null;
  for (const candidateId of idCandidates) {
    // Use `*` instead of naming owner_user_id so deletion also works against a
    // deployed schema that predates the optional ownership column. When the
    // column exists, its value is still enforced; otherwise RLS governs access.
    const { data: scheme, error: schemeLookupError } = await supabase
      .from('chit_schemes')
      .select('*')
      .eq('id', candidateId)
      .eq('company_id', companyId)
      .maybeSingle();

    if (schemeLookupError) {
      throw new Error(`Failed to verify the chit before deletion: ${schemeLookupError.message}`);
    }
    const schemeOwnerId = scheme?.owner_user_id ? String(scheme.owner_user_id) : null;
    if (scheme?.id && (!schemeOwnerId || schemeOwnerId === userId)) {
      cloudChitId = scheme.id;
      break;
    }
  }

  // Fallback for legacy rows whose local/cloud mapping was lost but whose scheme code is known.
  if (!cloudChitId && localScheme?.scheme_code) {
    const { data: schemeByCode, error: codeLookupError } = await supabase
      .from('chit_schemes')
      .select('*')
      .eq('company_id', companyId)
      .eq('scheme_code', localScheme.scheme_code)
      .maybeSingle();

    if (codeLookupError) {
      throw new Error(`Failed to verify the chit before deletion: ${codeLookupError.message}`);
    }
    const ownerId = schemeByCode?.owner_user_id
      ? String(schemeByCode.owner_user_id)
      : null;
    if (schemeByCode?.id && (!ownerId || ownerId === userId)) {
      cloudChitId = schemeByCode.id;
    }
  }

  if (!cloudChitId) {
    // The scheme is already absent in Supabase (or was never synced); local deletion can proceed.
    return;
  }

  const deleteSteps: Array<{ name: string; run: () => Promise<{ error: { message: string } | null }> }> = [
    {
      name: 'transaction allocations',
      run: async () => {
        const { data: transactions, error: transactionLookupError } = await supabase
          .from('financial_transactions')
          .select('id')
          .eq('chit_id', cloudChitId)
          .eq('company_id', companyId);
        if (transactionLookupError) {
          return { error: transactionLookupError };
        }
        const transactionIds = (transactions || []).map((transaction) => transaction.id);
        if (transactionIds.length === 0) return { error: null };
        const result = await supabase
          .from('transaction_allocations')
          .delete()
          .in('transaction_id', transactionIds);
        return result;
      },
    },
    
    {
      name: 'financial transactions',
      run: async () => {
        const result = await supabase
          .from('financial_transactions')
          .delete()
          .eq('chit_id', cloudChitId)
          .eq('company_id', companyId);
        return result;
      },
    },
    {
      name: 'notifications',
      run: async () => {
        const result = await supabase
          .from('notifications')
          .delete()
          .eq('chit_id', cloudChitId)
          .eq('company_id', companyId);
        return result;
      },
    },
  
    {
      name: 'installment schedules',
      run: async () => {
        const result = await supabase.from('installment_schedules').delete().eq('chit_id', cloudChitId);
        return result;
      },
    },
    {
      name: 'chit memberships',
      run: async () => {
        const result = await supabase.from('chit_memberships').delete().eq('chit_id', cloudChitId);
        return result;
      },
    },
    {
      name: 'chit scheme',
      run: async () => {
        const result = await supabase
          .from('chit_schemes')
          .delete()
          .eq('id', cloudChitId)
          .eq('company_id', companyId);
        return result;
      },
    },
  ];

  for (const step of deleteSteps) {
    const { error } = await step.run();
    if (error) {
      throw new Error(`Failed to delete ${step.name}: ${error.message}`);
    }
  }

  const { data: remainingScheme, error: verifyError } = await supabase
    .from('chit_schemes')
    .select('id')
    .eq('id', cloudChitId)
    .eq('company_id', companyId)
    .maybeSingle();

  if (verifyError) {
    throw new Error(`Failed to verify chit scheme deletion: ${verifyError.message}`);
  }
  if (remainingScheme) {
    throw new Error('Chit scheme could not be deleted from Supabase.');
  }
}

export async function deleteChitCompletely(localChitId: string): Promise<void> {
  // Delete from Supabase while the local-to-cloud mapping still exists.
  await deleteChitFromSupabase(localChitId);

  // Remove the local chit and its associated records only after cloud deletion succeeds.
  if (storageService.getSchemeById(localChitId)) {
    storageService.deleteChitLocally(localChitId);
  } else {
    storageService.removeSyncMapping('chit_scheme', localChitId);
  }

  // Persist the local deletion and remove the sync mappings.
  await storageService.flush();

  if (storageService.getSchemeById(localChitId)) {
    throw new Error('Chit could not be removed from local SQLite storage.');
  }
}

export async function deleteMembershipCompletely(membershipId: string): Promise<void> {
  const membership = storageService.assertMembershipCanBeUnassigned(membershipId);
  await getAuthenticatedCompanyId();

  const mapping = storageService.getSyncMapping('chit_membership', membershipId);
  let cloudMembershipId: string | null = mapping?.cloud_id || (isUuid(membership.id) ? membership.id : null);

  if (!cloudMembershipId) {
    const cloudChitId = resolveCloudId('chit_scheme', membership.chit_id);
    if (cloudChitId) {
      const { data, error } = await supabase
        .from('chit_memberships')
        .select('id')
        .eq('chit_id', cloudChitId)
        .eq('seat_number', membership.seat_number)
        .maybeSingle();
      if (error) {
        throw new Error(`Failed to verify the seat assignment before deletion: ${error.message}`);
      }
      cloudMembershipId = data?.id || null;
    }
  }

  if (cloudMembershipId) {
    const { data: existing, error: lookupError } = await supabase
      .from('chit_memberships')
      .select('id')
      .eq('id', cloudMembershipId)
      .maybeSingle();
    if (lookupError) {
      throw new Error(`Failed to verify the seat assignment before deletion: ${lookupError.message}`);
    }
    if (existing?.id) {
      const { error: deleteError } = await supabase
        .from('chit_memberships')
        .delete()
        .eq('id', cloudMembershipId)
        .select('id');
      if (deleteError) {
        throw new Error(`Failed to delete seat assignment from Supabase: ${deleteError.message}`);
      }
      const { data: remaining, error: verifyError } = await supabase
        .from('chit_memberships')
        .select('id')
        .eq('id', cloudMembershipId)
        .maybeSingle();
      if (verifyError) {
        throw new Error(`Failed to verify seat assignment deletion: ${verifyError.message}`);
      }
      if (remaining?.id) {
        throw new Error('Seat assignment could not be deleted from Supabase.');
      }
    }
  }

  storageService.unassignMembership(membershipId);
  await storageService.flush();
}

export async function pullSchemesAndMerge(
  companyId: string,
  authenticatedUserId?: string
): Promise<void> {
  const userId = authenticatedUserId || (await getAuthenticatedCompanyId()).userId;
  const { data: cloudSchemes, error } = await supabase
    .from('chit_schemes')
    .select('*')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false });

  if (error) {
    logSyncFailure({ operation: 'pull', table: 'chit_schemes', userId, companyId }, error);
    throw new Error(`Could not pull chit schemes: ${error.message}`);
  }

  const visibleCloudSchemes = (cloudSchemes || []).filter((row) => {
    const ownerId = row.owner_user_id ? String(row.owner_user_id) : null;
    return !ownerId || ownerId === userId;
  });

  const localSchemes = storageService.getSchemes();
  const cloudIds = new Set(visibleCloudSchemes.map((scheme) => scheme.id as string));

  for (const localScheme of localSchemes) {
    const mapping = storageService.getSyncMapping('chit_scheme', localScheme.id);
    const mappedCloudId = mapping?.cloud_id;
    const knownCloudId = mappedCloudId || (isUuid(localScheme.id) ? localScheme.id : null);
    const stillExistsInCloud = knownCloudId ? cloudIds.has(knownCloudId) : false;

    // Preserve new unsynced local chits (mapping or cloud_id absent).
    // Remove only chits that have a known cloud ID and were deleted remotely.
    if (knownCloudId && !stillExistsInCloud) {
      storageService.deleteChitLocally(localScheme.id);
    }
  }

  const remainingLocalSchemes = storageService.getSchemes();
  const byId = new Map(remainingLocalSchemes.map((s) => [s.id, s]));
  const byCode = new Map(remainingLocalSchemes.map((s) => [s.scheme_code.toLowerCase(), s]));

  for (const row of visibleCloudSchemes) {
    const cloudScheme: ChitScheme = {
      id: row.id,
      company_id: row.company_id,
      owner_user_id: row.owner_user_id ? String(row.owner_user_id) : undefined,
      name: row.name,
      scheme_code: row.scheme_code,
      start_date: row.start_date,
      duration_months: Number(row.duration_months),
      installment_frequency: row.installment_frequency || 'monthly',
      monthly_installment_amount: Number(row.monthly_installment_amount),
      total_pot_amount: Number(row.total_pot_amount),
      total_seats: Number(row.total_seats),
      due_day: Number(row.due_day),
      shuffling_date: row.shuffling_date ?? undefined,
      planned_maturity_date: row.planned_maturity_date,
      notes: row.notes ?? undefined,
      scheme_rules: row.scheme_rules ?? undefined,
      currency: row.currency || 'INR',
      status: row.status,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };

    const mappedLocalId = resolveLocalId('chit_scheme', cloudScheme.id);
    const existingLocal =
      byId.get(mappedLocalId) ||
      byId.get(cloudScheme.id) ||
      byCode.get(cloudScheme.scheme_code.toLowerCase());

    if (existingLocal) {
      const mapping = storageService.getSyncMapping('chit_scheme', existingLocal.id);
      const isLocalPending = Boolean(mapping && mapping.sync_status !== 'synced');
      const cloudWins = !isLocalPending || isCloudNewer(cloudScheme.updated_at, existingLocal.updated_at);

      if (cloudWins) {
        const merged: ChitScheme = {
          ...existingLocal,
          ...cloudScheme,
          id: existingLocal.id,
        };
        byId.set(existingLocal.id, merged);
        byCode.set(merged.scheme_code.toLowerCase(), merged);
        storageService.markEntitySynced('chit_scheme', existingLocal.id, cloudScheme.id);
      } else {
        // Keep the newer local pending/failed edit and preserve its sync status for push.
        storageService.linkEntityCloudId('chit_scheme', existingLocal.id, cloudScheme.id);
      }
    } else {
      byId.set(cloudScheme.id, cloudScheme);
      byCode.set(cloudScheme.scheme_code.toLowerCase(), cloudScheme);
      storageService.markEntitySynced('chit_scheme', cloudScheme.id, cloudScheme.id);
    }
  }

  storageService.setSchemesFromCloud(Array.from(byId.values()));
}

export async function pushMembershipsToSupabase(): Promise<void> {
  const localMemberships = storageService.getMemberships();

  for (const membership of localMemberships) {
    const mapping = storageService.getSyncMapping('chit_membership', membership.id);
    const needsPush = !mapping || mapping.sync_status !== 'synced' || !mapping.cloud_id;
    if (!needsPush) continue;

    // Enforce FK order: parent chit & member must already be synced with cloud UUIDs.
    const schemeMapping = storageService.getSyncMapping('chit_scheme', membership.chit_id);
    const memberMapping = storageService.getSyncMapping('company_member', membership.member_id);
    const cloudChitId = resolveCloudId('chit_scheme', membership.chit_id);
    const cloudMemberId = resolveCloudId('company_member', membership.member_id);
    if (
      !cloudChitId ||
      !cloudMemberId ||
      schemeMapping?.sync_status !== 'synced' ||
      memberMapping?.sync_status !== 'synced'
    ) {
      storageService.markEntityFailed(
        'chit_membership',
        membership.id,
        'Waiting for parent chit scheme or member to sync first.'
      );
      continue;
    }

    const knownCloudId = mapping?.cloud_id || (isUuid(membership.id) ? membership.id : null);
    const payload = {
      chit_id: cloudChitId,
      member_id: cloudMemberId,
      seat_number: membership.seat_number,
      expected_monthly_contribution: membership.expected_monthly_contribution,
      joined_date: membership.joined_date,
      joined_installment_no: membership.joined_installment_no ?? null,
      is_active: membership.is_active,
      removed_date: membership.removed_date || null,
      removal_reason: membership.removal_reason || null,
    };

    try {
      if (knownCloudId) {
        const { data, error } = await supabase
          .from('chit_memberships')
          .update(payload)
          .eq('id', knownCloudId)
          .select('id')
          .maybeSingle();
        if (error) throw new Error(error.message);
        if (data?.id) {
          storageService.markEntitySynced('chit_membership', membership.id, data.id);
          continue;
        }
        if (mapping?.cloud_id) {
          // Previously synced membership was removed in the cloud; do not recreate it from a stale edit.
          storageService.markEntityFailed(
            'chit_membership',
            membership.id,
            'Seat assignment no longer exists in Supabase.'
          );
          continue;
        }
      }

      const { data: existingSeat, error: lookupError } = await supabase
        .from('chit_memberships')
        .select('id')
        .eq('chit_id', cloudChitId)
        .eq('seat_number', membership.seat_number)
        .maybeSingle();
      if (lookupError) throw new Error(lookupError.message);

      if (existingSeat?.id) {
        const { error: updateError } = await supabase
          .from('chit_memberships')
          .update(payload)
          .eq('id', existingSeat.id);
        if (updateError) throw new Error(updateError.message);
        storageService.markEntitySynced('chit_membership', membership.id, existingSeat.id);
      } else {
        const { data: inserted, error: insertError } = await supabase
          .from('chit_memberships')
          .insert({ ...payload, created_at: membership.created_at || new Date().toISOString() })
          .select('id')
          .single();
        if (insertError) {
          if (isUniqueConflict(insertError)) {
            const { data: conflictRow, error: conflictLookupError } = await supabase
              .from('chit_memberships')
              .select('id')
              .eq('chit_id', cloudChitId)
              .eq('seat_number', membership.seat_number)
              .maybeSingle();
            if (conflictLookupError) throw new Error(conflictLookupError.message);
            if (conflictRow?.id) {
              const { error: conflictUpdateError } = await supabase
                .from('chit_memberships')
                .update(payload)
                .eq('id', conflictRow.id);
              if (conflictUpdateError) throw new Error(conflictUpdateError.message);
              storageService.markEntitySynced('chit_membership', membership.id, conflictRow.id);
            } else {
              throw new Error(insertError.message);
            }
          } else {
            throw new Error(insertError.message);
          }
        } else if (!inserted?.id) {
          throw new Error('Seat assignment insert did not return an ID.');
        } else {
          storageService.markEntitySynced('chit_membership', membership.id, inserted.id);
        }
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to sync membership';
      logSyncFailure(
        {
          operation: 'push',
          table: 'chit_memberships',
          localId: membership.id,
          cloudId: mapping?.cloud_id || null,
        },
        error
      );
      storageService.markEntityFailed('chit_membership', membership.id, msg);
    }
  }
}

export async function pullMembershipsAndMerge(companyId: string): Promise<void> {
  const { data: cloudMemberships, error } = await supabase
    .from('chit_memberships')
    .select('*, chit_schemes!inner(company_id)')
    .eq('chit_schemes.company_id', companyId)
    .order('created_at', { ascending: true });

  if (error) {
    logSyncFailure({ operation: 'pull', table: 'chit_memberships', companyId }, error);
    throw new Error(`Could not pull memberships: ${error.message}`);
  }

  const ownedChitIds = new Set(storageService.getSchemes().map((scheme) => scheme.id));
  const ownedMemberIds = new Set(storageService.getMembers().map((member) => member.id));
  const localMemberships = storageService
    .getMemberships()
    .filter((membership) => ownedChitIds.has(membership.chit_id));
  const cloudRows = cloudMemberships || [];
  const cloudMembershipIds = new Set(cloudRows.map((row) => String(row.id)));
  const shuffleReferencedMembershipIds = new Set(
    storageService.getShuffleWinners().map((winner) => winner.membership_id)
  );
  const byId = new Map(localMemberships.map((m) => [m.id, m]));
  const byChitSeat = new Map(
    localMemberships.map((m) => [`${m.chit_id}:${m.seat_number}`, m])
  );

  // Remove locally cached memberships that were deleted in the cloud.
  for (const localMembership of localMemberships) {
    const mapping = storageService.getSyncMapping('chit_membership', localMembership.id);
    if (
      mapping?.cloud_id &&
      !cloudMembershipIds.has(mapping.cloud_id) &&
      !shuffleReferencedMembershipIds.has(localMembership.id)
    ) {
      byId.delete(localMembership.id);
      byChitSeat.delete(`${localMembership.chit_id}:${localMembership.seat_number}`);
      storageService.removeSyncMapping('chit_membership', localMembership.id);
    }
  }

  for (const row of cloudRows) {
    const localChitId = resolveLocalId('chit_scheme', row.chit_id);
    const localMemberId = resolveLocalId('company_member', row.member_id);
    if (!ownedChitIds.has(localChitId) || !ownedMemberIds.has(localMemberId)) {
      continue;
    }

    const cloudMembership: ChitMembership = {
      id: row.id,
      chit_id: localChitId,
      member_id: localMemberId,
      seat_number: Number(row.seat_number),
      expected_monthly_contribution: Number(row.expected_monthly_contribution),
      joined_date: row.joined_date,
      joined_installment_no: row.joined_installment_no ?? undefined,
      is_active: Boolean(row.is_active),
      removed_date: row.removed_date ?? undefined,
      removal_reason: row.removal_reason ?? undefined,
      created_at: row.created_at,
    };

    const mappedLocalId = resolveLocalId('chit_membership', cloudMembership.id);
    const existingLocal =
      byId.get(mappedLocalId) ||
      byId.get(cloudMembership.id) ||
      byChitSeat.get(`${localChitId}:${cloudMembership.seat_number}`);

    if (existingLocal) {
      const mapping = storageService.getSyncMapping('chit_membership', existingLocal.id);
      const isLocalPending = Boolean(mapping && mapping.sync_status !== 'synced');
      if (!isLocalPending) {
        const merged: ChitMembership = {
          ...existingLocal,
          ...cloudMembership,
          id: existingLocal.id,
        };
        byId.set(existingLocal.id, merged);
        byChitSeat.set(`${localChitId}:${merged.seat_number}`, merged);
        storageService.markEntitySynced('chit_membership', existingLocal.id, row.id);
      } else {
        // Keep pending/failed local membership changes and let push send them.
        storageService.linkEntityCloudId('chit_membership', existingLocal.id, row.id);
      }
    } else {
      byId.set(cloudMembership.id, cloudMembership);
      byChitSeat.set(`${localChitId}:${cloudMembership.seat_number}`, cloudMembership);
      storageService.markEntitySynced('chit_membership', cloudMembership.id, row.id);
    }
  }

  storageService.setMembershipsFromCloud(Array.from(byId.values()));
}

// ============================================================================
// STEP 7 — Idempotent Financial Transactions & Allocations Sync
// ============================================================================
export async function pushTransactionsToSupabase(companyId: string): Promise<void> {
  const localTransactions = storageService.getTransactions();

  for (const tx of localTransactions) {
    const mapping = storageService.getSyncMapping('financial_transaction', tx.id);
    const needsPush = !mapping || mapping.sync_status !== 'synced' || !mapping.cloud_id;
    if (!needsPush) continue;

    const schemeMapping = storageService.getSyncMapping('chit_scheme', tx.chit_id);
    const cloudChitId = resolveCloudId('chit_scheme', tx.chit_id);
    const cloudMemberId = tx.member_id ? resolveCloudId('company_member', tx.member_id) : null;

    if (!cloudChitId || schemeMapping?.sync_status !== 'synced') {
      storageService.markEntityFailed(
        'financial_transaction',
        tx.id,
        'Waiting for parent chit scheme to sync first.'
      );
      continue;
    }

    if (tx.member_id && !cloudMemberId) {
      storageService.markEntityFailed(
        'financial_transaction',
        tx.id,
        'Cannot sync transaction because the referenced company member does not exist in Supabase.'
      );
      continue;
    }

    if (cloudMemberId) {
      const { data: cloudMember, error: memberLookupError } = await supabase
        .from('company_members')
        .select('id')
        .eq('id', cloudMemberId)
        .eq('company_id', companyId)
        .maybeSingle();

      if (memberLookupError) {
        storageService.markEntityFailed(
          'financial_transaction',
          tx.id,
          `Could not verify the referenced company member: ${memberLookupError.message}`
        );
        continue;
      }
      if (!cloudMember) {
        storageService.markEntityFailed(
          'financial_transaction',
          tx.id,
          'Cannot sync transaction because the referenced company member does not exist in Supabase.'
        );
        continue;
      }
    }

    const knownCloudId =
      mapping?.cloud_id || (isUuid(tx.id) ? tx.id : null);

    try {
      let cloudTxId = knownCloudId;
      const basePayload = {
        company_id: companyId,
        chit_id: cloudChitId,
        member_id: cloudMemberId,
        transaction_type: tx.transaction_type,
        payment_method: tx.payment_method,
        bank_account: tx.bank_account || null,
        amount: tx.amount,
        receipt_no: tx.receipt_no,
        installment_no: tx.installment_no ?? null,
        reference_id: tx.reference_id || null,
        payer_name: tx.payer_name || null,
        collector_notes: tx.collector_notes || null,
        transaction_date: tx.transaction_date,
        recorded_by: tx.recorded_by,
        is_reversed: Boolean(tx.is_reversed),
        reversal_reason: tx.reversal_reason || null,
        reversed_by: tx.reversed_by || null,
        reversed_at: tx.reversed_at || null,
      };

      const updateCloudTransaction = async (id: string): Promise<string | null> => {
        const { data: updated, error } = await supabase
          .from('financial_transactions')
          .update(basePayload)
          .eq('id', id)
          .eq('company_id', companyId)
          .select('id')
          .maybeSingle();
        if (error) throw new Error(error.message);
        return updated?.id || null;
      };

      if (cloudTxId) {
        const { data: existingTransaction, error: lookupError } = await supabase
          .from('financial_transactions')
          .select('id')
          .eq('id', cloudTxId)
          .eq('company_id', companyId)
          .maybeSingle();
        if (lookupError) throw new Error(lookupError.message);

        if (!existingTransaction) {
          if (mapping?.cloud_id) {
            // Previously synced transaction was deleted in the cloud; do not resurrect it.
            storageService.markEntityFailed(
              'financial_transaction',
              tx.id,
              'Transaction no longer exists in Supabase.'
            );
            continue;
          }
          cloudTxId = null;
        } else {
          const updatedId = await updateCloudTransaction(cloudTxId);
          if (!updatedId) {
            if (mapping?.cloud_id) {
              storageService.markEntityFailed(
                'financial_transaction',
                tx.id,
                'Transaction no longer exists in Supabase.'
              );
              continue;
            }
            cloudTxId = null;
          }
        }
      }

      if (!cloudTxId) {
        // Idempotency check by (company_id, receipt_no) so retries never create duplicate payments
        const { data: existingByReceipt, error: lookupError } = await supabase
          .from('financial_transactions')
          .select('id, is_reversed')
          .eq('company_id', companyId)
          .eq('receipt_no', tx.receipt_no)
          .maybeSingle();
        if (lookupError) throw new Error(lookupError.message);

        if (existingByReceipt) {
          const existingCloudTxId = String(existingByReceipt.id);
          cloudTxId = existingCloudTxId;
          const updatedId = await updateCloudTransaction(existingCloudTxId);
          if (!updatedId) {
            throw new Error('Financial transaction update did not return a row.');
          }
        } else {
          const { data: inserted, error: insertError } = await supabase
            .from('financial_transactions')
            .insert({ ...basePayload, created_at: tx.created_at || new Date().toISOString() })
            .select('id')
            .single();

          if (insertError) {
            if (isUniqueConflict(insertError)) {
              // Recover from a concurrent/retried insert with the same receipt_no.
              const { data: conflictRow, error: conflictLookupError } = await supabase
                .from('financial_transactions')
                .select('id')
                .eq('company_id', companyId)
                .eq('receipt_no', tx.receipt_no)
                .maybeSingle();
              if (conflictLookupError) throw new Error(conflictLookupError.message);
              if (!conflictRow?.id) throw new Error(insertError.message);
              const conflictCloudTxId = String(conflictRow.id);
              cloudTxId = conflictCloudTxId;
              const updatedId = await updateCloudTransaction(conflictCloudTxId);
              if (!updatedId) throw new Error(insertError.message);
            } else {
              throw new Error(insertError.message);
            }
          } else if (!inserted?.id) {
            throw new Error('Financial transaction insert did not return an ID.');
          } else {
            cloudTxId = inserted.id;
          }
        }
      }

      if (cloudTxId) {
        if (tx.transaction_type === 'collection' && tx.installment_no) {
          await syncTransactionAllocation(cloudTxId, tx.installment_no, tx.amount);
        }
        storageService.markEntitySynced('financial_transaction', tx.id, cloudTxId);
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to sync financial transaction';
      logSyncFailure(
        {
          operation: 'push',
          table: 'financial_transactions',
          companyId,
          localId: tx.id,
          cloudId: mapping?.cloud_id || null,
        },
        error
      );
      storageService.markEntityFailed('financial_transaction', tx.id, msg);
    }
  }
}

async function syncTransactionAllocation(
  cloudTxId: string,
  installmentNo: number,
  amount: number
): Promise<void> {
  const { data: existingRows, error: lookupError } = await supabase
    .from('transaction_allocations')
    .select('id, installment_no, amount_allocated')
    .eq('transaction_id', cloudTxId)
    .order('id', { ascending: true });

  if (lookupError) {
    throw new Error(`Could not load transaction allocations: ${lookupError.message}`);
  }

  const existing = (existingRows || [])[0];
  if (existing) {
    if (Number(existing.installment_no) !== installmentNo || Number(existing.amount_allocated) !== amount) {
      const { error } = await supabase
        .from('transaction_allocations')
        .update({ installment_no: installmentNo, amount_allocated: amount })
        .eq('id', existing.id);
      if (error) throw new Error(`Could not update transaction allocation: ${error.message}`);
    }
    return;
  }

  const { error } = await supabase.from('transaction_allocations').insert({
    transaction_id: cloudTxId,
    installment_no: installmentNo,
    amount_allocated: amount,
  });
  if (error) throw new Error(`Could not create transaction allocation: ${error.message}`);
}

export async function pullTransactionsAndMerge(companyId: string): Promise<void> {
  const { data: cloudTxs, error } = await supabase
    .from('financial_transactions')
    .select('*, chit_schemes!inner(company_id)')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false });

  if (error) {
    logSyncFailure({ operation: 'pull', table: 'financial_transactions', companyId }, error);
    throw new Error(`Could not pull financial transactions: ${error.message}`);
  }

  const ownedChitIds = new Set(storageService.getSchemes().map((scheme) => scheme.id));
  const ownedMemberIds = new Set(storageService.getMembers().map((member) => member.id));
  const localTxs = storageService
    .getTransactions()
    .filter((transaction) => ownedChitIds.has(transaction.chit_id));
  const cloudTxIds = new Set((cloudTxs || []).map((row) => String(row.id)));
  const byId = new Map(localTxs.map((t) => [t.id, t]));
  const byReceipt = new Map(localTxs.map((t) => [t.receipt_no, t]));

  // Remove cached synced transactions that were deleted in the cloud, while
  // preserving local-only and pending/failed records for push.
  for (const localTx of localTxs) {
    const mapping = storageService.getSyncMapping('financial_transaction', localTx.id);
    if (
      mapping?.cloud_id &&
      !cloudTxIds.has(mapping.cloud_id)
    ) {
      byId.delete(localTx.id);
      byReceipt.delete(localTx.receipt_no);
      storageService.removeSyncMapping('financial_transaction', localTx.id);
    }
  }

  for (const row of cloudTxs || []) {
    const localChitId = resolveLocalId('chit_scheme', row.chit_id);
    if (!ownedChitIds.has(localChitId)) {
      continue;
    }
    const resolvedMemberId = row.member_id
      ? resolveLocalId('company_member', row.member_id)
      : undefined;
    const localMemberId =
      resolvedMemberId && ownedMemberIds.has(resolvedMemberId) ? resolvedMemberId : undefined;

    const cloudTx: FinancialTransaction = {
      id: row.id,
      company_id: row.company_id,
      chit_id: localChitId,
      member_id: localMemberId,
      transaction_type: row.transaction_type,
      category:
        row.reference_id?.startsWith('CHIT-SHUFFLE-') || row.collector_notes?.startsWith('Chit Shuffle')
          ? 'chit_shuffle'
          : undefined,
      payment_method: row.payment_method,
      bank_account: row.bank_account ?? undefined,
      amount: Number(row.amount),
      receipt_no: row.receipt_no,
      installment_no: row.installment_no ?? undefined,
      reference_id: row.reference_id ?? undefined,
      payer_name: row.payer_name ?? undefined,
      collector_notes: row.collector_notes ?? undefined,
      transaction_date: row.transaction_date,
      recorded_by: row.recorded_by,
      is_reversed: Boolean(row.is_reversed),
      reversal_reason: row.reversal_reason ?? undefined,
      reversed_by: row.reversed_by ?? undefined,
      reversed_at: row.reversed_at ?? undefined,
      created_at: row.created_at,
    };

    const mappedLocalId = resolveLocalId('financial_transaction', cloudTx.id);
    const existingLocal =
      byId.get(mappedLocalId) ||
      byId.get(cloudTx.id) ||
      byReceipt.get(cloudTx.receipt_no);

    if (existingLocal) {
      const mapping = storageService.getSyncMapping('financial_transaction', existingLocal.id);
      const isLocalPending = Boolean(mapping && mapping.sync_status !== 'synced');
      if (!isLocalPending) {
        const merged: FinancialTransaction = {
          ...existingLocal,
          ...cloudTx,
          id: existingLocal.id,
        };
        byId.set(existingLocal.id, merged);
        byReceipt.set(merged.receipt_no, merged);
        storageService.markEntitySynced('financial_transaction', existingLocal.id, row.id);
      } else {
        // Financial transactions: never blindly overwrite pending local edits.
        // Cloud reversals always apply, but keep the pending status so push sends local changes.
        if (cloudTx.is_reversed && !existingLocal.is_reversed) {
          const merged: FinancialTransaction = {
            ...existingLocal,
            is_reversed: true,
            reversal_reason: cloudTx.reversal_reason ?? existingLocal.reversal_reason,
            reversed_by: cloudTx.reversed_by ?? existingLocal.reversed_by,
            reversed_at: cloudTx.reversed_at ?? existingLocal.reversed_at,
          };
          byId.set(existingLocal.id, merged);
          byReceipt.set(merged.receipt_no, merged);
        }
        storageService.linkEntityCloudId('financial_transaction', existingLocal.id, row.id);
      }
    } else {
      byId.set(cloudTx.id, cloudTx);
      byReceipt.set(cloudTx.receipt_no, cloudTx);
      storageService.markEntitySynced('financial_transaction', cloudTx.id, row.id);
    }
  }

  const mergedList = Array.from(byId.values()).sort(
    (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)
  );
  storageService.setTransactionsFromCloud(mergedList);
}

// ============================================================================
// STEP 8 — Secondary Data Sync (Audit Logs & Notifications)
// ============================================================================
export async function syncAuditLogs(
  companyId: string,
  userId: string,
  options: { push?: boolean; pull?: boolean } = {}
): Promise<void> {
  const shouldPush = options.push !== false;
  const shouldPull = options.pull !== false;
  const localLogs = storageService.getAuditLogs();

  if (shouldPush) {
    for (const log of localLogs) {
      const mapping = storageService.getSyncMapping('audit_log', log.id);
      if (mapping?.sync_status === 'synced') continue;

      try {
        const { data: inserted, error } = await supabase
          .from('audit_logs')
          .insert({
            company_id: companyId,
            user_id: isUuid(log.user_id) ? log.user_id : userId,
            user_name: log.user_name,
            action: log.action,
            entity_type: log.entity_type,
            entity_id: log.entity_id,
            details: log.details,
            created_at: log.created_at || new Date().toISOString(),
          })
          .select('id')
          .single();

        if (error) throw new Error(error.message);
        storageService.markEntitySynced('audit_log', log.id, inserted.id);
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Failed to sync audit log';
        logSyncFailure(
          {
            operation: 'push',
            table: 'audit_logs',
            userId,
            companyId,
            localId: log.id,
            cloudId: mapping?.cloud_id || null,
          },
          error
        );
        storageService.markEntityFailed('audit_log', log.id, msg);
      }
    }
  }

  if (!shouldPull) return;

  const { data: cloudLogs, error: pullError } = await supabase
    .from('audit_logs')
    .select('*')
    .eq('company_id', companyId)
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(200);

  if (pullError) {
    logSyncFailure({ operation: 'pull', table: 'audit_logs', userId, companyId }, pullError);
    return;
  }

  const currentLogs = [...storageService.getAuditLogs()];
  const byId = new Map(currentLogs.map((l) => [l.id, l]));

  for (const row of cloudLogs || []) {
    const mappedLocalId = resolveLocalId('audit_log', row.id);
    if (!byId.has(mappedLocalId) && !byId.has(row.id)) {
      const cloudLog: AuditLog = {
        id: row.id,
        company_id: row.company_id,
        user_id: row.user_id || userId,
        user_name: row.user_name,
        action: row.action,
        entity_type: row.entity_type,
        entity_id: row.entity_id,
        details: row.details || '',
        created_at: row.created_at,
      };
      byId.set(cloudLog.id, cloudLog);
      storageService.markEntitySynced('audit_log', cloudLog.id, row.id);
    }
  }

  const merged = Array.from(byId.values())
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .slice(0, 200);
  storageService.setAuditLogsFromCloud(merged);
}

export async function syncNotifications(
  companyId: string,
  options: { push?: boolean; pull?: boolean } = {},
  authenticatedUserId?: string
): Promise<void> {
  const shouldPush = options.push !== false;
  const shouldPull = options.pull !== false;
  const userId = authenticatedUserId || (await getAuthenticatedCompanyId()).userId;
  const localNotifications = storageService.getNotifications();

  if (shouldPush) {
    for (const notif of localNotifications) {
      if (notif.user_id && notif.user_id !== userId) continue;
      const mapping = storageService.getSyncMapping('notification', notif.id);
      if (mapping?.sync_status === 'synced') continue;

      let cloudChitId: string | null = null;
      if (notif.chit_id) {
        const schemeMapping = storageService.getSyncMapping('chit_scheme', notif.chit_id);
        cloudChitId = resolveCloudId('chit_scheme', notif.chit_id);
        if (!cloudChitId || schemeMapping?.sync_status !== 'synced') {
          storageService.markEntityFailed(
            'notification',
            notif.id,
            'Waiting for parent chit scheme to sync first.'
          );
          continue;
        }
      }
      const cloudMemberId = notif.member_id ? resolveCloudId('company_member', notif.member_id) : null;
      const payload = {
        is_read: Boolean(notif.is_read),
      };

      try {
        if (mapping?.cloud_id) {
          const { data, error } = await supabase
            .from('notifications')
            .update(payload)
            .eq('id', mapping.cloud_id)
            .eq('company_id', companyId)
            .select('id')
            .maybeSingle();
          if (error) throw new Error(error.message);
          if (!data?.id) throw new Error('Notification no longer exists in Supabase.');
          storageService.markEntitySynced('notification', notif.id, data.id);
        } else {
          const { data: inserted, error } = await supabase
            .from('notifications')
            .insert({
              company_id: companyId,
              // Omit user_id for compatibility with the deployed schema; the
              // ownership migration's DEFAULT auth.uid() fills it when present.
              title: notif.title,
              message: notif.message,
              category: notif.type || 'info',
              type: notif.type || 'info',
              link: notif.link || null,
              chit_id: cloudChitId,
              chit_name: notif.chit_name || null,
              member_id: cloudMemberId,
              member_name: notif.member_name || null,
              is_read: Boolean(notif.is_read),
              created_at: notif.created_at || new Date().toISOString(),
            })
            .select('id')
            .single();
          if (error) throw new Error(error.message);
          storageService.markEntitySynced('notification', notif.id, inserted.id);
        }
      } catch (error) {
        logSyncFailure(
          {
            operation: 'push',
            table: 'notifications',
            userId,
            companyId,
            localId: notif.id,
            cloudId: mapping?.cloud_id || null,
          },
          error
        );
        storageService.markEntityFailed(
          'notification',
          notif.id,
          describeSyncError(error, 'Failed to sync notification')
        );
      }
    }
  }

  if (!shouldPull) return;

  const { data: cloudNotifs, error: pullError } = await supabase
    .from('notifications')
    .select('*')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false })
    .limit(100);

  if (pullError) {
    logSyncFailure({ operation: 'pull', table: 'notifications', userId, companyId }, pullError);
    return;
  }

  const current = [...storageService.getNotifications()];
  const ownedChitIds = new Set(storageService.getSchemes().map((scheme) => scheme.id));
  const cloudNotifRows = (cloudNotifs || []).filter((row) => {
    const rowUserId = row.user_id ? String(row.user_id) : null;
    if (rowUserId && rowUserId !== userId) return false;
    if (row.chit_id) {
      const localChitId = resolveLocalId('chit_scheme', String(row.chit_id));
      if (!ownedChitIds.has(localChitId)) return false;
    } else if (!rowUserId) {
      // Legacy global notifications without owner/chit are never surfaced.
      return false;
    }
    return true;
  });
  const cloudNotifIds = new Set(cloudNotifRows.map((row) => String(row.id)));
  const byId = new Map(current.map((n) => [n.id, n]));

  // Remove cached synced notifications that were deleted remotely; local-only pending
  // notifications are always kept for push.
  for (const localNotification of current) {
    const mapping = storageService.getSyncMapping('notification', localNotification.id);
    if (
      mapping?.sync_status === 'synced' &&
      mapping.cloud_id &&
      !cloudNotifIds.has(mapping.cloud_id)
    ) {
      byId.delete(localNotification.id);
      storageService.removeSyncMapping('notification', localNotification.id);
    }
  }

  for (const row of cloudNotifRows) {
    const mappedLocalId = resolveLocalId('notification', row.id);
    const existing = byId.get(mappedLocalId) || byId.get(row.id);
    const existingMapping = existing
      ? storageService.getSyncMapping('notification', existing.id)
      : undefined;
    const isLocalPending = Boolean(existingMapping && existingMapping.sync_status !== 'synced');
    const notifItem: NotificationItem = {
      id: existing?.id || row.id,
      company_id: row.company_id,
      user_id: row.user_id ? String(row.user_id) : userId,
      title: row.title,
      message: row.message,
      type: (row.type || row.category || 'info') as NotificationItem['type'],
      link: row.link ?? undefined,
      chit_id: row.chit_id ? resolveLocalId('chit_scheme', row.chit_id) : undefined,
      chit_name: row.chit_name ?? undefined,
      member_id: row.member_id ? resolveLocalId('company_member', row.member_id) : undefined,
      member_name: row.member_name ?? undefined,
      is_read: existing
        ? isLocalPending
          ? existing.is_read
          : existing.is_read || Boolean(row.is_read)
        : Boolean(row.is_read),
      created_at: row.created_at,
    };

    byId.set(notifItem.id, notifItem);
    if (existing && isLocalPending) {
      storageService.linkEntityCloudId('notification', existing.id, row.id);
    } else {
      storageService.markEntitySynced('notification', notifItem.id, row.id);
    }
  }

  const merged = Array.from(byId.values())
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .slice(0, 100);
  storageService.setNotificationsFromCloud(merged);
}

// ============================================================================
// Full Push / Pull Orchestrators (Respecting Parent -> Child FK Order)
// ============================================================================
export async function pushAllPendingToSupabase(): Promise<void> {
  const { userId, companyId } = await getAuthenticatedCompanyId();
  await pushCompanyProfileToSupabase(companyId);
  await pushMembersToSupabase(companyId);
  await pushSchemesToSupabase(companyId, userId);
  await pushMembershipsToSupabase();
  await pushTransactionsToSupabase(companyId);
  await syncAuditLogs(companyId, userId, { push: true, pull: false });
  await syncNotifications(companyId, { push: true, pull: false }, userId);
  await storageService.flush();

  // Per-entity sync catches failures so one bad row cannot block the rest.
  // Surface those failures to syncManager instead of reporting a false success.
  const unsynced = storageService
    .getSyncMappings()
    .filter((mapping) => mapping.sync_status !== 'synced');
  if (unsynced.length > 0) {
    const failed = unsynced.filter((mapping) => mapping.sync_status === 'failed');
    const firstError = failed.find((mapping) => mapping.last_error)?.last_error;
    if (failed.length > 0) {
      throw new Error(
        `Cloud sync failed for ${failed.length} record${failed.length === 1 ? '' : 's'}: ${
          firstError || 'Unknown synchronization error'
        }`
      );
    }
    throw new Error(
      `${unsynced.length} local record${unsynced.length === 1 ? ' is' : 's are'} still waiting to sync.`
    );
  }
}

export async function pullAllFromSupabase(): Promise<void> {
  const { userId, companyId } = await getAuthenticatedCompanyId();

  await syncCompanyFromSupabase();
  await pullMembersAndMerge(companyId);
  await pullSchemesAndMerge(companyId, userId);
  await pullMembershipsAndMerge(companyId);
  await pullTransactionsAndMerge(companyId);
  await syncAuditLogs(companyId, userId, { push: false, pull: true });
  await syncNotifications(companyId, { push: false, pull: true }, userId);

  await storageService.flush();
}