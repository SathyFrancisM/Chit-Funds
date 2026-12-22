import { beforeEach, describe, expect, it, vi } from 'vitest';
import { storageService } from './storage';
import {
  deleteChitCompletely,
  deleteMembershipCompletely,
  pullAllFromSupabase,
  pullMembersAndMerge,
  pullMembershipsAndMerge,
  pullSchemesAndMerge,
  pullTransactionsAndMerge,
  pushAllPendingToSupabase,
  pushMembersToSupabase,
  pushMembershipsToSupabase,
  pushSchemesToSupabase,
  pushTransactionsToSupabase,
  syncCompanyFromSupabase,
  syncNotifications,
} from './supabaseSync';
import { syncManager } from './syncManager';
import { calculateChitMetrics, getChitOutgoingRecords } from '../utils/financial';

type MockRow = Record<string, unknown>;

const SHAKTHI_ID = '11111111-1111-4111-8111-111111111111';
const SURESH_ID = '22222222-2222-4222-8222-222222222222';

// In-memory mock store for Supabase tables
const mockDb = {
  user: { id: SHAKTHI_ID },
  authGetUserCalls: 0,
  failNextTransactionInsertConflict: false,
  failChitSchemeInsertMessage: null as string | null,
  simulateLegacyChitSchema: false,
  simulateLegacyNotificationSchema: false,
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
    {
      id: SURESH_ID,
      company_id: '83177ffa-3a10-4337-9e52-420e0b3dac39',
      email: 'suresh@example.com',
      full_name: 'Suresh',
      role: 'staff',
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
    let selectedColumns = '*';

    const executeSelect = (): MockRow[] => {
      const source = tableFor(table) || [];
      return source.filter((row) => filters.every((fn) => fn(row)));
    };

    const applyInsert = (
      rows: MockRow[]
    ): { data: MockRow[]; error: { code?: string; message: string } | null } => {
      const source = tableFor(table);
      if (!source) return { data: [], error: { message: `Unknown table ${table}` } };

      // Deployed production schema before applying 20261221000001_chit_owner_isolation.sql.
      if (
        table === 'chit_schemes' &&
        mockDb.simulateLegacyChitSchema &&
        rows.some((row) => Object.prototype.hasOwnProperty.call(row, 'owner_user_id'))
      ) {
        return {
          data: [],
          error: {
            code: '42703',
            message: "Could not find the 'owner_user_id' column of 'chit_schemes' in the schema cache",
          },
        };
      }
      if (
        table === 'notifications' &&
        mockDb.simulateLegacyNotificationSchema &&
        rows.some((row) => Object.prototype.hasOwnProperty.call(row, 'user_id'))
      ) {
        return {
          data: [],
          error: {
            code: '42703',
            message: "Could not find the 'user_id' column of 'notifications' in the schema cache",
          },
        };
      }

      if (table === 'chit_schemes' && mockDb.failChitSchemeInsertMessage) {
        return {
          data: [],
          error: { message: mockDb.failChitSchemeInsertMessage },
        };
      }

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
        // Emulate PostgreSQL DEFAULT auth.uid() from the ownership migration.
        // These properties are absent on the currently deployed legacy schema.
        if (
          table === 'chit_schemes' &&
          !mockDb.simulateLegacyChitSchema &&
          !Object.prototype.hasOwnProperty.call(row, 'owner_user_id')
        ) {
          row.owner_user_id = mockDb.user.id;
        }
        if (
          table === 'notifications' &&
          !mockDb.simulateLegacyNotificationSchema &&
          !Object.prototype.hasOwnProperty.call(row, 'user_id')
        ) {
          row.user_id = mockDb.user.id;
        }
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
      select: (columns?: string) => {
        selectedColumns = columns || '*';
        return builder;
      },
      eq: (col: string, val: unknown) => {
        if (col === 'chit_schemes.company_id') {
          filters.push((row) => {
            const scheme = mockDb.chit_schemes.find((candidate) => candidate.id === row.chit_id);
            return scheme?.company_id === val;
          });
          return builder;
        }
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
        if (
          table === 'chit_schemes' &&
          mockDb.simulateLegacyChitSchema &&
          selectedColumns !== '*' &&
          selectedColumns.split(',').map((column) => column.trim()).includes('owner_user_id')
        ) {
          return {
            data: null,
            error: {
              code: '42703',
              message: 'column chit_schemes.owner_user_id does not exist',
            },
          };
        }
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
  mockDb.user = { id: SHAKTHI_ID };
  mockDb.authGetUserCalls = 0;
  mockDb.failNextTransactionInsertConflict = false;
  mockDb.failChitSchemeInsertMessage = null;
  mockDb.simulateLegacyChitSchema = false;
  mockDb.simulateLegacyNotificationSchema = false;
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

  it('syncs monthly shuffle outgoing entries per chit and restores them after refresh or relogin', async () => {
    await syncCompanyFromSupabase();
    const companyId = mockDb.company.id;

    const lakshmi = storageService.addMember({
      full_name: 'Lakshmi Devi',
      phone: '9123456789',
      kyc_status: 'verified',
    });
    const ravi = storageService.addMember({
      full_name: 'Ravi Kumar',
      phone: '9876543210',
      kyc_status: 'verified',
    });
    await pushMembersToSupabase(companyId);

    const makePendingMember = (
      member: typeof lakshmi,
      seatNumber: number
    ) => ({
      tempId: `tmp-${member.id}`,
      memberId: member.id,
      fullName: member.full_name,
      phone: member.phone,
      phoneNormalized: member.phone_normalized,
      seatNumber,
      expectedMonthlyContribution: 5000,
      source: 'existing_directory' as const,
      isExistingMember: true,
    });

    const chitA = storageService.createChitWithMembers(
      { ...baseSchemeData, name: 'Gold Chit A', scheme_code: 'OUT-A' },
      [makePendingMember(lakshmi, 1), makePendingMember(ravi, 2)]
    );
    const chitB = storageService.createChitWithMembers(
      { ...baseSchemeData, name: 'Silver Chit B', scheme_code: 'OUT-B' },
      [makePendingMember(ravi, 1)]
    );
    await pushSchemesToSupabase(companyId);
    await pushMembershipsToSupabase();

    const membershipA1 = storageService
      .getMemberships(chitA.id)
      .find((membership) => membership.member_id === lakshmi.id)!;
    const membershipA2 = storageService
      .getMemberships(chitA.id)
      .find((membership) => membership.member_id === ravi.id)!;
    const membershipB1 = storageService.getMemberships(chitB.id)[0];

    // Existing collections remain incoming and fund each chit's isolated cash pool.
    storageService.recordPayment({
      chit_id: chitA.id,
      member_id: lakshmi.id,
      amount: 200000,
      payment_method: 'cash',
      installment_no: 1,
      transaction_date: '2026-01-05',
    });
    storageService.recordPayment({
      chit_id: chitB.id,
      member_id: ravi.id,
      amount: 30000,
      payment_method: 'cash',
      installment_no: 1,
      transaction_date: '2026-01-05',
    });

    // Month 1 and Month 2 shuffles for Chit A, plus a separate Chit B shuffle.
    storageService.markContactShuffled({
      chit_id: chitA.id,
      membership_id: membershipA1.id,
      member_id: lakshmi.id,
      member_name: lakshmi.full_name,
      member_phone: lakshmi.phone,
      seat_number: membershipA1.seat_number,
      month_number: 1,
      shuffled_date: '2026-02-01',
      prize_amount: 80000,
      notes: 'Month 1 winner',
      whatsapp_status: 'pending',
    });
    storageService.recordChitShuffle({
      chit_id: chitA.id,
      member_id: lakshmi.id,
      installment_no: 1,
      amount: 80000,
      transaction_date: '2026-02-01',
      notes: 'Month 1 winner',
      reference_id: `CHIT-SHUFFLE-${chitA.id}-${Date.now()}-aaa111-1-${membershipA1.id}`,
    });
    storageService.recordChitShuffle({
      chit_id: chitA.id,
      member_id: ravi.id,
      installment_no: 2,
      amount: 82000,
      transaction_date: '2026-03-01',
      notes: 'Month 2 winner',
      reference_id: `CHIT-SHUFFLE-${chitA.id}-${Date.now()}-bbb222-2-${membershipA2.id}`,
    });
    storageService.recordChitShuffle({
      chit_id: chitB.id,
      member_id: ravi.id,
      installment_no: 1,
      amount: 10000,
      transaction_date: '2026-02-01',
      notes: 'Chit B winner',
      reference_id: `CHIT-SHUFFLE-${chitB.id}-${Date.now()}-ccc333-1-${membershipB1.id}`,
    });

    await pushTransactionsToSupabase(companyId);

    const cloudPayouts = mockDb.financial_transactions.filter(
      (row) => row.transaction_type === 'payout'
    );
    expect(cloudPayouts).toHaveLength(3);
    expect(cloudPayouts.map((row) => Number(row.amount)).sort((a, b) => a - b)).toEqual([
      10000, 80000, 82000,
    ]);
    for (const payout of cloudPayouts) {
      expect(payout.member_id).toBeTruthy();
      expect(payout.installment_no).toBeGreaterThan(0);
      expect(String(payout.reference_id)).toContain('CHIT-SHUFFLE-');
    }

    const metricsBeforeReloadA = calculateChitMetrics(
      chitA,
      storageService.getMemberships(chitA.id),
      storageService.getTransactions()
    );
    expect(metricsBeforeReloadA.total_collected_gross).toBe(200000);
    expect(metricsBeforeReloadA.payouts_disbursed).toBe(162000);
    expect(metricsBeforeReloadA.net_scheme_cash_in_hand).toBe(38000);

    // Refresh: persisted cache reloads with user-scoped chit data intact.
    await storageService.flush();
    await storageService.initializeLocalDatabase();
    expect(
      getChitOutgoingRecords(chitA.id, storageService.getTransactions(), {
        shuffleWinners: storageService.getShuffleWinners(),
        memberships: storageService.getMemberships(),
        members: storageService.getMembers(),
      }).reduce((sum, record) => sum + record.transaction.amount, 0)
    ).toBe(162000);

    // Logout must not delete local records or sync mappings.
    await storageService.clearUserSessionCache();
    await storageService.initializeLocalDatabase();
    expect(storageService.getTransactions().length).toBeGreaterThan(0);
    expect(storageService.getShuffleWinners().length).toBeGreaterThan(0);
    expect(storageService.getSyncMapping('chit_scheme', chitA.id)?.sync_status).toBe('synced');

    // A fresh device cache (or restored backup) pulls everything back from Supabase.
    await storageService.clearLocalData();
    await storageService.initializeLocalDatabase();
    expect(storageService.getTransactions()).toHaveLength(0);
    expect(storageService.getShuffleWinners()).toHaveLength(0);

    await syncCompanyFromSupabase();
    await pullMembersAndMerge(companyId);
    await pullSchemesAndMerge(companyId);
    await pullMembershipsAndMerge(companyId);
    await pullTransactionsAndMerge(companyId);

    const restoredChitA = storageService.getSchemes().find((scheme) => scheme.scheme_code === 'OUT-A')!;
    const restoredChitB = storageService.getSchemes().find((scheme) => scheme.scheme_code === 'OUT-B')!;
    const allRestoredTransactions = storageService.getTransactions();
    const restoredTransactionsA = allRestoredTransactions.filter(
      (transaction) => transaction.chit_id === restoredChitA.id
    );
    const restoredTransactionsB = allRestoredTransactions.filter(
      (transaction) => transaction.chit_id === restoredChitB.id
    );

    const outgoingA = getChitOutgoingRecords(restoredChitA.id, restoredTransactionsA, {
      memberships: storageService.getMemberships(),
      members: storageService.getMembers(),
    });
    const outgoingB = getChitOutgoingRecords(restoredChitB.id, restoredTransactionsB, {
      memberships: storageService.getMemberships(),
      members: storageService.getMembers(),
    });

    expect(outgoingA.map((record) => record.installment_no)).toEqual([2, 1]);
    expect(outgoingA.map((record) => record.transaction.amount)).toEqual([82000, 80000]);
    expect(outgoingA.map((record) => record.member_name)).toEqual(['Ravi Kumar', 'Lakshmi Devi']);
    expect(outgoingA.reduce((sum, record) => sum + record.transaction.amount, 0)).toBe(162000);
    expect(outgoingB.map((record) => record.installment_no)).toEqual([1]);
    expect(outgoingB.map((record) => record.transaction.amount)).toEqual([10000]);
    expect(outgoingB.map((record) => record.member_name)).toEqual(['Ravi Kumar']);
    expect(outgoingB.reduce((sum, record) => sum + record.transaction.amount, 0)).toBe(10000);
    expect(restoredTransactionsA.filter((tx) => tx.transaction_type === 'collection')).toHaveLength(1);
    expect(restoredTransactionsB.filter((tx) => tx.transaction_type === 'collection')).toHaveLength(1);

    const metricsAfterReloadA = calculateChitMetrics(
      restoredChitA,
      storageService.getMemberships(restoredChitA.id),
      restoredTransactionsA
    );
    const metricsAfterReloadB = calculateChitMetrics(
      restoredChitB,
      storageService.getMemberships(restoredChitB.id),
      restoredTransactionsB
    );
    expect(metricsAfterReloadA.total_collected_gross).toBe(200000);
    expect(metricsAfterReloadA.net_scheme_cash_in_hand).toBe(38000);
    expect(metricsAfterReloadB.total_collected_gross).toBe(30000);
    expect(metricsAfterReloadB.payouts_disbursed).toBe(10000);
    expect(metricsAfterReloadB.net_scheme_cash_in_hand).toBe(20000);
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

  it('deletes a cloud chit when deployed chit_schemes lacks the optional owner_user_id column', async () => {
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
    expect(storageService.getSchemeById(cloudId)).toBeDefined();

    mockDb.simulateLegacyChitSchema = true;
    await deleteChitCompletely(cloudId);

    expect(mockDb.chit_schemes).toHaveLength(0);
    expect(storageService.getSchemes()).toHaveLength(0);
    await storageService.initializeLocalDatabase();
    expect(storageService.getSchemes()).toHaveLength(0);
  });

  it('syncs SYNC_TEST_LAPTOP_001 and SYNC_TEST_MOBILE_001 between two fresh devices on the deployed schema', async () => {
    await syncCompanyFromSupabase();
    const profile = storageService.getAllUsers().find((user) => user.id === SHAKTHI_ID)!;
    await storageService.prepareUserSession(profile);

    const member = storageService.addMember({
      full_name: 'Laptop Test Member',
      phone: '9000012345',
      kyc_status: 'verified',
    });
    const laptopScheme = storageService.createChitWithMembers(
      {
        ...baseSchemeData,
        name: 'Laptop Test Scheme',
        scheme_code: 'SYNC_TEST_LAPTOP_001',
      },
      [
        {
          tempId: 'tmp-laptop',
          memberId: member.id,
          fullName: member.full_name,
          phone: member.phone,
          phoneNormalized: member.phone_normalized,
          seatNumber: 1,
          expectedMonthlyContribution: 5000,
          source: 'existing_directory',
          isExistingMember: true,
        },
      ]
    );
    const laptopMembership = storageService.getMemberships(laptopScheme.id)[0];
    const laptopTx = storageService.recordPayment({
      chit_id: laptopScheme.id,
      member_id: member.id,
      amount: 5000,
      payment_method: 'cash',
      installment_no: 1,
    });
    storageService.addNotification({
      title: 'Laptop Test Note',
      message: 'Must sync with the laptop chit',
      type: 'info',
      link: `/chits/${laptopScheme.id}`,
    });

    // Simulate the currently deployed production schema: no owner_user_id on
    // chit_schemes and no user_id on notifications.
    mockDb.simulateLegacyChitSchema = true;
    mockDb.simulateLegacyNotificationSchema = true;

    await pushAllPendingToSupabase();

    expect(mockDb.chit_schemes).toHaveLength(1);
    const cloudLaptopScheme = mockDb.chit_schemes[0];
    expect(cloudLaptopScheme).toMatchObject({
      company_id: mockDb.company.id,
      scheme_code: 'SYNC_TEST_LAPTOP_001',
      name: 'Laptop Test Scheme',
    });
    expect(cloudLaptopScheme.id).toBeTruthy();
    expect(cloudLaptopScheme.created_at).toBeTruthy();
    expect(Object.prototype.hasOwnProperty.call(cloudLaptopScheme, 'owner_user_id')).toBe(false);
    expect(mockDb.chit_memberships).toHaveLength(1);
    expect(mockDb.financial_transactions).toHaveLength(1);
    expect(mockDb.notifications).toHaveLength(1);
    expect(Object.prototype.hasOwnProperty.call(mockDb.notifications[0], 'user_id')).toBe(false);

    const laptopSchemeCloudId = String(cloudLaptopScheme.id);
    expect(storageService.getSyncMapping('chit_scheme', laptopScheme.id)).toMatchObject({
      cloud_id: laptopSchemeCloudId,
      sync_status: 'synced',
    });
    expect(storageService.getSyncMapping('chit_membership', laptopMembership.id)?.sync_status).toBe(
      'synced'
    );
    expect(storageService.getSyncMapping('financial_transaction', laptopTx.id)?.sync_status).toBe(
      'synced'
    );

    // Laptop logout/login: local rows and mappings must survive.
    await storageService.clearUserSessionCache();
    await storageService.initializeLocalDatabase();
    expect(storageService.getSchemes()).toContainEqual(
      expect.objectContaining({ id: laptopScheme.id, scheme_code: 'SYNC_TEST_LAPTOP_001' })
    );
    expect(storageService.getTransactions()).toContainEqual(
      expect.objectContaining({ id: laptopTx.id })
    );
    expect(storageService.getSyncMapping('chit_scheme', laptopScheme.id)?.cloud_id).toBe(
      laptopSchemeCloudId
    );

    // Fresh mobile device with the same account: empty SQLite, then login/pull.
    await storageService.clearLocalData();
    await storageService.initializeLocalDatabase();
    await storageService.prepareUserSession(profile);
    await pullAllFromSupabase();

    expect(storageService.getCompanyProfile().id).toBe(mockDb.company.id);
    expect(storageService.getCurrentUser().id).toBe(SHAKTHI_ID);
    expect(storageService.getCurrentUser().company_id).toBe(mockDb.company.id);
    expect(
      storageService.getSchemes().filter((scheme) => scheme.scheme_code === 'SYNC_TEST_LAPTOP_001')
    ).toHaveLength(1);
    expect(storageService.getSchemes()[0].id).toBe(laptopSchemeCloudId);
    expect(storageService.getSyncMapping('chit_scheme', laptopSchemeCloudId)).toMatchObject({
      cloud_id: laptopSchemeCloudId,
      sync_status: 'synced',
    });
    expect(storageService.getTransactions()).toHaveLength(1);
    expect(storageService.getTransactions()[0].chit_id).toBe(laptopSchemeCloudId);

    // Mobile creates a second chit and pushes it.
    const mobileMember = storageService.getMembers()[0];
    const mobileScheme = storageService.createChitWithMembers(
      {
        ...baseSchemeData,
        name: 'Mobile Test Scheme',
        scheme_code: 'SYNC_TEST_MOBILE_001',
      },
      [
        {
          tempId: 'tmp-mobile',
          memberId: mobileMember.id,
          fullName: mobileMember.full_name,
          phone: mobileMember.phone,
          phoneNormalized: mobileMember.phone_normalized,
          seatNumber: 1,
          expectedMonthlyContribution: 5000,
          source: 'existing_directory',
          isExistingMember: true,
        },
      ]
    );
    await pushAllPendingToSupabase();

    expect(mockDb.chit_schemes).toHaveLength(2);
    const cloudMobileScheme = mockDb.chit_schemes.find(
      (row) => row.scheme_code === 'SYNC_TEST_MOBILE_001'
    )!;
    expect(Object.prototype.hasOwnProperty.call(cloudMobileScheme, 'owner_user_id')).toBe(false);

    // Mobile logout/login must keep both chits.
    await storageService.clearUserSessionCache();
    await storageService.initializeLocalDatabase();
    expect(storageService.getSchemes().map((scheme) => scheme.scheme_code).sort()).toEqual([
      'SYNC_TEST_LAPTOP_001',
      'SYNC_TEST_MOBILE_001',
    ]);

    // Laptop refresh/pull receives the mobile-created chit without duplicates.
    await storageService.clearLocalData();
    await storageService.initializeLocalDatabase();
    await storageService.prepareUserSession(profile);
    await pullAllFromSupabase();

    expect(storageService.getSchemes().map((scheme) => scheme.scheme_code).sort()).toEqual([
      'SYNC_TEST_LAPTOP_001',
      'SYNC_TEST_MOBILE_001',
    ]);
    const cloudMobileSchemeId = String(cloudMobileScheme.id);
    expect(storageService.getSyncMapping('chit_scheme', cloudMobileSchemeId)).toMatchObject({
      cloud_id: cloudMobileSchemeId,
      sync_status: 'synced',
    });
    expect(
      storageService.getSchemes().find((scheme) => scheme.id === cloudMobileSchemeId)?.id
    ).toBe(cloudMobileSchemeId);
    expect(mobileScheme.id).not.toBe(cloudMobileScheme.id);
    expect(mockDb.chit_schemes).toHaveLength(2);
  });

  it('reports syncManager error state when a push fails instead of claiming success', async () => {
    const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    Object.defineProperty(globalThis, 'navigator', {
      value: { onLine: true },
      configurable: true,
    });
    vi.useFakeTimers();
    try {
      await syncCompanyFromSupabase();
      const profile = storageService.getAllUsers().find((user) => user.id === SHAKTHI_ID)!;
      await storageService.prepareUserSession(profile);
      const scheme = storageService.addScheme({
        ...baseSchemeData,
        name: 'Blocked Scheme',
        scheme_code: 'BLOCKED-01',
      });
      mockDb.failChitSchemeInsertMessage = 'Simulated Supabase insert failure';

      const snapshot = await syncManager.sync();

      expect(snapshot.state).toBe('error');
      expect(snapshot.lastError).toContain('Simulated Supabase insert failure');
      expect(snapshot.pendingCount).toBeGreaterThan(0);
      expect(storageService.getSyncMapping('chit_scheme', scheme.id)).toMatchObject({
        cloud_id: null,
        sync_status: 'failed',
      });
    } finally {
      vi.clearAllTimers();
      vi.useRealTimers();
      if (originalNavigator) {
        Object.defineProperty(globalThis, 'navigator', originalNavigator);
      }
    }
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

  it('isolates chit schemes and dependent records per authenticated user in both directions', async () => {
    await syncCompanyFromSupabase();
    const companyId = mockDb.company.id;

    const switchUser = async (userId: string) => {
      mockDb.user = { id: userId };
      const profile = storageService.getAllUsers().find((user) => user.id === userId);
      expect(profile).toBeDefined();
      await storageService.prepareUserSession(profile!);
      return profile!;
    };

    const shakthi = await switchUser(SHAKTHI_ID);
    expect(shakthi.id).toBe(SHAKTHI_ID);

    const member = storageService.addMember({
      full_name: 'Shared Directory Member',
      phone: '9123456789',
      kyc_status: 'verified',
    });
    await pushMembersToSupabase(companyId);

    const shakthiScheme = storageService.createChitWithMembers(
      { ...baseSchemeData, name: 'Shakthi Gold', scheme_code: 'SHAKTHI-01' },
      [
        {
          tempId: 'tmp-shakthi',
          memberId: member.id,
          fullName: member.full_name,
          phone: member.phone,
          phoneNormalized: member.phone_normalized,
          seatNumber: 1,
          expectedMonthlyContribution: 5000,
          source: 'existing_directory',
          isExistingMember: true,
        },
      ]
    );
    expect(shakthiScheme.owner_user_id).toBe(SHAKTHI_ID);
    await pushSchemesToSupabase(companyId, SHAKTHI_ID);
    await pushMembershipsToSupabase();
    const shakthiTx = storageService.recordPayment({
      chit_id: shakthiScheme.id,
      member_id: member.id,
      amount: 5000,
      payment_method: 'cash',
      installment_no: 1,
    });
    await pushTransactionsToSupabase(companyId);

    const shakthiCloudScheme = mockDb.chit_schemes.find((row) => row.scheme_code === 'SHAKTHI-01');
    expect(shakthiCloudScheme?.owner_user_id).toBe(SHAKTHI_ID);
    expect(mockDb.chit_memberships).toHaveLength(1);
    expect(mockDb.financial_transactions).toHaveLength(1);
    expect(mockDb.financial_transactions[0].member_id).toBe(
      storageService.getSyncMapping('company_member', member.id)?.cloud_id
    );

    const suresh = await switchUser(SURESH_ID);
    expect(suresh.id).toBe(SURESH_ID);
    // Device cache is cleared for user-owned entities but company-wide config/directory stays.
    expect(storageService.getSchemes()).toHaveLength(0);
    expect(storageService.getMemberships()).toHaveLength(0);
    expect(storageService.getTransactions()).toHaveLength(0);
    expect(storageService.getCompanyProfile().id).toBe(companyId);
    expect(storageService.getMemberById(member.id)).toBeDefined();
    expect(storageService.getSyncMapping('company_member', member.id)?.sync_status).toBe('synced');

    const sureshScheme = storageService.createChitWithMembers(
      { ...baseSchemeData, name: 'Suresh Silver', scheme_code: 'SURESH-01' },
      [
        {
          tempId: 'tmp-suresh',
          memberId: member.id,
          fullName: member.full_name,
          phone: member.phone,
          phoneNormalized: member.phone_normalized,
          seatNumber: 1,
          expectedMonthlyContribution: 5000,
          source: 'existing_directory',
          isExistingMember: true,
        },
      ]
    );
    expect(sureshScheme.owner_user_id).toBe(SURESH_ID);
    await pushSchemesToSupabase(companyId, SURESH_ID);
    await pushMembershipsToSupabase();
    storageService.recordPayment({
      chit_id: sureshScheme.id,
      member_id: member.id,
      amount: 5000,
      payment_method: 'cash',
      installment_no: 1,
    });
    await pushTransactionsToSupabase(companyId);

    expect(mockDb.chit_schemes.find((row) => row.scheme_code === 'SURESH-01')?.owner_user_id).toBe(
      SURESH_ID
    );
    expect(mockDb.chit_schemes.find((row) => row.scheme_code === 'SHAKTHI-01')?.owner_user_id).toBe(
      SHAKTHI_ID
    );
    expect(mockDb.chit_schemes).toHaveLength(2);
    expect(mockDb.financial_transactions).toHaveLength(2);

    // Suresh's pull sees only Suresh's scheme and dependent rows.
    await pullSchemesAndMerge(companyId, SURESH_ID);
    await pullMembershipsAndMerge(companyId);
    await pullTransactionsAndMerge(companyId);
    expect(storageService.getSchemes().map((scheme) => scheme.scheme_code)).toEqual(['SURESH-01']);
    expect(storageService.getMemberships()).toHaveLength(1);
    expect(storageService.getMemberships()[0].chit_id).toBe(sureshScheme.id);
    expect(storageService.getTransactions()).toHaveLength(1);
    expect(storageService.getTransactions()[0].chit_id).toBe(sureshScheme.id);

    // Suresh cannot delete Shakthi's cloud chit even when given its cloud UUID.
    await deleteChitCompletely(String(shakthiCloudScheme!.id));
    expect(mockDb.chit_schemes).toHaveLength(2);
    expect(mockDb.financial_transactions).toHaveLength(2);
    expect(mockDb.chit_schemes.some((row) => row.id === shakthiCloudScheme!.id)).toBe(true);

    // Notifications are owner-scoped: Suresh never receives Shakthi's, cross-chit,
    // or legacy global notifications.
    storageService.addNotification({
      title: 'Suresh private note',
      message: 'Own note for Suresh',
      type: 'info',
      link: `/chits/${sureshScheme.id}`,
    });
    await syncNotifications(companyId, { push: true, pull: false }, SURESH_ID);
    const pushedSureshNotification = mockDb.notifications.find(
      (row) => row.title === 'Suresh private note'
    );
    expect(pushedSureshNotification?.user_id).toBe(SURESH_ID);
    expect(pushedSureshNotification?.chit_id).toBe(
      storageService.getSyncMapping('chit_scheme', sureshScheme.id)?.cloud_id
    );
    mockDb.notifications.push(
      {
        id: nextUuid(),
        company_id: companyId,
        user_id: SHAKTHI_ID,
        chit_id: shakthiCloudScheme!.id,
        title: 'Shakthi private note',
        message: 'Own note for Shakthi',
        type: 'info',
        category: 'info',
        is_read: false,
        created_at: new Date().toISOString(),
      },
      {
        id: nextUuid(),
        company_id: companyId,
        user_id: SURESH_ID,
        chit_id: shakthiCloudScheme!.id,
        title: 'Injected cross-chit note',
        message: 'Must be hidden from Suresh',
        type: 'info',
        category: 'info',
        is_read: false,
        created_at: new Date().toISOString(),
      },
      {
        id: nextUuid(),
        company_id: companyId,
        user_id: null,
        chit_id: null,
        title: 'Legacy global note',
        message: 'Must be hidden from everyone',
        type: 'info',
        category: 'info',
        is_read: false,
        created_at: new Date().toISOString(),
      }
    );
    await syncNotifications(companyId, { push: false, pull: true }, SURESH_ID);
    expect(storageService.getNotifications().map((notification) => notification.title)).toEqual([
      'Suresh private note',
    ]);

    // Switching back to Shakthi clears Suresh's cache and restores only Shakthi's data.
    await switchUser(SHAKTHI_ID);
    expect(storageService.getSchemes()).toHaveLength(0);
    expect(storageService.getTransactions()).toHaveLength(0);
    expect(storageService.getNotifications()).toHaveLength(0);
    await pullSchemesAndMerge(companyId, SHAKTHI_ID);
    await pullMembershipsAndMerge(companyId);
    await pullTransactionsAndMerge(companyId);
    await syncNotifications(companyId, { push: false, pull: true }, SHAKTHI_ID);
    expect(storageService.getNotifications().map((notification) => notification.title)).toEqual([
      'Shakthi private note',
    ]);
    expect(storageService.getSchemes().map((scheme) => scheme.scheme_code)).toEqual(['SHAKTHI-01']);
    expect(storageService.getMemberships()).toHaveLength(1);
    expect(storageService.getTransactions()).toHaveLength(1);
    expect(storageService.getTransactions()[0].chit_id).toBe(shakthiCloudScheme!.id);
    expect(storageService.getTransactions()[0].receipt_no).toBe(shakthiTx.receipt_no);
    expect(
      storageService.getTransactions().some((transaction) => transaction.chit_id === sureshScheme.id)
    ).toBe(false);
  });

  it('keeps legacy unowned chits shared while never showing them as owned by a user', async () => {
    await syncCompanyFromSupabase();
    const legacyId = nextUuid();
    mockDb.chit_schemes.push({
      id: legacyId,
      company_id: mockDb.company.id,
      owner_user_id: null,
      ...baseSchemeData,
      name: 'Legacy Shared Chit',
      scheme_code: 'LEGACY-01',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    await pullSchemesAndMerge(mockDb.company.id, SHAKTHI_ID);
    expect(storageService.getSchemes()).toContainEqual(
      expect.objectContaining({ id: legacyId, owner_user_id: undefined })
    );

    await pullSchemesAndMerge(mockDb.company.id, SURESH_ID);
    expect(storageService.getSchemes()).toContainEqual(
      expect.objectContaining({ id: legacyId, owner_user_id: undefined })
    );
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
