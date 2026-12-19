import { beforeEach, describe, expect, it, vi } from 'vitest';
import { storageService } from './storage';
import {
  deleteChitCompletely,
  pullSchemesAndMerge,
  pullMembersAndMerge,
  pushMembersToSupabase,
  pushSchemesToSupabase,
  pushTransactionsToSupabase,
  syncCompanyFromSupabase,
} from './supabaseSync';
import { syncManager } from './syncManager';

// In-memory mock store for Supabase tables
const mockDb = {
  user: { id: '11111111-1111-4111-8111-111111111111' },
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
  company_members: [] as Record<string, unknown>[],
  chit_schemes: [] as Record<string, unknown>[],
  financial_transactions: [] as Record<string, unknown>[],
  transaction_allocations: [] as Record<string, unknown>[],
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
  const createQuery = (table: string) => {
    const filters: Array<(row: Record<string, unknown>) => boolean> = [];
    let pendingInsert: Record<string, unknown> | null = null;
    let pendingUpdate: Record<string, unknown> | null = null;
    let pendingDelete = false;

    const executeSelect = () => {
      const source =
        table === 'company_profiles'
          ? [mockDb.company]
          : table === 'user_profiles'
          ? mockDb.user_profiles
          : table === 'company_members'
          ? mockDb.company_members
          : table === 'chit_schemes'
          ? mockDb.chit_schemes
          : table === 'financial_transactions'
          ? mockDb.financial_transactions
          : table === 'transaction_allocations'
          ? mockDb.transaction_allocations
          : [];
      return source.filter((row) => filters.every((fn) => fn(row)));
    };

    const builder: Record<string, unknown> = {
      select: () => builder,
      eq: (col: string, val: unknown) => {
        filters.push((row) => row[col] === val);
        return builder;
      },
      order: () => builder,
      limit: () => builder,
      insert: (payload: Record<string, unknown>) => {
        pendingInsert = payload;
        return builder;
      },
      update: (payload: Record<string, unknown>) => {
        pendingUpdate = payload;
        return builder;
      },
      delete: () => {
        pendingDelete = true;
        return builder;
      },
      in: (col: string, vals: unknown[]) => {
        filters.push((row) => vals.includes(row[col]));
        return builder;
      },
      single: async () => {
        if (pendingInsert) {
          const row = { id: nextUuid(), ...pendingInsert };
          if (table === 'company_members') mockDb.company_members.push(row);
          if (table === 'chit_schemes') mockDb.chit_schemes.push(row);
          if (table === 'financial_transactions') mockDb.financial_transactions.push(row);
          return { data: row, error: null };
        }
        if (pendingUpdate) {
          const rows = executeSelect();
          if (rows[0]) Object.assign(rows[0], pendingUpdate);
          return { data: rows[0] || null, error: null };
        }
        const rows = executeSelect();
        return { data: rows[0] || null, error: rows[0] ? null : { message: 'Not found' } };
      },
      maybeSingle: async () => {
        const rows = executeSelect();
        if (pendingUpdate && rows[0]) {
          Object.assign(rows[0], pendingUpdate);
        }
        return { data: rows[0] || null, error: null };
      },
      then: (resolve: (value: { data: unknown; error: null }) => void) => {
        if (pendingDelete) {
          const source =
            table === 'chit_schemes'
              ? mockDb.chit_schemes
              : table === 'chit_memberships'
              ? []
              : table === 'financial_transactions'
              ? mockDb.financial_transactions
              : table === 'notifications'
              ? []
              : table === 'installment_schedules'
              ? []
              : table === 'transaction_allocations'
              ? mockDb.transaction_allocations
              : [];
          const rows = source.filter((row) => filters.every((fn) => fn(row)));
          rows.forEach((row) => {
            const index = source.indexOf(row);
            if (index >= 0) source.splice(index, 1);
          });
          resolve({ data: null, error: null });
          return;
        }
        if (pendingUpdate) {
          const rows = executeSelect();
          if (rows[0]) Object.assign(rows[0], pendingUpdate);
          resolve({ data: rows[0] || null, error: null });
          return;
        }
        if (pendingInsert && table === 'transaction_allocations') {
          mockDb.transaction_allocations.push({ id: nextUuid(), ...pendingInsert });
          resolve({ data: pendingInsert, error: null });
          return;
        }
        resolve({ data: executeSelect(), error: null });
      },
    };
    return builder;
  };

  return {
    supabase: {
      auth: {
        getUser: async () => ({ data: { user: mockDb.user }, error: null }),
        getSession: async () => ({ data: { session: { user: mockDb.user } }, error: null }),
      },
      from: (table: string) => createQuery(table),
    },
  };
});

describe('Supabase Sync & ID Mapping', () => {
  beforeEach(async () => {
    mockDb.company_members = [];
    mockDb.chit_schemes = [];
    mockDb.financial_transactions = [];
    mockDb.transaction_allocations = [];
    uuidSeq = 1;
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

    const scheme = storageService.createChitWithMembers(
      {
        name: 'Gold Chit',
        scheme_code: 'GC-01',
        start_date: '2026-01-01',
        duration_months: 21,
        installment_frequency: 'monthly',
        monthly_installment_amount: 5000,
        total_pot_amount: 100000,
        total_seats: 20,
        due_day: 5,
        planned_maturity_date: '2026-10-01',
        currency: 'INR',
        status: 'active',
      },
      [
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
      ]
    );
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

  it('does not recreate a deleted chit after pull or a second sync', async () => {
    await syncCompanyFromSupabase();

    const scheme = storageService.addScheme({
      name: 'Test Chit A',
      scheme_code: 'TEST-A',
      start_date: '2026-01-01',
      duration_months: 21,
      installment_frequency: 'monthly',
      monthly_installment_amount: 1000,
      total_pot_amount: 20000,
      total_seats: 20,
      due_day: 5,
      planned_maturity_date: '2027-01-01',
      currency: 'INR',
      status: 'active',
    });

    await pushSchemesToSupabase(mockDb.company.id);
    expect(mockDb.chit_schemes).toHaveLength(1);

    await deleteChitCompletely(scheme.id);
    expect(mockDb.chit_schemes).toHaveLength(0);
    expect(storageService.getSchemes()).not.toContainEqual(
      expect.objectContaining({ scheme_code: 'TEST-A' })
    );

    await pullSchemesAndMerge(mockDb.company.id);
    await pushSchemesToSupabase(mockDb.company.id);
    await pullSchemesAndMerge(mockDb.company.id);

    expect(mockDb.chit_schemes).toHaveLength(0);
    expect(storageService.getSchemes()).not.toContainEqual(
      expect.objectContaining({ scheme_code: 'TEST-A' })
    );
  });

  it('reports sync status cleanly via syncManager', () => {
    const status = syncManager.getSyncStatus();
    expect(status).toHaveProperty('state');
    expect(status).toHaveProperty('pendingCount');
    expect(status).toHaveProperty('isOnline');
  });
});
