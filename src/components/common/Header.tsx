import React, { useEffect, useState } from 'react';
import {
  Menu,
  Search,
  Bell,
  UserCheck,
  UserRound,
  LogOut,
  Sun,
  Moon,
} from 'lucide-react';
import { UserProfile } from '../../types';
import { useLanguage } from '../../context/LanguageContext';
import { syncManager, SyncStatusSnapshot } from '../../services/syncManager';

interface HeaderProps {
  onToggleMobileSidebar: () => void;
  onOpenNotifications: () => void;
  unreadCount: number;
  onOpenProfile: () => void;
  currentUser: UserProfile;
  onLogout: () => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  onToggleMobileSidebar,
  onOpenNotifications,
  unreadCount,
  onOpenProfile,
  currentUser,
  onLogout,
  searchQuery,
  onSearchChange,
  theme,
  onToggleTheme,
}) => {
  const { language, setLanguage, t, translateRole } = useLanguage();
  const [syncStatus, setSyncStatus] = useState<SyncStatusSnapshot>(() =>
    syncManager.getSyncStatus()
  );

  useEffect(() => syncManager.subscribe(setSyncStatus), []);

  const syncLabel =
    !syncStatus.isOnline || syncStatus.state === 'offline'
      ? t('Offline')
      : syncStatus.state === 'error' ||
          syncStatus.pendingCount > 0 ||
          syncStatus.state === 'syncing'
        ? t('Pending')
        : t('Synced');
  const syncDotClass =
    !syncStatus.isOnline || syncStatus.state === 'offline'
      ? 'bg-amber-500'
      : syncStatus.state === 'error'
        ? 'bg-red-600'
        : syncStatus.pendingCount > 0 || syncStatus.state === 'syncing'
          ? 'bg-amber-500'
          : 'bg-emerald-600';

  return (
    <header className="app-header sticky top-0 z-30 h-16 min-w-0 gap-2 backdrop-blur-sm border-b px-3 sm:px-6 flex items-center justify-between">
      {/* Left: Mobile hamburger & Global search */}
      <div className="flex min-w-0 items-center space-x-1 sm:space-x-3 flex-1 max-w-xl">
        <button
          onClick={onToggleMobileSidebar}
          className="shrink-0 p-1.5 sm:p-2 -ml-1.5 sm:-ml-2 rounded-lg text-neutral-600 hover:text-[#111111] hover:bg-neutral-100 lg:hidden cursor-pointer"
          aria-label="Toggle navigation menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Global Search Input */}
        <div className="relative w-full min-w-0 max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={language === 'ta' ? "தேடுக: திட்டம், சந்தாதாரர், போன் எண்..." : "Search scheme, subscriber, phone..."}
            className="app-search w-full h-9 pl-9 pr-3 text-xs border rounded-lg focus:outline-none transition-colors"
          />
        </div>
      </div>

      {/* Right Controls: Language Switcher, Storage Indicator, Notifications, Account, Quick Action */}
      <div className="flex shrink-0 items-center space-x-1 sm:space-x-3">
        {/* Language Switcher Toggle (English <-> தமிழ்) */}
        <div className="app-language-switcher flex items-center rounded-lg border p-0.5 text-xs font-bold shadow-2xs">
          <button
            type="button"
            onClick={() => setLanguage('en')}
            className={`px-2 py-1 rounded-md transition-all cursor-pointer ${
              language === 'en'
                ? 'bg-[#111111] text-white shadow-xs'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
            aria-pressed={language === 'en'}
            title="Switch to English"
          >
            EN
          </button>
          <button
            type="button"
            onClick={() => setLanguage('ta')}
            className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
              language === 'ta'
                ? 'bg-[#111111] text-white shadow-xs font-bold'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
            aria-pressed={language === 'ta'}
            title="தமிழ் மொழிக்கு மாற்றுக"
          >
            தமிழ்
          </button>
        </div>

        <button
          type="button"
          className="app-theme-toggle"
          onClick={onToggleTheme}
          aria-pressed={theme === 'dark'}
          aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
          title={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
        >
          {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
        </button>

        {/* Sync Status Indicator */}
        <div
          className="hidden md:flex items-center space-x-1.5 px-2.5 py-1 rounded-md bg-neutral-100 border border-neutral-200 text-neutral-800 text-xs font-medium"
          title={syncStatus.lastError || undefined}
        >
          <span className={`w-1.5 h-1.5 rounded-full ${syncDotClass}`} />
          <span>{syncLabel}</span>
        </div>

        {/* Authenticated account and logout */}
        <div className="flex items-center gap-1">
          <div className="hidden lg:flex items-center gap-1.5 px-2 text-xs font-medium text-neutral-700">
            <UserCheck className="h-3.5 w-3.5 text-neutral-600" />
            <span>{currentUser.full_name.split(' ')[0]}</span>
            <span className="rounded bg-neutral-200 px-1.5 py-0.5 text-[10px] font-bold uppercase text-neutral-800">
              {translateRole(currentUser.role)}
            </span>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="flex items-center gap-1 rounded-lg border border-neutral-200 px-2 py-1.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-50 hover:text-neutral-950"
            aria-label="Log out"
            title="Log out"
          >
            <LogOut className="h-4 w-4" />
            <span className="hidden sm:inline">{t('Log out')}</span>
          </button>
        </div>

        {/* Notifications Bell */}
        <button
          onClick={onOpenNotifications}
          className="relative p-2 rounded-lg text-neutral-600 hover:text-[#111111] hover:bg-neutral-100 transition-colors cursor-pointer"
          aria-label="View notifications and reminders"
        >
          <Bell className="w-5 h-5" />
          {unreadCount > 0 && (
            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#111111] ring-2 ring-white" />
          )}
        </button>

        {/* Profile */}
        <button
          onClick={onOpenProfile}
          className="flex h-9 items-center gap-1.5 rounded-lg border border-neutral-200 px-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 cursor-pointer sm:px-3"
          aria-label={t('Profile')}
          title={t('Profile')}
        >
          <UserRound className="w-4 h-4" />
          <span className="hidden sm:inline">{t('Profile')}</span>
        </button>
      </div>
    </header>
  );
};
