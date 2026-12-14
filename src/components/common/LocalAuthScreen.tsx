import React, { FormEvent, useEffect, useState } from 'react';
import { AlertCircle, LockKeyhole, LogIn, UserRound } from 'lucide-react';
import { CompanyProfile, UserProfile } from '../../types';
import { localAuthService, LocalAccountInput } from '../../services/localAuth';
import { supabase } from '../../lib/supabase';
import { getSupabaseAuthContext } from '../../services/supabaseauth';
import { syncCompanyFromSupabase } from '../../services/supabaseSync';

interface LocalAuthScreenProps {
  company: CompanyProfile;
  users: UserProfile[];
  onAuthenticated: (user: UserProfile) => void;
}

interface AccountDraft extends LocalAccountInput {
  fullName: string;
  role: UserProfile['role'];
}

type ScreenMode = 'splash' | 'setup' | 'login';

const initialAccountDrafts = (users: UserProfile[]): AccountDraft[] =>
  users.filter((user) => user.is_active).map((user) => ({
    userId: user.id,
    fullName: user.full_name,
    role: user.role,
    username: user.email.includes('@') ? user.email.split('@')[0] : user.email,
    password: '',
  }));

export const LocalAuthScreen: React.FC<LocalAuthScreenProps> = ({
  company,
  users,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<ScreenMode>('splash');
  const [setupAccounts, setSetupAccounts] = useState<AccountDraft[]>(() => initialAccountDrafts(users));
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setMode('login');
    }, 3000);

    return () => window.clearTimeout(timer);
  }, []);

  const handleSetupChange = (index: number, field: 'username' | 'password', value: string) => {
    setSetupAccounts((current) => current.map((account, accountIndex) =>
      accountIndex === index ? { ...account, [field]: value } : account
    ));
  };

  const handleSetup = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');

    if (!users.some((user) => user.is_active && user.role === 'owner')) {
      setError('At least one active Owner profile is required before sign-in can be set up.');
      return;
    }

    setIsSubmitting(true);
    try {
      await localAuthService.setupAccounts(setupAccounts);
      setSetupAccounts((current) => current.map((account) => ({ ...account, password: '' })));
      setUsername(setupAccounts[0]?.username || '');
      setMode('login');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save local sign-in accounts.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLogin = async (event: FormEvent<HTMLFormElement>) => {
  event.preventDefault();
  setError('');
  setIsSubmitting(true);

  try {
    const loginEmail = username.trim();

    const { data, error: authError } =
      await supabase.auth.signInWithPassword({
        email: loginEmail,
        password,
      });

    if (authError) {
      console.error('Supabase Auth Error:', authError);

      setError(
        `${authError.message} (${authError.status ?? 'unknown'})`
      );
      return;
    }

    if (!data.user) {
      setError(
        'Supabase login succeeded, but no user session was returned.'
      );
      return;
    }

    console.log('Supabase Auth user:', data.user);

    // Load user + company from Supabase
   const authContext = await getSupabaseAuthContext();

console.log('Supabase user profile:', authContext.user);
console.log('Supabase company:', authContext.company);

await syncCompanyFromSupabase();

onAuthenticated(authContext.user); 
  } catch (reason) {
    console.error('Login error:', reason);

    setError(
      reason instanceof Error
        ? reason.message
        : 'Could not sign in with Supabase.'
    );
  } finally {
    setIsSubmitting(false);
  }
};
  if (mode === 'splash') {
    return (
      <main className="brand-splash brand-splash--intro relative min-h-screen flex flex-col items-center justify-center overflow-hidden px-6 text-center text-white">
        <div className="brand-splash-sparkles" aria-hidden="true">
          <span>✦</span>
          <span>✧</span>
          <span>✦</span>
          <span>✧</span>
          <span>✦</span>
          <span>✧</span>
          <span>✦</span>
          <span>✧</span>
          <span>✦</span>
          <span>✧</span>
        </div>
        <div className="brand-splash-content flex flex-col items-center">
          <div className="brand-logo-sparkle">
            <img
              src="/sri-karpagam-logo.png"
              alt=""
              className="h-28 w-28 rounded-full object-contain bg-white p-2 shadow-2xl sm:h-36 sm:w-36"
            />
            <div className="brand-logo-sparkles" aria-hidden="true">
              <span>✦</span>
              <span>✧</span>
              <span>✦</span>
              <span>✧</span>
              <span>✦</span>
              <span>✧</span>
              <span>✦</span>
              <span>✧</span>
              <span>✦</span>
              <span>✧</span>
              <span>✦</span>
              <span>✧</span>
            </div>
          </div>
          <h1 className="company-name mt-6 text-2xl sm:text-4xl font-bold tracking-wide">
            {company.name || 'SRI KARPAGAM SMALL SAVINGS'}
          </h1>
          <p className="mt-2 text-sm sm:text-base text-white/85">
            ஸ்ரீ கற்பகம் சிறுசேமிப்புத் திட்டம்
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="brand-splash min-h-screen flex items-center justify-center px-4 py-8 sm:px-6">
      <section className="auth-card relative w-full max-w-xl rounded-2xl border border-white/40 bg-white/95 p-5 shadow-2xl backdrop-blur sm:p-8">
        <div className="auth-card-sparkles" aria-hidden="true">
          <span>✦</span>
          <span>✧</span>
          <span>✦</span>
          <span>✧</span>
          <span>✦</span>
          <span>✧</span>
          <span>✦</span>
          <span>✧</span>
        </div>
        <div className="mb-6 flex items-center gap-3">
          <div className="brand-logo-sparkle">
            <img
              src="/sri-karpagam-logo.png"
              alt=""
              className="h-14 w-14 shrink-0 rounded-full object-contain"
            />
            <div className="brand-logo-sparkles" aria-hidden="true">
              <span>✦</span>
              <span>✧</span>
              <span>✦</span>
              <span>✧</span>
              <span>✦</span>
              <span>✧</span>
              <span>✦</span>
              <span>✧</span>
            </div>
          </div>
          <div className="min-w-0">
            <h1 className="company-name text-lg font-bold text-neutral-900 sm:text-xl">{company.name}</h1>
            <p className="text-sm text-neutral-600">
              {mode === 'setup' ? 'First-time local account setup' : 'Sign in to continue'}
            </p>
          </div>
        </div>

        {mode === 'setup' ? (
          <form onSubmit={handleSetup} className="space-y-4">
            <p className="text-sm leading-6 text-neutral-700">
              Create a username and password for each active operator. Passwords are stored as salted hashes in this browser.
            </p>
            <div className="max-h-[48vh] space-y-3 overflow-y-auto pr-1">
              {setupAccounts.map((account, index) => (
                <fieldset key={account.userId} className="rounded-xl border border-neutral-200 p-3 sm:p-4">
                  <legend className="px-1 text-sm font-semibold text-neutral-800">
                    {account.fullName} · {account.role}
                  </legend>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block text-xs font-medium text-neutral-700">
                      Username
                      <input
                        required
                        minLength={3}
                        autoComplete="username"
                        value={account.username}
                        onChange={(event) => handleSetupChange(index, 'username', event.target.value)}
                        className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </label>
                    <label className="block text-xs font-medium text-neutral-700">
                      Password (8+ characters)
                      <input
                        required
                        minLength={8}
                        type="password"
                        autoComplete="new-password"
                        value={account.password}
                        onChange={(event) => handleSetupChange(index, 'password', event.target.value)}
                        className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </label>
                  </div>
                </fieldset>
              ))}
            </div>
            <p className="text-xs leading-5 text-neutral-500">
              This local sign-in protects the app in this browser only. It is not server-side authentication and does not protect the device or database from someone with local access.
            </p>
            {error && <AuthError message={error} />}
            <button
              type="submit"
              disabled={isSubmitting || setupAccounts.length === 0}
              className="theme-button-primary flex w-full items-center justify-center gap-2 rounded-lg px-4 py-3 text-sm font-semibold transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <LockKeyhole className="h-4 w-4" />
              {isSubmitting ? 'Saving accounts…' : 'Save accounts and continue'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleLogin} className="space-y-4">
            <label className="block text-sm font-medium text-neutral-700">
              Email
              <span className="relative mt-1 block">
                <UserRound className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                <input
                  required
                  autoComplete="email"
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  className="w-full rounded-lg border border-neutral-300 py-2.5 pl-10 pr-3 text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </span>
            </label>
            <label className="block text-sm font-medium text-neutral-700">
              Password
              <span className="relative mt-1 block">
                <LockKeyhole className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                <input
                  required
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="w-full rounded-lg border border-neutral-300 py-2.5 pl-10 pr-3 text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </span>
            </label>
            {error && <AuthError message={error} />}
            <button
              type="submit"
              disabled={isSubmitting}
              className="theme-button-primary flex w-full items-center justify-center gap-2 rounded-lg px-4 py-3 text-sm font-semibold transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <LogIn className="h-4 w-4" />
              {isSubmitting ? 'Signing in…' : 'Sign in'}
            </button>
            <p className="text-center text-xs leading-5 text-neutral-500">
              Sign in securely using your Chit-Funds account.
            </p>
          </form>
        )}
      </section>
    </main>
  );
};

const AuthError: React.FC<{ message: string }> = ({ message }) => (
  <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
    <span>{message}</span>
  </div>
);
