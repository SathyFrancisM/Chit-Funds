const STORAGE_KEY = 'sri-karpagam-local-credentials-v1';
const PBKDF2_ITERATIONS = 310_000;
const PASSWORD_MIN_LENGTH = 8;

export interface LocalAccountInput {
  userId: string;
  username: string;
  password: string;
}

interface StoredCredential {
  userId: string;
  username: string;
  normalizedUsername: string;
  salt: string;
  hash: string;
}

function getCredentials(): StoredCredential[] {
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) return [];

  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) {
    throw new Error('Local sign-in data is invalid. Clear this browser’s local sign-in data and set up accounts again.');
  }

  return parsed.map((item): StoredCredential => {
    if (
      !item ||
      typeof item.userId !== 'string' ||
      typeof item.username !== 'string' ||
      typeof item.normalizedUsername !== 'string' ||
      typeof item.salt !== 'string' ||
      typeof item.hash !== 'string'
    ) {
      throw new Error('Local sign-in data is invalid. Clear this browser’s local sign-in data and set up accounts again.');
    }

    return item;
  });
}

function requireWebCrypto(): Crypto {
  if (!window.crypto?.subtle) {
    throw new Error('Secure password storage is unavailable in this browser. Open the app on localhost or a secure connection.');
  }
  return window.crypto;
}

function encodeBytes(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function decodeBytes(value: string): Uint8Array<ArrayBuffer> {
  if (!/^(?:[0-9a-f]{2})+$/i.test(value)) {
    throw new Error('Local sign-in data is invalid. Clear this browser’s local sign-in data and set up accounts again.');
  }
  return new Uint8Array(value.match(/.{2}/g)!.map((byte) => parseInt(byte, 16)));
}

async function hashPassword(password: string, salt: Uint8Array<ArrayBuffer>): Promise<string> {
  const cryptoApi = requireWebCrypto();
  const key = await cryptoApi.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const hash = await cryptoApi.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    key,
    256
  );
  return encodeBytes(new Uint8Array(hash));
}

function normalizeUsername(username: string): string {
  return username.trim().toLocaleLowerCase();
}

function validateAccount(account: LocalAccountInput): void {
  if (!account.userId.trim()) throw new Error('Every sign-in account must be linked to a user profile.');
  if (normalizeUsername(account.username).length < 3) {
    throw new Error('Usernames must contain at least 3 characters.');
  }
  if (account.password.length < PASSWORD_MIN_LENGTH) {
    throw new Error(`Passwords must contain at least ${PASSWORD_MIN_LENGTH} characters.`);
  }
}

async function createCredential(account: LocalAccountInput): Promise<StoredCredential> {
  validateAccount(account);
  const salt = requireWebCrypto().getRandomValues(new Uint8Array(16));
  return {
    userId: account.userId,
    username: account.username.trim(),
    normalizedUsername: normalizeUsername(account.username),
    salt: encodeBytes(salt),
    hash: await hashPassword(account.password, salt),
  };
}

function assertUniqueAccounts(accounts: StoredCredential[]): void {
  const usernames = new Set<string>();
  const userIds = new Set<string>();

  accounts.forEach((account) => {
    if (usernames.has(account.normalizedUsername)) {
      throw new Error(`The username "${account.username}" is already in use.`);
    }
    if (userIds.has(account.userId)) {
      throw new Error('A user profile can only have one sign-in account.');
    }
    usernames.add(account.normalizedUsername);
    userIds.add(account.userId);
  });
}

export const localAuthService = {
  hasAccounts(): boolean {
    return getCredentials().length > 0;
  },

  isUsernameAvailable(username: string): boolean {
    const normalized = normalizeUsername(username);
    return !getCredentials().some((account) => account.normalizedUsername === normalized);
  },

  async setupAccounts(accounts: LocalAccountInput[]): Promise<void> {
    if (accounts.length === 0) throw new Error('Create at least one sign-in account.');
    const credentials = await Promise.all(accounts.map(createCredential));
    assertUniqueAccounts(credentials);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(credentials));
  },

  async addAccount(account: LocalAccountInput): Promise<void> {
    const credentials = getCredentials();
    const newCredential = await createCredential(account);
    const updatedCredentials = [...credentials, newCredential];
    assertUniqueAccounts(updatedCredentials);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updatedCredentials));
  },

  removeAccount(userId: string): void {
    const updatedCredentials = getCredentials().filter((account) => account.userId !== userId);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updatedCredentials));
  },

  async verify(username: string, password: string): Promise<string | null> {
    const normalized = normalizeUsername(username);
    const credential = getCredentials().find((account) => account.normalizedUsername === normalized);
    if (!credential) return null;

    const actualHash = await hashPassword(password, decodeBytes(credential.salt));
    const expectedBytes = decodeBytes(credential.hash);
    const actualBytes = decodeBytes(actualHash);
    if (expectedBytes.length !== actualBytes.length) return null;

    let difference = 0;
    for (let index = 0; index < expectedBytes.length; index += 1) {
      difference |= expectedBytes[index] ^ actualBytes[index];
    }
    return difference === 0 ? credential.userId : null;
  },
};
