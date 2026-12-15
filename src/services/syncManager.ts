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

class SyncManager {
  private initialized = false;
  private state: SyncEngineState = 'idle';
  private lastSyncedAt: string | null = null;
  private lastError: string | null = null;
  private inFlight: Promise<SyncStatusSnapshot> | null = null;
  private pushDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private retryAttempts = 0;
  private onDataChangedCallback: (() => void) | null = null;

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
    });

    window.addEventListener('chitflow:local-mutation', () => {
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

  public async pull(): Promise<SyncStatusSnapshot> {
    return this.runExclusive(async () => {
      await pullAllFromSupabase();
      this.onDataChangedCallback?.();
    });
  }

  public async push(): Promise<SyncStatusSnapshot> {
    return this.runExclusive(async () => {
      await pushAllPendingToSupabase();
      this.onDataChangedCallback?.();
    });
  }

  public async sync(): Promise<SyncStatusSnapshot> {
    return this.runExclusive(async () => {
      await pullAllFromSupabase();
      await pushAllPendingToSupabase();
      this.onDataChangedCallback?.();
    });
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

  private async runExclusive(work: () => Promise<void>): Promise<SyncStatusSnapshot> {
    if (this.inFlight) {
      return this.inFlight;
    }

    const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
    if (!isOnline) {
      this.state = 'offline';
      this.lastError = 'Device is offline. Changes are saved locally in SQLite.';
      return this.getSyncStatus();
    }

    this.state = 'syncing';
    this.lastError = null;

    const run = (async () => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!session) {
          this.state = 'idle';
          return this.getSyncStatus();
        }

        await work();
        this.state = 'idle';
        this.lastSyncedAt = new Date().toISOString();
        this.lastError = null;
        this.retryAttempts = 0;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Cloud synchronization failed.';
        this.state = typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error';
        this.lastError = message;
        this.scheduleRetry();
      } finally {
        this.inFlight = null;
      }

      return this.getSyncStatus();
    })();

    this.inFlight = run;
    return run;
  }
}

export const syncManager = new SyncManager();
