import {
  CompanyProfile,
  UserProfile,
  CompanyMember,
  ChitScheme,
  ChitMembership,
  FinancialTransaction,
  AuditLog,
  NotificationItem,
  PaymentMethod,
  PendingChitMember,
  WhatsAppTemplate,
  ReminderHistoryItem,
  ChitShuffleWinner,
  InstallmentScheduleItem,
  UpiBankAccount,
  isElectronicPaymentMethod,
  SyncEntityType,
  SyncMappingRecord,
} from '../types';
import { formatPaymentMethod, generateInstallmentSchedule, normalizePhoneNumber } from '../utils/financial';
import { assertChitConfiguration, MAX_CHIT_MEMBERS } from '../utils/chitRules';
import { BRAND_NAME } from '../utils/brand';
import { COLLECTIONS, LocalCollection, LocalSnapshot, localDatabase } from './localDatabase';
import { isUuid } from '../utils/uuid';


const STORAGE_KEY_PREFIX = 'chitflow_v2_';

// Initial Company Profile (Company settings for administration)
export const DEFAULT_COMPANY: CompanyProfile = {
  id: 'cmp-001',
  name: BRAND_NAME,
  registration_no: 'REG/CF/2026/001',
  phone: '+91 98480 12345',
  email: 'admin@chitflow.internal',
  address: 'Commercial Complex, Financial District, Hyderabad, India',
  currency: 'INR',
  currency_symbol: '₹',
  receipt_prefix: 'CF-REC-',
  timezone: 'Asia/Kolkata',
  created_at: new Date().toISOString(),
};

// Company Administrative Operators
export const DEFAULT_USERS: UserProfile[] = [
  {
    id: 'usr-owner-001',
    company_id: 'cmp-001',
    email: 'owner@chitflow.internal',
    full_name: 'Company Owner (Administrator)',
    role: 'owner',
    is_active: true,
    created_at: new Date().toISOString(),
  },
  {
    id: 'usr-staff-002',
    company_id: 'cmp-001',
    email: 'staff@chitflow.internal',
    full_name: 'Operations Staff',
    role: 'staff',
    is_active: true,
    created_at: new Date().toISOString(),
  },
];

// Default WhatsApp Message Templates with verified placeholders
export const DEFAULT_WHATSAPP_TEMPLATES: WhatsAppTemplate[] = [
  {
    id: 'tmpl-due-date',
    name: 'Payment Due Date Reminder',
    category: 'due_date',
    body: 'Hi {{member_name}}, this is a friendly reminder from {{company_name}} that your installment of {{amount}} for {{chit_name}} (Seat {{seat_number}}) is due on {{due_date}}. Payment status: {{payment_status}}. Please complete your payment at your earliest convenience. Thank you!',
    isSystem: true,
    isMetaApproved: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'tmpl-overdue',
    name: 'Overdue Payment Notice',
    category: 'overdue',
    body: 'URGENT REMINDER: Hi {{member_name}}, your installment of {{amount}} for {{chit_name}} (Seat {{seat_number}}) was due on {{due_date}} and remains {{payment_status}}. Kindly clear the outstanding balance immediately. Contact us if already paid. - {{company_name}}',
    isSystem: true,
    isMetaApproved: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'tmpl-confirmation',
    name: 'Payment Receipt Confirmation',
    category: 'payment_confirmation',
    body: 'Payment Received: Thank you {{member_name}}! We have successfully credited your installment payment of {{amount}} for {{chit_name}} (Seat {{seat_number}}). Current status: {{payment_status}}. - {{company_name}}',
    isSystem: true,
    isMetaApproved: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'tmpl-monthly-installment',
    name: 'Monthly Installment Cycle Announcement',
    category: 'monthly_installment',
    body: 'Hello {{member_name}}, the new installment cycle for {{chit_name}} is now active. Your contribution of {{amount}} for Seat {{seat_number}} is due on {{due_date}}. - {{company_name}}',
    isSystem: true,
    isMetaApproved: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'tmpl-announcement',
    name: 'General Chit Scheme Announcement',
    category: 'general_announcement',
    body: 'Chit Scheme Update: Hello {{member_name}}, this is an important announcement regarding {{chit_name}} (Seat {{seat_number}}). The upcoming auction and dividend review will take place as scheduled. Current payment status: {{payment_status}}. Please reach out to {{company_name}} for details.',
    isSystem: true,
    isMetaApproved: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
];

// Tamil text for the built-in WhatsApp templates. The stored template body is
// kept untouched so switching back to English restores the original wording.
export const TAMIL_WHATSAPP_TEMPLATE_BODIES: Record<string, string> = {
  'tmpl-due-date':
    'வணக்கம் {{member_name}}, {{company_name}} சார்பாக உங்கள் {{chit_name}} (இருக்கை {{seat_number}}) திட்டத்தின் {{amount}} தவணை {{due_date}} அன்று செலுத்த வேண்டியுள்ளது. கட்டண நிலை: {{payment_status}}. தயவுசெய்து உங்கள் கட்டணத்தை விரைவில் செலுத்தவும். நன்றி!',
  'tmpl-overdue':
    'அவசர நினைவூட்டல்: வணக்கம் {{member_name}}, {{chit_name}} (இருக்கை {{seat_number}}) திட்டத்தின் {{amount}} தவணை {{due_date}} அன்று செலுத்த வேண்டியிருந்தது; தற்போது நிலை {{payment_status}}. தயவுசெய்து நிலுவைத் தொகையை உடனே செலுத்தவும். ஏற்கனவே செலுத்தியிருந்தால் எங்களைத் தொடர்பு கொள்ளவும். - {{company_name}}',
  'tmpl-confirmation':
    'கட்டணம் பெறப்பட்டது: நன்றி {{member_name}}! உங்கள் {{chit_name}} (இருக்கை {{seat_number}}) திட்டத்திற்கான {{amount}} தவணைத் தொகை வெற்றிகரமாகப் பதிவு செய்யப்பட்டது. தற்போதைய நிலை: {{payment_status}}. - {{company_name}}',
  'tmpl-monthly-installment':
    'வணக்கம் {{member_name}}, {{chit_name}} திட்டத்திற்கான புதிய தவணைச் சுழற்சி தொடங்கியுள்ளது. இருக்கை {{seat_number}} திட்டத்திற்கான உங்கள் {{amount}} பங்களிப்பு {{due_date}} அன்று செலுத்த வேண்டியுள்ளது. - {{company_name}}',
  'tmpl-announcement':
    'சீட்டுத் திட்ட அறிவிப்பு: வணக்கம் {{member_name}}, {{chit_name}} (இருக்கை {{seat_number}}) தொடர்பான முக்கிய அறிவிப்பு. வரவிருக்கும் ஏலம் மற்றும் ஈவுத்தொகை மறுஆய்வு திட்டமிட்டபடி நடைபெறும். தற்போதைய கட்டண நிலை: {{payment_status}}. விவரங்களுக்கு {{company_name}} ஐத் தொடர்பு கொள்ளவும்.',
};

// Synchronous read cache backed by the local SQLite database.
class StorageService {
  private readonly state = new Map<string, unknown>();
  private readonly dirtyCollections = new Set<LocalCollection>();
  private readonly revisions = new Map<LocalCollection, number>();
  private initialized = false;
  private flushInProgress: Promise<void> | null = null;
  private flushScheduled = false;

  private get<T>(key: string, defaultValue: T): T {
    if (!this.initialized) throw new Error('Local database has not finished loading.');
    return (this.state.has(key) ? this.state.get(key) : defaultValue) as T;
  }

  private set<T>(key: string, value: T): void {
    if (!this.initialized) throw new Error('Local database is not ready to save records.');
    if (!COLLECTIONS.includes(key as LocalCollection)) {
      throw new Error(`Unknown local database collection: ${key}`);
    }
    const collection = key as LocalCollection;
    // Collections are often mutated before being saved; replace the array identity so React refreshes derived views.
    this.state.set(collection, Array.isArray(value) ? [...value] : value);
    this.dirtyCollections.add(collection);
    this.revisions.set(collection, (this.revisions.get(collection) || 0) + 1);
    this.scheduleFlush();
  }

  private getActiveOwnerId(): string | null {
    const user = this.get<UserProfile | undefined>('current_user', undefined);
    return user && isUuid(user.id) ? user.id : null;
  }

  private getVisibleSchemeIds(): Set<string> {
    return new Set(this.getSchemes().map((scheme) => scheme.id));
  }

  private clearUserScopedState(): void {
    const userScopedCollections: LocalCollection[] = [
      'schemes',
      'memberships',
      'transactions',
      'installment_schedules',
      'transaction_allocations',
      'shuffle_winners',
      'notifications',
      'audit_logs',
      'reminder_history',
    ];

    userScopedCollections.forEach((collection) => {
      this.set(collection, []);
    });

    const retainedMappings = this.getSyncMappings().filter(
      (mapping) => mapping.entity_type === 'company_profile' || mapping.entity_type === 'company_member'
    );
    this.set('sync_mappings', retainedMappings);
  }

  public async initializeLocalDatabase(): Promise<void> {
    const databaseSnapshot = await localDatabase.initialize();
    const wasMigrated = await localDatabase.wasMigrated();
    const snapshot: LocalSnapshot = { ...databaseSnapshot };

    if (!wasMigrated) {
      const legacySnapshot = this.readLegacySnapshot();
      Object.entries(legacySnapshot).forEach(([key, value]) => {
        if (value !== undefined) snapshot[key as LocalCollection] = value;
      });
    }

    const storedCompany = (snapshot.company as CompanyProfile | undefined) || DEFAULT_COMPANY;
    const company =
      storedCompany.name === 'Chit Fund Operations Co.'
        ? { ...storedCompany, name: DEFAULT_COMPANY.name }
        : storedCompany;
    const storedUsers = snapshot.users as UserProfile[] | undefined;
    const users = storedUsers && storedUsers.length > 0 ? storedUsers : DEFAULT_USERS;
    snapshot.company = company;
    snapshot.users = users;
    snapshot.current_user =
      snapshot.current_user || users[0] || DEFAULT_USERS[0];
    snapshot.members = snapshot.members || [];
    snapshot.schemes = snapshot.schemes || [];
    snapshot.memberships = snapshot.memberships || [];
    snapshot.transactions = snapshot.transactions || [];
    snapshot.audit_logs = snapshot.audit_logs || [];
    snapshot.notifications = (snapshot.notifications as NotificationItem[] || []).map((notification) => {
      const next = { ...notification };
      if (!next.chit_id && next.link) {
        const match = next.link.match(/\/chits\/([^/?#]+)/);
        if (match) {
          try {
            next.chit_id = decodeURIComponent(match[1]);
          } catch {
            next.chit_id = match[1];
          }
        }
      }
      const currentUser = snapshot.current_user as UserProfile | undefined;
      if (!next.user_id && currentUser && isUuid(currentUser.id)) {
        next.user_id = currentUser.id;
      }
      return next;
    });
    snapshot.whatsapp_templates = snapshot.whatsapp_templates || DEFAULT_WHATSAPP_TEMPLATES;
    snapshot.reminder_history = snapshot.reminder_history || [];
    snapshot.shuffle_winners = snapshot.shuffle_winners || [];
    snapshot.transaction_allocations = snapshot.transaction_allocations || [];
    snapshot.preferences = snapshot.preferences || {};
    snapshot.sync_mappings = snapshot.sync_mappings || [];

    // Clean up stale rows left behind by older SQLite persistence versions where a
    // locally deleted chit could survive a reload without its sync mapping.
    const deletedSchemeIds = new Set(
      (snapshot.audit_logs as AuditLog[])
        .filter((log) => log.action === 'DELETE_SCHEME' && log.entity_type === 'chit_scheme')
        .map((log) => log.entity_id)
    );
    if (deletedSchemeIds.size > 0) {
      const schemesToRemove = (snapshot.schemes as ChitScheme[]).filter((scheme) =>
        deletedSchemeIds.has(scheme.id)
      );
      if (schemesToRemove.length > 0) {
        const removedSchemeIds = new Set(schemesToRemove.map((scheme) => scheme.id));
        const removedMembershipIds = new Set(
          (snapshot.memberships as ChitMembership[])
            .filter((membership) => removedSchemeIds.has(membership.chit_id))
            .map((membership) => membership.id)
        );
        const removedTransactionIds = new Set(
          (snapshot.transactions as FinancialTransaction[])
            .filter((transaction) => removedSchemeIds.has(transaction.chit_id))
            .map((transaction) => transaction.id)
        );
        const removedNotificationIds = new Set(
          (snapshot.notifications as NotificationItem[])
            .filter((notification) => notification.chit_id && removedSchemeIds.has(notification.chit_id))
            .map((notification) => notification.id)
        );
        snapshot.schemes = (snapshot.schemes as ChitScheme[]).filter(
          (scheme) => !removedSchemeIds.has(scheme.id)
        );
        snapshot.memberships = (snapshot.memberships as ChitMembership[]).filter(
          (membership) => !removedSchemeIds.has(membership.chit_id)
        );
        snapshot.transactions = (snapshot.transactions as FinancialTransaction[]).filter(
          (transaction) => !removedSchemeIds.has(transaction.chit_id)
        );
        snapshot.notifications = (snapshot.notifications as NotificationItem[]).filter(
          (notification) => !notification.chit_id || !removedSchemeIds.has(notification.chit_id)
        );
        snapshot.shuffle_winners = (snapshot.shuffle_winners as ChitShuffleWinner[]).filter(
          (winner) => !removedSchemeIds.has(winner.chit_id)
        );
        snapshot.reminder_history = (snapshot.reminder_history as ReminderHistoryItem[]).filter(
          (item) => !item.schemeId || !removedSchemeIds.has(item.schemeId)
        );
        snapshot.sync_mappings = (snapshot.sync_mappings as SyncMappingRecord[]).filter((mapping) => {
          if (mapping.entity_type === 'chit_scheme') return !removedSchemeIds.has(mapping.local_id);
          if (mapping.entity_type === 'chit_membership') return !removedMembershipIds.has(mapping.local_id);
          if (mapping.entity_type === 'financial_transaction') {
            return !removedTransactionIds.has(mapping.local_id);
          }
          if (mapping.entity_type === 'notification') return !removedNotificationIds.has(mapping.local_id);
          return true;
        });
      }
    }

    COLLECTIONS.forEach((collection) => {
      this.state.set(collection, snapshot[collection]);
      this.dirtyCollections.add(collection);
      this.revisions.set(collection, 1);
    });
    this.initialized = true;

    await this.flush();
    if (!wasMigrated) await localDatabase.markMigrated();
  }

  public getPreference<T>(key: string, defaultValue: T): T {
    const preferences = this.get<Record<string, unknown>>('preferences', {});
    return (preferences[key] as T | undefined) ?? defaultValue;
  }

  public setPreference(key: string, value: unknown): void {
    const preferences = this.get<Record<string, unknown>>('preferences', {});
    this.set('preferences', { ...preferences, [key]: value });
  }

  public async flush(): Promise<void> {
    if (this.flushInProgress) {
      await this.flushInProgress;
      if (this.dirtyCollections.size > 0) return this.flush();
      return;
    }

    const dirty = new Set(this.dirtyCollections);
    if (dirty.size === 0) return;
    const revisions = new Map(
      Array.from(dirty, (collection) => [collection, this.revisions.get(collection) || 0])
    );
    const snapshot = Object.fromEntries(this.state) as LocalSnapshot;
    const write = localDatabase.persist(snapshot, dirty);
    this.flushInProgress = write;
    try {
      await write;
      dirty.forEach((collection) => {
        if (this.revisions.get(collection) === revisions.get(collection)) {
          this.dirtyCollections.delete(collection);
        }
      });
    } catch (error) {
    if (typeof window !== 'undefined') {
      const message = error instanceof Error ? error.message : 'Local SQLite write failed.';
      window.dispatchEvent(new CustomEvent('chitflow:database-error', { detail: { message } }));
    }
      throw error;
    } finally {
      if (this.flushInProgress === write) this.flushInProgress = null;
    }
    if (this.dirtyCollections.size > 0) return this.flush();
  }

  public clearAllData(): void {
    throw new Error(
      'Financial history is retained. To permanently clear this private database, clear SRI KARPAGAM SMALL SAVINGS application storage in Android settings.'
    );
  }

  public async clearLocalData(): Promise<void> {
    for (const collection of COLLECTIONS) {
      if (collection === 'company') {
        this.state.set(collection, DEFAULT_COMPANY);
      } else if (collection === 'users') {
        this.state.set(collection, []);
      } else if (collection === 'current_user') {
        this.state.set(collection, undefined);
      } else if (collection === 'preferences') {
        this.state.set(collection, {});
      } else {
        this.state.set(collection, []);
      }
      this.dirtyCollections.add(collection);
      this.revisions.set(collection, (this.revisions.get(collection) || 0) + 1);
    }
    this.initialized = true;
    await this.flush();
  }

  public exportData(): Record<string, unknown> {
    return {
      exported_at: new Date().toISOString(),
      company: this.getCompanyProfile(),
      user: this.getCurrentUser(),
      members: this.getMembers(),
      chit_schemes: this.getSchemes(),
      memberships: this.getMemberships(),
      transactions: this.getTransactions(),
      installment_schedules: this.getInstallmentSchedules(),
      notifications: this.getNotifications(),
      shuffle_winners: this.getShuffleWinners(),
    };
  }

  private scheduleFlush(): void {
    if (this.flushScheduled) return;
    this.flushScheduled = true;
    queueMicrotask(() => {
      this.flushScheduled = false;
      void this.flush().catch((error: unknown) => {
        console.error('Local SQLite write failed; records remain pending.', error);
      });
    });
  }

  private readLegacySnapshot(): LocalSnapshot {
    const migratedState: LocalSnapshot = {};
    for (const collection of COLLECTIONS) {
      if (collection === 'installment_schedules' || collection === 'transaction_allocations') continue;
      const raw = localStorage.getItem(STORAGE_KEY_PREFIX + collection);
      if (raw !== null) migratedState[collection] = JSON.parse(raw);
    }
    const savedLanguage = localStorage.getItem('chitflow_app_language');
    if (savedLanguage !== null) migratedState.preferences = { language: savedLanguage };
    return migratedState;
  }


  // Company Profile
  public getCompanyProfile(): CompanyProfile {
    return this.get('company', DEFAULT_COMPANY);
  }

  public updateCompanyProfile(updated: Partial<CompanyProfile>): CompanyProfile {
    const current = this.getCompanyProfile();
    const next = { ...current, ...updated };
    this.set('company', next);
    this.markEntityPending('company_profile', next.id);
    this.logAudit('UPDATE_COMPANY_PROFILE', 'company_profile', next.id, 'Updated company business information');
    return next;
  }

  /**
   * Synchronizes the company profile from Supabase without creating a duplicate audit log.
   * Also migrates any legacy local company_id (e.g. 'cmp-001') to the cloud company UUID.
   */
  public syncCompanyProfileFromCloud(cloudCompany: CompanyProfile): CompanyProfile {
    const current = this.getCompanyProfile();
    const oldCompanyId = current.id;
    const next: CompanyProfile = { ...current, ...cloudCompany };
    this.set('company', next);

    if (oldCompanyId && oldCompanyId !== next.id) {
      const migrateList = <T extends { company_id: string }>(items: T[]): T[] =>
        items.map((item) => (item.company_id === oldCompanyId ? { ...item, company_id: next.id } : item));

      this.set('users', migrateList(this.getAllUsers()));
      this.set('members', migrateList(this.getMembers()));
      this.set('schemes', migrateList(this.getSchemes()));
      this.set('transactions', migrateList(this.getTransactions()));
      this.set('audit_logs', migrateList(this.getAuditLogs()));
      const notifications = this.getNotifications().map((n) =>
        n.company_id === oldCompanyId ? { ...n, company_id: next.id } : n
      );
      this.set('notifications', notifications);
    }

    if (oldCompanyId && oldCompanyId !== next.id) {
      this.removeSyncMapping('company_profile', oldCompanyId);
    }
    this.upsertSyncMapping({
      entity_type: 'company_profile',
      local_id: next.id,
      cloud_id: next.id,
      sync_status: 'synced',
      last_synced_at: new Date().toISOString(),
    });
    return next;
  }

  // ==================== Cloud Sync & ID Mapping Helpers ====================

  private notifyLocalMutation(): void {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('chitflow:local-mutation'));
    }
  }

  public getSyncMappings(): SyncMappingRecord[] {
    return this.get<SyncMappingRecord[]>('sync_mappings', []);
  }

  public getSyncMapping(entityType: SyncEntityType, localId: string): SyncMappingRecord | undefined {
    return this.getSyncMappings().find(
      (m) => m.entity_type === entityType && m.local_id === localId
    );
  }

  public findSyncMappingByCloudId(entityType: SyncEntityType, cloudId: string): SyncMappingRecord | undefined {
    return this.getSyncMappings().find(
      (m) => m.entity_type === entityType && m.cloud_id === cloudId
    );
  }

  public upsertSyncMapping(mapping: SyncMappingRecord): void {
    const list = [...this.getSyncMappings()];
    const index = list.findIndex(
      (m) => m.entity_type === mapping.entity_type && m.local_id === mapping.local_id
    );
    if (index >= 0) {
      list[index] = mapping;
    } else {
      list.push(mapping);
    }
    this.set('sync_mappings', list);
  }

  public removeSyncMapping(entityType: SyncEntityType, localId: string): void {
    const mappings = this.getSyncMappings().filter(
      (mapping) => !(mapping.entity_type === entityType && mapping.local_id === localId)
    );
    this.set('sync_mappings', mappings);
  }

  public markEntityPending(entityType: SyncEntityType, localId: string): void {
    const existing = this.getSyncMapping(entityType, localId);
    this.upsertSyncMapping({
      entity_type: entityType,
      local_id: localId,
      cloud_id: existing?.cloud_id ?? null,
      sync_status: 'pending',
      last_synced_at: existing?.last_synced_at,
      last_error: undefined,
    });
    this.notifyLocalMutation();
  }

  public markEntitySynced(entityType: SyncEntityType, localId: string, cloudId: string): void {
    this.upsertSyncMapping({
      entity_type: entityType,
      local_id: localId,
      cloud_id: cloudId,
      sync_status: 'synced',
      last_synced_at: new Date().toISOString(),
      last_error: undefined,
    });
  }

  public markEntityFailed(entityType: SyncEntityType, localId: string, error: string): void {
    const existing = this.getSyncMapping(entityType, localId);
    this.upsertSyncMapping({
      entity_type: entityType,
      local_id: localId,
      cloud_id: existing?.cloud_id ?? null,
      sync_status: 'failed',
      last_synced_at: existing?.last_synced_at,
      last_error: error,
    });
  }

  public linkEntityCloudId(entityType: SyncEntityType, localId: string, cloudId: string): void {
    const existing = this.getSyncMapping(entityType, localId);
    if (!existing) {
      this.markEntitySynced(entityType, localId, cloudId);
      return;
    }
    if (existing.cloud_id === cloudId) return;
    this.upsertSyncMapping({
      ...existing,
      cloud_id: cloudId,
    });
  }

  public getPendingSyncCount(): number {
    return this.getSyncMappings().filter((m) => m.sync_status !== 'synced').length;
  }

  public setMembersFromCloud(members: CompanyMember[]): void {
    this.set('members', members);
  }

  public setSchemesFromCloud(schemes: ChitScheme[]): void {
    const ownerId = this.getActiveOwnerId();
    const visible = ownerId
      ? schemes.filter((scheme) => !scheme.owner_user_id || scheme.owner_user_id === ownerId)
      : schemes;
    this.set('schemes', visible);
  }

  public setMembershipsFromCloud(memberships: ChitMembership[]): void {
    const visibleSchemeIds = this.getVisibleSchemeIds();
    this.set(
      'memberships',
      memberships.filter((membership) => visibleSchemeIds.has(membership.chit_id))
    );
  }

  public setTransactionsFromCloud(transactions: FinancialTransaction[]): void {
    const visibleSchemeIds = this.getVisibleSchemeIds();
    this.set(
      'transactions',
      transactions.filter((transaction) => visibleSchemeIds.has(transaction.chit_id))
    );
  }

  public setAuditLogsFromCloud(logs: AuditLog[]): void {
    const ownerId = this.getActiveOwnerId();
    const visible = ownerId ? logs.filter((log) => log.user_id === ownerId) : logs;
    this.set('audit_logs', visible.slice(0, 200));
  }

  public setNotificationsFromCloud(notifications: NotificationItem[]): void {
    const ownerId = this.getActiveOwnerId();
    const visibleSchemeIds = this.getVisibleSchemeIds();
    const visible = notifications.filter((notification) =>
      this.isNotificationVisible(notification, ownerId, visibleSchemeIds)
    );
    this.set('notifications', visible.slice(0, 100));
  }

  public setUsersFromCloud(users: UserProfile[]): void {
    if (users.length > 0) {
      this.set('users', users);
    }
  }

  // Current User Session
  public getCurrentUser(): UserProfile {
    return this.get('current_user', DEFAULT_USERS[0]);
  }

  public setCurrentUser(user: UserProfile): void {
    this.set('current_user', user);
  }

  /**
   * Prepares the SQLite cache for an authenticated Supabase user. If the
   * device cache belonged to another account, user-owned chit data is cleared
   * before the next pull so no other user's financial records can be shown.
   * Company profile, users, member directory, templates and preferences remain.
   */
  public async prepareUserSession(user: UserProfile): Promise<boolean> {
    const storedOwner = this.getPreference<string>('cache_owner_user_id', '');
    const previousUser = this.get<UserProfile | undefined>('current_user', undefined);
    const previousOwner =
      storedOwner || (previousUser && isUuid(previousUser.id) ? previousUser.id : '');
    this.setCurrentUser(user);

    if (previousOwner && previousOwner !== user.id) {
      this.clearUserScopedState();
      this.setPreference('cache_owner_user_id', user.id);
      await this.flush();
      return true;
    }

    if (storedOwner !== user.id) {
      this.setPreference('cache_owner_user_id', user.id);
    }
    return false;
  }

  /**
   * Flushes local writes when the auth session ends. It intentionally does not
   * delete SQLite records or sync mappings: unsynced/failed local changes must
   * survive logout and retry on the next sign-in. Cross-account isolation is
   * enforced by prepareUserSession() when a different authenticated user signs in.
   */
  public async clearUserSessionCache(): Promise<void> {
    await this.flush();
  }

  public getAllUsers(): UserProfile[] {
    const users = this.get<UserProfile[]>('users', DEFAULT_USERS);
    return users.length > 0 ? users : DEFAULT_USERS;
  }

  public addUser(user: Omit<UserProfile, 'id' | 'created_at'>): UserProfile {
    const users = this.getAllUsers();
    const newUser: UserProfile = {
      ...user,
      id: `usr-${Date.now()}`,
      created_at: new Date().toISOString(),
    };
    users.push(newUser);
    this.set('users', users);
    this.logAudit('CREATE_USER', 'user_profile', newUser.id, `Created ${newUser.role} user: ${newUser.full_name}`);
    return newUser;
  }

  public removeUser(id: string): void {
    const users = this.getAllUsers();
    const user = users.find((candidate) => candidate.id === id);
    if (!user) return;
    this.set('users', users.filter((candidate) => candidate.id !== id));
    this.logAudit('DELETE_USER', 'user_profile', id, `Removed ${user.role} user: ${user.full_name}`);
  }

  // Members
  public getMembers(): CompanyMember[] {
    return this.get<CompanyMember[]>('members', []);
  }

  public getMemberById(id: string): CompanyMember | undefined {
    return this.getMembers().find((m) => m.id === id);
  }

  public findMemberByPhone(phone: string): CompanyMember | undefined {
    const normalized = normalizePhoneNumber(phone);
    if (!normalized) return undefined;
    return this.getMembers().find((m) => m.phone_normalized === normalized);
  }

  public addMember(data: Omit<CompanyMember, 'id' | 'company_id' | 'phone_normalized' | 'created_at' | 'updated_at'>): CompanyMember {
    const members = this.getMembers();
    const company = this.getCompanyProfile();
    const normalized = normalizePhoneNumber(data.phone);

    // Duplicate check
    const existing = members.find((m) => m.phone_normalized === normalized);
    if (existing) {
      throw new Error(`A member with phone ${data.phone} already exists (${existing.full_name}).`);
    }

    const newMember: CompanyMember = {
      ...data,
      id: `mem-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      company_id: company.id,
      phone_normalized: normalized,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    members.unshift(newMember);
    this.set('members', members);
    this.markEntityPending('company_member', newMember.id);
    this.logAudit('CREATE_MEMBER', 'company_member', newMember.id, `Registered member: ${newMember.full_name}`);
    return newMember;
  }

  public updateMember(id: string, data: Partial<CompanyMember>): CompanyMember {
    const members = this.getMembers();
    const index = members.findIndex((m) => m.id === id);
    if (index === -1) throw new Error('Member not found');

    const updated: CompanyMember = {
      ...members[index],
      ...data,
      phone_normalized: data.phone ? normalizePhoneNumber(data.phone) : members[index].phone_normalized,
      updated_at: new Date().toISOString(),
    };

    members[index] = updated;
    this.set('members', members);
    this.markEntityPending('company_member', id);
    this.logAudit('UPDATE_MEMBER', 'company_member', id, `Updated contact details for ${updated.full_name}`);
    return updated;
  }

  // Schemes
  public getSchemes(): ChitScheme[] {
    const all = this.get<ChitScheme[]>('schemes', []);
    const ownerId = this.getActiveOwnerId();
    if (!ownerId) return all;
    return all.filter((scheme) => !scheme.owner_user_id || scheme.owner_user_id === ownerId);
  }

  public getInstallmentSchedules(chitId?: string): InstallmentScheduleItem[] {
    const schemes = chitId
      ? this.getSchemes().filter((scheme) => scheme.id === chitId)
      : this.getSchemes();

    return schemes.flatMap((scheme) =>
      generateInstallmentSchedule(
        scheme.start_date,
        scheme.duration_months,
        scheme.due_day,
        scheme.monthly_installment_amount,
        scheme.total_seats
      )
    );
  }

  public getSchemeById(id: string): ChitScheme | undefined {
    return this.getSchemes().find((s) => s.id === id);
  }

  public addScheme(data: Omit<ChitScheme, 'id' | 'company_id' | 'created_at' | 'updated_at'>): ChitScheme {
    assertChitConfiguration(data.duration_months, data.total_seats);
    const schemes = this.getSchemes();
    const company = this.getCompanyProfile();

    if (schemes.some((s) => s.scheme_code.toLowerCase() === data.scheme_code.toLowerCase())) {
      throw new Error(`Scheme code ${data.scheme_code} is already in use.`);
    }

    const newScheme: ChitScheme = {
      ...data,
      id: `chit-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      company_id: company.id,
      owner_user_id: this.getActiveOwnerId() || undefined,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    schemes.unshift(newScheme);
    this.set('schemes', schemes);
    this.markEntityPending('chit_scheme', newScheme.id);
    this.logAudit('CREATE_SCHEME', 'chit_scheme', newScheme.id, `Created scheme: ${newScheme.name} (${newScheme.scheme_code})`);
    return newScheme;
  }

  // Atomic Creation of Scheme + Enrolled Members + Memberships
  public createChitWithMembers(
    schemeData: Omit<ChitScheme, 'id' | 'company_id' | 'created_at' | 'updated_at'>,
    pendingMembers: PendingChitMember[]
  ): ChitScheme {
    assertChitConfiguration(schemeData.duration_months, schemeData.total_seats, pendingMembers.length);
    const company = this.getCompanyProfile();
    const schemes = this.getSchemes();
    const existingMembers = this.getMembers();
    const existingMemberships = this.getMemberships();

    if (schemes.some((s) => s.scheme_code.toLowerCase() === schemeData.scheme_code.toLowerCase())) {
      throw new Error(`Scheme code "${schemeData.scheme_code}" is already in use.`);
    }

    const seenMemberKeys = new Set<string>();
    const seenSeatNumbers = new Set<number>();
    pendingMembers.forEach((pendingMember, index) => {
      const existingMember = pendingMember.memberId
        ? existingMembers.find((member) => member.id === pendingMember.memberId)
        : existingMembers.find(
            (member) => member.phone_normalized === pendingMember.phoneNormalized
          );
      if (pendingMember.memberId && !existingMember) {
        throw new Error('A selected member no longer exists in the company directory.');
      }
      const memberKey = existingMember
        ? `member:${existingMember.id}`
        : `phone:${pendingMember.phoneNormalized}`;
      const seatNumber = pendingMember.seatNumber ?? index + 1;

      if (seenMemberKeys.has(memberKey)) {
        throw new Error('A member can only be enrolled once in the same chit.');
      }
      if (
        !Number.isInteger(seatNumber) ||
        seatNumber < 1 ||
        seatNumber > schemeData.total_seats ||
        seenSeatNumbers.has(seatNumber)
      ) {
        throw new Error(`Seat number ${seatNumber} is invalid or duplicated.`);
      }

      seenMemberKeys.add(memberKey);
      seenSeatNumbers.add(seatNumber);
    });

    const chitId = `chit-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const newScheme: ChitScheme = {
      ...schemeData,
      id: chitId,
      company_id: company.id,
      owner_user_id: this.getActiveOwnerId() || undefined,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    // Track newly added members and memberships
    const updatedMembersList = [...existingMembers];
    const newMembershipsList = [...existingMemberships];

    pendingMembers.forEach((pm, idx) => {
      let memberIdToUse = pm.memberId;

      // If not already an existing member ID, find or create
      if (!memberIdToUse) {
        const found = updatedMembersList.find((m) => m.phone_normalized === pm.phoneNormalized);
        if (found) {
          memberIdToUse = found.id;
        } else {
          // Create new company member
          const newMember: CompanyMember = {
            id: `mem-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
            company_id: company.id,
            full_name: pm.fullName.trim(),
            phone: pm.phone.trim(),
            phone_normalized: pm.phoneNormalized,
            email: pm.email?.trim() || undefined,
            notes: pm.notes?.trim() || undefined,
            kyc_status: 'verified',
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          };
          updatedMembersList.unshift(newMember);
          memberIdToUse = newMember.id;
        }
      }

      // Add chit membership seat
      const newMembership: ChitMembership = {
        id: `cms-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
        chit_id: chitId,
        member_id: memberIdToUse,
        seat_number: pm.seatNumber || (idx + 1),
        expected_monthly_contribution: pm.expectedMonthlyContribution || schemeData.monthly_installment_amount,
        joined_date: schemeData.start_date || new Date().toISOString().split('T')[0],
        is_active: true,
        created_at: new Date().toISOString(),
      };
      newMembershipsList.push(newMembership);
    });

    schemes.unshift(newScheme);
    this.set('schemes', schemes);
    this.set('members', updatedMembersList);
    this.set('memberships', newMembershipsList);
    this.markEntityPending('chit_scheme', newScheme.id);
    newMembershipsList
      .filter((m) => m.chit_id === newScheme.id)
      .forEach((m) => {
        if (!this.getSyncMapping('company_member', m.member_id)) {
          this.markEntityPending('company_member', m.member_id);
        }
        this.markEntityPending('chit_membership', m.id);
      });

    this.logAudit(
      'CREATE_CHIT_WITH_MEMBERS',
      'chit_scheme',
      newScheme.id,
      `Created chit ${newScheme.name} (${newScheme.scheme_code}) with ${pendingMembers.length} enrolled members`
    );

    return newScheme;
  }

  public updateScheme(id: string, data: Partial<ChitScheme>): ChitScheme {
    const schemes = this.getSchemes();
    const index = schemes.findIndex((s) => s.id === id);
    if (index === -1) throw new Error('Scheme not found');

    const updated: ChitScheme = {
      ...schemes[index],
      ...data,
      owner_user_id: schemes[index].owner_user_id,
      updated_at: new Date().toISOString(),
    };

    schemes[index] = updated;
    this.set('schemes', schemes);
    this.markEntityPending('chit_scheme', id);
    this.logAudit('UPDATE_SCHEME', 'chit_scheme', id, `Updated scheme details for ${updated.name}`);
    return updated;
  }

  public deleteChitLocally(chitId: string): void {
    const scheme = this.getSchemeById(chitId);
    if (!scheme) throw new Error('Chit scheme not found');

    const deletedMembershipIds = this.getMemberships()
      .filter((item) => item.chit_id === chitId)
      .map((item) => item.id);
    const deletedTransactionIds = this.getTransactions()
      .filter((item) => item.chit_id === chitId)
      .map((item) => item.id);
    const deletedNotificationIds = this.getNotifications()
      .filter((item) => item.chit_id !== undefined && item.chit_id === chitId)
      .map((item) => item.id);

    this.set('schemes', this.getSchemes().filter((item) => item.id !== chitId));
    this.set('memberships', this.getMemberships().filter((item) => item.chit_id !== chitId));
    this.set('installment_schedules', this.getInstallmentSchedules().filter((item) => item.chit_id !== chitId));
    this.set('transactions', this.getTransactions().filter((item) => item.chit_id !== chitId));
    this.set('notifications', this.getNotifications().filter((item) => item.chit_id !== chitId));
    this.set('shuffle_winners', this.getShuffleWinners().filter((item) => item.chit_id !== chitId));
    this.set(
      'reminder_history',
      this.getReminderHistory().filter((item) => item.schemeId !== chitId)
    );
    this.removeSyncMapping('chit_scheme', chitId);
    deletedMembershipIds.forEach((id) => this.removeSyncMapping('chit_membership', id));
    deletedTransactionIds.forEach((id) => this.removeSyncMapping('financial_transaction', id));
    deletedNotificationIds.forEach((id) => this.removeSyncMapping('notification', id));

    this.logAudit(
      'DELETE_SCHEME',
      'chit_scheme',
      chitId,
      `Deleted chit ${scheme.name} (${scheme.scheme_code}) and its associated records`
    );
  }

  // Memberships
  public getMemberships(chitId?: string): ChitMembership[] {
    const all = this.get<ChitMembership[]>('memberships', []);
    const visibleSchemeIds = this.getVisibleSchemeIds();
    const visible = all.filter((membership) => visibleSchemeIds.has(membership.chit_id));
    return chitId ? visible.filter((m) => m.chit_id === chitId) : visible;
  }

  public assignMemberToScheme(
    chitId: string,
    memberId: string,
    seatNumber: number,
    monthlyContribution: number,
    joinedDate: string,
    joinedInstallmentNo: number
  ): ChitMembership {
    const memberships = this.getMemberships();
    const chit = this.getSchemeById(chitId);
    if (!chit) throw new Error('Scheme not found');

    const memberAlreadyEnrolled = memberships.some(
      (membership) =>
        membership.chit_id === chitId &&
        membership.member_id === memberId &&
        membership.is_active
    );
    if (memberAlreadyEnrolled) {
      throw new Error('This member already has an active seat in the selected scheme.');
    }

    const activeMembershipCount = memberships.filter(
      (membership) => membership.chit_id === chitId && membership.is_active
    ).length;
    if (activeMembershipCount >= Math.min(chit.total_seats, MAX_CHIT_MEMBERS)) {
      throw new Error(`This chit is full. A maximum of ${MAX_CHIT_MEMBERS} members can be enrolled.`);
    }

    if (!Number.isInteger(seatNumber) || seatNumber < 1 || seatNumber > Math.min(chit.total_seats, MAX_CHIT_MEMBERS)) {
      throw new Error(`Seat number must be between 1 and ${Math.min(chit.total_seats, MAX_CHIT_MEMBERS)}.`);
    }

    const seatTaken = memberships.some((m) => m.chit_id === chitId && m.seat_number === seatNumber && m.is_active);
    if (seatTaken) {
      throw new Error(`Seat number ${seatNumber} is already occupied in this scheme.`);
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(joinedDate) || Number.isNaN(Date.parse(`${joinedDate}T00:00:00`))) {
      throw new Error('Joining date must be a valid date.');
    }

    if (!Number.isInteger(joinedInstallmentNo) || joinedInstallmentNo < 1 || joinedInstallmentNo > chit.duration_months) {
      throw new Error(`Applicable installment must be between 1 and ${chit.duration_months}.`);
    }

    const newMembership: ChitMembership = {
      id: `cms-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      chit_id: chitId,
      member_id: memberId,
      seat_number: seatNumber,
      expected_monthly_contribution: monthlyContribution,
      joined_date: joinedDate,
      joined_installment_no: joinedInstallmentNo,
      is_active: true,
      created_at: new Date().toISOString(),
    };

    memberships.push(newMembership);
    this.set('memberships', memberships);
    this.markEntityPending('chit_membership', newMembership.id);

    const member = this.getMemberById(memberId);
    this.logAudit(
      'ASSIGN_MEMBER_SEAT',
      'chit_membership',
      newMembership.id,
      `Assigned ${member?.full_name || 'Member'} to Seat #${seatNumber} in ${chit.name}`
    );

    return newMembership;
  }

  public removeMemberFromScheme(membershipId: string, reason: string): void {
    const memberships = this.getMemberships();
    const index = memberships.findIndex((m) => m.id === membershipId);
    if (index === -1) throw new Error('Membership record not found');

    memberships[index].is_active = false;
    memberships[index].removed_date = new Date().toISOString().split('T')[0];
    memberships[index].removal_reason = reason;

    this.set('memberships', memberships);
    this.markEntityPending('chit_membership', membershipId);
    this.logAudit(
      'REMOVE_MEMBER_SEAT',
      'chit_membership',
      membershipId,
      `Seat deactivated: ${reason}. Historical payment ledger preserved.`
    );
  }

  public assertMembershipCanBeUnassigned(membershipId: string): ChitMembership {
    const memberships = this.getMemberships();
    const target = memberships.find((m) => m.id === membershipId);
    if (!target) throw new Error('Membership record not found');

    const hasTransactionHistory = this.getTransactions().some(
      (transaction) => transaction.chit_id === target.chit_id && transaction.member_id === target.member_id
    );
    const hasShuffleHistory = this.getShuffleWinners().some(
      (winner) => winner.membership_id === membershipId
    );

    if (hasTransactionHistory || hasShuffleHistory) {
      throw new Error(
        'Cannot permanently undo a seat assignment with transaction or shuffle history. Remove the seat from the active chit to preserve its history.'
      );
    }

    return target;
  }

  public unassignMembership(membershipId: string): void {
    const target = this.assertMembershipCanBeUnassigned(membershipId);
    const filtered = this.getMemberships().filter((m) => m.id !== membershipId);
    this.set('memberships', filtered);
    this.removeSyncMapping('chit_membership', membershipId);
    this.logAudit(
      'UNASSIGN_MEMBER_SEAT',
      'chit_membership',
      membershipId,
      `Undid seat assignment #${target.seat_number}. Seat is now free for reassignment.`
    );
  }

  // Financial Transactions
  public getTransactions(chitId?: string): FinancialTransaction[] {
    const all = this.get<FinancialTransaction[]>('transactions', []);
    const visibleSchemeIds = this.getVisibleSchemeIds();
    const visible = all.filter((transaction) => visibleSchemeIds.has(transaction.chit_id));
    return chitId ? visible.filter((t) => t.chit_id === chitId) : visible;
  }

  public recordPayment(params: {
    chit_id: string;
    member_id: string;
    amount: number;
    payment_method: PaymentMethod;
    bank_account?: UpiBankAccount | string;
    installment_no?: number;
    collector_notes?: string;
    transaction_date?: string;
  }): FinancialTransaction {
    const roundedAmount = Math.round(params.amount);
    if (!Number.isFinite(params.amount) || roundedAmount <= 0) {
      throw new Error('Payment amount must be greater than zero.');
    }

    if (isElectronicPaymentMethod(params.payment_method) && !params.bank_account) {
      throw new Error('Bank Account is mandatory for electronic payments.');
    }

    const chit = this.getSchemeById(params.chit_id);
    if (!chit) throw new Error('Target chit scheme not found');
    const installmentNo = params.installment_no ?? 1;
    if (!Number.isInteger(installmentNo) || installmentNo < 1 || installmentNo > chit.duration_months) {
      throw new Error(`Installment number must be between 1 and ${chit.duration_months}.`);
    }

    const member = this.getMemberById(params.member_id);
    if (!member) throw new Error('Subscriber member not found');
    const membership = this.getMemberships(params.chit_id).find(
      (item) => item.member_id === params.member_id
    );
    if (!membership) throw new Error('Subscriber is not enrolled in the selected chit.');

    const company = this.getCompanyProfile();
    const user = this.getCurrentUser();
    const transactions = this.getTransactions();
    const transactionId = `tx-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;

    const newTx: FinancialTransaction = {
      id: transactionId,
      company_id: company.id,
      chit_id: params.chit_id,
      member_id: params.member_id,
      transaction_type: 'collection',
      payment_method: params.payment_method,
      bank_account: isElectronicPaymentMethod(params.payment_method) ? params.bank_account : undefined,
      amount: roundedAmount,
      receipt_no: transactionId,
      installment_no: installmentNo,
      payer_name: member.full_name,
      collector_notes: params.collector_notes,
      transaction_date: params.transaction_date || new Date().toISOString().split('T')[0],
      recorded_by: user.full_name,
      is_reversed: false,
      created_at: new Date().toISOString(),
    };

    transactions.unshift(newTx);
    this.set('transactions', transactions);
    this.markEntityPending('financial_transaction', newTx.id);

    const methodDesc = `${formatPaymentMethod(params.payment_method)}${
      isElectronicPaymentMethod(params.payment_method) && params.bank_account
        ? ` (${params.bank_account})`
        : ''
    }`;

    this.logAudit(
      'RECORD_PAYMENT',
      'financial_transaction',
      newTx.id,
      `Recorded transaction ${newTx.id}: Received ${company.currency_symbol}${newTx.amount} via ${methodDesc} from ${member.full_name} for ${chit.name}`
    );

    return newTx;
  }

  public updatePayment(
    txId: string,
    params: {
      amount: number;
      payment_method: PaymentMethod;
      bank_account?: UpiBankAccount | string;
      installment_no?: number;
      collector_notes?: string;
      transaction_date?: string;
    }
  ): FinancialTransaction {
    const roundedAmount = Math.round(params.amount);
    if (!Number.isFinite(params.amount) || roundedAmount <= 0) {
      throw new Error('Payment amount must be greater than zero.');
    }
    if (this.getCurrentUser().role !== 'owner') {
      throw new Error('Only an owner can correct payment transactions.');
    }

    if (isElectronicPaymentMethod(params.payment_method) && !params.bank_account) {
      throw new Error('Bank Account is mandatory for electronic payments.');
    }

    const transactions = this.getTransactions();
    const index = transactions.findIndex((t) => t.id === txId);
    if (index === -1) throw new Error('Transaction record not found.');

    const target = transactions[index];
    if (target.is_reversed) throw new Error('Cannot edit a reversed transaction.');
    const chit = this.getSchemeById(target.chit_id);
    if (!chit) throw new Error('Target chit scheme not found.');
    if (
      params.installment_no !== undefined &&
      (!Number.isInteger(params.installment_no) ||
        params.installment_no < 1 ||
        params.installment_no > chit.duration_months)
    ) {
      throw new Error(`Installment number must be between 1 and ${chit.duration_months}.`);
    }
    const previousValues = {
      amount: target.amount,
      payment_method: target.payment_method,
      bank_account: target.bank_account,
      installment_no: target.installment_no,
      transaction_date: target.transaction_date,
      collector_notes: target.collector_notes,
    };

    target.amount = roundedAmount;
    target.payment_method = params.payment_method;
    target.bank_account = isElectronicPaymentMethod(params.payment_method)
      ? params.bank_account
      : undefined;
    if (params.installment_no !== undefined) target.installment_no = params.installment_no;
    if (params.collector_notes !== undefined) target.collector_notes = params.collector_notes;
    if (params.transaction_date) target.transaction_date = params.transaction_date;

    this.set('transactions', transactions);
    this.markEntityPending('financial_transaction', target.id);

    this.logAudit(
      'UPDATE_PAYMENT',
      'financial_transaction',
      target.id,
      `Updated transaction ${target.id}. Previous: ${JSON.stringify(previousValues)}. Current: ${JSON.stringify({
        amount: target.amount,
        payment_method: target.payment_method,
        bank_account: target.bank_account,
        installment_no: target.installment_no,
        transaction_date: target.transaction_date,
        collector_notes: target.collector_notes,
      })}`
    );

    return target;
  }

  public recordChitShuffle(params: {
    chit_id: string;
    member_id?: string;
    installment_no?: number;
    amount: number;
    transaction_date: string;
    notes?: string;
    reference_id?: string;
  }): FinancialTransaction {
    const amount = Math.round(params.amount);
    if (!Number.isFinite(params.amount) || amount <= 0) {
      throw new Error('Shuffled amount must be greater than zero.');
    }

    const chit = this.getSchemeById(params.chit_id);
    if (!chit) throw new Error('Target chit scheme not found');
    if (params.member_id && !this.getMemberById(params.member_id)) {
      throw new Error('Selected member does not exist.');
    }

    const company = this.getCompanyProfile();
    const user = this.getCurrentUser();
    const transactions = this.getTransactions();
    const referenceId =
      params.reference_id ||
      `CHIT-SHUFFLE-${chit.id}-${params.transaction_date}-${amount}-${Date.now()}`;
    const existing = transactions.find(
      (transaction) =>
        transaction.category === 'chit_shuffle' &&
        transaction.chit_id === params.chit_id &&
        transaction.reference_id === referenceId
    );
    if (existing) return existing;

    const transactionId = `tx-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const newTx: FinancialTransaction = {
      id: transactionId,
      company_id: company.id,
      chit_id: params.chit_id,
      member_id: params.member_id,
      transaction_type: 'payout',
      category: 'chit_shuffle',
      payment_method: 'cash',
      amount,
      receipt_no: transactionId,
      installment_no: params.installment_no,
      reference_id: referenceId,
      payer_name: 'Chit Shuffle',
      collector_notes: params.notes ? `Chit Shuffle - ${params.notes}` : 'Chit Shuffle',
      transaction_date: params.transaction_date,
      recorded_by: user.full_name,
      is_reversed: false,
      created_at: new Date().toISOString(),
    };

    transactions.unshift(newTx);
    this.set('transactions', transactions);
    this.markEntityPending('financial_transaction', newTx.id);
    this.logAudit(
      'RECORD_CHIT_SHUFFLE',
      'financial_transaction',
      newTx.id,
      `Recorded Chit Shuffle outgoing transaction of ${company.currency_symbol}${amount} for ${chit.name}`
    );
    return newTx;
  }

  public recordCustomEntry(entry: {
    chit_id: string;
    transaction_type: 'payout' | 'expense' | 'adjustment';
    payment_method: PaymentMethod;
    amount: number;
    member_id?: string;
    payer_name: string;
    notes: string;
    transaction_date: string;
  }): FinancialTransaction {
    if (entry.amount <= 0) throw new Error('Amount must be positive.');

    const company = this.getCompanyProfile();
    const user = this.getCurrentUser();
    const transactions = this.getTransactions();
    const member = entry.member_id ? this.getMemberById(entry.member_id) : undefined;
    if (entry.member_id && !member) throw new Error('Selected member does not exist.');

    const transactionId = `tx-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;

    const newTx: FinancialTransaction = {
      id: transactionId,
      company_id: company.id,
      chit_id: entry.chit_id,
      member_id: entry.member_id,
      transaction_type: entry.transaction_type,
      payment_method: entry.payment_method,
      amount: Math.round(entry.amount),
      receipt_no: transactionId,
      payer_name: member?.full_name || entry.payer_name,
      collector_notes: entry.notes,
      transaction_date: entry.transaction_date,
      recorded_by: user.full_name,
      is_reversed: false,
      created_at: new Date().toISOString(),
    };

    transactions.unshift(newTx);
    this.set('transactions', transactions);
    this.markEntityPending('financial_transaction', newTx.id);

    this.logAudit(
      'RECORD_FINANCIAL_ENTRY',
      'financial_transaction',
      newTx.id,
      `Recorded ${entry.transaction_type.toUpperCase()} of ${company.currency_symbol}${entry.amount} (${entry.payer_name})`
    );

    return newTx;
  }

  public reverseTransaction(txId: string, reason: string): FinancialTransaction {
    const user = this.getCurrentUser();
    if (user.role !== 'owner') {
      throw new Error('Only an owner can reverse payment transactions.');
    }
    const validReason = reason && reason.trim().length > 0 ? reason.trim() : 'Mistaken entry corrected / undone by user';

    const transactions = this.getTransactions();
    const index = transactions.findIndex((t) => t.id === txId);
    if (index === -1) throw new Error('Transaction record not found.');

    const target = transactions[index];
    if (target.is_reversed) {
      throw new Error('This transaction has already been reversed.');
    }

    target.is_reversed = true;
    target.reversal_reason = validReason;
    target.reversed_by = user?.full_name || 'Staff User';
    target.reversed_at = new Date().toISOString();

    this.set('transactions', transactions);
    this.markEntityPending('financial_transaction', target.id);

    this.logAudit(
      'REVERSE_TRANSACTION',
      'financial_transaction',
      target.id,
      `Undid/reversed transaction ${target.id} (${target.amount} INR). Reason: ${validReason}`
    );

    return target;
  }

  public undoTransaction(txId: string, reason?: string): FinancialTransaction {
    return this.reverseTransaction(txId, reason || 'Mistakenly recorded; payment undone');
  }

  public deleteTransaction(txId: string): void {
    this.reverseTransaction(txId, 'Mistaken entry corrected / undone by user');
  }

  // Audit Logs
  public getAuditLogs(): AuditLog[] {
    const all = this.get<AuditLog[]>('audit_logs', []);
    const ownerId = this.getActiveOwnerId();
    if (!ownerId) return all;
    return all.filter((log) => log.user_id === ownerId);
  }

  public logAudit(action: string, entity_type: string, entity_id: string, details: string): void {
    const logs = this.getAuditLogs();
    const user = this.getCurrentUser();
    const company = this.getCompanyProfile();

    const entry: AuditLog = {
      id: `aud-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      company_id: company.id,
      user_id: user.id,
      user_name: user.full_name,
      action,
      entity_type,
      entity_id,
      details,
      created_at: new Date().toISOString(),
    };

    logs.unshift(entry);
    this.set('audit_logs', logs.slice(0, 200));
    this.markEntityPending('audit_log', entry.id);
  }

  // Notifications
  private isNotificationVisible(
    notification: NotificationItem,
    ownerId: string | null,
    visibleSchemeIds: Set<string>
  ): boolean {
    if (!ownerId) return true;
    if (notification.chit_id && !visibleSchemeIds.has(notification.chit_id)) return false;
    if (notification.user_id) return notification.user_id === ownerId;
    if (notification.chit_id) return visibleSchemeIds.has(notification.chit_id);
    // Legacy global notifications without an owner or chit association are not
    // shown to authenticated users to prevent leaking across accounts.
    return false;
  }

  public getNotifications(): NotificationItem[] {
    const all = this.get<NotificationItem[]>('notifications', []);
    const ownerId = this.getActiveOwnerId();
    if (ownerId === null) return all;
    const visibleSchemeIds = this.getVisibleSchemeIds();
    return all.filter((notification) =>
      this.isNotificationVisible(notification, ownerId, visibleSchemeIds)
    );
  }

  public addNotification(notification: {
    title: string;
    message: string;
    type: NotificationItem['type'];
    link?: string;
    chit_id?: string;
    chit_name?: string;
    member_id?: string;
    member_name?: string;
  }): NotificationItem {
    const list = this.getNotifications();
    const company = this.getCompanyProfile();
    let chitId = notification.chit_id;
    if (!chitId && notification.link) {
      const match = notification.link.match(/\/chits\/([^/?#]+)/);
      if (match) {
        try {
          chitId = decodeURIComponent(match[1]);
        } catch {
          chitId = match[1];
        }
      }
    }
    const item: NotificationItem = {
      id: `notif-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      company_id: company.id,
      user_id: this.getActiveOwnerId() || undefined,
      title: notification.title,
      message: notification.message,
      type: notification.type,
      link: notification.link,
      chit_id: chitId,
      chit_name: notification.chit_name,
      member_id: notification.member_id,
      member_name: notification.member_name,
      is_read: false,
      created_at: new Date().toISOString(),
    };
    list.unshift(item);
    this.set('notifications', list.slice(0, 100));
    this.markEntityPending('notification', item.id);
    return item;
  }

  public markNotificationAsRead(id: string): void {
    const list = this.getNotifications();
    const item = list.find((n) => n.id === id);
    if (item) {
      item.is_read = true;
      this.set('notifications', list);
      this.markEntityPending('notification', item.id);
    }
  }

  public markAllNotificationsRead(): void {
    const list = this.getNotifications().map((n) => ({ ...n, is_read: true }));
    this.set('notifications', list);
    list.forEach((n) => this.markEntityPending('notification', n.id));
  }

  // ==================== WhatsApp Reminder Templates ====================
  public getTemplates(): WhatsAppTemplate[] {
    const custom = this.get<WhatsAppTemplate[]>('whatsapp_templates', []);
    if (custom.length === 0) {
      this.set('whatsapp_templates', DEFAULT_WHATSAPP_TEMPLATES);
      return DEFAULT_WHATSAPP_TEMPLATES;
    }
    return custom;
  }

  public saveTemplate(
    template: Omit<WhatsAppTemplate, 'id' | 'createdAt' | 'updatedAt'>
  ): WhatsAppTemplate {
    const list = this.getTemplates();
    const newTemplate: WhatsAppTemplate = {
      ...template,
      id: `tmpl-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    list.push(newTemplate);
    this.set('whatsapp_templates', list);
    this.logAudit(
      'CREATE_TEMPLATE',
      'whatsapp_template',
      newTemplate.id,
      `Created reminder template: "${newTemplate.name}"`
    );
    return newTemplate;
  }

  public updateTemplate(id: string, updates: Partial<WhatsAppTemplate>): WhatsAppTemplate {
    const list = this.getTemplates();
    const idx = list.findIndex((t) => t.id === id);
    if (idx === -1) throw new Error('Template not found');

    const updated: WhatsAppTemplate = {
      ...list[idx],
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    list[idx] = updated;
    this.set('whatsapp_templates', list);
    this.logAudit(
      'UPDATE_TEMPLATE',
      'whatsapp_template',
      id,
      `Updated reminder template: "${updated.name}"`
    );
    return updated;
  }

  public duplicateTemplate(id: string): WhatsAppTemplate {
    const list = this.getTemplates();
    const source = list.find((t) => t.id === id);
    if (!source) throw new Error('Source template not found');

    const duplicated: WhatsAppTemplate = {
      ...source,
      id: `tmpl-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      name: `${source.name} (Copy)`,
      isSystem: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    list.push(duplicated);
    this.set('whatsapp_templates', list);
    this.logAudit(
      'DUPLICATE_TEMPLATE',
      'whatsapp_template',
      duplicated.id,
      `Duplicated template "${source.name}" as "${duplicated.name}"`
    );
    return duplicated;
  }

  public deleteTemplate(id: string): boolean {
    const list = this.getTemplates();
    const target = list.find((t) => t.id === id);
    if (!target) return false;
    if (target.isSystem) {
      throw new Error('System default templates cannot be deleted, but can be reset or customized.');
    }
    const filtered = list.filter((t) => t.id !== id);
    this.set('whatsapp_templates', filtered);
    this.logAudit(
      'DELETE_TEMPLATE',
      'whatsapp_template',
      id,
      `Deleted template: "${target.name}"`
    );
    return true;
  }

  public resetDefaultTemplates(): WhatsAppTemplate[] {
    const current = this.getTemplates();
    // Keep user-created custom templates
    const userCustom = current.filter((t) => !t.isSystem);
    const merged = [...DEFAULT_WHATSAPP_TEMPLATES, ...userCustom];
    this.set('whatsapp_templates', merged);
    return merged;
  }

  // ==================== WhatsApp Reminder History ====================
  public getReminderHistory(): ReminderHistoryItem[] {
    const all = this.get<ReminderHistoryItem[]>('reminder_history', []);
    if (this.getActiveOwnerId() === null) return all;
    const visibleSchemeIds = this.getVisibleSchemeIds();
    return all.filter((item) => !item.schemeId || visibleSchemeIds.has(item.schemeId));
  }

  public addReminderHistory(items: ReminderHistoryItem[] | ReminderHistoryItem): void {
    const current = this.getReminderHistory();
    const toAdd = Array.isArray(items) ? items : [items];
    const updated = [...toAdd, ...current].slice(0, 500); // retain last 500 records
    this.set('reminder_history', updated);
  }

  public updateReminderStatus(
    idOrWamid: string,
    status: ReminderHistoryItem['status'],
    error?: string
  ): void {
    const list = this.getReminderHistory();
    const item = list.find((r) => r.id === idOrWamid || r.providerMessageId === idOrWamid);
    if (item) {
      item.status = status;
      if (error) item.errorMessage = error;
      this.set('reminder_history', list);
    }
  }

  public clearReminderHistory(): void {
    this.set('reminder_history', []);
    this.logAudit(
      'CLEAR_REMINDER_HISTORY',
      'reminder_history',
      'all',
      'Cleared all local reminder dispatch history logs'
    );
  }

  public getShuffleWinners(chitId?: string): ChitShuffleWinner[] {
    const list = this.get<ChitShuffleWinner[]>('shuffle_winners', []);
    const visibleSchemeIds = this.getVisibleSchemeIds();
    const visible = list.filter((winner) => visibleSchemeIds.has(winner.chit_id));
    if (chitId) {
      return visible.filter((w) => w.chit_id === chitId);
    }
    return visible;
  }

  public markContactShuffled(
    data: Omit<ChitShuffleWinner, 'id' | 'created_at'>
  ): ChitShuffleWinner {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data.shuffled_date)) {
      throw new Error('An actual shuffle date is required.');
    }
    const list = this.getShuffleWinners().map((winner) =>
      winner.membership_id === data.membership_id && !winner.is_reversed
        ? { ...winner, is_reversed: true }
        : winner
    );
    const newWinner: ChitShuffleWinner = {
      ...data,
      id: `shf-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      is_reversed: false,
      created_at: new Date().toISOString(),
    };

    list.unshift(newWinner);
    this.set('shuffle_winners', list);

    this.logAudit(
      'CHIT_SHUFFLE_WINNER',
      'chit_scheme',
      data.chit_id,
      `Marked ${data.member_name} (Seat #${data.seat_number}) as Month ${data.month_number} winner in scheme`
    );

    return newWinner;
  }

  public deleteShuffleWinner(winnerId: string): void {
    const list = this.getShuffleWinners().map((winner) =>
      winner.id === winnerId ? { ...winner, is_reversed: true } : winner
    );
    this.set('shuffle_winners', list);
    this.logAudit(
      'REMOVE_SHUFFLE_WINNER',
      'chit_scheme',
      winnerId,
      `Removed chit shuffling winner record ${winnerId}`
    );
  }

  public deleteShuffleWinnerByMembership(membershipId: string): void {
    const list = this.getShuffleWinners().map((winner) =>
      winner.membership_id === membershipId && !winner.is_reversed
        ? { ...winner, is_reversed: true }
        : winner
    );
    this.set('shuffle_winners', list);
    this.logAudit(
      'REMOVE_SHUFFLE_WINNER',
      'chit_scheme',
      membershipId,
      `Undid chit shuffling winner mark for membership ${membershipId}`
    );
  }

}


export const storageService = new StorageService();
