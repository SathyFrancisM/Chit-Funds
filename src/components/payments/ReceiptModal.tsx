import React from 'react';
import { X, Download, MessageCircle } from 'lucide-react';
import {
  FinancialTransaction,
  CompanyProfile,
  ChitScheme,
  CompanyMember,
  ChitMembership,
} from '../../types';
import { calculateMemberMonthlyDueSchedule, formatCurrency, formatPaymentMethod } from '../../utils/financial';
import { useLanguage } from '../../context/LanguageContext';
import { formatDisplayDate } from '../../utils/date';
import { downloadPaymentReceiptPdf } from '../../utils/ledgerPdf';
import {
  appendTamilMessageFooter,
  buildPaymentBalanceMessage,
} from '../../utils/whatsappTemplates';
import { BRAND_NAME, BRAND_NAME_TAMIL } from '../../utils/brand';

interface ReceiptModalProps {
  transaction: FinancialTransaction | null;
  onClose: () => void;
  company: CompanyProfile;
  scheme?: ChitScheme;
  member?: CompanyMember;
  membership?: ChitMembership;
  transactions: FinancialTransaction[];
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({
  transaction,
  onClose,
  company,
  scheme,
  member,
  membership,
  transactions,
}) => {
  const { language } = useLanguage();
  if (!transaction) return null;

  const receiptTransactions = transactions.filter((candidate) =>
    !candidate.is_reversed &&
    (candidate.transaction_date < transaction.transaction_date ||
      (candidate.transaction_date === transaction.transaction_date && candidate.created_at <= transaction.created_at))
  );
  const dueSchedule = scheme && membership
    ? calculateMemberMonthlyDueSchedule(
        scheme,
        membership,
        receiptTransactions,
        new Date(`${transaction.transaction_date}T12:00:00`)
      )
    : undefined;
  const receiptInstallmentNo = transaction.installment_no || dueSchedule?.currentInstallmentNo || 1;
  const receiptInstallment = dueSchedule?.monthlyItems[receiptInstallmentNo - 1];
  const nextInstallment = dueSchedule?.monthlyItems[receiptInstallmentNo];
  const totalPaidForInstallment = receiptInstallment?.amount_paid ?? transaction.amount;
  const remainingDue = Math.max(0, receiptInstallment?.remaining_balance || 0);
  const advanceCredit = Math.max(0, -(receiptInstallment?.remaining_balance || 0));
  const nextMonthRemainingDue = Math.max(0, nextInstallment?.remaining_balance || 0);
  const remainingCredit = Math.max(0, -(nextInstallment?.remaining_balance || 0));
  const paymentModeLabel = transaction.payment_method === 'cash'
    ? (language === 'ta' ? 'ரொக்கம்' : 'Cash')
    : formatPaymentMethod(transaction.payment_method);

  const sendWhatsAppReceipt = () => {
    const subscriberName = member?.full_name || transaction.payer_name || (language === 'ta' ? 'சந்தாதாரர்' : 'Subscriber');
    const schemeName = scheme?.name || (language === 'ta' ? 'சீட்டுத் திட்டம்' : 'Chit Scheme');
    const formattedAmount = formatCurrency(transaction.amount);
    const date = formatDisplayDate(transaction.transaction_date);
    const mode = paymentModeLabel;
    const companyName = BRAND_NAME;

    const balanceMessage = buildPaymentBalanceMessage({
      amountPaid: totalPaidForInstallment,
      remainingAmount: remainingDue,
      advanceCredit,
      nextMonthDue: nextInstallment?.original_due,
      nextMonthRemainingAmount: nextMonthRemainingDue,
      remainingCredit,
      language,
    });
    const message = appendTamilMessageFooter(language === 'ta'
      ? `*பணம் செலுத்தியதற்கான உறுதி ரசீது* 🧾\n\n` +
        `அன்பார்ந்த *${subscriberName}*,\n\n` +
        `*${schemeName}* திட்டத்திற்காக உங்கள் தவணைத் தொகை *${formattedAmount}* வெற்றிகரமாகப் பெறப்பட்டது என்பதை உறுதிப்படுத்துகிறோம்.\n\n` +
        `• *தேதி:* ${date}\n` +
        `• *செலுத்திய முறை:* ${mode}\n` +
        `\n${balanceMessage}\n\n— *${companyName}*`
      : `*Payment Receipt Confirmation* 🧾\n\n` +
        `Dear *${subscriberName}*,\n\n` +
        `We have received your payment of *${formattedAmount}* towards *${schemeName}*.\n\n` +
        `• *Date:* ${date}\n` +
        `• *Payment Mode:* ${mode}\n` +
        `\n${balanceMessage}\n\n— *${companyName}*`);

    // Normalize phone number for WhatsApp
    const rawPhone = member?.phone || member?.phone_normalized || '';
    const cleanDigits = rawPhone.replace(/\D/g, '');
    let waPhone = '';
    if (cleanDigits.length === 10) {
      waPhone = `91${cleanDigits}`;
    } else if (cleanDigits.length > 10) {
      waPhone = cleanDigits;
    }

    const waUrl = waPhone
      ? `https://wa.me/${waPhone}?text=${encodeURIComponent(message)}`
      : `https://wa.me/?text=${encodeURIComponent(message)}`;

    window.open(waUrl, '_blank');
  };

  const handleDownloadPdf = () => {
    const subscriberName = member?.full_name || transaction.payer_name || 'Subscriber';
    const chitName = scheme?.name || 'Chit Scheme';
    downloadPaymentReceiptPdf({
      businessName: BRAND_NAME,
      subscriberName,
      chitName,
      amountReceived: transaction.is_reversed ? 0 : transaction.amount,
      paymentDate: formatDisplayDate(transaction.transaction_date),
      paymentMode: formatPaymentMethod(transaction.payment_method),
      totalPaid: totalPaidForInstallment,
      remainingDue,
      advanceCredit,
      nextMonthDue: nextInstallment?.original_due,
      nextMonthRemainingDue,
      remainingCredit,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-900/60 backdrop-blur-xs">
      <div className="relative w-full max-w-lg max-h-[92dvh] bg-white rounded-xl border border-neutral-200 shadow-2xl overflow-hidden flex flex-col">
        {/* Actions Bar */}
        <div className="px-3 sm:px-6 py-3 border-b border-neutral-200 flex flex-wrap gap-2 items-center justify-between bg-neutral-50/50 no-print">
          <span className="text-xs font-bold text-[#111111] uppercase tracking-wider">
            {language === 'ta' ? 'பணம் செலுத்தியதற்கான உறுதி ரசீது' : 'Payment Confirmation'}
          </span>
          <div className="flex items-center gap-1.5 sm:space-x-2">
            <button
              onClick={sendWhatsAppReceipt}
              className="px-2 sm:px-3 py-1.5 text-[10px] sm:text-xs font-bold bg-[#25D366] hover:bg-[#1EBE5D] text-white rounded-lg flex items-center space-x-1 transition-colors shadow-xs cursor-pointer"
              title="Share receipt via WhatsApp"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{language === 'ta' ? 'வாட்ஸ்அப்பில் பகிர்க' : 'Share WhatsApp'}</span>
            </button>
            <button
              onClick={handleDownloadPdf}
              className="px-2 sm:px-3 py-1.5 text-[10px] sm:text-xs font-semibold bg-[#111111] hover:bg-[#262626] text-white rounded-lg flex items-center space-x-1 transition-colors shadow-xs cursor-pointer"
              title="Download payment receipt as PDF"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{language === 'ta' ? 'செய்தியை அச்சிடு' : 'Print Message'}</span>
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-neutral-200 text-neutral-500 hover:text-[#111111] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Formal Receipt Document */}
        <div className="p-4 sm:p-8 space-y-6 text-[#111111] overflow-y-auto flex-1">
          {/* Company Masthead */}
          <div className="text-center pb-5 border-b-2 border-neutral-900">
            <h1 className="text-lg font-black tracking-tight uppercase text-[#111111]">
              {BRAND_NAME}
            </h1>
            <p className="text-xs font-semibold text-neutral-700">
              {BRAND_NAME_TAMIL}
            </p>
            <p className="text-[11px] text-neutral-600 mt-0.5">
              {language === 'ta' ? 'பதிவு எண்' : 'Reg No'}: {company.registration_no} • {language === 'ta' ? 'தொலைபேசி' : 'Phone'}: {company.phone}
            </p>
            <p className="text-[10px] text-neutral-500">
              {company.address}
            </p>
          </div>

          <div className="text-right text-xs pb-4 border-b border-neutral-200">
            <span className="text-neutral-500 text-[10px] uppercase block">{language === 'ta' ? 'தேதி' : 'Payment Date'}</span>
            <span className="font-semibold">{formatDisplayDate(transaction.transaction_date)}</span>
          </div>

          {/* Subscriber & Chit Scheme Details */}
          <div className="space-y-2 text-xs">
            <div className="flex justify-between py-1 border-b border-neutral-100">
              <span className="text-neutral-500">{language === 'ta' ? 'சந்தாதாரர் பெயர்:' : 'Subscriber Name:'}</span>
              <span className="font-bold">{member?.full_name || transaction.payer_name}</span>
            </div>
            <div className="flex justify-between py-1 border-b border-neutral-100">
              <span className="text-neutral-500">{language === 'ta' ? 'திட்டத்தின் பெயர்:' : 'Scheme Name:'}</span>
              <span className="font-medium">{scheme?.name || (language === 'ta' ? 'சீட்டுத் திட்டம்' : 'Chit Scheme')} ({scheme?.scheme_code || '—'})</span>
            </div>
            <div className="flex justify-between py-1 border-b border-neutral-100">
              <span className="text-neutral-500">{language === 'ta' ? 'செலுத்தும் முறை:' : 'Payment Mode:'}</span>
              <span className="font-bold uppercase tracking-wider">{paymentModeLabel}</span>
            </div>
          </div>

          {/* Amount Box */}
          <div className="p-4 bg-neutral-100 rounded-xl flex items-center justify-between border border-neutral-300">
            <span className="text-xs font-bold uppercase tracking-wider text-neutral-700">
              {language === 'ta' ? 'பெறப்பட்ட தொகை' : 'Amount Received'}
            </span>
            <span className="text-2xl font-black text-green-700">
              {formatCurrency(transaction.amount)}
            </span>
          </div>
          <div className="flex items-center justify-between rounded-lg border border-neutral-200 bg-white px-4 py-3 text-xs">
            <span className="font-semibold text-neutral-700">Total paid this installment</span>
            <span className="font-bold text-neutral-900">{formatCurrency(totalPaidForInstallment)}</span>
          </div>
          {advanceCredit > 0 ? (
            <div className="space-y-2 rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-indigo-900">Additional amount paid</span>
                <span className="font-bold text-indigo-900">{formatCurrency(advanceCredit)}</span>
              </div>
              {nextInstallment && (
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-indigo-900">Amount to pay next month after credit</span>
                  <span className="font-bold text-indigo-900">{formatCurrency(nextMonthRemainingDue)}</span>
                </div>
              )}
              {remainingCredit > 0 && (
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-indigo-900">Advance credit after next month</span>
                  <span className="font-bold text-indigo-900">{formatCurrency(remainingCredit)}</span>
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs">
              <span className="font-semibold text-red-800">Remaining due</span>
              <span className="font-bold text-red-800">{formatCurrency(remainingDue)}</span>
            </div>
          )}

          {/* Signatures & Seal */}
          <div className="pt-8 grid grid-cols-2 text-center text-xs text-neutral-600">
            <div>
              <div className="border-t border-neutral-300 pt-2 w-36 mx-auto">
                <span className="text-[10px] uppercase font-semibold">{language === 'ta' ? 'சந்தாதாரர் கையொப்பம்' : 'Subscriber Signature'}</span>
              </div>
            </div>
            <div>
              <div className="border-t border-neutral-300 pt-2 w-36 mx-auto">
                <span className="text-[10px] uppercase font-semibold">{language === 'ta' ? 'அங்கீகரிக்கப்பட்ட கையொப்பம்' : 'Authorized Signatory'}</span>
                <p className="text-[9px] text-neutral-400 mt-0.5">{language === 'ta' ? `பதிவு செய்தவர்: ${transaction.recorded_by}` : `Recorded by ${transaction.recorded_by}`}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
