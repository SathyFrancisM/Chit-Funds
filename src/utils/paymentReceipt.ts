import type { PaymentMethod } from '../types';
import { BRAND_NAME, BRAND_NAME_TAMIL } from './brand';
import { formatCurrency, formatPaymentMethod } from './financial';

export type ReceiptLanguage = 'en' | 'ta';

export const MESSAGE_FOOTERS: Record<ReceiptLanguage, string> = {
  en: 'Thank you for connecting with us!',
  ta: 'எங்களுடன் இணைந்து இருப்பதற்கு மிக்க மகிழ்ச்சி. நன்றி!',
};

const TAMIL_BRAND_VARIANTS = [
  BRAND_NAME_TAMIL,
  'ஶ்ரீகற்பகம் சிறுசேமிப்புத்திட்டம்',
  'ஸ்ரீ கற்பகம் சிறுசேமிப்புத் திட்டம்',
  'ஸ்ரீ கற்பகம் சிறு சேமிப்புத் திட்டம்',
];

const TAMIL_PAYMENT_STATUS: Record<string, string> = {
  Pending: 'நிலுவை',
  Unpaid: 'செலுத்தப்படவில்லை',
  'Partially Paid': 'பகுதியாக செலுத்தப்பட்டது',
  Paid: 'செலுத்தப்பட்டது',
  Due: 'நிலுவை',
  Overdue: 'தாமதம்',
};

export interface PaymentBalanceMessageData {
  amountPaid?: number;
  remainingAmount?: number;
  advanceCredit?: number;
  nextMonthDue?: number;
  nextMonthRemainingAmount?: number;
  remainingCredit?: number;
  language?: ReceiptLanguage;
}

export interface PaymentReceiptMessageData {
  subscriberName: string;
  schemeName: string;
  amount: number;
  paymentDate: string;
  paymentMethod: PaymentMethod;
  totalPaid: number;
  remainingDue: number;
  advanceCredit?: number;
  nextMonthDue?: number;
  nextMonthRemainingAmount?: number;
  remainingCredit?: number;
  companyName?: string;
  language?: ReceiptLanguage;
}

export function getMessageFooter(language: ReceiptLanguage = 'en'): string {
  return MESSAGE_FOOTERS[language] || MESSAGE_FOOTERS.en;
}

export function getLocalizedBrandName(language: ReceiptLanguage = 'en'): string {
  return language === 'ta' ? BRAND_NAME_TAMIL : BRAND_NAME;
}

/**
 * Translates a company profile name for receipt output. The name comes from the
 * active company profile; only the known brand name has a localized spelling,
 * while custom profile names are preserved.
 */
export function getLocalizedCompanyName(
  companyName: string | undefined | null,
  language: ReceiptLanguage = 'en'
): string {
  const name = (companyName || '').trim();
  if (!name) return getLocalizedBrandName(language);

  if (language === 'ta') {
    if (
      name.toUpperCase() === BRAND_NAME.toUpperCase() ||
      TAMIL_BRAND_VARIANTS.includes(name)
    ) {
      return BRAND_NAME_TAMIL;
    }
    return name;
  }

  if (TAMIL_BRAND_VARIANTS.includes(name)) {
    return BRAND_NAME;
  }
  return name;
}

export function formatLocalizedPaymentMethod(
  method: PaymentMethod,
  language: ReceiptLanguage = 'en'
): string {
  if (language === 'en') return formatPaymentMethod(method);
  switch (method) {
    case 'cash':
      return 'ரொக்கம்';
    case 'upi':
      return 'UPI';
    case 'bank_transfer':
      return 'வங்கிப் பரிமாற்றம்';
    case 'neft':
      return 'NEFT';
    case 'net_banking':
      return 'நெட் பேங்கிங்';
    default:
      return String(method);
  }
}

export function formatLocalizedPaymentStatus(
  status: string | undefined,
  language: ReceiptLanguage = 'en'
): string {
  if (language !== 'ta' || !status) return status || '';
  const trimmed = status.trim();
  return TAMIL_PAYMENT_STATUS[status] || TAMIL_PAYMENT_STATUS[trimmed] || status;
}

export function buildPaymentBalanceMessage(data: PaymentBalanceMessageData): string {
  if (data.amountPaid === undefined && data.remainingAmount === undefined) return '';

  const isTamil = data.language === 'ta';
  const paid = formatCurrency(data.amountPaid || 0);
  const remaining = formatCurrency(data.remainingAmount || 0);
  const credit = formatCurrency(data.advanceCredit || 0);

  if ((data.advanceCredit || 0) > 0) {
    const lines = [
      isTamil
        ? `இந்த தவணைக்காக இதுவரை செலுத்திய தொகை: ${paid}.`
        : `Amount paid so far for this installment: ${paid}.`,
      isTamil
        ? `கூடுதலாக செலுத்திய தொகை: ${credit}.`
        : `Additional amount paid: ${credit}.`,
    ];

    if (data.nextMonthDue !== undefined) {
      lines.push(
        isTamil
          ? `அடுத்த மாத தவணை ${formatCurrency(data.nextMonthDue)}. முன்பணத்தை கழித்த பிறகு அடுத்த மாதம் செலுத்த வேண்டியது ${formatCurrency(data.nextMonthRemainingAmount || 0)}.`
          : `Next month's installment is ${formatCurrency(data.nextMonthDue)}; after applying this credit and any payments recorded, you need to pay ${formatCurrency(data.nextMonthRemainingAmount || 0)} next month.`
      );
      if ((data.remainingCredit || 0) > 0) {
        lines.push(
          isTamil
            ? `அடுத்த மாத தவணைக்குப் பிறகும் மீதமுள்ள முன்பணம்: ${formatCurrency(data.remainingCredit)}.`
            : `Advance credit remaining after next month's installment: ${formatCurrency(data.remainingCredit)}.`
        );
      }
    } else {
      lines.push(
        isTamil
          ? 'இந்த சீட்டில் அடுத்த தவணை இல்லை; கூடுதல் தொகை முன்பணமாக பதிவு செய்யப்பட்டுள்ளது.'
          : 'There is no further scheduled installment in this chit; the additional amount is recorded as advance credit.'
      );
    }

    return lines.join('\n');
  }

  return isTamil
    ? `இந்த தவணைக்காக இதுவரை செலுத்திய தொகை: ${paid}.\nசெலுத்த வேண்டிய மீதமுள்ள தொகை: ${remaining}.`
    : `Amount paid so far for this installment: ${paid}.\nRemaining amount to pay: ${remaining}.`;
}

export function buildPaymentReceiptMessage(data: PaymentReceiptMessageData): string {
  const language: ReceiptLanguage = data.language === 'ta' ? 'ta' : 'en';
  const isTamil = language === 'ta';
  const subscriberName =
    data.subscriberName?.trim() || (isTamil ? 'சந்தாதாரர்' : 'Subscriber');
  const schemeName =
    data.schemeName?.trim() || (isTamil ? 'சீட்டுத் திட்டம்' : 'Chit Scheme');
  const formattedAmount = formatCurrency(data.amount);
  const paymentMode = formatLocalizedPaymentMethod(data.paymentMethod, language);
  const balanceMessage = buildPaymentBalanceMessage({
    amountPaid: data.totalPaid,
    remainingAmount: data.remainingDue,
    advanceCredit: data.advanceCredit,
    nextMonthDue: data.nextMonthDue,
    nextMonthRemainingAmount: data.nextMonthRemainingAmount,
    remainingCredit: data.remainingCredit,
    language,
  });
  const companyName = getLocalizedCompanyName(data.companyName || BRAND_NAME, language);
  const footer = getMessageFooter(language);

  const receiptBody = isTamil
    ? `*பணம் செலுத்தியதற்கான உறுதி ரசீது* 🧾\n\n` +
      `அன்பார்ந்த *${subscriberName}*,\n\n` +
      `*${schemeName}* திட்டத்திற்கான உங்கள் தவணைத் தொகையான *${formattedAmount}* வெற்றிகரமாகப் பெறப்பட்டது.\n\n` +
      `• *தேதி:* ${data.paymentDate}\n` +
      `• *செலுத்திய முறை:* ${paymentMode}\n\n` +
      `${balanceMessage}\n\n` +
      `— *${companyName}*`
    : `*Payment Receipt Confirmation* 🧾\n\n` +
      `Dear *${subscriberName}*,\n\n` +
      `We have received your payment of *${formattedAmount}* towards *${schemeName}*.\n\n` +
      `• *Date:* ${data.paymentDate}\n` +
      `• *Payment Mode:* ${paymentMode}\n\n` +
      `${balanceMessage}\n\n` +
      `— *${companyName}*`;

  return `${receiptBody}\n\n${footer}`;
}
