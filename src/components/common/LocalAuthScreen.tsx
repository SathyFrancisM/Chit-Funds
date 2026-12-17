import React, { FormEvent, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  LockKeyhole,
  LogIn,
  Mail,
  RefreshCw,
  UserPlus,
  UserRound,
} from 'lucide-react';
import { CompanyProfile, UserProfile } from '../../types';
import { BRAND_NAME, BRAND_NAME_TAMIL } from '../../utils/brand';
import { supabase } from '../../lib/supabase';
import {
  completeOwnerCompanySetup,
  resolveSupabaseAuthState,
  SupabaseAuthContext,
} from '../../services/supabaseauth';
import { syncManager } from '../../services/syncManager';
import { useLanguage } from '../../context/LanguageContext';

export type InitialAuthScreenNotice = 'none' | 'expired_link' | 'auth_callback_error' | 'missing_profile';

interface LocalAuthScreenProps {
  company: CompanyProfile;
  users?: UserProfile[];
  initialNotice?: InitialAuthScreenNotice;
  initialEmail?: string;
  onAuthenticated: (context: SupabaseAuthContext) => void;
}

type AuthMode = 'login' | 'signup' | 'setup' | 'forgot' | 'expired' | 'verify_pending';

const LAST_AUTH_EMAIL_KEY = 'chitflow_last_auth_email';

function readStoredEmail(fallback?: string): string {
  if (fallback) return fallback;
  try {
    return window.sessionStorage.getItem(LAST_AUTH_EMAIL_KEY) || '';
  } catch {
    return '';
  }
}

function saveStoredEmail(email: string): void {
  try {
    if (email) {
      window.sessionStorage.setItem(LAST_AUTH_EMAIL_KEY, email);
    }
  } catch {
    // Ignore storage errors
  }
}

function mapAuthErrorMessage(rawMessage: string, fallback: string): string {
  const msg = rawMessage.toLowerCase();
  if (msg.includes('invalid login credentials')) {
    return 'Email or password is incorrect.';
  }
  if (msg.includes('email not confirmed')) {
    return 'Please verify your email before signing in.';
  }
  if (msg.includes('otp_expired') || msg.includes('expired')) {
    return 'Your verification link has expired. Request a new verification email.';
  }
  if (msg.includes('user already registered') || msg.includes('already exists')) {
    return 'This email is already registered. Please sign in instead.';
  }
  if (msg.includes('password') && (msg.includes('weak') || msg.includes('least'))) {
    return 'Password must be at least 8 characters long.';
  }
  if (msg.includes('invalid email') || msg.includes('unable to validate email')) {
    return 'Please enter a valid email address.';
  }
  if (msg.includes('network') || msg.includes('fetch') || msg.includes('failed to fetch')) {
    return "You're offline. Your local data is still available.";
  }
  if (msg.includes('rate limit') || msg.includes('too many requests')) {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  if (
    msg.includes('account setup is incomplete') ||
    msg.includes('not linked to a company') ||
    msg.includes('currently inactive') ||
    msg.includes('registration number already exists')
  ) {
    return rawMessage;
  }
  return fallback;
}

export const LocalAuthScreen: React.FC<LocalAuthScreenProps> = ({
  company,
  initialNotice = 'none',
  initialEmail = '',
  onAuthenticated,
}) => {
  const { language, setLanguage, t } = useLanguage();
  const [mode, setMode] = useState<AuthMode>(() => {
    if (initialNotice === 'expired_link') return 'expired';
    if (initialNotice === 'missing_profile') return 'setup';
    return 'login';
  });

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState(() => readStoredEmail(initialEmail));
  const [companyName, setCompanyName] = useState(BRAND_NAME);
  const [registrationNo, setRegistrationNo] = useState('');
  const [companyPhone, setCompanyPhone] = useState('');
  const [companyAddress, setCompanyAddress] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [error, setError] = useState(() =>
    initialNotice === 'auth_callback_error'
      ? 'Your verification link could not be completed. Please sign in or request a new link.'
      : initialNotice === 'missing_profile'
      ? 'Please complete your company setup to continue.'
      : ''
  );
  const [successMessage, setSuccessMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showBrandSplash, setShowBrandSplash] = useState(true);

  useEffect(() => {
    const timer = window.setTimeout(() => setShowBrandSplash(false), 3000);
    return () => window.clearTimeout(timer);
  }, []);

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

    saveStoredEmail(trimmedEmail);
    setIsSubmitting(true);
    try {
      const { data, error: authError } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (authError) {
        setError(mapAuthErrorMessage(authError.message, t('Email or password is incorrect.')));
        return;
      }

      if (!data.user) {
        setError(t('Unable to sign in. Please try again.'));
        return;
      }

      const resolution = await resolveSupabaseAuthState();
      if (resolution.status === 'missing_profile') {
        setFullName(resolution.fullName);
        setMode('setup');
        setError('');
        return;
      }
      if (resolution.status === 'inactive_profile') {
        await supabase.auth.signOut();
        setError(t('Your account is currently inactive. Please contact your administrator.'));
        return;
      }
      if (resolution.status === 'missing_company') {
        await supabase.auth.signOut();
        setError(t('Your account is not linked to a company.'));
        return;
      }
      if (resolution.status !== 'authenticated') {
        setError(t('Unable to sign in. Please try again.'));
        return;
      }

      await syncManager.sync();
      onAuthenticated({
        user: resolution.user,
        company: resolution.company,
      });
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

    saveStoredEmail(trimmedEmail);
    setIsSubmitting(true);
    try {
      const redirectUrl = window.location.origin;

      const { data, error: signUpError } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          data: {
            full_name: trimmedName,
          },
          emailRedirectTo: redirectUrl,
        },
      });

      if (signUpError) {
        setError(mapAuthErrorMessage(signUpError.message, t('Unable to create your account. Please try again.')));
        return;
      }

      // Empty identities means an account with this email already exists
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setError(t('This email is already registered. Please sign in instead.'));
        return;
      }

      if (data.session) {
        const resolution = await resolveSupabaseAuthState();
        if (resolution.status === 'authenticated') {
          await syncManager.sync();
          onAuthenticated({
            user: resolution.user,
            company: resolution.company,
          });
          return;
        }
        if (resolution.status === 'missing_profile') {
          setFullName(resolution.fullName);
          setMode('setup');
          setError('');
          return;
        }
      }

      setPassword('');
      setConfirmPassword('');
      setMode('verify_pending');
      setSuccessMessage(t('Account created successfully. Please verify your email.'));
    } catch (reason) {
      const raw = reason instanceof Error ? reason.message : '';
      setError(mapAuthErrorMessage(raw, t('Unable to create your account. Please try again.')));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCompleteSetup = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');

    if (fullName.trim().length < 2) {
      setError(t('Please enter your full name (at least 2 characters).'));
      return;
    }
    if (!companyName.trim() || !registrationNo.trim() || !companyPhone.trim() || !companyAddress.trim()) {
      setError(t('Please complete all company details.'));
      return;
    }

    setIsSubmitting(true);
    try {
      const context = await completeOwnerCompanySetup({
        companyName: companyName.trim(),
        registrationNo: registrationNo.trim(),
        phone: companyPhone.trim(),
        address: companyAddress.trim(),
        fullName: fullName.trim(),
      });
      await syncManager.sync();
      onAuthenticated(context);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('Unable to complete company setup.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendVerification = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    setError('');
    setSuccessMessage('');

    const trimmedEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError(t('Please enter a valid email address.'));
      return;
    }

    saveStoredEmail(trimmedEmail);
    setIsSubmitting(true);
    try {
      const { error: resendError } = await supabase.auth.resend({
        type: 'signup',
        email: trimmedEmail,
        options: {
          emailRedirectTo: window.location.origin,
        },
      });

      if (resendError) {
        setError(mapAuthErrorMessage(resendError.message, t('Unable to resend verification email. Please try again.')));
        return;
      }

      setSuccessMessage(t('A new verification email has been sent. Please check your inbox.'));
    } catch (reason) {
      const raw = reason instanceof Error ? reason.message : '';
      setError(mapAuthErrorMessage(raw, t('Unable to resend verification email. Please try again.')));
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

    saveStoredEmail(trimmedEmail);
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

  const displayCompanyName = BRAND_NAME;

  const subtitle =
    mode === 'login'
      ? t('Sign in to your account')
      : mode === 'signup'
      ? t('Create a new account')
      : mode === 'setup'
      ? t('Complete company setup')
      : mode === 'forgot'
      ? t('Reset your password')
      : mode === 'expired'
      ? t('Verification link expired')
      : mode === 'verify_pending'
      ? t('Verify your email')
      : t('Sign in to your account');

  if (showBrandSplash) {
    return (
      <main className="brand-splash brand-splash--intro relative min-h-screen flex flex-col items-center justify-center overflow-hidden px-6 text-center text-white">
        <div className="brand-splash-sparkles" aria-hidden="true">
          {['✦', '✧', '✦', '✧', '✦', '✧', '✦', '✧', '✦', '✧'].map((symbol, index) => (
            <span key={index}>{symbol}</span>
          ))}
        </div>
        <div className="brand-splash-content flex flex-col items-center">
          <div className="brand-logo-sparkle">
            <img
              src="/sri-karpagam-logo.png"
              alt={displayCompanyName}
              className="h-28 w-28 rounded-full object-contain bg-white p-2 shadow-2xl sm:h-36 sm:w-36"
            />
            <div className="brand-logo-sparkles" aria-hidden="true">
              {['✦', '✧', '✦', '✧', '✦', '✧', '✦', '✧', '✦', '✧', '✦', '✧'].map((symbol, index) => (
                <span key={index}>{symbol}</span>
              ))}
            </div>
          </div>
          <h1 className="company-name mt-6 text-2xl sm:text-4xl font-bold tracking-wide">
            {displayCompanyName}
          </h1>
          <p className="mt-2 text-sm sm:text-base text-white/85">
            {BRAND_NAME_TAMIL}
          </p>
        </div>
      </main>
    );
  }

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
            <p className="text-sm text-neutral-600">{subtitle}</p>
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

            <div className="flex justify-end text-xs">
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

        {mode === 'setup' && (
          <form onSubmit={handleCompleteSetup} className="space-y-4" noValidate>
            <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              Your account is signed in, but the company profile has not been created yet.
            </p>

            <label className="block text-sm font-medium text-neutral-700">
              {t('Full Name')}
              <input
                required
                type="text"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2.5 text-sm text-neutral-900"
              />
            </label>

            <label className="block text-sm font-medium text-neutral-700">
              Company Name
              <input
                required
                type="text"
                value={companyName}
                onChange={(event) => setCompanyName(event.target.value)}
                className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2.5 text-sm text-neutral-900"
              />
            </label>

            <label className="block text-sm font-medium text-neutral-700">
              Registration Number
              <input
                required
                type="text"
                value={registrationNo}
                onChange={(event) => setRegistrationNo(event.target.value)}
                className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2.5 text-sm text-neutral-900"
              />
            </label>

            <label className="block text-sm font-medium text-neutral-700">
              Company Phone
              <input
                required
                type="tel"
                value={companyPhone}
                onChange={(event) => setCompanyPhone(event.target.value)}
                className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2.5 text-sm text-neutral-900"
              />
            </label>

            <label className="block text-sm font-medium text-neutral-700">
              Company Address
              <textarea
                required
                rows={2}
                value={companyAddress}
                onChange={(event) => setCompanyAddress(event.target.value)}
                className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2.5 text-sm text-neutral-900"
              />
            </label>

            {error && <AuthError message={error} />}

            <button
              type="submit"
              disabled={isSubmitting}
              className="theme-button-primary w-full rounded-lg px-4 py-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? t('Saving…') : 'Complete Setup'}
            </button>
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

            {error && <AuthError message={error} />}
            {error === 'This email is already registered. Please sign in instead.' && (
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="w-full rounded-lg border border-neutral-300 px-4 py-2.5 text-sm font-medium text-neutral-700 hover:bg-neutral-50 cursor-pointer"
              >
                {t('Go to Login')}
              </button>
            )}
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

        {(mode === 'expired' || mode === 'verify_pending') && (
          <form onSubmit={handleResendVerification} className="space-y-4" noValidate>
            {mode === 'expired' ? (
              <AuthError
                message={t(
                  'Your verification link has expired. Please request a new verification email.'
                )}
              />
            ) : (
              <AuthSuccess
                message={
                  successMessage ||
                  t('Account created successfully. Please verify your email.')
                }
              />
            )}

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
            {mode === 'expired' && successMessage && <AuthSuccess message={successMessage} />}

            <button
              type="submit"
              disabled={isSubmitting}
              className="theme-button-primary flex w-full items-center justify-center gap-2 rounded-lg px-4 py-3 text-sm font-semibold transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`h-4 w-4 ${isSubmitting ? 'animate-spin' : ''}`} />
              {isSubmitting ? t('Sending…') : t('Resend verification email')}
            </button>

            <button
              type="button"
              onClick={() => switchMode('login')}
              className="w-full rounded-lg border border-neutral-300 px-4 py-2.5 text-sm font-medium text-neutral-700 hover:bg-neutral-50 cursor-pointer"
            >
              {t('Back to login')}
            </button>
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
                {t('Back to login')}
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
