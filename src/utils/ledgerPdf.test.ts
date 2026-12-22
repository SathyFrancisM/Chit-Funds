import { afterEach, describe, expect, it, vi } from 'vitest';
import { downloadPaymentReceiptPdf, getPaymentReceiptPdfLabels } from './ledgerPdf';
import { BRAND_NAME, BRAND_NAME_TAMIL } from './brand';

const { renderedText, addedImages } = vi.hoisted(() => ({
  renderedText: [] as string[],
  addedImages: [] as string[],
}));

vi.mock('jspdf', () => ({
  jsPDF: class {
    internal = { pageSize: { getWidth: () => 148, getHeight: () => 210 } };

    setFont() {}
    setFontSize() {}
    setDrawColor() {}
    line() {}
    setFillColor() {}
    roundedRect() {}
    setTextColor() {}
    addImage(image: string) {
      addedImages.push(image);
    }
    text(value: string | string[]) {
      renderedText.push(...(Array.isArray(value) ? value : [value]));
    }
    save() {}
  },
}));

describe('payment receipt PDF', () => {
  afterEach(() => {
    renderedText.length = 0;
    addedImages.length = 0;
    vi.unstubAllGlobals();
  });

  it('includes the required customer and payment details without receipt references', () => {
    downloadPaymentReceiptPdf({
      businessName: 'Sample Chit Fund',
      subscriberName: 'Sample Customer',
      chitName: 'Sample Chit',
      amountReceived: 5000,
      paymentDate: '15/03/2026',
      paymentMode: 'UPI',
      remainingDue: 1200,
    });

    const content = renderedText.join('\n');
    expect(content).toContain('Sample Chit Fund');
    expect(content).toContain('Sample Customer');
    expect(content).toContain('Sample Chit');
    expect(content).toContain('INR 5,000');
    expect(content).toContain('15/03/2026');
    expect(content).toContain('UPI');
    expect(content).toContain('Remaining due');
    expect(content).toContain('INR 1,200');
    expect(content).not.toMatch(/receipt\s*(no\.?|number)|reference|phone|9876543210/i);
  });

  it('shows an explicit zero balance when the installment is fully paid', () => {
    downloadPaymentReceiptPdf({
      businessName: 'Sample Chit Fund',
      subscriberName: 'Sample Customer',
      chitName: 'Sample Chit',
      amountReceived: 5000,
      paymentDate: '15/03/2026',
      paymentMode: 'Cash',
      remainingDue: 0,
    });

    const content = renderedText.join('\n');
    expect(content).toContain('Remaining due');
    expect(content).toContain('INR 0');
  });

  it('shows advance credit and the next installment payable after credit', () => {
    downloadPaymentReceiptPdf({
      businessName: 'Sample Chit Fund',
      subscriberName: 'Sample Customer',
      chitName: 'Sample Chit',
      amountReceived: 12000,
      paymentDate: '15/03/2026',
      paymentMode: 'UPI',
      totalPaid: 12000,
      advanceCredit: 2000,
      nextMonthDue: 10000,
      nextMonthRemainingDue: 8000,
    });

    const content = renderedText.join('\n');
    expect(content).toContain('Additional amount paid');
    expect(content).toContain('Next month payable after credit');
    expect(content).toContain('INR 8,000');
    expect(content).not.toContain('Remaining due');
  });

  it('renders the entire receipt in Tamil as an image and localizes the company name', async () => {
    const drawnText: string[] = [];
    const context = {
      fillStyle: '',
      font: '',
      textAlign: 'left',
      textBaseline: 'alphabetic',
      fillRect() {},
      measureText(text: string) {
        return { width: text.length * 8 };
      },
      fillText(text: string) {
        drawnText.push(text);
      },
    };
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => context,
      toDataURL: () => 'data:image/png;base64,tamil-receipt',
    };
    vi.stubGlobal('document', {
      createElement: () => canvas,
    });

    await downloadPaymentReceiptPdf({
      businessName: BRAND_NAME,
      subscriberName: 'Sathy Francis M',
      chitName: 'Shochi',
      amountReceived: 5000,
      paymentDate: '22/12/2026',
      paymentMode: 'ரொக்கம்',
      totalPaid: 5000,
      remainingDue: 0,
      language: 'ta',
    });

    expect(addedImages).toEqual(['data:image/png;base64,tamil-receipt']);
    const content = drawnText.join('\n');
    expect(content).toContain(BRAND_NAME_TAMIL);
    expect(content).toContain('பணம் செலுத்தியதற்கான உறுதி ரசீது');
    expect(content).toContain('சந்தாதாரர் பெயர்');
    expect(content).toContain('திட்டத்தின் பெயர்');
    expect(content).toContain('பெறப்பட்ட தொகை');
    expect(content).toContain('செலுத்திய தேதி');
    expect(content).toContain('செலுத்திய முறை');
    expect(content).toContain('ரொக்கம்');
    expect(content).toContain('மீதமுள்ள தொகை');
    expect(content).toContain('எங்களுடன் இணைந்து இருப்பதற்கு மிக்க மகிழ்ச்சி. நன்றி!');
    expect(content).not.toContain('Payment Receipt');
    expect(content).not.toContain('SRI KARPAGAM SMALL SAVINGS');
    expect(renderedText).toEqual([]);
  });

  it('provides fully localized PDF labels for both languages', () => {
    const english = getPaymentReceiptPdfLabels('en');
    expect(english.title).toBe('Payment Receipt');
    expect(english.remainingDue).toBe('Remaining due');
    expect(english.closing).toBe('Thank you for connecting with us!');

    const tamil = getPaymentReceiptPdfLabels('ta');
    expect(tamil.title).toBe('பணம் செலுத்தியதற்கான உறுதி ரசீது');
    expect(tamil.remainingDue).toBe('மீதமுள்ள தொகை');
    expect(tamil.closing).toBe('எங்களுடன் இணைந்து இருப்பதற்கு மிக்க மகிழ்ச்சி. நன்றி!');
    expect(JSON.stringify(tamil)).not.toMatch(/Payment|Remaining|Thank you|Customer/);
  });
});
