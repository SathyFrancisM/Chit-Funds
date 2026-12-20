import { beforeEach, describe, expect, it, vi } from 'vitest';
import { storageService } from './storage';
import {
  deleteChitCompletely,
  deleteMembershipCompletely,
  pullMembersAndMerge,
  pullMembershipsAndMerge,
  pullSchemesAndMerge,
  pullTransactionsAndMerge,
  pushMembersToSupabase,
  pushMembershipsToSupabase,
  pushSchemesToSupabase,
  pushTransactionsToSupabase,
  syncCompanyFromSupabase,
} from './supabaseSync';
import { syncManager } from './syncManager';

type MockRow = Record<string, unknown>;

// In-memory mock store for Supabase tables
const mockDb = {
  user: { id: '11111111-1111-4111-8111-111111111111' },
  authGetUserCalls: 0,
  failNextTransactionInsertConflict: false,
  company: {
    id: '83177ffa-3a10-4337-9e52-420e0b3dac39',
    name: 'SRI KARPAGAM SMALL SAVINGS',
    registration_no: 'REG/CF/2026/001',
    phone: '+91 98480 12345',
    email: 'admin@chitflow.internal',
    address: 'Commercial Complex, Financial District, Hyderabad, India',
    currency: 'INR',
    currency_symbol: '₹',
    receipt_prefix: 'CF-REC-',
    timezone: 'Asia/Kolkata',
    created_at: '2026-01-01T00:00:00.000Z',
  },
  user_profiles: [
    {
      id: '11111111-1111-4111-8111-111111111111',
      company_id: '83177ffa-3a10-4337-9e52-420e0b3dac39',
      email: 'owner@example.com',
      full_name: 'Company Owner (Administrator)',
      role: 'owner',
      is_active: true,
      created_at: '2026-01-01T00:00:00.000Z',
    },
  ],
  company_members: [] as MockRow[],
  chit_schemes: [] as MockRow[],
  chit_memberships: [] as MockRow[],
  installment_schedules: [] as MockRow[],
  financial_transactions: [] as MockRow[],
  transaction_allocations: [] as MockRow[],
  notifications: [] as MockRow[],
  audit_logs: [] as MockRow[],
};

let uuidSeq = 1;
const nextUuid = () => `550e8400-e29b-41d4-a716-44665544000${uuidSeq++}`;

vi.mock('./localDatabase', () => {
  const COLLECTIONS = [
    'company', 'users', 'members', 'schemes', 'memberships', 'transactions',
    'audit_logs', 'notifications', 'whatsapp_templates', 'reminder_history',
    'shuffle_winners', 'current_user', 'preferences', 'installment_schedules',
    'transaction_allocations', 'sync_mappings',
  ] as const;

  let persistedSnapshot: Record<string, unknown> = {};

  return {
    COLLECTIONS,
    localDatabase: {
      initialize: async () => persistedSnapshot,
      wasMigrated: async () => true,
      markMigrated: async () => undefined,
      persist: async (snapshot: Record<string, unknown>) => {
        persistedSnapshot = JSON.parse(JSON.stringify(snapshot));
      },
    },
  };
});

vi.mock('../lib/supabase', () => {
  const tableFor = (table: string): MockRow[] | null => {
    if (table === 'company_profiles') return [mockDb.company] as unknown as MockRow[];
    if (table === 'user_profiles') return mockDb.user_profiles as unknown as MockRow[];
    if (table === 'company_members') return mockDb.company_members;
    if (table === 'chit_schemes') return mockDb.chit_schemes;
    if (table === 'chit_memberships') return mockDb.chit_memberships;
    if (table === 'installment_schedules') return mockDb.installment_schedules;
    if (table === 'financial_transactions') return mockDb.financial_transactions;
    if (table === 'transaction_allocations') return mockDb.transaction_allocations;
    if (table === 'notifications') return mockDb.notifications;
    if (table === 'audit_logs') return mockDb.audit_logs;
    return null;
  };

  const uniqueKeys: Record<string, string[]> = {
    company_members: ['company_id', 'phone_normalized'],
    chit_schemes: ['company_id', 'scheme_code'],
    chit_memberships: ['chit_id', 'seat_number'],
    installment_schedules: ['chit_id', 'installment_no'],
    financial_transactions: ['company_id', 'receipt_no'],
  };

  const createQuery = (table: string) => {
    const filters: Array<(row: MockRow) => boolean> = [];
    let pendingInsert: MockRow[] | null = null;
    let pendingUpdate: MockRow | null = null;
    let pendingDelete = false;

    const executeSelect = (): MockRow[] => {
      const source = tableFor(table) || [];
      return source.filter((row) => filters.every((fn) => fn(row)));
    };

    const applyInsert = (
      rows: MockRow[]
    ): { data: MockRow[]; error: { code?: string; message: string } | null } => {
      const source = tableFor(table);
      if (!source) return { data: [], error: { message: `Unknown table ${table}` } };

      if (table === 'financial_transactions' && mockDb.failNextTransactionInsertConflict) {
        mockDb.failNextTransactionInsertConflict = false;
        const conflict = {
          id: nextUuid(),
          created_at: new Date().toISOString(),
          ...rows[0],
        };
        source.push(conflict);
        return {
          data: [],
          error: {
            code: '23505',
            message: 'duplicate key value violates unique constraint "uq_transaction_receipt"',
          },
        };
      }

      const inserted: MockRow[] = [];
      for (const payload of rows) {
        const keys = uniqueKeys[table];
        if (keys) {
          const duplicate = source.some((existing) =>
            keys.every((key) => existing[key] === payload[key])
          );
          if (duplicate) {
            return {
              data: [],
              error: {
                code: '23505',
                message: `duplicate key value violates unique constraint on ${table}`,
              },
            };
          }
        }
        const row: MockRow = {
          id: nextUuid(),
          created_at: new Date().toISOString(),
          ...payload,
        };
        source.push(row);
        inserted.push(row);
      }
      return { data: inserted, error: null };
    };

    const applyUpdate = (): MockRow[] => {
      const rows = executeSelect();
      if (pendingUpdate) {
        rows.forEach((row) => Object.assign(row, pendingUpdate));
      }
      return rows;
    };

    const applyDelete = (): MockRow[] => {
      const source = tableFor(table);
      if (!source) return [];
      const rows = executeSelect();
      rows.forEach((row) => {
        const index = source.indexOf(row);
        if (index >= 0) source.splice(index, 1);
      });
      return rows;
    };

    const runMutation = (): { data: unknown; error: { code?: string; message: string } | null } => {
      if (pendingDelete) return { data: null, error: null };
      if (pendingUpdate) return { data: applyUpdate(), error: null };
      if (pendingInsert) return applyInsert(pendingInsert);
      return { data: executeSelect(), error: null };
    };

    const builder: Record<string, unknown> = {
      select: () => builder,
      eq: (col: string, val: unknown) => {
        filters.push((row) => row[col] === val);
        return builder;
      },
      in: (col: string, vals: unknown[]) => {
        filters.push((row) => vals.includes(row[col]));
        return builder;
      },
      order: () => builder,
      limit: () => builder,
      insert: (payload: MockRow | MockRow[]) => {
        pendingInsert = Array.isArray(payload) ? payload : [payload];
        return builder;
      },
      update: (payload: MockRow) => {
        pendingUpdate = payload;
        return builder;
      },
      delete: () => {
        pendingDelete = true;
        return builder;
      },
      upsert: async (rows: MockRow[], options?: { onConflict?: string }) => {
        const source = tableFor(table);
        if (!source) return { data: null, error: { message: `Unknown table ${table}` } };
        const conflictCols = (options?.onConflict || 'id').split(',').map((col) => col.trim());
        for (const payload of rows) {
          const existing = source.find((row) =>
            conflictCols.every((col) => row[col] === payload[col])
          );
          if (existing) {
            Object.assign(existing, payload);
          } else {
            source.push({ id: nextUuid(), created_at: new Date().toISOString(), ...payload });
          }
        }
        return { data: null, error: null };
      },
      single: async () => {
        if (pendingInsert) {
          const result = applyInsert(pendingInsert);
          if (result.error) return { data: null, error: result.error };
          if (result.data.length !== 1) {
            return {
              data: null,
              error: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' },
            };
          }
          return { data: result.data[0], error: null };
        }
        const result = runMutation();
        if (result.error) return result;
        const rows = Array.isArray(result.data) ? result.data : result.data ? [result.data] : [];
        if (rows.length !== 1) {
          return {
            data: null,
            error: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' },
          };
        }
        return { data: rows[0], error: null };
      },
      maybeSingle: async () => {
        if (pendingInsert) {
          const result = applyInsert(pendingInsert);
          if (result.error) return { data: null, error: result.error };
          if (result.data.length > 1) {
            return {
              data: null,
              error: { code: 'PGRST116', message: 'Results contain multiple rows' },
            };
          }
          return { data: result.data[0] || null, error: null };
        }
        if (pendingDelete) {
          applyDelete();
          return { data: null, error: null };
        }
        const rows = pendingUpdate ? applyUpdate() : executeSelect();
        if (rows.length > 1) {
          return {
            data: null,
            error: {
              code: 'PGRST116',
              message: 'Results contain multiple rows, application/vnd.pgrst.object+json requires 1 row',
            },
          };
        }
        return { data: rows[0] || null, error: null };
      },
      then: (
        resolve: (value: { data: unknown; error: { code?: string; message: string } | null }) => void
      ) => {
        if (pendingDelete) {
          applyDelete();
          resolve({ data: null, error: null });
          return;
        }
        resolve(runMutation());
      },
    };
    return builder;
  };

  return {
    supabase: {
      auth: {
        getUser: async () => {
          mockDb.authGetUserCalls += 1;
          return { data: { user: mockDb.user }, error: null };
        },
        getSession: async () => ({ data: { session: { user: mockDb.user } }, error: null }),
      },
      from: (table: string) => createQuery(table),
    },
  };
});

const resetMockSupabase = () => {
  mockDb.company_members = [];
  mockDb.chit_schemes = [];
  mockDb.chit_memberships = [];
  mockDb.installment_schedules = [];
  mockDb.financial_transactions = [];
  mockDb.transaction_allocations = [];
  mockDb.notifications = [];
  mockDb.audit_logs = [];
  mockDb.authGetUserCalls = 0;
  mockDb.failNextTransactionInsertConflict = false;
  uuidSeq = 1;
};

const baseSchemeData = {
  name: 'Gold Chit',
  scheme_code: 'GC-01',
  start_date: '2026-01-01',
  duration_months: 21,
  installment_frequency: 'monthly' as const,
  monthly_installment_amount: 5000,
  total_pot_amount: 100000,
  total_seats: 20,
  due_day: 5,
  planned_maturity_date: '2026-10-01',
  currency: 'INR',
  status: 'active' as const,
};

const setupMemberSchemeAndPayment = async () => {
  await syncCompanyFromSupabase();
  const member = storageService.addMember({
    full_name: 'Lakshmi Devi',
    phone: '9123456789',
    kyc_status: 'verified',
  });
  await pushMembersToSupabase(mockDb.company.id);

  const scheme = storageService.createChitWithMembers(baseSchemeData, [
    {
      tempId: 'tmp-1',
      memberId: member.id,
      fullName: member.full_name,
      phone: member.phone,
      phoneNormalized: member.phone_normalized,
      seatNumber: 1,
      expectedMonthlyContribution: 5000,
      source: 'existing_directory',
      isExistingMember: true,
    },
  ]);
  await pushSchemesToSupabase(mockDb.company.id);
  await pushMembershipsToSupabase();

  const tx = storageService.recordPayment({
    chit_id: scheme.id,
    member_id: member.id,
    amount: 5000,
    payment_method: 'cash',
    installment_no: 1,
  });
  return { member, scheme, tx };
};

describe('Supabase Sync & ID Mapping', () => {
  beforeEach(async () => {
    resetMockSupabase();
    await storageService.clearLocalData();
    await storageService.initializeLocalDatabase();
  });

  it('syncs company profile from Supabase without creating duplicate audit logs', async () => {
    const auditCountBefore = storageService.getAuditLogs().length;

    await syncCompanyFromSupabase();
    await syncCompanyFromSupabase();

    expect(storageService.getCompanyProfile().id).toBe(mockDb.company.id);
    expect(storageService.getAuditLogs().length).toBe(auditCountBefore);
  });

  it('maps local member IDs to cloud UUIDs and prevents duplicates on retry and pull', async () => {
    await syncCompanyFromSupabase();

    const localMember = storageService.addMember({
      full_name: 'Ravi Kumar',
      phone: '9876543210',
      kyc_status: 'verified',
    });

    expect(localMember.id.startsWith('mem-')).toBe(true);
    expect(storageService.getPendingSyncCount()).toBeGreaterThan(0);

    // Push twice (retry scenario)
    await pushMembersToSupabase(mockDb.company.id);
    await pushMembersToSupabase(mockDb.company.id);

    expect(mockDb.company_members).toHaveLength(1);
    const cloudId = String(mockDb.company_members[0].id);

    // Pull and merge back: should NOT create a duplicate member
    await pullMembersAndMerge(mockDb.company.id);
    const allMembers = storageService.getMembers();
    expect(allMembers.filter((m) => m.phone_normalized === '9876543210')).toHaveLength(1);

    const mapping = storageService.getSyncMapping('company_member', localMember.id);
    expect(mapping?.cloud_id).toBe(cloudId);
    expect(mapping?.sync_status).toBe('synced');
  });

  it('pushes financial transactions idempotently by receipt_no and preserves reversals', async () => {
    await syncCompanyFromSupabase();

    const member = storageService.addMember({
      full_name: 'Lakshmi Devi',
      phone: '9123456789',
      kyc_status: 'verified',
    });
    await pushMembersToSupabase(mockDb.company.id);

    const scheme = storageService.createChitWithMembers(baseSchemeData, [
      {
        tempId: 'tmp-1',
        memberId: member.id,
        fullName: member.full_name,
        phone: member.phone,
        phoneNormalized: member.phone_normalized,
        seatNumber: 1,
        expectedMonthlyContribution: 5000,
        source: 'existing_directory',
        isExistingMember: true,
      },
    ]);
    storageService.markEntitySynced('chit_scheme', scheme.id, nextUuid());

    const tx = storageService.recordPayment({
      chit_id: scheme.id,
      member_id: member.id,
      amount: 5000,
      payment_method: 'cash',
      installment_no: 1,
    });

    // Retry push twice
    await pushTransactionsToSupabase(mockDb.company.id);
    await pushTransactionsToSupabase(mockDb.company.id);

    expect(mockDb.financial_transactions).toHaveLength(1);
    expect(mockDb.transaction_allocations).toHaveLength(1);
    expect(mockDb.financial_transactions[0].is_reversed).toBe(false);

    // Reverse transaction and push again
    storageService.reverseTransaction(tx.id, 'Wrong entry');
    await pushTransactionsToSupabase(mockDb.company.id);

    expect(mockDb.financial_transactions).toHaveLength(1);
    expect(mockDb.financial_transactions[0].is_reversed).toBe(true);
    expect(mockDb.financial_transactions[0].reversal_reason).toBe('Wrong entry');
  });

  it('recovers from a 409 receipt conflict and multiple-allocation 406 cardinality', async () => {
    const { tx, member, scheme } = await setupMemberSchemeAndPayment();
    const cloudSchemeId = storageService.getSyncMapping('chit_scheme', scheme.id)?.cloud_id;
    const cloudMemberId = storageService.getSyncMapping('company_member', member.id)?.cloud_id;

    // Simulate another writer inserting the same receipt between lookup and insert.
    mockDb.failNextTransactionInsertConflict = true;
    await pushTransactionsToSupabase(mockDb.company.id);

    expect(mockDb.financial_transactions).toHaveLength(1);
    const cloudTxId = String(mockDb.financial_transactions[0].id);
    expect(mockDb.financial_transactions[0].chit_id).toBe(cloudSchemeId);
    expect(mockDb.financial_transactions[0].member_id).toBe(cloudMemberId);
    expect(mockDb.transaction_allocations).toHaveLength(1);
    expect(storageService.getSyncMapping('financial_transaction', tx.id)).toMatchObject({
      cloud_id: cloudTxId,
      sync_status: 'synced',
    });

    // Seed duplicate allocation rows for the same cloud transaction. The old
    // `.maybeSingle()` lookup returned HTTP 406 here; list + deterministic update must succeed.
    mockDb.transaction_allocations.push({
      id: nextUuid(),
      transaction_id: cloudTxId,
      installment_no: 1,
      amount_allocated: 5000,
    });
    storageService.reverseTransaction(tx.id, 'Retry duplicate allocation path');
    await pushTransactionsToSupabase(mockDb.company.id);

    expect(storageService.getSyncMapping('financial_transaction', tx.id)?.sync_status).toBe('synced');
    expect(mockDb.financial_transactions).toHaveLength(1);
    expect(mockDb.financial_transactions[0].is_reversed).toBe(true);
  });

  it('does not recreate a deleted chit after pull or a second sync', async () => {
    await syncCompanyFromSupabase();

    const scheme = storageService.addScheme({
      ...baseSchemeData,
      name: 'Test Chit A',
      scheme_code: 'TEST-A',
    });

    await pushSchemesToSupabase(mockDb.company.id);
    expect(mockDb.chit_schemes).toHaveLength(1);

    await deleteChitCompletely(scheme.id);
    expect(mockDb.chit_schemes).toHaveLength(0);
    expect(storageService.getSchemes()).not.toContainEqual(
      expect.objectContaining({ scheme_code: 'TEST-A' })
    );

    await storageService.initializeLocalDatabase();
    await pullSchemesAndMerge(mockDb.company.id);
    await pushSchemesToSupabase(mockDb.company.id);
    await pullSchemesAndMerge(mockDb.company.id);

    expect(mockDb.chit_schemes).toHaveLength(0);
    expect(storageService.getSchemes()).not.toContainEqual(
      expect.objectContaining({ scheme_code: 'TEST-A' })
    );
  });

  it('deletes a chit and all dependent cloud/local rows across refresh and relogin', async () => {
    const { scheme, member, tx } = await setupMemberSchemeAndPayment();
    await pullMembershipsAndMerge(mockDb.company.id);
    await pushTransactionsToSupabase(mockDb.company.id);

    // Also ensure schedule and notification rows exist in cloud before delete.
    expect(mockDb.chit_memberships).toHaveLength(1);
    expect(mockDb.installment_schedules.length).toBeGreaterThan(0);
    expect(mockDb.financial_transactions).toHaveLength(1);
    expect(mockDb.transaction_allocations).toHaveLength(1);
    mockDb.notifications.push({
      id: nextUuid(),
      company_id: mockDb.company.id,
      chit_id: storageService.getSyncMapping('chit_scheme', scheme.id)?.cloud_id,
      title: 'Test',
      message: 'Test notification',
      type: 'info',
      category: 'info',
      is_read: false,
      created_at: new Date().toISOString(),
    });

    await deleteChitCompletely(scheme.id);

    expect(mockDb.chit_schemes).toHaveLength(0);
    expect(mockDb.chit_memberships).toHaveLength(0);
    expect(mockDb.installment_schedules).toHaveLength(0);
    expect(mockDb.financial_transactions).toHaveLength(0);
    expect(mockDb.transaction_allocations).toHaveLength(0);
    expect(mockDb.notifications).toHaveLength(0);
    expect(storageService.getSchemes()).toHaveLength(0);
    expect(storageService.getMemberships()).toHaveLength(0);
    expect(storageService.getTransactions()).toHaveLength(0);
    expect(storageService.getMemberById(member.id)).toBeDefined();

    // Refresh / logout-login equivalent: reload from persisted SQLite snapshot, then sync.
    await storageService.initializeLocalDatabase();
    expect(storageService.getSchemes()).toHaveLength(0);
    expect(storageService.getTransactions()).toHaveLength(0);

    await pullSchemesAndMerge(mockDb.company.id);
    await pullMembershipsAndMerge(mockDb.company.id);
    await pullTransactionsAndMerge(mockDb.company.id);
    expect(storageService.getSchemes()).toHaveLength(0);
    expect(mockDb.chit_schemes).toHaveLength(0);
    expect(tx.id).toBeTruthy();
  });

  it('deletes a legacy UUID chit whose local mapping was lost', async () => {
    await syncCompanyFromSupabase();
    const cloudId = nextUuid();
    mockDb.chit_schemes.push({
      id: cloudId,
      company_id: mockDb.company.id,
      ...baseSchemeData,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    await pullSchemesAndMerge(mockDb.company.id);
    expect(storageService.getSchemes()).toContainEqual(expect.objectContaining({ id: cloudId }));
    storageService.removeSyncMapping('chit_scheme', cloudId);

    await deleteChitCompletely(cloudId);

    expect(mockDb.chit_schemes).toHaveLength(0);
    expect(storageService.getSchemes()).toHaveLength(0);
    await storageService.initializeLocalDatabase();
    expect(storageService.getSchemes()).toHaveLength(0);
  });

  it('deletes a membership in cloud before removing it locally so pull cannot resurrect it', async () => {
    await syncCompanyFromSupabase();
    const member = storageService.addMember({
      full_name: 'Lakshmi Devi',
      phone: '9123456789',
      kyc_status: 'verified',
    });
    await pushMembersToSupabase(mockDb.company.id);
    const scheme = storageService.createChitWithMembers(baseSchemeData, [
      {
        tempId: 'tmp-1',
        memberId: member.id,
        fullName: member.full_name,
        phone: member.phone,
        phoneNormalized: member.phone_normalized,
        seatNumber: 1,
        expectedMonthlyContribution: 5000,
        source: 'existing_directory',
        isExistingMember: true,
      },
    ]);
    await pushSchemesToSupabase(mockDb.company.id);
    await pushMembershipsToSupabase();
    const membership = storageService.getMemberships().find((m) => m.chit_id === scheme.id);
    expect(membership).toBeDefined();
    expect(mockDb.chit_memberships).toHaveLength(1);

    await deleteMembershipCompletely(membership!.id);

    expect(mockDb.chit_memberships).toHaveLength(0);
    expect(storageService.getMemberships()).toHaveLength(0);
    await storageService.initializeLocalDatabase();
    expect(storageService.getMemberships()).toHaveLength(0);

    await pullMembershipsAndMerge(mockDb.company.id);
    expect(storageService.getMemberships()).toHaveLength(0);
    expect(mockDb.chit_memberships).toHaveLength(0);
  });

  it('preserves a genuinely unsynced local chit when Supabase has zero schemes', async () => {
    await syncCompanyFromSupabase();

    const scheme = storageService.addScheme({
      ...baseSchemeData,
      name: 'Pending Local Chit',
      scheme_code: 'PENDING-LOCAL',
    });

    await pullSchemesAndMerge(mockDb.company.id);

    expect(storageService.getSchemes()).toContainEqual(
      expect.objectContaining({ id: scheme.id, scheme_code: 'PENDING-LOCAL' })
    );
    expect(storageService.getSyncMapping('chit_scheme', scheme.id)?.sync_status).toBe('pending');
  });

  it('keeps pending local edits pending (not overwritten or marked synced) during pulls', async () => {
    await syncCompanyFromSupabase();

    // Pending local member while an older cloud member with the same phone exists.
    const localMember = storageService.addMember({
      full_name: 'Local Pending Name',
      phone: '9876500000',
      kyc_status: 'verified',
    });
    const cloudMemberId = nextUuid();
    mockDb.company_members.push({
      id: cloudMemberId,
      company_id: mockDb.company.id,
      full_name: 'Older Cloud Name',
      phone: localMember.phone,
      phone_normalized: localMember.phone_normalized,
      kyc_status: 'verified',
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-02T00:00:00.000Z',
    });
    await pullMembersAndMerge(mockDb.company.id);
    expect(storageService.getMemberById(localMember.id)?.full_name).toBe('Local Pending Name');
    expect(storageService.getSyncMapping('company_member', localMember.id)).toMatchObject({
      cloud_id: cloudMemberId,
      sync_status: 'pending',
    });

    // Pending local scheme while an older cloud scheme with the same code exists.
    const localScheme = storageService.addScheme({
      ...baseSchemeData,
      name: 'Local Pending Scheme',
      scheme_code: 'PENDING-EDIT',
    });
    const cloudSchemeId = nextUuid();
    mockDb.chit_schemes.push({
      id: cloudSchemeId,
      company_id: mockDb.company.id,
      ...baseSchemeData,
      name: 'Older Cloud Scheme',
      scheme_code: 'PENDING-EDIT',
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-02T00:00:00.000Z',
    });
    await pullSchemesAndMerge(mockDb.company.id);
    expect(storageService.getSchemeById(localScheme.id)?.name).toBe('Local Pending Scheme');
    expect(storageService.getSyncMapping('chit_scheme', localScheme.id)).toMatchObject({
      cloud_id: cloudSchemeId,
      sync_status: 'pending',
    });

    // Pending local transaction matched by receipt to an older cloud transaction.
    storageService.assignMemberToScheme(
      localScheme.id,
      localMember.id,
      1,
      5000,
      '2026-01-01',
      1
    );
    const localTx = storageService.recordPayment({
      chit_id: localScheme.id,
      member_id: localMember.id,
      amount: 5000,
      payment_method: 'cash',
      installment_no: 1,
    });
    expect(localTx).toBeTruthy();
    const cloudTxId = nextUuid();
    mockDb.financial_transactions.push({
      id: cloudTxId,
      company_id: mockDb.company.id,
      chit_id: cloudSchemeId,
      member_id: cloudMemberId,
      transaction_type: 'collection',
      payment_method: 'cash',
      amount: 4000,
      receipt_no: localTx.receipt_no,
      installment_no: 1,
      transaction_date: '2026-01-01',
      recorded_by: 'Cloud User',
      is_reversed: false,
      created_at: '2026-01-01T00:00:00.000Z',
    });
    await pullTransactionsAndMerge(mockDb.company.id);
    expect(storageService.getTransactions().find((t) => t.id === localTx.id)?.amount).toBe(5000);
    expect(storageService.getSyncMapping('financial_transaction', localTx.id)).toMatchObject({
      cloud_id: cloudTxId,
      sync_status: 'pending',
    });
  });

  it('removes cloud-deleted synced transactions while keeping pending local-only transactions', async () => {
    const { scheme, member, tx } = await setupMemberSchemeAndPayment();
    await pushTransactionsToSupabase(mockDb.company.id);
    const mapping = storageService.getSyncMapping('financial_transaction', tx.id);
    expect(mapping?.sync_status).toBe('synced');

    // Cloud-delete the synced transaction.
    mockDb.financial_transactions.length = 0;
    await pullTransactionsAndMerge(mockDb.company.id);
    expect(storageService.getTransactions()).toHaveLength(0);
    expect(storageService.getSyncMapping('financial_transaction', tx.id)).toBeUndefined();

    // A pending local-only transaction must survive the same pull.
    const pendingTx = storageService.recordPayment({
      chit_id: scheme.id,
      member_id: member.id,
      amount: 2500,
      payment_method: 'cash',
      installment_no: 2,
    });
    await pullTransactionsAndMerge(mockDb.company.id);
    expect(storageService.getTransactions()).toContainEqual(
      expect.objectContaining({ id: pendingTx.id, amount: 2500 })
    );
    expect(storageService.getSyncMapping('financial_transaction', pendingTx.id)?.sync_status).toBe('pending');
  });

  it('reconciles cloud-deleted members while preserving local-only pending rows', async () => {
    await syncCompanyFromSupabase();

    const syncedMember = storageService.addMember({
      full_name: 'Cloud Synced Member',
      phone: '9000000001',
      kyc_status: 'verified',
    });
    await pushMembersToSupabase(mockDb.company.id);
    const pendingMember = storageService.addMember({
      full_name: 'Pending Local Member',
      phone: '9000000002',
      kyc_status: 'verified',
    });

    mockDb.company_members = mockDb.company_members.filter(
      (row) => row.id !== storageService.getSyncMapping('company_member', syncedMember.id)?.cloud_id
    );
    await pullMembersAndMerge(mockDb.company.id);

    expect(storageService.getMemberById(syncedMember.id)).toBeUndefined();
    expect(storageService.getMemberById(pendingMember.id)).toBeDefined();
    expect(storageService.getSyncMapping('company_member', pendingMember.id)?.sync_status).toBe('pending');
  });

  it('removes a synced membership that was deleted in the cloud during pull', async () => {
    await syncCompanyFromSupabase();
    const member = storageService.addMember({
      full_name: 'Lakshmi Devi',
      phone: '9123456789',
      kyc_status: 'verified',
    });
    await pushMembersToSupabase(mockDb.company.id);
    storageService.createChitWithMembers(baseSchemeData, [
      {
        tempId: 'tmp-1',
        memberId: member.id,
        fullName: member.full_name,
        phone: member.phone,
        phoneNormalized: member.phone_normalized,
        seatNumber: 1,
        expectedMonthlyContribution: 5000,
        source: 'existing_directory',
        isExistingMember: true,
      },
    ]);
    await pushSchemesToSupabase(mockDb.company.id);
    await pushMembershipsToSupabase();
    expect(mockDb.chit_memberships).toHaveLength(1);

    mockDb.chit_memberships.length = 0;
    await pullMembershipsAndMerge(mockDb.company.id);

    expect(storageService.getMemberships()).toHaveLength(0);
  });

  it('does not resurrect a previously synced chit after local edit and cloud deletion', async () => {
    await syncCompanyFromSupabase();
    const scheme = storageService.addScheme({
      ...baseSchemeData,
      name: 'Cloud Deleted Scheme',
      scheme_code: 'DELETED-01',
    });
    await pushSchemesToSupabase(mockDb.company.id);
    const cloudId = String(mockDb.chit_schemes[0].id);

    mockDb.chit_schemes.length = 0;
    storageService.updateScheme(scheme.id, { name: 'Locally Edited After Cloud Delete' });
    await pushSchemesToSupabase(mockDb.company.id);

    expect(mockDb.chit_schemes).toHaveLength(0);
    expect(storageService.getSyncMapping('chit_scheme', scheme.id)).toMatchObject({
      cloud_id: cloudId,
      sync_status: 'failed',
    });

    await pullSchemesAndMerge(mockDb.company.id);
    expect(storageService.getSchemeById(scheme.id)).toBeUndefined();
    expect(storageService.getSyncMapping('chit_scheme', scheme.id)).toBeUndefined();
  });

  it('coalesces duplicate concurrent sync requests and skips no-op pushes', async () => {
    const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    Object.defineProperty(globalThis, 'navigator', {
      value: { onLine: true },
      configurable: true,
    });
    try {
      mockDb.authGetUserCalls = 0;
      await Promise.all([syncManager.sync(), syncManager.sync()]);
      // One sync calls getAuthenticatedCompanyId twice in pull and once in push.
      expect(mockDb.authGetUserCalls).toBe(3);

      mockDb.authGetUserCalls = 0;
      await syncManager.push();
      expect(mockDb.authGetUserCalls).toBe(0);
    } finally {
      if (originalNavigator) {
        Object.defineProperty(globalThis, 'navigator', originalNavigator);
      }
    }
  });

  it('reports sync status cleanly via syncManager', () => {
    const status = syncManager.getSyncStatus();
    expect(status).toHaveProperty('state');
    expect(status).toHaveProperty('pendingCount');
    expect(status).toHaveProperty('isOnline');
  });
});
