import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

interface BackButtonProps {
  onClick: () => void;
  className?: string;
}

export const BackButton: React.FC<BackButtonProps> = ({ onClick, className = '' }) => {
  const { t } = useLanguage();

  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 -ml-2 text-sm font-semibold text-neutral-700 hover:bg-neutral-100 hover:text-[#111111] transition-colors ${className}`}
      aria-label={t('Back')}
      title={t('Back')}
    >
      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
      <span>{t('Back')}</span>
    </button>
  );
};
