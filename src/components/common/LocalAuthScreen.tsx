import React, { FormEvent, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  LockKeyhole,
  LogIn,
  Mail,
  UserPlus,
  UserRound,
} from 'lucide-react';
import { CompanyProfile, UserProfile } from '../../types';
import { supabase } from '../../lib/supabase';
import { getSupabaseAuthContext } from '../../services/supabaseauth';
import { syncManager } from '../../services/syncManager';
import { useLanguage } from '../../context/LanguageContext';

interface LocalAuthScreenProps {
  company: CompanyProfile;
  users?: UserProfile[];
  onAuthenticated: (user: UserProfile) => void;
}

type AuthMode = 'login' | 'signup' | 'forgot';

function mapAuthErrorMessage(rawMessage: string, fallback: string): string {
  const msg = rawMessage.toLowerCase();
  if (msg.includes('invalid login credentials')) {
    return 'Incorrect email or password. Please try again.';
  }
  if (msg.includes('email not confirmed')) {
    return 'Please verify your email address before signing in.';
  }
  if (msg.includes('user already registered') || msg.includes('already exists')) {
    return 'An account with this email already exists. Please sign in instead.';
  }
  if (msg.includes('password') && (msg.includes('weak') || msg.includes('least'))) {
    return 'Password must be at least 8 characters long.';
  }
  if (msg.includes('invalid email') || msg.includes('unable to validate email')) {
    return 'Please enter a valid email address.';
  }
  if (msg.includes('network') || msg.includes('fetch') || msg.includes('failed to fetch')) {
    return 'Unable to connect. Please check your internet connection and try again.';
  }
  if (msg.includes('rate limit') || msg.includes('too many requests')) {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  if (msg.includes('does not have an active user profile') || msg.includes('not linked to a company')) {
    return rawMessage;
  }
  return fallback;
}

export const LocalAuthScreen: React.FC<LocalAuthScreenProps> = ({
  company,
  onAuthenticated,
}) => {
  const { language, setLanguage, t } = useLanguage();
  const [mode, setMode] = useState<AuthMode>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [rememberSession, setRememberSession] = useState(true);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setError('');
    setSuccessMessage('');
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
  };

  const handleLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setSuccessMessage('');

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError(t('Please enter a valid email address.'));
      return;
    }
    if (!password) {
      setError(t('Please enter your password.'));
      return;
    }

    setIsSubmitting(true);
    try {
      const { data, error: authError } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (authError) {
        setError(mapAuthErrorMessage(authError.message, t('Unable to sign in. Please check your credentials and try again.')));
        return;
      }

      if (!data.user) {
        setError(t('Unable to sign in. Please try again.'));
        return;
      }

      const authContext = await getSupabaseAuthContext();
      await syncManager.sync();
      onAuthenticated(authContext.user);
    } catch (reason) {
      const raw = reason instanceof Error ? reason.message : '';
      setError(mapAuthErrorMessage(raw, t('Unable to sign in. Please try again.')));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignUp = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setSuccessMessage('');

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();

    if (trimmedName.length < 2) {
      setError(t('Please enter your full name (at least 2 characters).'));
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError(t('Please enter a valid email address.'));
      return;
    }
    if (password.length < 8) {
      setError(t('Password must be at least 8 characters long.'));
      return;
    }
    if (password !== confirmPassword) {
      setError(t('Passwords do not match.'));
      return;
    }

    setIsSubmitting(true);
    try {
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          data: {
            full_name: trimmedName,
          },
        },
      });

      if (signUpError) {
        setError(mapAuthErrorMessage(signUpError.message, t('Unable to create your account. Please try again.')));
        return;
      }

      // Supabase returns an empty identities array when email already exists with confirmation enabled
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setError(t('An account with this email already exists. Please sign in instead.'));
        return;
      }

      setSuccessMessage(
        t(
          'Account created successfully. Please verify your email if prompted, and contact your company administrator to link your account before signing in.'
        )
      );
      setPassword('');
      setConfirmPassword('');
    } catch (reason) {
      const raw = reason instanceof Error ? reason.message : '';
      setError(mapAuthErrorMessage(raw, t('Unable to create your account. Please try again.')));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleForgotPassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setSuccessMessage('');

    const trimmedEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError(t('Please enter a valid email address.'));
      return;
    }

    setIsSubmitting(true);
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
        redirectTo: window.location.origin,
      });

      if (resetError) {
        setError(mapAuthErrorMessage(resetError.message, t('Unable to send reset instructions. Please try again.')));
        return;
      }

      setSuccessMessage(
        t('If an account exists for that email address, password reset instructions have been sent.')
      );
    } catch (reason) {
      const raw = reason instanceof Error ? reason.message : '';
      setError(mapAuthErrorMessage(raw, t('Unable to send reset instructions. Please try again.')));
    } finally {
      setIsSubmitting(false);
    }
  };

  const displayCompanyName = company.name || 'SRI KARPAGAM SMALL SAVINGS';

  return (
    <main className="brand-splash min-h-screen flex items-center justify-center px-4 py-8 sm:px-6">
      <section className="auth-card relative w-full max-w-md rounded-2xl border border-white/40 bg-white/95 p-6 shadow-2xl backdrop-blur sm:p-8">
        {/* Language Toggle */}
        <div className="mb-4 flex justify-end">
          <div className="flex items-center rounded-lg border border-neutral-200 bg-neutral-50 p-0.5 text-xs font-bold">
            <button
              type="button"
              onClick={() => setLanguage('en')}
              className={`px-2 py-1 rounded-md transition-all cursor-pointer ${
                language === 'en' ? 'bg-[#111111] text-white' : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => setLanguage('ta')}
              className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                language === 'ta' ? 'bg-[#111111] text-white' : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              தமிழ்
            </button>
          </div>
        </div>

        {/* Brand Header */}
        <div className="mb-6 flex items-center gap-3">
          <img
            src="/sri-karpagam-logo.png"
            alt={displayCompanyName}
            className="h-14 w-14 shrink-0 rounded-full object-contain"
          />
          <div className="min-w-0">
            <h1 data-no-translate="true" className="company-name text-lg font-bold text-neutral-900 sm:text-xl">
              {displayCompanyName}
            </h1>
            <p className="text-sm text-neutral-600">
              {mode === 'login'
                ? t('Sign in to your account')
                : mode === 'signup'
                ? t('Create a new account')
                : t('Reset your password')}
            </p>
          </div>
        </div>

        {mode === 'login' && (
          <form onSubmit={handleLogin} className="space-y-4" noValidate>
            <label className="block text-sm font-medium text-neutral-700">
              {t('Email')}
              <span className="relative mt-1 block">
                <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                <input
                  required
                  type="email"
                  autoComplete="email"
                  placeholder="name@company.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="w-full rounded-lg border border-neutral-300 py-2.5 pl-10 pr-3 text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </span>
            </label>

            <label className="block text-sm font-medium text-neutral-700">
              {t('Password')}
              <span className="relative mt-1 block">
                <LockKeyhole className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                <input
                  required
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="w-full rounded-lg border border-neutral-300 py-2.5 pl-10 pr-10 text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 cursor-pointer"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </span>
            </label>

            <div className="flex items-center justify-between text-xs">
              <label className="flex items-center gap-2 text-neutral-600 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberSession}
                  onChange={(event) => setRememberSession(event.target.checked)}
                  className="h-3.5 w-3.5 rounded border-neutral-300 accent-[#111111]"
                />
                <span>{t('Remember session')}</span>
              </label>
              <button
                type="button"
                onClick={() => switchMode('forgot')}
                className="font-medium text-indigo-700 hover:text-indigo-900 cursor-pointer"
              >
                {t('Forgot password?')}
              </button>
            </div>

            {error && <AuthError message={error} />}
            {successMessage && <AuthSuccess message={successMessage} />}

            <button
              type="submit"
              disabled={isSubmitting}
              className="theme-button-primary flex w-full items-center justify-center gap-2 rounded-lg px-4 py-3 text-sm font-semibold transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
            >
              <LogIn className="h-4 w-4" />
              {isSubmitting ? t('Signing in…') : t('Sign in')}
            </button>

            <p className="text-center text-xs text-neutral-600">
              {t("Don't have an account?")}{' '}
              <button
                type="button"
                onClick={() => switchMode('signup')}
                className="font-semibold text-indigo-700 hover:text-indigo-900 cursor-pointer"
              >
                {t('Sign up')}
              </button>
            </p>
          </form>
        )}

        {mode === 'signup' && (
          <form onSubmit={handleSignUp} className="space-y-4" noValidate>
            <label className="block text-sm font-medium text-neutral-700">
              {t('Full Name')}
              <span className="relative mt-1 block">
                <UserRound className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                <input
                  required
                  type="text"
                  autoComplete="name"
                  placeholder="Enter your full name"
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  className="w-full rounded-lg border border-neutral-300 py-2.5 pl-10 pr-3 text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </span>
            </label>

            <label className="block text-sm font-medium text-neutral-700">
              {t('Email')}
              <span className="relative mt-1 block">
                <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                <input
                  required
                  type="email"
                  autoComplete="email"
                  placeholder="name@company.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="w-full rounded-lg border border-neutral-300 py-2.5 pl-10 pr-3 text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </span>
            </label>

            <label className="block text-sm font-medium text-neutral-700">
              {t('Password')}
              <span className="relative mt-1 block">
                <LockKeyhole className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                <input
                  required
                  minLength={8}
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Minimum 8 characters"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="w-full rounded-lg border border-neutral-300 py-2.5 pl-10 pr-10 text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 cursor-pointer"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </span>
            </label>

            <label className="block text-sm font-medium text-neutral-700">
              {t('Confirm Password')}
              <span className="relative mt-1 block">
                <LockKeyhole className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                <input
                  required
                  minLength={8}
                  type={showConfirmPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Re-enter password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  className="w-full rounded-lg border border-neutral-300 py-2.5 pl-10 pr-10 text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 cursor-pointer"
                  aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                >
                  {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </span>
            </label>

            <p className="text-xs leading-5 text-neutral-500">
              {t('New accounts must be approved and linked to a company by an administrator before accessing company data.')}
            </p>

            {error && <AuthError message={error} />}
            {successMessage && <AuthSuccess message={successMessage} />}

            <button
              type="submit"
              disabled={isSubmitting}
              className="theme-button-primary flex w-full items-center justify-center gap-2 rounded-lg px-4 py-3 text-sm font-semibold transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
            >
              <UserPlus className="h-4 w-4" />
              {isSubmitting ? t('Creating account…') : t('Create account')}
            </button>

            <p className="text-center text-xs text-neutral-600">
              {t('Already have an account?')}{' '}
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="font-semibold text-indigo-700 hover:text-indigo-900 cursor-pointer"
              >
                {t('Sign in')}
              </button>
            </p>
          </form>
        )}

        {mode === 'forgot' && (
          <form onSubmit={handleForgotPassword} className="space-y-4" noValidate>
            <p className="text-xs leading-5 text-neutral-600">
              {t('Enter your registered email address and we will send you instructions to reset your password.')}
            </p>

            <label className="block text-sm font-medium text-neutral-700">
              {t('Email')}
              <span className="relative mt-1 block">
                <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                <input
                  required
                  type="email"
                  autoComplete="email"
                  placeholder="name@company.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="w-full rounded-lg border border-neutral-300 py-2.5 pl-10 pr-3 text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </span>
            </label>

            {error && <AuthError message={error} />}
            {successMessage && <AuthSuccess message={successMessage} />}

            <button
              type="submit"
              disabled={isSubmitting}
              className="theme-button-primary flex w-full items-center justify-center gap-2 rounded-lg px-4 py-3 text-sm font-semibold transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
            >
              <KeyRound className="h-4 w-4" />
              {isSubmitting ? t('Sending…') : t('Send reset link')}
            </button>

            <p className="text-center text-xs text-neutral-600">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="font-semibold text-indigo-700 hover:text-indigo-900 cursor-pointer"
              >
                {t('Back to sign in')}
              </button>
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

const AuthSuccess: React.FC<{ message: string }> = ({ message }) => (
  <div role="status" className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
    <span>{message}</span>
  </div>
);
