import React, { lazy, Suspense, useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { Sidebar } from './components/common/Sidebar';
import { Header } from './components/common/Header';
import { LocalAuthScreen, InitialAuthScreenNotice } from './components/common/LocalAuthScreen';
import { CreateChitWizardModal } from './components/chits/CreateChitWizardModal';
import { AddMemberModal } from './components/members/AddMemberModal';
import { CsvImportModal } from './components/members/CsvImportModal';
import { MemberProfileModal } from './components/members/MemberProfileModal';
import { MemberLedgerModal } from './components/chits/MemberLedgerModal';
import { AssignMemberModal } from './components/chits/AssignMemberModal';
import { RecordPaymentModal } from './components/payments/RecordPaymentModal';
import { ReceiptModal } from './components/payments/ReceiptModal';
import { ReversalModal } from './components/payments/ReversalModal';
import { AddCashbookEntryModal } from './components/cashbook/AddCashbookEntryModal';
import { NotificationDrawer } from './components/reminders/NotificationDrawer';
import { storageService } from './services/storage';
import { deleteChitCompletely, deleteMembershipCompletely } from './services/supabaseSync';
import { supabase } from './lib/supabase';
import { syncManager } from './services/syncManager';
import { resolveSupabaseAuthState, SupabaseAuthContext } from './services/supabaseauth';
import {
  AppRoute,
  createNavigationUpdate,
  createRouteHistoryState,
  DEFAULT_ROUTE,
  getAppBackAction,
  isSameRoute,
  parseRouteFromHash,
  readRouteHistoryState,
  resolveInitialRoute,
  resolvePopStateRoute,
  routeToHash,
} from './utils/navigation';
import {
  ChitScheme,
  CompanyMember,
  ChitMembership,
  FinancialTransaction,
  UserProfile,
  CompanyProfile,
  NotificationItem,
  PendingChitMember,
} from './types';


const DashboardView = lazy(() =>
  import('./components/dashboard/DashboardView').then((module) => ({ default: module.DashboardView }))
);
const AllChitsView = lazy(() =>
  import('./components/chits/AllChitsView').then((module) => ({ default: module.AllChitsView }))
);
const ChitDetailWorkspace = lazy(() =>
  import('./components/chits/ChitDetailWorkspace').then((module) => ({ default: module.ChitDetailWorkspace }))
);
const LedgerView = lazy(() =>
  import('./components/ledger/LedgerView').then((module) => ({ default: module.LedgerView }))
);
const MasterLedgerView = lazy(() =>
  import('./components/ledger/MasterLedgerView').then((module) => ({ default: module.MasterLedgerView }))
);
const CashbookView = lazy(() =>
  import('./components/cashbook/CashbookView').then((module) => ({ default: module.CashbookView }))
);
const RemindersView = lazy(() =>
  import('./components/reminders/RemindersView').then((module) => ({ default: module.RemindersView }))
);
const SettingsView = lazy(() =>
  import('./components/settings/SettingsView').then((module) => ({ default: module.SettingsView }))
);

const getInitialRoute = (): AppRoute => {
  if (typeof window === 'undefined') return DEFAULT_ROUTE;
  return resolveInitialRoute({
    hash: window.location.hash,
    historyState: window.history.state,
    savedTab: window.sessionStorage.getItem('app-current-tab'),
    savedChitId: window.sessionStorage.getItem('app-selected-chit-id'),
  });
};

const getHistoryDepth = (): number => {
  if (typeof window === 'undefined') return 0;
  return readRouteHistoryState(window.history.state).depth;
};

const readHistoryState = (): Record<string, unknown> => {
  if (typeof window === 'undefined') return {};
  const historyState = window.history.state;
  return historyState && typeof historyState === 'object'
    ? (historyState as Record<string, unknown>)
    : {};
};

export function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() =>
    window.localStorage.getItem('app-theme') === 'dark' ? 'dark' : 'light'
  );

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem('app-theme', theme);
  }, [theme]);

  // Shared browser history navigation state
  const [route, setRoute] = useState<AppRoute>(() => getInitialRoute());
  const routeRef = useRef<AppRoute>(route);
  const navDepthRef = useRef<number>(getHistoryDepth());
  routeRef.current = route;
  const currentTab = route.tab;
  const selectedChitId = route.chitId;
  const [ledgerMemberToOpen, setLedgerMemberToOpen] = useState<string | undefined>();
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');

  // Core Data State from Storage Engine (Empty initial state)
  const [company, setCompany] = useState<CompanyProfile>(() => storageService.getCompanyProfile());
  const [currentUser, setCurrentUser] = useState<UserProfile>(() => storageService.getCurrentUser());
  const [allUsers, setAllUsers] = useState<UserProfile[]>(() => storageService.getAllUsers());
  const [authStatus, setAuthStatus] = useState<'checking' | 'authenticated' | 'unauthenticated' | 'error'>('checking');
  const [authNotice, setAuthNotice] = useState<InitialAuthScreenNotice>('none');
  const [authError, setAuthError] = useState('');
  const [schemes, setSchemes] = useState<ChitScheme[]>(() => storageService.getSchemes());
  const [members, setMembers] = useState<CompanyMember[]>(() => storageService.getMembers());
  const [memberships, setMemberships] = useState<ChitMembership[]>(() => storageService.getMemberships());
  const [transactions, setTransactions] = useState<FinancialTransaction[]>(() => storageService.getTransactions());
  const [notifications, setNotifications] = useState<NotificationItem[]>(() => storageService.getNotifications());

  // Modal states
  const [isCreateChitOpen, setIsCreateChitOpen] = useState(false);
  const [isAddMemberOpen, setIsAddMemberOpen] = useState(false);
  const [isCsvImportOpen, setIsCsvImportOpen] = useState(false);
  const [isRecordPaymentOpen, setIsRecordPaymentOpen] = useState(false);
  const [paymentPreselectedChit, setPaymentPreselectedChit] = useState<string | undefined>();
  const [paymentPreselectedMember, setPaymentPreselectedMember] = useState<string | undefined>();
  const [paymentPreselectedInstallment, setPaymentPreselectedInstallment] = useState<number | undefined>();
  const [paymentEntryMode, setPaymentEntryMode] = useState<'full' | 'partial' | undefined>();
  const [activeEditingTx, setActiveEditingTx] = useState<FinancialTransaction | null>(null);

  const [activeReceiptTx, setActiveReceiptTx] = useState<FinancialTransaction | null>(null);
  const [reversalTargetTx, setReversalTargetTx] = useState<FinancialTransaction | null>(null);
  const [activeProfileMember, setActiveProfileMember] = useState<CompanyMember | null>(null);
  const [activeLedgerTarget, setActiveLedgerTarget] = useState<{ chitId: string; memberId: string } | null>(null);
  const [assignMemberChitId, setAssignMemberChitId] = useState<string | null>(null);
  const [isAddCashbookEntryOpen, setIsAddCashbookEntryOpen] = useState(false);
  const [cashbookTargetChitId, setCashbookTargetChitId] = useState<string | undefined>();
  const [isNotificationDrawerOpen, setIsNotificationDrawerOpen] = useState(false);
  const [deleteSuccessNotice, setDeleteSuccessNotice] = useState('');

  const applyRoute = useCallback((next: AppRoute) => {
    routeRef.current = next;
    setRoute(next);
  }, []);

  const navigate = useCallback((nextRoute: Partial<AppRoute>, options?: { replace?: boolean }) => {
    if (typeof window === 'undefined') return;
    const state = readHistoryState();
    const update = createNavigationUpdate(routeRef.current, nextRoute, state, options);
    if (!update) return;

    if (options?.replace) {
      window.history.replaceState(update.state, '', update.hash);
    } else {
      window.history.pushState(update.state, '', update.hash);
    }
    navDepthRef.current = update.depth;
    applyRoute(update.route);
  }, [applyRoute]);

  const resetToDashboard = useCallback(() => {
    if (typeof window === 'undefined') return;
    const next = DEFAULT_ROUTE;
    const state = readHistoryState();
    window.history.replaceState(
      createRouteHistoryState(state, next, 0),
      '',
      routeToHash(next)
    );
    navDepthRef.current = 0;
    applyRoute(next);
    window.sessionStorage.removeItem('app-current-tab');
    window.sessionStorage.removeItem('app-selected-chit-id');
  }, [applyRoute]);

  const handleAppBack = useCallback(() => {
    if (typeof window === 'undefined') return;
    const action = getAppBackAction(navDepthRef.current, routeRef.current);
    if (!action) return;
    if (action.type === 'history-back') {
      window.history.back();
      return;
    }

    const state = readHistoryState();
    window.history.replaceState(
      createRouteHistoryState(state, action.route, 0),
      '',
      routeToHash(action.route)
    );
    navDepthRef.current = 0;
    applyRoute(action.route);
  }, [applyRoute]);

  useEffect(() => {
    window.sessionStorage.setItem('app-current-tab', route.tab);
    if (route.chitId) {
      window.sessionStorage.setItem('app-selected-chit-id', route.chitId);
    } else {
      window.sessionStorage.removeItem('app-selected-chit-id');
    }
  }, [route]);

  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      const historyState = event.state && typeof event.state === 'object'
        ? event.state
        : {};
      const next = resolvePopStateRoute(historyState, window.location.hash);
      navDepthRef.current = readRouteHistoryState(historyState).depth;
      applyRoute(next);
    };

    const handleHashChange = () => {
      const hashRoute = parseRouteFromHash(window.location.hash);
      if (!hashRoute) return;
      const historyState = window.history.state;
      const stateRoute = readRouteHistoryState(historyState).route;
      if (stateRoute && isSameRoute(stateRoute, hashRoute)) return;
      navDepthRef.current = readRouteHistoryState(historyState).depth;
      applyRoute(hashRoute);
    };

    window.addEventListener('popstate', handlePopState);
    window.addEventListener('hashchange', handleHashChange);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('hashchange', handleHashChange);
    };
  }, [applyRoute]);

  // Sync refresh helper
  const reloadData = useCallback(() => {
    setCompany(storageService.getCompanyProfile());
    setCurrentUser(storageService.getCurrentUser());
    setAllUsers(storageService.getAllUsers());
    setSchemes(storageService.getSchemes());
    setMembers(storageService.getMembers());
    setMemberships(storageService.getMemberships());
    setTransactions(storageService.getTransactions());
    setNotifications(storageService.getNotifications());
  }, []);

  useEffect(() => {
    let active = true;
    syncManager.initialize(reloadData);

    const parseCallbackNotice = (): InitialAuthScreenNotice => {
      if (typeof window === 'undefined') return 'none';
      const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const searchParams = new URLSearchParams(window.location.search);
      const errorCode = hashParams.get('error_code') || searchParams.get('error_code');
      const error = hashParams.get('error') || searchParams.get('error');

      if (errorCode === 'otp_expired') {
        window.history.replaceState({}, document.title, window.location.pathname);
        return 'expired_link';
      }
      if (error) {
        window.history.replaceState({}, document.title, window.location.pathname);
        return 'auth_callback_error';
      }
      if (hashParams.has('access_token')) {
        window.history.replaceState({}, document.title, window.location.pathname);
      }
      return 'none';
    };

    const callbackNotice = parseCallbackNotice();
    if (callbackNotice !== 'none') {
      setAuthNotice(callbackNotice);
    }

    const restoreSession = async () => {
      try {
        const {
          data: { session },
          error,
        } = await supabase.auth.getSession();

        if (!active) return;

        if (error) {
          setAuthError('We could not restore your session. Please sign in again.');
          setAuthStatus('error');
          return;
        }

        if (!session?.user) {
          setAuthStatus('unauthenticated');
          return;
        }

        if (navigator.onLine) {
          try {
            const resolution = await resolveSupabaseAuthState();
            if (!active) return;

            if (resolution.status === 'unauthenticated') {
              setAuthStatus('unauthenticated');
              return;
            }
            if (resolution.status === 'missing_profile') {
              setAuthError('We could not restore your account profile. Please sign in again.');
              setAuthStatus('error');
              return;
            }
            if (resolution.status === 'inactive_profile' || resolution.status === 'missing_company') {
              await supabase.auth.signOut();
              if (active) {
                setAuthError(
                  resolution.status === 'inactive_profile'
                    ? 'Your account is currently inactive. Please contact your administrator.'
                    : 'Your account is not linked to a company.'
                );
                setAuthStatus('error');
              }
              return;
            }

            await storageService.prepareUserSession(resolution.user);
            storageService.syncCompanyProfileFromCloud(resolution.company);
            await syncManager.sync();
          } catch (err) {
            if (import.meta.env.DEV) {
              console.warn('Continuing with cached workspace data:', err);
            }
            if (active) {
              setAuthError('We could not load your account setup. Please try again.');
              setAuthStatus('error');
              return;
            }
          }
        }

        if (!active) return;
        reloadData();
        setAuthStatus('authenticated');
      } catch {
        if (active) {
          setAuthError('We could not restore your session. Please try again.');
          setAuthStatus('error');
        }
      }
    };

    void restoreSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === 'SIGNED_OUT' || !session) {
        setAuthStatus('unauthenticated');
        resetToDashboard();
        void storageService.clearUserSessionCache().catch((error: unknown) => {
          if (import.meta.env.DEV) {
            console.warn('Could not clear cached user workspace:', error);
          }
        });
        setActiveReceiptTx(null);
        setActiveLedgerTarget(null);
        setIsMobileSidebarOpen(false);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [reloadData, resetToDashboard]);

  // Normalize the URL hash and history state once on mount, after any Supabase
  // auth callback hash has been consumed by the auth effect above.
  useEffect(() => {
    const state = readHistoryState();
    const depth = readRouteHistoryState(state).depth;
    navDepthRef.current = depth;
    const current = routeRef.current;
    window.history.replaceState(
      createRouteHistoryState(state, current, depth),
      '',
      routeToHash(current)
    );
  }, []);

  const unreadNotificationsCount = useMemo(() => {
    return notifications.filter((n) => !n.is_read).length;
  }, [notifications]);

  const handleAuthenticated = useCallback(async (context: SupabaseAuthContext) => {
    try {
      await storageService.prepareUserSession(context.user);
      storageService.syncCompanyProfileFromCloud(context.company);
      // Pull cloud data before showing the dashboard so a fresh device does not
      // render an empty SQLite cache while sync is still in flight.
      await syncManager.sync();
      reloadData();
      setAuthError('');
      setAuthStatus('authenticated');
    } catch (error) {
      setAuthError(
        error instanceof Error
          ? error.message
          : 'We could not prepare your workspace. Please try again.'
      );
      setAuthStatus('error');
    }
  }, [reloadData]);

  const handleLogout = useCallback(async () => {
    const { error } = await supabase.auth.signOut();
    if (error && import.meta.env.DEV) {
      console.error('Sign-out error:', error);
    }

    setAuthStatus('unauthenticated');
    setAuthError('');
    resetToDashboard();
    try {
      await storageService.clearUserSessionCache();
    } catch (error) {
      if (import.meta.env.DEV) {
        console.warn('Could not clear cached user workspace:', error);
      }
    }
    setActiveReceiptTx(null);
    setActiveLedgerTarget(null);
    setIsMobileSidebarOpen(false);
  }, [resetToDashboard]);

  // Create Chit with Enrolled Members
  const handleSaveChitWithMembers = async (
    schemeData: Omit<ChitScheme, 'id' | 'company_id' | 'created_at' | 'updated_at'>,
    pendingMembers: PendingChitMember[]
  ): Promise<ChitScheme> => {
    const newScheme = storageService.createChitWithMembers(schemeData, pendingMembers);
    await storageService.flush();
    reloadData();
    return newScheme;
  };

  const handleAddMember = async (data: Omit<CompanyMember, 'id' | 'company_id' | 'phone_normalized' | 'created_at' | 'updated_at'>) => {
    storageService.addMember(data);
    await storageService.flush();
    reloadData();
  };

  const handleCsvImport = (importedList: Array<Omit<CompanyMember, 'id' | 'company_id' | 'phone_normalized' | 'created_at' | 'updated_at'>>) => {
    importedList.forEach((m) => {
      try {
        storageService.addMember(m);
      } catch (e) {
        // Skip duplicate
      }
    });
    reloadData();
  };

  const handleUpdateMember = (id: string, updated: Partial<CompanyMember>) => {
    storageService.updateMember(id, updated);
    reloadData();
  };

  const handleAssignSeat = (
    memberId: string,
    seatNumber: number,
    contribution: number,
    joinedDate: string,
    joinedInstallmentNo: number
  ) => {
    if (assignMemberChitId) {
      storageService.assignMemberToScheme(assignMemberChitId, memberId, seatNumber, contribution, joinedDate, joinedInstallmentNo);
      reloadData();
      setAssignMemberChitId(null);
    }
  };

  const handleRemoveMemberSeat = (membershipId: string, reason: string) => {
    storageService.removeMemberFromScheme(membershipId, reason);
    reloadData();
  };

  const handleDeleteChit = async (chitId: string): Promise<void> => {
    try {
      await deleteChitCompletely(chitId);
    } catch (error) {
      console.error('Failed to delete chit:', error);
      throw error instanceof Error
        ? error
        : new Error('Failed to delete chit.');
    }

    reloadData();
    navigate({ tab: 'chits', chitId: null }, { replace: true });
    setDeleteSuccessNotice('Chit deleted successfully.');
    window.setTimeout(() => setDeleteSuccessNotice(''), 4000);
  };

  const handleUnassignMemberSeat = async (membershipId: string): Promise<void> => {
    await deleteMembershipCompletely(membershipId);
    reloadData();
  };

  // Payment Recording & Reversal Handlers
  const handleRecordPayment = async (params: {
    chit_id: string;
    member_id: string;
    amount: number;
    payment_method: any;
    bank_account?: any;
    installment_no?: number;
    collector_notes?: string;
    transaction_date?: string;
  }) => {
    const newTx = storageService.recordPayment(params);
    await storageService.flush();
    reloadData();
    setActiveReceiptTx(newTx); // Automatically display confirmation receipt
    return newTx;
  };

  const handleUpdatePayment = async (
    txId: string,
    params: {
      amount: number;
      payment_method: any;
      bank_account?: any;
      installment_no?: number;
      collector_notes?: string;
      transaction_date?: string;
    }
  ) => {
    const updatedTx = storageService.updatePayment(txId, params);
    await storageService.flush();
    reloadData();
    setActiveReceiptTx(updatedTx);
    return updatedTx;
  };

  const handleRecordCustomCashbookEntry = async (entry: any) => {
    storageService.recordCustomEntry(entry);
    await storageService.flush();
    reloadData();
  };

  const handleConfirmReversal = async (txId: string, reason: string) => {
    storageService.reverseTransaction(txId, reason);
    await storageService.flush();
    reloadData();
  };

  // Selected chit instance
  const activeChitInstance = useMemo(() => {
    return selectedChitId ? schemes.find((s) => s.id === selectedChitId) || null : null;
  }, [selectedChitId, schemes]);

  // Active Ledger instance
  const activeLedgerData = useMemo(() => {
    if (!activeLedgerTarget) return null;
    const chit = schemes.find((s) => s.id === activeLedgerTarget.chitId);
    const member = members.find((m) => m.id === activeLedgerTarget.memberId);
    const membership = memberships.find(
      (m) => m.chit_id === activeLedgerTarget.chitId && m.member_id === activeLedgerTarget.memberId
    );
    if (!chit || !member || !membership) return null;
    return { chit, member, membership };
  }, [activeLedgerTarget, schemes, members, memberships]);

  if (authStatus === 'checking') {
    const loadingTitle = company.name || 'SRI KARPAGAM SMALL SAVINGS';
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
              alt={loadingTitle}
              className="startup-app-logo h-28 w-28 rounded-full object-contain bg-white p-2 shadow-2xl sm:h-36 sm:w-36"
            />
            <div className="brand-logo-sparkles" aria-hidden="true">
              {['✦', '✧', '✦', '✧', '✦', '✧', '✦', '✧', '✦', '✧', '✦', '✧'].map((symbol, index) => (
                <span key={index}>{symbol}</span>
              ))}
            </div>
          </div>
          <h1 data-no-translate="true" className="company-name mt-6 text-2xl sm:text-4xl font-bold tracking-wide">
            {loadingTitle}
          </h1>
          <p className="mt-2 text-sm sm:text-base text-white/85">
            Loading your workspace…
          </p>
        </div>
      </main>
    );
  }

  if (authStatus === 'unauthenticated') {
    return (
      <LocalAuthScreen
        company={company}
        users={allUsers}
        initialNotice={authNotice}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  if (authStatus === 'error') {
    return (
      <main className="brand-splash min-h-screen flex items-center justify-center px-4 py-8">
        <section className="w-full max-w-md rounded-2xl border border-white/40 bg-white/95 p-6 text-center shadow-2xl backdrop-blur sm:p-8">
          <img
            src="/sri-karpagam-logo.png"
            alt="Chit-Funds"
            className="mx-auto h-16 w-16 rounded-full object-contain"
          />
          <h1 className="mt-4 text-xl font-bold text-neutral-900">Unable to load your workspace</h1>
          <p className="mt-2 text-sm leading-6 text-neutral-600">{authError}</p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="theme-button-primary flex-1 rounded-lg px-4 py-2.5 text-sm font-semibold"
            >
              Try again
            </button>
            <button
              type="button"
              onClick={() => {
                void supabase.auth.signOut().finally(() => {
                  setAuthError('');
                  setAuthStatus('unauthenticated');
                });
              }}
              className="flex-1 rounded-lg border border-neutral-300 px-4 py-2.5 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
            >
              Back to login
            </button>
          </div>
        </section>
      </main>
    );
  }

  return (
    <div className="app-shell min-h-screen flex flex-col font-sans">
      {deleteSuccessNotice && (
        <div
          role="status"
          className="fixed right-3 top-20 z-[80] max-w-[calc(100vw-1.5rem)] rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800 shadow-lg sm:right-6"
        >
          {deleteSuccessNotice}
        </div>
      )}
      {/* Sidebar Navigation */}
      <Sidebar
        company={company}
        currentTab={selectedChitId ? 'chits' : currentTab}
        onSelectTab={(tab) => navigate({ tab, chitId: null })}
        currentUser={currentUser}
        unreadCount={unreadNotificationsCount}
        onOpenProfile={() => navigate({ tab: 'profile', chitId: null })}
        isMobileOpen={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
      />

      {/* Main Content Area */}
      <div className="app-layout min-w-0 lg:pl-64 flex flex-col flex-1">
        {/* Global Header */}
        <Header
          onToggleMobileSidebar={() => setIsMobileSidebarOpen(!isMobileSidebarOpen)}
          onOpenNotifications={() => setIsNotificationDrawerOpen(true)}
          unreadCount={unreadNotificationsCount}
          onOpenProfile={() => navigate({ tab: 'profile', chitId: null })}
          currentUser={currentUser}
          onLogout={handleLogout}
          searchQuery={globalSearch}
          onSearchChange={setGlobalSearch}
          theme={theme}
          onToggleTheme={() => setTheme((current) => current === 'light' ? 'dark' : 'light')}
        />

        {/* Workspace Central View Area */}
        <main className="app-content min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
          <Suspense fallback={<div className="rounded-xl border border-neutral-200 bg-white p-6 text-sm text-neutral-500">Loading workspace…</div>}>
          {/* If a Chit Workspace is currently active */}
          {activeChitInstance ? (
            <ChitDetailWorkspace
              key={activeChitInstance.id}
              chit={activeChitInstance}
              onBack={handleAppBack}
              onDeleteChit={handleDeleteChit}
              allMembers={members}
              memberships={memberships}
              transactions={transactions}
              currentUser={currentUser}
              onOpenRecordPayment={(chitId, memberId, installmentNo, mode) => {
                setPaymentPreselectedChit(chitId);
                setPaymentPreselectedMember(memberId);
                setPaymentPreselectedInstallment(installmentNo);
                setPaymentEntryMode(mode);
                setIsRecordPaymentOpen(true);
              }}
              onOpenAssignMember={(chitId) => setAssignMemberChitId(chitId)}
              onRemoveMember={handleRemoveMemberSeat}
              onUnassignMember={handleUnassignMemberSeat}
              onOpenLedger={(chitId, memberId) => setActiveLedgerTarget({ chitId, memberId })}
              onOpenProfile={(memberId) =>
                setActiveProfileMember(members.find((member) => member.id === memberId) || null)
              }
              onViewReceipt={(tx) => setActiveReceiptTx(tx)}
              onRequestReversal={(tx) => setReversalTargetTx(tx)}
              onEditPayment={(tx) => {
                setActiveEditingTx(tx);
                setIsRecordPaymentOpen(true);
              }}
              onRecordCashbookEntry={(chitId) => {
                setCashbookTargetChitId(chitId);
                setIsAddCashbookEntryOpen(true);
              }}
              onRefreshData={reloadData}
            />
          ) : currentTab === 'dashboard' ? (
            <DashboardView
              company={company}
              currentUser={currentUser}
              schemes={schemes}
              members={members}
              memberships={memberships}
              transactions={transactions}
              onOpenCreateChit={() => setIsCreateChitOpen(true)}
              onOpenAddMember={() => setIsAddMemberOpen(true)}
              onOpenRecordPayment={() => {
                setPaymentPreselectedChit(undefined);
                setPaymentPreselectedMember(undefined);
                setIsRecordPaymentOpen(true);
              }}
              onSelectChit={(chitId) => navigate({ tab: 'chits', chitId })}
              onNavigateTab={(tab) => navigate({ tab, chitId: null })}
              onViewReceipt={(tx) => setActiveReceiptTx(tx)}
            />
          ) : currentTab === 'chits' ? (
            <AllChitsView
              schemes={schemes}
              memberships={memberships}
              transactions={transactions}
              onSelectChit={(chitId) => navigate({ tab: 'chits', chitId })}
              onOpenCreateChit={() => setIsCreateChitOpen(true)}
            />
          ) : currentTab === 'ledger' ? (
            <LedgerView
              schemes={schemes}
              members={members}
              memberships={memberships}
              transactions={transactions}
              company={company}
              onOpenRecordPayment={(chitId, memberId) => {
                setPaymentPreselectedChit(chitId);
                setPaymentPreselectedMember(memberId);
                setIsRecordPaymentOpen(true);
              }}
              onViewReceipt={(tx) => setActiveReceiptTx(tx)}
              onRequestReversal={(tx) => setReversalTargetTx(tx)}
              onEditPayment={(tx) => {
                setActiveEditingTx(tx);
                setIsRecordPaymentOpen(true);
              }}
              initialMemberId={ledgerMemberToOpen}
            />
          ) : currentTab === 'master-ledger' ? (
            <MasterLedgerView
              schemes={schemes}
              members={members}
              memberships={memberships}
              transactions={transactions}
              currentUser={currentUser}
              onOpenRecordPayment={(chitId, memberId) => {
                setPaymentPreselectedChit(chitId);
                setPaymentPreselectedMember(memberId);
                setIsRecordPaymentOpen(true);
              }}
              onViewReceipt={(tx) => setActiveReceiptTx(tx)}
              onRequestReversal={(tx) => setReversalTargetTx(tx)}
              onEditPayment={(tx) => {
                setActiveEditingTx(tx);
                setIsRecordPaymentOpen(true);
              }}
              onOpenMemberLedger={(memberId) => {
                setLedgerMemberToOpen(memberId);
                navigate({ tab: 'ledger', chitId: null });
              }}
            />
          ) : currentTab === 'cashbook' ? (
            <CashbookView
              schemes={schemes}
              members={members}
              memberships={memberships}
              transactions={transactions}
              onOpenAddEntry={() => {
                setCashbookTargetChitId(undefined);
                setIsAddCashbookEntryOpen(true);
              }}
            />
          ) : currentTab === 'reminders' ? (
            <RemindersView
              schemes={schemes}
              members={members}
              memberships={memberships}
              transactions={transactions}
              company={company}
              currentUser={currentUser}
            />

          ) : currentTab === 'profile' ? (
            <SettingsView
              company={company}
              currentUser={currentUser}
              initialTab="profile"
              onBack={handleAppBack}
              onLogout={handleLogout}
              onUpdateCompany={(updated) => {
                storageService.updateCompanyProfile(updated);
                reloadData();
              }}
            />
          ) : currentTab === 'settings' ? (
            <SettingsView
              company={company}
              currentUser={currentUser}
              initialTab="language"
              onBack={handleAppBack}
              onLogout={handleLogout}
              onUpdateCompany={(updated) => {
                storageService.updateCompanyProfile(updated);
                reloadData();
              }}
            />
          ) : null}
          </Suspense>
        </main>
      </div>

      {/* 1. Multi-Step Create Chit & Add Members Wizard */}
      <CreateChitWizardModal
        isOpen={isCreateChitOpen}
        onClose={() => setIsCreateChitOpen(false)}
        existingSchemes={schemes}
        existingMembers={members}
        onSaveChitWithMembers={handleSaveChitWithMembers}
        onChitCreated={(newChitId) => {
          navigate({ tab: 'chits', chitId: newChitId });
        }}
      />

      {/* 2. Add Member */}
      <AddMemberModal
        isOpen={isAddMemberOpen}
        onClose={() => setIsAddMemberOpen(false)}
        onSubmit={handleAddMember}
        existingMembers={members}
      />

      {/* 3. CSV & Excel Import */}
      <CsvImportModal
        isOpen={isCsvImportOpen}
        onClose={() => setIsCsvImportOpen(false)}
        onImport={handleCsvImport}
        existingMembers={members}
      />

      {/* 4. Record Payment */}
      <RecordPaymentModal
        isOpen={isRecordPaymentOpen}
        onClose={() => {
          setIsRecordPaymentOpen(false);
          setActiveEditingTx(null);
          setPaymentPreselectedInstallment(undefined);
          setPaymentEntryMode(undefined);
        }}
        schemes={schemes}
        members={members}
        memberships={memberships}
        transactions={transactions}
        preselectedChitId={paymentPreselectedChit}
        preselectedMemberId={paymentPreselectedMember}
        preselectedInstallmentNo={paymentPreselectedInstallment}
        preselectedPaymentMode={paymentEntryMode}
        editingTransaction={activeEditingTx}
        onSubmit={handleRecordPayment}
        onUpdatePayment={handleUpdatePayment}
        onUndoPayment={(txId) => {
          handleConfirmReversal(txId, 'Mistaken payment undone');
          setActiveEditingTx(null);
        }}
      />

      {/* 5. Official Receipt */}
      <ReceiptModal
        transaction={activeReceiptTx}
        onClose={() => setActiveReceiptTx(null)}
        company={company}
        scheme={activeReceiptTx ? schemes.find((s) => s.id === activeReceiptTx.chit_id) : undefined}
        member={activeReceiptTx && activeReceiptTx.member_id ? members.find((m) => m.id === activeReceiptTx.member_id) : undefined}
        membership={activeReceiptTx
          ? memberships.find((membership) => membership.chit_id === activeReceiptTx.chit_id && membership.member_id === activeReceiptTx.member_id)
          : undefined}
        transactions={transactions}
      />

      {/* 6. Reversal Authorization */}
      <ReversalModal
        transaction={reversalTargetTx}
        onClose={() => setReversalTargetTx(null)}
        currentUser={currentUser}
        onConfirmReversal={handleConfirmReversal}
        onEditInstead={(tx) => {
          setActiveEditingTx(tx);
          setIsRecordPaymentOpen(true);
        }}
      />

      {/* 7. Member Profile & Participation */}
      <MemberProfileModal
        member={activeProfileMember}
        onClose={() => setActiveProfileMember(null)}
        memberships={memberships}
        schemes={schemes}
        onOpenLedger={(chitId, memberId) => setActiveLedgerTarget({ chitId, memberId })}
        onUpdateMember={handleUpdateMember}
      />

      {/* 8. Scoped Member Ledger */}
      {activeLedgerData && (
        <MemberLedgerModal
          isOpen={Boolean(activeLedgerTarget)}
          onClose={() => setActiveLedgerTarget(null)}
          chit={activeLedgerData.chit}
          membership={activeLedgerData.membership}
          member={activeLedgerData.member}
          allTransactions={transactions}
          currentUser={currentUser}
          onOpenRecordPayment={(chitId, memberId) => {
            setPaymentPreselectedChit(chitId);
            setPaymentPreselectedMember(memberId);
            setIsRecordPaymentOpen(true);
          }}
          onViewReceipt={(tx) => setActiveReceiptTx(tx)}
          onRequestReversal={(tx) => setReversalTargetTx(tx)}
          onEditPayment={(tx) => {
            setActiveEditingTx(tx);
            setIsRecordPaymentOpen(true);
          }}
        />
      )}

      {/* 9. Assign Member to Chit Seat */}
      {assignMemberChitId && (
        <AssignMemberModal
          isOpen={Boolean(assignMemberChitId)}
          onClose={() => setAssignMemberChitId(null)}
          chit={schemes.find((s) => s.id === assignMemberChitId)!}
          allMembers={members}
          existingMemberships={memberships}
          onAssign={handleAssignSeat}
          onOpenCreateMember={() => setIsAddMemberOpen(true)}
        />
      )}

      {/* 10. Cashbook Custom Movement (Payout / Expense) */}
      <AddCashbookEntryModal
        isOpen={isAddCashbookEntryOpen}
        onClose={() => setIsAddCashbookEntryOpen(false)}
        schemes={schemes}
        members={members}
        memberships={memberships}
        defaultChitId={cashbookTargetChitId}
        onSubmit={handleRecordCustomCashbookEntry}
      />

      {/* 11. Notification Drawer */}
      <NotificationDrawer
        isOpen={isNotificationDrawerOpen}
        onClose={() => setIsNotificationDrawerOpen(false)}
        notifications={notifications}
        onMarkAsRead={(id) => {
          storageService.markNotificationAsRead(id);
          reloadData();
        }}
        onMarkAllRead={() => {
          storageService.markAllNotificationsRead();
          reloadData();
        }}
        onSelectNotification={(item) => {
          if (item.chit_id) {
            navigate({ tab: 'chits', chitId: item.chit_id });
            setIsNotificationDrawerOpen(false);
          }
        }}
      />

    </div>
  );
}

export default App;
