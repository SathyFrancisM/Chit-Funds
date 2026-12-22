import { supabase } from '../lib/supabase';
import { storageService } from './storage';
import { pullAllFromSupabase, pushAllPendingToSupabase } from './supabaseSync';

export type SyncEngineState = 'idle' | 'syncing' | 'offline' | 'error';

export interface SyncStatusSnapshot {
  state: SyncEngineState;
  pendingCount: number;
  lastSyncedAt: string | null;
  lastError: string | null;
  isOnline: boolean;
}

type SyncOperation = 'pull' | 'push' | 'sync';

class SyncManager {
  private initialized = false;
  private state: SyncEngineState = 'idle';
  private lastSyncedAt: string | null = null;
  private lastError: string | null = null;
  private inFlight: Promise<SyncStatusSnapshot> | null = null;
  private activeOperation: SyncOperation | null = null;
  private queuedOperation: SyncOperation | null = null;
  private queuedResolvers: Array<(snapshot: SyncStatusSnapshot) => void> = [];
  private pushDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private retryAttempts = 0;
  private onDataChangedCallback: (() => void) | null = null;
  private statusListeners = new Set<(snapshot: SyncStatusSnapshot) => void>();

  public initialize(onDataChanged?: () => void): void {
    if (onDataChanged) {
      this.onDataChangedCallback = onDataChanged;
    }

    if (this.initialized || typeof window === 'undefined') return;
    this.initialized = true;

    window.addEventListener('online', () => {
      this.retryAttempts = 0;
      void this.retry();
    });

    window.addEventListener('offline', () => {
      this.state = 'offline';
      this.notifyStatusChanged();
    });

    window.addEventListener('chitflow:local-mutation', () => {
      this.notifyStatusChanged();
      this.scheduleDebouncedPush();
    });
  }

  public getSyncStatus(): SyncStatusSnapshot {
    const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
    return {
      state: !isOnline ? 'offline' : this.state,
      pendingCount: storageService.getPendingSyncCount(),
      lastSyncedAt: this.lastSyncedAt,
      lastError: this.lastError,
      isOnline,
    };
  }

  public subscribe(listener: (snapshot: SyncStatusSnapshot) => void): () => void {
    this.statusListeners.add(listener);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  private notifyStatusChanged(): void {
    const snapshot = this.getSyncStatus();
    this.statusListeners.forEach((listener) => listener(snapshot));
  }

  public async pull(): Promise<SyncStatusSnapshot> {
    return this.enqueue('pull');
  }

  public async push(): Promise<SyncStatusSnapshot> {
    if (storageService.getPendingSyncCount() === 0) {
      return this.getSyncStatus();
    }
    return this.enqueue('push');
  }

  public async sync(): Promise<SyncStatusSnapshot> {
    if (this.pushDebounceTimer) {
      clearTimeout(this.pushDebounceTimer);
      this.pushDebounceTimer = null;
    }
    return this.enqueue('sync');
  }

  public async retry(): Promise<SyncStatusSnapshot> {
    return this.sync();
  }

  private scheduleDebouncedPush(): void {
    if (this.pushDebounceTimer) {
      clearTimeout(this.pushDebounceTimer);
    }
    this.pushDebounceTimer = setTimeout(() => {
      this.pushDebounceTimer = null;
      void this.push();
    }, 600);
  }

  private scheduleRetry(): void {
    if (typeof window === 'undefined') return;
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
    }
    const delayMs = Math.min(30000, 2000 * Math.pow(2, this.retryAttempts));
    this.retryAttempts += 1;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (navigator.onLine && storageService.getPendingSyncCount() > 0) {
        void this.push();
      }
    }, delayMs);
  }

  private operationCovers(active: SyncOperation, requested: SyncOperation): boolean {
    if (active === 'sync' || active === requested) return true;
    return false;
  }

  private mergeOperation(
    queued: SyncOperation | null,
    requested: SyncOperation
  ): SyncOperation {
    if (!queued) return requested;
    if (queued === requested) return queued;
    return 'sync';
  }

  private enqueue(operation: SyncOperation): Promise<SyncStatusSnapshot> {
    if (this.inFlight && this.activeOperation) {
      if (this.operationCovers(this.activeOperation, operation)) {
        return this.inFlight;
      }
      this.queuedOperation = this.mergeOperation(this.queuedOperation, operation);
      return new Promise((resolve) => {
        this.queuedResolvers.push(resolve);
      });
    }
    return this.start(operation);
  }

  private start(operation: SyncOperation): Promise<SyncStatusSnapshot> {
    const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
    if (!isOnline) {
      this.state = 'offline';
      this.lastError = 'Device is offline. Changes are saved locally in SQLite.';
      this.notifyStatusChanged();
      return Promise.resolve(this.getSyncStatus());
    }

    this.state = 'syncing';
    this.lastError = null;
    this.activeOperation = operation;
    this.notifyStatusChanged();

    const run = (async () => {
      let pulledData = false;
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!session) {
          this.state = 'idle';
          this.notifyStatusChanged();
          return this.getSyncStatus();
        }

        if (operation === 'pull') {
          await pullAllFromSupabase();
          pulledData = true;
        } else if (operation === 'push') {
          await pushAllPendingToSupabase();
        } else {
          await pullAllFromSupabase();
          pulledData = true;
          await pushAllPendingToSupabase();
        }
        this.onDataChangedCallback?.();
        this.state = 'idle';
        this.lastSyncedAt = new Date().toISOString();
        this.lastError = null;
        this.retryAttempts = 0;
        this.notifyStatusChanged();
      } catch (error) {
        if (pulledData) {
          this.onDataChangedCallback?.();
        }
        const message = error instanceof Error ? error.message : 'Cloud synchronization failed.';
        if (import.meta.env.DEV) {
          console.error('[syncManager] Cloud synchronization failed', {
            operation,
            error: message,
          });
        }
        this.state = typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error';
        this.lastError = message;
        this.notifyStatusChanged();
        this.scheduleRetry();
      } finally {
        this.inFlight = null;
        this.activeOperation = null;
        this.flushQueued();
      }

      return this.getSyncStatus();
    })();

    this.inFlight = run;
    return run;
  }

  private flushQueued(): void {
    if (this.inFlight || !this.queuedOperation) return;
    const nextOperation = this.queuedOperation;
    const resolvers = this.queuedResolvers;
    this.queuedOperation = null;
    this.queuedResolvers = [];
    void this.start(nextOperation).then((snapshot) => {
      resolvers.forEach((resolve) => resolve(snapshot));
    });
  }
}

export const syncManager = new SyncManager();
