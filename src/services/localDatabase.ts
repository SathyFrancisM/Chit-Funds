import type { SQLiteDBConnection, capSQLiteSet } from '@capacitor-community/sqlite';
import { ChitScheme, FinancialTransaction } from '../types';
import { generateInstallmentSchedule } from '../utils/financial';

const DATABASE_NAME = 'chitflow_local';
const DATABASE_VERSION = 1;

const COLLECTIONS = [
  'company',
  'users',
  'members',
  'schemes',
  'memberships',
  'transactions',
  'audit_logs',
  'notifications',
  'whatsapp_templates',
  'reminder_history',
  'shuffle_winners',
  'current_user',
  'preferences',
  'installment_schedules',
  'transaction_allocations',
  'sync_mappings',
] as const;

export type LocalCollection = (typeof COLLECTIONS)[number];
export type LocalSnapshot = Partial<Record<LocalCollection, unknown>>;

const schema = `
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS app_meta (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS company_profiles (
    id TEXT PRIMARY KEY NOT NULL,
    data_json TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS user_profiles (
    id TEXT PRIMARY KEY NOT NULL,
    company_id TEXT NOT NULL REFERENCES company_profiles(id) ON UPDATE CASCADE,
    data_json TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS company_members (
    id TEXT PRIMARY KEY NOT NULL,
    company_id TEXT NOT NULL REFERENCES company_profiles(id) ON UPDATE CASCADE,
    phone_normalized TEXT NOT NULL,
    data_json TEXT NOT NULL,
    UNIQUE(company_id, phone_normalized)
  );
  CREATE TABLE IF NOT EXISTS chit_schemes (
    id TEXT PRIMARY KEY NOT NULL,
    company_id TEXT NOT NULL REFERENCES company_profiles(id) ON UPDATE CASCADE,
    scheme_code TEXT NOT NULL,
    installment_amount_paise INTEGER NOT NULL CHECK(installment_amount_paise >= 0),
    pot_amount_paise INTEGER NOT NULL CHECK(pot_amount_paise >= 0),
    data_json TEXT NOT NULL,
    UNIQUE(company_id, scheme_code)
  );
  CREATE TABLE IF NOT EXISTS chit_memberships (
    id TEXT PRIMARY KEY NOT NULL,
    chit_id TEXT NOT NULL REFERENCES chit_schemes(id) ON UPDATE CASCADE,
    member_id TEXT NOT NULL REFERENCES company_members(id) ON UPDATE CASCADE,
    expected_monthly_paise INTEGER NOT NULL CHECK(expected_monthly_paise >= 0),
    data_json TEXT NOT NULL,
    UNIQUE(chit_id, id)
  );
  CREATE TABLE IF NOT EXISTS installment_schedules (
    id TEXT PRIMARY KEY NOT NULL,
    chit_id TEXT NOT NULL REFERENCES chit_schemes(id) ON UPDATE CASCADE,
    installment_no INTEGER NOT NULL CHECK(installment_no > 0),
    due_date TEXT NOT NULL,
    expected_member_paise INTEGER NOT NULL CHECK(expected_member_paise >= 0),
    expected_pool_paise INTEGER NOT NULL CHECK(expected_pool_paise >= 0),
    data_json TEXT NOT NULL,
    UNIQUE(chit_id, installment_no)
  );
  CREATE TABLE IF NOT EXISTS financial_transactions (
    id TEXT PRIMARY KEY NOT NULL,
    company_id TEXT NOT NULL REFERENCES company_profiles(id) ON UPDATE CASCADE,
    chit_id TEXT NOT NULL REFERENCES chit_schemes(id) ON UPDATE CASCADE,
    member_id TEXT REFERENCES company_members(id) ON UPDATE CASCADE,
    transaction_type TEXT NOT NULL,
    payment_method TEXT NOT NULL,
    amount_paise INTEGER NOT NULL CHECK(amount_paise > 0),
    receipt_no TEXT NOT NULL,
    installment_no INTEGER,
    transaction_date TEXT NOT NULL,
    is_reversed INTEGER NOT NULL DEFAULT 0 CHECK(is_reversed IN (0, 1)),
    data_json TEXT NOT NULL,
    UNIQUE(company_id, receipt_no)
  );
  CREATE INDEX IF NOT EXISTS idx_transactions_chit_member_installment
    ON financial_transactions(chit_id, member_id, installment_no);
  CREATE INDEX IF NOT EXISTS idx_transactions_date ON financial_transactions(transaction_date);
  CREATE TABLE IF NOT EXISTS transaction_allocations (
    id TEXT PRIMARY KEY NOT NULL,
    transaction_id TEXT NOT NULL REFERENCES financial_transactions(id) ON UPDATE CASCADE,
    installment_no INTEGER NOT NULL CHECK(installment_no > 0),
    amount_paise INTEGER NOT NULL CHECK(amount_paise > 0),
    UNIQUE(transaction_id, installment_no)
  );
  CREATE TABLE IF NOT EXISTS shuffle_winners (
    id TEXT PRIMARY KEY NOT NULL,
    chit_id TEXT NOT NULL REFERENCES chit_schemes(id) ON UPDATE CASCADE,
    membership_id TEXT NOT NULL REFERENCES chit_memberships(id) ON UPDATE CASCADE,
    member_id TEXT NOT NULL REFERENCES company_members(id) ON UPDATE CASCADE,
    shuffled_date TEXT NOT NULL,
    prize_amount_paise INTEGER,
    data_json TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY NOT NULL,
    company_id TEXT NOT NULL REFERENCES company_profiles(id) ON UPDATE CASCADE,
    data_json TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY NOT NULL,
    company_id TEXT NOT NULL REFERENCES company_profiles(id) ON UPDATE CASCADE,
    chit_id TEXT REFERENCES chit_schemes(id) ON UPDATE CASCADE,
    member_id TEXT REFERENCES company_members(id) ON UPDATE CASCADE,
    data_json TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS whatsapp_templates (
    id TEXT PRIMARY KEY NOT NULL,
    data_json TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS reminder_history (
    id TEXT PRIMARY KEY NOT NULL,
    member_id TEXT,
    chit_id TEXT,
    data_json TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS app_preferences (
    key TEXT PRIMARY KEY NOT NULL,
    value_json TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sync_mappings (
    entity_type TEXT NOT NULL,
    local_id TEXT NOT NULL,
    cloud_id TEXT,
    sync_status TEXT NOT NULL DEFAULT 'pending' CHECK(sync_status IN ('pending', 'synced', 'failed')),
    last_synced_at TEXT,
    last_error TEXT,
    PRIMARY KEY (entity_type, local_id)
  );
  CREATE INDEX IF NOT EXISTS idx_sync_mappings_cloud ON sync_mappings(entity_type, cloud_id);
  CREATE INDEX IF NOT EXISTS idx_sync_mappings_status ON sync_mappings(sync_status);
`;

const rowJson = (row: unknown): string => JSON.stringify(row);
const paise = (value: unknown): number => {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0 || !Number.isSafeInteger(Math.round(amount * 100))) {
    throw new Error('Invalid currency amount; the local database was not changed.');
  }
  return Math.round(amount * 100);
};

function collectionArray(snapshot: LocalSnapshot, key: LocalCollection): Record<string, unknown>[] {
  const value = snapshot[key];
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
}

function parseJsonRows<T>(values: unknown[] | undefined): T[] {
  if (!values) return [];
  return values.map((value) => {
    if (!value || typeof value !== 'object' || !('data_json' in value)) {
      throw new Error('A local SQLite record is malformed and could not be loaded.');
    }
    return JSON.parse(String((value as { data_json: string }).data_json)) as T;
  });
}

class LocalDatabase {
  private connection: SQLiteDBConnection | null = null;
  private sqlite: InstanceType<typeof import('@capacitor-community/sqlite').SQLiteConnection> | null = null;
  private capacitorSqlite: typeof import('@capacitor-community/sqlite').CapacitorSQLite | null = null;
  private native = false;

  public async initialize(): Promise<LocalSnapshot> {
    const [{ Capacitor }, sqliteModule] = await Promise.all([
      import('@capacitor/core'),
      import('@capacitor-community/sqlite'),
    ]);
    const { CapacitorSQLite, SQLiteConnection } = sqliteModule;
    this.capacitorSqlite = CapacitorSQLite;
    const platform = Capacitor.getPlatform();
    this.native = platform === 'android' || platform === 'ios';
    this.sqlite = new SQLiteConnection(CapacitorSQLite);

    if (platform === 'web') {
      const { defineCustomElements } = await import('jeep-sqlite/loader');
      await defineCustomElements(window);
      if (!document.querySelector('jeep-sqlite')) {
        document.body.appendChild(document.createElement('jeep-sqlite'));
      }
      await customElements.whenDefined('jeep-sqlite');
      await CapacitorSQLite.initWebStore();
    }

    if (this.native) {
      const secretStatus = await this.sqlite.isSecretStored();
      if (!secretStatus.result) {
        const key = new Uint8Array(32);
        globalThis.crypto.getRandomValues(key);
        const passphrase = Array.from(key, (byte) => byte.toString(16).padStart(2, '0')).join('');
        await this.sqlite.setEncryptionSecret(passphrase);
      }
    }

    this.connection = await this.sqlite.createConnection(
      DATABASE_NAME,
      this.native,
      this.native ? 'secret' : 'no-encryption',
      DATABASE_VERSION,
      false
    );
    await this.connection.open();
    await this.connection.execute(schema);
    await this.connection.execute('PRAGMA foreign_keys = ON;');

    const snapshot = await this.loadSnapshot();
    if (this.native) {
      const encryption = await CapacitorSQLite.isDatabaseEncrypted({ database: DATABASE_NAME });
      if (!encryption.result) {
        throw new Error('SRI KARPAGAM SMALL SAVINGS SQLite encryption could not be verified on this device.');
      }
    }
    return snapshot;
  }

  private requireCapacitorSQLite(): typeof import('@capacitor-community/sqlite').CapacitorSQLite {
    if (!this.capacitorSqlite) throw new Error('The local SQLite plugin has not been initialized.');
    return this.capacitorSqlite;
  }

  public async loadSnapshot(): Promise<LocalSnapshot> {
    const db = this.requireConnection();
    const [company, users, members, schemes, memberships, transactions, auditLogs,
      notifications, templates, reminderHistory, shuffleWinners, installmentSchedules,
      transactionAllocations, syncMappings, currentUser, preferences] =
      await Promise.all([
        db.query('SELECT data_json FROM company_profiles ORDER BY rowid DESC'),
        db.query('SELECT data_json FROM user_profiles ORDER BY rowid'),
        db.query('SELECT data_json FROM company_members ORDER BY rowid'),
        db.query('SELECT data_json, installment_amount_paise, pot_amount_paise FROM chit_schemes ORDER BY rowid'),
        db.query('SELECT data_json FROM chit_memberships ORDER BY rowid'),
        db.query('SELECT data_json, amount_paise FROM financial_transactions ORDER BY rowid'),
        db.query('SELECT data_json FROM audit_logs ORDER BY rowid'),
        db.query('SELECT data_json FROM notifications ORDER BY rowid'),
        db.query('SELECT data_json FROM whatsapp_templates ORDER BY rowid'),
        db.query('SELECT data_json FROM reminder_history ORDER BY rowid'),
        db.query('SELECT data_json, prize_amount_paise FROM shuffle_winners ORDER BY rowid'),
        db.query('SELECT data_json FROM installment_schedules ORDER BY chit_id,installment_no'),
        db.query('SELECT id,transaction_id,installment_no,amount_paise FROM transaction_allocations ORDER BY rowid'),
        db.query('SELECT entity_type,local_id,cloud_id,sync_status,last_synced_at,last_error FROM sync_mappings ORDER BY rowid'),
        db.query("SELECT value_json FROM app_preferences WHERE key = 'current_user'"),
        db.query("SELECT key, value_json FROM app_preferences WHERE key != 'current_user'"),
      ]);

    const schemesParsed = (schemes.values || []).map((value) => {
      const record = JSON.parse(String(value.data_json)) as ChitScheme;
      record.monthly_installment_amount = Number(value.installment_amount_paise) / 100;
      record.total_pot_amount = Number(value.pot_amount_paise) / 100;
      return record;
    });
    const transactionsParsed = (transactions.values || []).map((value) => {
      const record = JSON.parse(String(value.data_json)) as FinancialTransaction;
      record.amount = Number(value.amount_paise) / 100;
      return record;
    });
    const winnerParsed = (shuffleWinners.values || []).map((value) => {
      const record = JSON.parse(String(value.data_json)) as Record<string, unknown>;
      if (value.prize_amount_paise !== null && value.prize_amount_paise !== undefined) {
        record.prize_amount = Number(value.prize_amount_paise) / 100;
      }
      return record;
    });
    const prefs = (preferences.values || []).reduce<Record<string, unknown>>((result, value) => {
      result[String(value.key)] = JSON.parse(String(value.value_json));
      return result;
    }, {});

    return {
      company: parseJsonRows(company.values)[0],
      users: parseJsonRows(users.values),
      members: parseJsonRows(members.values),
      schemes: schemesParsed,
      memberships: parseJsonRows(memberships.values),
      transactions: transactionsParsed,
      audit_logs: parseJsonRows(auditLogs.values),
      notifications: parseJsonRows(notifications.values),
      whatsapp_templates: parseJsonRows(templates.values),
      reminder_history: parseJsonRows(reminderHistory.values),
      shuffle_winners: winnerParsed,
      installment_schedules: parseJsonRows(installmentSchedules.values),
      transaction_allocations: transactionAllocations.values || [],
      sync_mappings: syncMappings.values || [],
      current_user: currentUser.values?.[0]
        ? JSON.parse(String(currentUser.values[0].value_json))
        : undefined,
      preferences: prefs,
    };
  }

  public async persist(snapshot: LocalSnapshot, dirty: Set<LocalCollection>): Promise<void> {
    const db = this.requireConnection();
    const dirtyKeys = new Set(dirty);
    const company = snapshot.company as Record<string, unknown> | undefined;

    if (!company) throw new Error('Company profile is missing; local records were not saved.');
    if (dirtyKeys.size === 0) return;

    const desiredUsers = collectionArray(snapshot, 'users');
    const desiredMembers = collectionArray(snapshot, 'members');
    const desiredSchemes = collectionArray(snapshot, 'schemes') as unknown as ChitScheme[];
    const desiredMemberships = collectionArray(snapshot, 'memberships');
    const desiredTransactions = collectionArray(snapshot, 'transactions') as unknown as FinancialTransaction[];
    const desiredShuffleWinners = collectionArray(snapshot, 'shuffle_winners');
    const desiredAuditLogs = collectionArray(snapshot, 'audit_logs');
    const desiredNotifications = collectionArray(snapshot, 'notifications');
    const desiredTemplates = collectionArray(snapshot, 'whatsapp_templates');
    const desiredReminders = collectionArray(snapshot, 'reminder_history');
    const desiredMappings = collectionArray(snapshot, 'sync_mappings');
    const rebuildAllocations =
      dirtyKeys.has('transactions') || dirtyKeys.has('transaction_allocations');

    const scheduleRows: Array<{
      id: string;
      chitId: string;
      installmentNo: number;
      dueDate: string;
      expectedMemberPaise: number;
      expectedPoolPaise: number;
      dataJson: string;
    }> = [];
    if (dirtyKeys.has('schemes')) {
      desiredSchemes.forEach((chit) => {
        generateInstallmentSchedule(
          chit.start_date,
          chit.duration_months,
          chit.due_day,
          chit.monthly_installment_amount,
          chit.total_seats
        ).forEach((installment) => {
          scheduleRows.push({
            id: `${chit.id}-${installment.installment_no}`,
            chitId: chit.id,
            installmentNo: installment.installment_no,
            dueDate: installment.due_date,
            expectedMemberPaise: paise(installment.expected_per_member),
            expectedPoolPaise: paise(installment.expected_total_pool),
            dataJson: rowJson({ ...installment, chit_id: chit.id }),
          });
        });
      });
    }

    const existing = new Map<string, string[]>();
    const loadExistingIds = async (table: string): Promise<void> => {
      if (existing.has(table)) return;
      const result = await db.query(`SELECT id FROM ${table}`);
      existing.set(table, (result.values || []).map((row) => String(row.id)));
    };

    const lookups: Promise<void>[] = [];
    if (dirtyKeys.has('company')) lookups.push(loadExistingIds('company_profiles'));
    if (dirtyKeys.has('users')) lookups.push(loadExistingIds('user_profiles'));
    if (dirtyKeys.has('members')) lookups.push(loadExistingIds('company_members'));
    if (dirtyKeys.has('schemes')) {
      lookups.push(loadExistingIds('chit_schemes'));
      lookups.push(loadExistingIds('installment_schedules'));
    }
    if (dirtyKeys.has('memberships')) lookups.push(loadExistingIds('chit_memberships'));
    if (dirtyKeys.has('transactions')) lookups.push(loadExistingIds('financial_transactions'));
    if (dirtyKeys.has('shuffle_winners')) lookups.push(loadExistingIds('shuffle_winners'));
    if (dirtyKeys.has('audit_logs')) lookups.push(loadExistingIds('audit_logs'));
    if (dirtyKeys.has('notifications')) lookups.push(loadExistingIds('notifications'));
    if (dirtyKeys.has('whatsapp_templates')) lookups.push(loadExistingIds('whatsapp_templates'));
    if (dirtyKeys.has('reminder_history')) lookups.push(loadExistingIds('reminder_history'));
    await Promise.all(lookups);

    const deletes: capSQLiteSet[] = [];
    const upserts: capSQLiteSet[] = [];

    const pruneMissing = (table: string, desiredRows: Record<string, unknown>[]) => {
      const desiredIds = new Set(desiredRows.map((row) => String(row.id)));
      const removedIds = (existing.get(table) || []).filter((id) => !desiredIds.has(id));
      this.addDeleteByIdStatements(deletes, table, removedIds);
    };

    // FK-safe deletion order: children before parents.
    if (dirtyKeys.has('notifications')) {
      pruneMissing('notifications', desiredNotifications);
    }
    if (dirtyKeys.has('shuffle_winners')) {
      pruneMissing('shuffle_winners', desiredShuffleWinners);
    }
    if (rebuildAllocations) {
      deletes.push({ statement: 'DELETE FROM transaction_allocations', values: [] });
    }
    if (dirtyKeys.has('transactions')) {
      pruneMissing('financial_transactions', desiredTransactions as unknown as Record<string, unknown>[]);
    }
    if (dirtyKeys.has('schemes')) {
      pruneMissing('installment_schedules', scheduleRows);
    }
    if (dirtyKeys.has('memberships')) {
      pruneMissing('chit_memberships', desiredMemberships);
    }
    if (dirtyKeys.has('schemes')) {
      pruneMissing('chit_schemes', desiredSchemes as unknown as Record<string, unknown>[]);
    }
    if (dirtyKeys.has('members')) {
      pruneMissing('company_members', desiredMembers);
    }
    if (dirtyKeys.has('users')) {
      pruneMissing('user_profiles', desiredUsers);
    }
    if (dirtyKeys.has('audit_logs')) {
      pruneMissing('audit_logs', desiredAuditLogs);
    }
    if (dirtyKeys.has('whatsapp_templates')) {
      pruneMissing('whatsapp_templates', desiredTemplates);
    }
    if (dirtyKeys.has('reminder_history')) {
      pruneMissing('reminder_history', desiredReminders);
    }
    if (dirtyKeys.has('sync_mappings')) {
      deletes.push({ statement: 'DELETE FROM sync_mappings', values: [] });
    }

    // Parent-before-child upsert order.
    if (dirtyKeys.has('company')) {
      upserts.push({
        statement: `INSERT INTO company_profiles(id,data_json) VALUES(?,?)
          ON CONFLICT(id) DO UPDATE SET data_json=excluded.data_json`,
        values: [company.id, rowJson(company)],
      });
    }
    if (dirtyKeys.has('users')) {
      desiredUsers.forEach((row) => upserts.push({
        statement: `INSERT INTO user_profiles(id,company_id,data_json) VALUES(?,?,?)
          ON CONFLICT(id) DO UPDATE SET company_id=excluded.company_id,data_json=excluded.data_json`,
        values: [row.id, row.company_id, rowJson(row)],
      }));
    }
    if (dirtyKeys.has('members')) {
      desiredMembers.forEach((row) => upserts.push({
        statement: `INSERT INTO company_members(id,company_id,phone_normalized,data_json) VALUES(?,?,?,?)
          ON CONFLICT(id) DO UPDATE SET company_id=excluded.company_id,
          phone_normalized=excluded.phone_normalized,data_json=excluded.data_json`,
        values: [row.id, row.company_id, row.phone_normalized, rowJson(row)],
      }));
    }
    if (dirtyKeys.has('schemes')) {
      desiredSchemes.forEach((row) => upserts.push({
        statement: `INSERT INTO chit_schemes(id,company_id,scheme_code,installment_amount_paise,pot_amount_paise,data_json)
          VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET company_id=excluded.company_id,
          scheme_code=excluded.scheme_code,installment_amount_paise=excluded.installment_amount_paise,
          pot_amount_paise=excluded.pot_amount_paise,data_json=excluded.data_json`,
        values: [
          row.id, row.company_id, row.scheme_code, paise(row.monthly_installment_amount),
          paise(row.total_pot_amount), rowJson(row),
        ],
      }));
    }
    if (dirtyKeys.has('memberships')) {
      desiredMemberships.forEach((row) => upserts.push({
        statement: `INSERT INTO chit_memberships(id,chit_id,member_id,expected_monthly_paise,data_json)
          VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET chit_id=excluded.chit_id,
          member_id=excluded.member_id,expected_monthly_paise=excluded.expected_monthly_paise,
          data_json=excluded.data_json`,
        values: [row.id, row.chit_id, row.member_id, paise(row.expected_monthly_contribution), rowJson(row)],
      }));
    }
    if (dirtyKeys.has('schemes')) {
      scheduleRows.forEach((row) => upserts.push({
        statement: `INSERT INTO installment_schedules(id,chit_id,installment_no,due_date,expected_member_paise,expected_pool_paise,data_json)
          VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET due_date=excluded.due_date,
          expected_member_paise=excluded.expected_member_paise,
          expected_pool_paise=excluded.expected_pool_paise,data_json=excluded.data_json`,
        values: [
          row.id,
          row.chitId,
          row.installmentNo,
          row.dueDate,
          row.expectedMemberPaise,
          row.expectedPoolPaise,
          row.dataJson,
        ],
      }));
    }
    if (dirtyKeys.has('transactions')) {
      desiredTransactions.forEach((transaction) => upserts.push({
        statement: `INSERT INTO financial_transactions(id,company_id,chit_id,member_id,transaction_type,
          payment_method,amount_paise,receipt_no,installment_no,transaction_date,is_reversed,data_json)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET company_id=excluded.company_id,
          chit_id=excluded.chit_id,member_id=excluded.member_id,
          transaction_type=excluded.transaction_type,payment_method=excluded.payment_method,
          amount_paise=excluded.amount_paise,receipt_no=excluded.receipt_no,
          installment_no=excluded.installment_no,transaction_date=excluded.transaction_date,
          is_reversed=excluded.is_reversed,data_json=excluded.data_json`,
        values: [
          transaction.id, transaction.company_id, transaction.chit_id, transaction.member_id || null,
          transaction.transaction_type, transaction.payment_method, paise(transaction.amount),
          transaction.receipt_no, transaction.installment_no || null, transaction.transaction_date,
          transaction.is_reversed ? 1 : 0, rowJson(transaction),
        ],
      }));
    }
    if (rebuildAllocations) {
      desiredTransactions.forEach((transaction) => {
        if (transaction.transaction_type === 'collection' && transaction.installment_no) {
          upserts.push({
            statement: `INSERT INTO transaction_allocations(id,transaction_id,installment_no,amount_paise)
              VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET
              installment_no=excluded.installment_no,amount_paise=excluded.amount_paise`,
            values: [
              `${transaction.id}-${transaction.installment_no}`,
              transaction.id,
              transaction.installment_no,
              paise(transaction.amount),
            ],
          });
        }
      });
    }
    if (dirtyKeys.has('shuffle_winners')) {
      desiredShuffleWinners.forEach((row) => upserts.push({
        statement: `INSERT INTO shuffle_winners(id,chit_id,membership_id,member_id,shuffled_date,prize_amount_paise,data_json)
          VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET chit_id=excluded.chit_id,
          membership_id=excluded.membership_id,member_id=excluded.member_id,
          shuffled_date=excluded.shuffled_date,prize_amount_paise=excluded.prize_amount_paise,
          data_json=excluded.data_json`,
        values: [
          row.id, row.chit_id, row.membership_id, row.member_id, row.shuffled_date,
          row.prize_amount === undefined ? null : paise(row.prize_amount), rowJson(row),
        ],
      }));
    }
    if (dirtyKeys.has('audit_logs')) {
      desiredAuditLogs.forEach((row) => upserts.push({
        statement: `INSERT INTO audit_logs(id,company_id,data_json) VALUES(?,?,?)
          ON CONFLICT(id) DO UPDATE SET company_id=excluded.company_id,data_json=excluded.data_json`,
        values: [row.id, row.company_id, rowJson(row)],
      }));
    }
    if (dirtyKeys.has('notifications')) {
      desiredNotifications.forEach((row) => upserts.push({
        statement: `INSERT INTO notifications(id,company_id,chit_id,member_id,data_json) VALUES(?,?,?,?,?)
          ON CONFLICT(id) DO UPDATE SET company_id=excluded.company_id,chit_id=excluded.chit_id,
          member_id=excluded.member_id,data_json=excluded.data_json`,
        values: [row.id, row.company_id, row.chit_id || null, row.member_id || null, rowJson(row)],
      }));
    }
    if (dirtyKeys.has('whatsapp_templates')) {
      desiredTemplates.forEach((row) => upserts.push({
        statement: `INSERT INTO whatsapp_templates(id,data_json) VALUES(?,?)
          ON CONFLICT(id) DO UPDATE SET data_json=excluded.data_json`,
        values: [row.id, rowJson(row)],
      }));
    }
    if (dirtyKeys.has('reminder_history')) {
      desiredReminders.forEach((row) => upserts.push({
        statement: `INSERT INTO reminder_history(id,member_id,chit_id,data_json) VALUES(?,?,?,?)
          ON CONFLICT(id) DO UPDATE SET member_id=excluded.member_id,chit_id=excluded.chit_id,
          data_json=excluded.data_json`,
        values: [
          row.id,
          row.recipientMemberId || null,
          row.schemeId || null,
          rowJson(row),
        ],
      }));
    }
    if (dirtyKeys.has('current_user')) {
      upserts.push({
        statement: `INSERT INTO app_preferences(key,value_json) VALUES('current_user',?)
          ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json`,
        values: [rowJson(snapshot.current_user)],
      });
    }
    if (dirtyKeys.has('preferences')) {
      const prefs = (snapshot.preferences || {}) as Record<string, unknown>;
      Object.entries(prefs).forEach(([key, value]) => upserts.push({
        statement: `INSERT INTO app_preferences(key,value_json) VALUES(?,?)
          ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json`,
        values: [key, rowJson(value)],
      }));
    }
    if (dirtyKeys.has('sync_mappings')) {
      desiredMappings.forEach((row) => upserts.push({
        statement: `INSERT INTO sync_mappings(entity_type,local_id,cloud_id,sync_status,last_synced_at,last_error)
          VALUES(?,?,?,?,?,?)`,
        values: [
          row.entity_type,
          row.local_id,
          row.cloud_id ?? null,
          row.sync_status || 'pending',
          row.last_synced_at ?? null,
          row.last_error ?? null,
        ],
      }));
    }

    const sets: capSQLiteSet[] = [...deletes, ...upserts];

    // Remove any previously stored company row whose ID was migrated to the cloud ID.
    // This must happen after dependent rows are upserted with the new company_id.
    if (dirtyKeys.has('company')) {
      const oldCompanyIds = (existing.get('company_profiles') || []).filter(
        (id) => id !== String(company.id)
      );
      this.addDeleteByIdStatements(sets, 'company_profiles', oldCompanyIds);
    }

    if (sets.length === 0) return;
    await db.executeSet(sets, true);
    if (!this.native) {
      await this.requireCapacitorSQLite().saveToStore({ database: DATABASE_NAME });
    }
  }

  public async markMigrated(): Promise<void> {
    const db = this.requireConnection();
    await db.run(
      'INSERT INTO app_meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
      ['legacy_local_storage_migrated', '1']
    );
    if (!this.native) await this.requireCapacitorSQLite().saveToStore({ database: DATABASE_NAME });
  }

  public async wasMigrated(): Promise<boolean> {
    const result = await this.requireConnection().query(
      "SELECT value FROM app_meta WHERE key='legacy_local_storage_migrated'"
    );
    return String(result.values?.[0]?.value || '') === '1';
  }

  private addDeleteByIdStatements(
    sets: capSQLiteSet[],
    table: string,
    ids: string[]
  ): void {
    // Keep parameter counts well below SQLite's bound-variable limit.
    const chunkSize = 200;
    for (let index = 0; index < ids.length; index += chunkSize) {
      const chunk = ids.slice(index, index + chunkSize);
      sets.push({
        statement: `DELETE FROM ${table} WHERE id IN (${chunk.map(() => '?').join(',')})`,
        values: chunk,
      });
    }
  }

  private requireConnection(): SQLiteDBConnection {
    if (!this.connection) throw new Error('Local SQLite database is not initialized.');
    return this.connection;
  }
}

export const localDatabase = new LocalDatabase();
export { COLLECTIONS };
