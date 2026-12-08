import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { localAuthService } from './localAuth';

const STORAGE_KEY = 'sri-karpagam-local-credentials-v1';
const entries = new Map<string, string>();

const localStorageMock = {
  getItem: (key: string) => entries.get(key) ?? null,
  setItem: (key: string, value: string) => {
    entries.set(key, value);
  },
  removeItem: (key: string) => {
    entries.delete(key);
  },
  clear: () => entries.clear(),
  key: (index: number) => Array.from(entries.keys())[index] ?? null,
  get length() {
    return entries.size;
  },
};

describe('local account sign-in', () => {
  beforeEach(() => {
    entries.clear();
    vi.stubGlobal('window', {
      localStorage: localStorageMock,
      crypto: globalThis.crypto,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('stores password hashes and verifies the linked account', async () => {
    await localAuthService.setupAccounts([
      { userId: 'owner-1', username: 'owner', password: 'strong-pass-123' },
    ]);

    expect(localStorageMock.getItem(STORAGE_KEY)).not.toContain('strong-pass-123');
    expect(await localAuthService.verify('OWNER', 'strong-pass-123')).toBe('owner-1');
    expect(await localAuthService.verify('owner', 'wrong-password')).toBeNull();
  });

  it('rejects duplicate usernames and short passwords', async () => {
    await expect(localAuthService.setupAccounts([
      { userId: 'owner-1', username: 'owner', password: 'strong-pass-123' },
      { userId: 'staff-1', username: 'OWNER', password: 'another-pass-123' },
    ])).rejects.toThrow('already in use');

    await expect(localAuthService.setupAccounts([
      { userId: 'owner-1', username: 'owner', password: 'short' },
    ])).rejects.toThrow('at least 8 characters');
  });
});
