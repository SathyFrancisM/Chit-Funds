import React, { useState } from 'react';
import {
  Building2,
  Download,
  Languages,
  LogOut,
  Trash2,
  UserRound,
} from 'lucide-react';
import { CompanyProfile, UserProfile } from '../../types';
import { useLanguage } from '../../context/LanguageContext';
import { storageService } from '../../services/storage';
import { BRAND_NAME } from '../../utils/brand';

interface SettingsViewProps {
  company: CompanyProfile;
  currentUser: UserProfile;
  onUpdateCompany: (updated: Partial<CompanyProfile>) => void;
  onLogout: () => void;
  initialTab?: 'profile' | 'language' | 'business' | 'data';
  onBack?: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  company,
  currentUser,
  onUpdateCompany,
  onLogout,
  initialTab = 'profile',
  onBack,
}) => {
  const { language, setLanguage, t, translateRole } = useLanguage();
  const [activeTab, setActiveTab] = useState(initialTab);
  const [name, setName] = useState(company.name);
  const [regNo, setRegNo] = useState(company.registration_no);
  const [phone, setPhone] = useState(company.phone);
  const [email, setEmail] = useState(company.email);
  const [address, setAddress] = useState(company.address);
  const [receiptPrefix, setReceiptPrefix] = useState(company.receipt_prefix);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [clearError, setClearError] = useState('');

  const tabs = [
    { id: 'profile' as const, label: t('Profile'), icon: UserRound },
    { id: 'language' as const, label: t('Language'), icon: Languages },
    { id: 'business' as const, label: t('Business Information'), icon: Building2 },
    { id: 'data' as const, label: t('Data'), icon: Download },
  ];

  const downloadData = () => {
    const payload = storageService.exportData();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `chit-funds-export-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const clearLocalData = async () => {
    setClearError('');
    if (!window.confirm('This will permanently remove locally stored application data from this device. Continue?')) return;
    if (window.prompt('Type DELETE to confirm clearing local data.') !== 'DELETE') return;
    try {
      await storageService.clearLocalData();
      window.alert('Local application data cleared.');
      window.location.reload();
    } catch (error) {
      setClearError(error instanceof Error ? error.message : 'Unable to clear local data.');
    }
  };

  const saveBusiness = (event: React.FormEvent) => {
    event.preventDefault();
    onUpdateCompany({
      name: name.trim(),
      registration_no: regNo.trim(),
      phone: phone.trim(),
      email: email.trim(),
      address: address.trim(),
      receipt_prefix: receiptPrefix.trim(),
    });
    setSaveSuccess(true);
  };

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      {onBack && (
        <button type="button" onClick={onBack} className="flex items-center gap-1 text-sm font-semibold text-neutral-700">
          <span aria-hidden="true">←</span> {t('Back')}
        </button>
      )}
      <h1 className="text-xl font-bold text-neutral-950 sm:text-2xl">{t(initialTab === 'profile' ? 'Profile' : 'Settings')}</h1>

      <div className="flex gap-2 overflow-x-auto rounded-xl border border-neutral-200 bg-white p-2">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold ${isActive ? 'bg-neutral-950 text-white' : 'text-neutral-600 hover:bg-neutral-100'}`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === 'profile' && (
        <section className="rounded-xl border border-neutral-200 bg-white p-5 sm:p-6">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-neutral-950 text-xl font-bold text-white">
              {currentUser.full_name.charAt(0).toUpperCase()}
            </div>
            <div>
              <h2 className="text-lg font-bold">{currentUser.full_name}</h2>
              <p className="text-sm text-neutral-600">{currentUser.email}</p>
              <p className="mt-1 text-xs font-semibold text-neutral-500">{translateRole(currentUser.role)}</p>
            </div>
          </div>
          <div className="mt-5 rounded-lg border border-neutral-200 p-4 text-sm">
            <span className="text-neutral-500">Brand Name</span>
            <p data-no-translate="true" className="mt-1 font-semibold text-neutral-950">{BRAND_NAME}</p>
          </div>
          <button type="button" onClick={onLogout} className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg border border-red-200 px-4 py-2.5 text-sm font-semibold text-red-700">
            <LogOut className="h-4 w-4" /> {t('Log out')}
          </button>
        </section>
      )}

      {activeTab === 'language' && (
        <section className="rounded-xl border border-neutral-200 bg-white p-5 sm:p-6">
          <h2 className="text-base font-bold">{t('Language')}</h2>
          <div className="mt-4 flex gap-2">
            <button type="button" onClick={() => setLanguage('en')} className={`rounded-lg border px-4 py-2.5 text-sm font-semibold ${language === 'en' ? 'border-neutral-950 bg-neutral-950 text-white' : 'border-neutral-300'}`}>English</button>
            <button type="button" onClick={() => setLanguage('ta')} className={`rounded-lg border px-4 py-2.5 text-sm font-semibold ${language === 'ta' ? 'border-neutral-950 bg-neutral-950 text-white' : 'border-neutral-300'}`}>தமிழ்</button>
          </div>
        </section>
      )}

      {activeTab === 'business' && (
        <section className="rounded-xl border border-neutral-200 bg-white p-5 sm:p-6">
          <h2 className="text-base font-bold">{t('Business Information')}</h2>
          <form onSubmit={saveBusiness} className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="text-xs font-semibold">Brand Name<input required value={name} onChange={(e) => setName(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2.5 text-sm" /></label>
            <label className="text-xs font-semibold">Registration Number<input required value={regNo} onChange={(e) => setRegNo(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2.5 text-sm" /></label>
            <label className="text-xs font-semibold">Phone<input required value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2.5 text-sm" /></label>
            <label className="text-xs font-semibold">Email<input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2.5 text-sm" /></label>
            <label className="text-xs font-semibold sm:col-span-2">Address<textarea required rows={2} value={address} onChange={(e) => setAddress(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2.5 text-sm" /></label>
            <label className="text-xs font-semibold sm:col-span-2">Receipt Prefix<input required value={receiptPrefix} onChange={(e) => setReceiptPrefix(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2.5 text-sm" /></label>
            <div className="sm:col-span-2">
              <button type="submit" className="rounded-lg bg-neutral-950 px-5 py-2.5 text-sm font-semibold text-white">{saveSuccess ? t('Saved') : t('Save Changes')}</button>
            </div>
          </form>
        </section>
      )}

      {activeTab === 'data' && (
        <section className="space-y-4">
          <div className="rounded-xl border border-neutral-200 bg-white p-5 sm:p-6">
            <h2 className="text-base font-bold">{t('Export Data')}</h2>
            <p className="mt-1 text-sm text-neutral-600">Download local business records as JSON. Passwords and session credentials are not included.</p>
            <button type="button" onClick={downloadData} className="mt-4 flex items-center gap-2 rounded-lg bg-neutral-950 px-4 py-2.5 text-sm font-semibold text-white"><Download className="h-4 w-4" /> {t('Download My Data')}</button>
          </div>
          <div className="rounded-xl border border-red-200 bg-red-50 p-5 sm:p-6">
            <h2 className="text-base font-bold text-red-900">{t('Clear Local Data')}</h2>
            <p className="mt-1 text-sm text-red-800">This permanently removes locally stored application data from this device. Cloud data is not deleted.</p>
            {clearError && <p role="alert" className="mt-2 text-sm text-red-700">{clearError}</p>}
            <button type="button" onClick={() => void clearLocalData()} className="mt-4 flex items-center gap-2 rounded-lg border border-red-300 bg-white px-4 py-2.5 text-sm font-semibold text-red-700"><Trash2 className="h-4 w-4" /> {t('Clear Local Data')}</button>
          </div>
        </section>
      )}
    </div>
  );
};
