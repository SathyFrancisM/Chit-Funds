import { describe, expect, it } from 'vitest';
import {
  buildPaymentReceiptMessage,
  formatLocalizedPaymentMethod,
  getLocalizedCompanyName,
  getMessageFooter,
  MESSAGE_FOOTERS,
} from './paymentReceipt';
import { BRAND_NAME, BRAND_NAME_TAMIL } from './brand';

const TAMIL_TEXT_PATTERN = /[\u0B80-\u0BFF]/;

const baseReceipt = {
  subscriberName: 'Sathy Francis M',
  schemeName: 'Shochi',
  amount: 5000,
  paymentDate: '22/12/2026',
  paymentMethod: 'cash' as const,
  totalPaid: 5000,
  remainingDue: 0,
  companyName: BRAND_NAME,
};

describe('payment receipt message', () => {
  it('renders the exact English receipt when English is selected', () => {
    const message = buildPaymentReceiptMessage({ ...baseReceipt, language: 'en' });

    expect(message).toBe(
      '*Payment Receipt Confirmation* 🧾\n\n' +
        'Dear *Sathy Francis M*,\n\n' +
        'We have received your payment of *₹5,000* towards *Shochi*.\n\n' +
        '• *Date:* 22/12/2026\n' +
        '• *Payment Mode:* Cash\n\n' +
        'Amount paid so far for this installment: ₹5,000.\n' +
        'Remaining amount to pay: ₹0.\n\n' +
        '— *SRI KARPAGAM SMALL SAVINGS*\n\n' +
        'Thank you for connecting with us!'
    );
    expect(message).not.toMatch(TAMIL_TEXT_PATTERN);
  });

  it('renders the exact Tamil receipt when Tamil is selected', () => {
    const message = buildPaymentReceiptMessage({ ...baseReceipt, language: 'ta' });

    expect(message).toBe(
      '*பணம் செலுத்தியதற்கான உறுதி ரசீது* 🧾\n\n' +
        'அன்பார்ந்த *Sathy Francis M*,\n\n' +
        '*Shochi* திட்டத்திற்கான உங்கள் தவணைத் தொகையான *₹5,000* வெற்றிகரமாகப் பெறப்பட்டது.\n\n' +
        '• *தேதி:* 22/12/2026\n' +
        '• *செலுத்திய முறை:* ரொக்கம்\n\n' +
        'இந்த தவணைக்காக இதுவரை செலுத்திய தொகை: ₹5,000.\n' +
        'செலுத்த வேண்டிய மீதமுள்ள தொகை: ₹0.\n\n' +
        '— *ஸ்ரீ கற்பகம் சிறு சேமிப்புகள்*\n\n' +
        'எங்களுடன் இணைந்து இருப்பதற்கு மிக்க மகிழ்ச்சி. நன்றி!'
    );
    expect(message).not.toMatch(/Payment|Date|Cash|Thank you|SRI KARPAGAM|Remaining amount/);
  });

  it('uses the actual transaction amounts and remaining balance', () => {
    const message = buildPaymentReceiptMessage({
      ...baseReceipt,
      amount: 3000,
      totalPaid: 4000,
      remainingDue: 1000,
      language: 'en',
    });

    expect(message).toContain('We have received your payment of *₹3,000* towards *Shochi*.');
    expect(message).toContain('Amount paid so far for this installment: ₹4,000.');
    expect(message).toContain('Remaining amount to pay: ₹1,000.');
  });

  it('keeps advance credit lines fully in the selected language', () => {
    const english = buildPaymentReceiptMessage({
      ...baseReceipt,
      amount: 12000,
      totalPaid: 12000,
      remainingDue: 0,
      advanceCredit: 2000,
      nextMonthDue: 10000,
      nextMonthRemainingAmount: 8000,
      language: 'en',
    });
    expect(english).toContain('Additional amount paid: ₹2,000.');
    expect(english).toContain('you need to pay ₹8,000 next month.');
    expect(english).not.toContain('Remaining amount to pay');
    expect(english).toContain(MESSAGE_FOOTERS.en);

    const tamil = buildPaymentReceiptMessage({
      ...baseReceipt,
      amount: 12000,
      totalPaid: 12000,
      remainingDue: 0,
      advanceCredit: 2000,
      nextMonthDue: 10000,
      nextMonthRemainingAmount: 8000,
      language: 'ta',
    });
    expect(tamil).toContain('கூடுதலாக செலுத்திய தொகை: ₹2,000.');
    expect(tamil).toContain('அடுத்த மாதம் செலுத்த வேண்டியது ₹8,000.');
    expect(tamil).not.toContain('Remaining amount to pay');
    expect(tamil).not.toContain('Additional amount paid');
    expect(tamil).toContain(MESSAGE_FOOTERS.ta);
  });

  it('derives the company name from the active profile and localizes the brand', () => {
    expect(getLocalizedCompanyName(BRAND_NAME, 'ta')).toBe(BRAND_NAME_TAMIL);
    expect(getLocalizedCompanyName(BRAND_NAME_TAMIL, 'en')).toBe(BRAND_NAME);
    expect(getLocalizedCompanyName('Custom Chits', 'en')).toBe('Custom Chits');
    expect(getLocalizedCompanyName('Custom Chits', 'ta')).toBe('Custom Chits');

    const customEnglish = buildPaymentReceiptMessage({
      ...baseReceipt,
      companyName: 'Custom Chits',
      language: 'en',
    });
    expect(customEnglish).toContain('— *Custom Chits*');

    const customTamil = buildPaymentReceiptMessage({
      ...baseReceipt,
      companyName: 'Custom Chits',
      language: 'ta',
    });
    expect(customTamil).toContain('— *Custom Chits*');
  });

  it('localizes every payment method without mixing languages', () => {
    const expected = {
      cash: { en: 'Cash', ta: 'ரொக்கம்' },
      upi: { en: 'UPI', ta: 'UPI' },
      bank_transfer: { en: 'Bank Transfer', ta: 'வங்கிப் பரிமாற்றம்' },
      neft: { en: 'NEFT', ta: 'NEFT' },
      net_banking: { en: 'Net Banking', ta: 'நெட் பேங்கிங்' },
    } as const;

    for (const method of Object.keys(expected) as Array<keyof typeof expected>) {
      expect(formatLocalizedPaymentMethod(method, 'en')).toBe(expected[method].en);
      expect(formatLocalizedPaymentMethod(method, 'ta')).toBe(expected[method].ta);
    }
  });

  it('returns the matching closing message for each language', () => {
    expect(getMessageFooter('en')).toBe('Thank you for connecting with us!');
    expect(getMessageFooter('ta')).toBe(
      'எங்களுடன் இணைந்து இருப்பதற்கு மிக்க மகிழ்ச்சி. நன்றி!'
    );
  });
});
