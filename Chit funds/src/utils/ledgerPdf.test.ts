import { afterEach, describe, expect, it, vi } from 'vitest';
import { downloadPaymentReceiptPdf } from './ledgerPdf';

const { renderedText } = vi.hoisted(() => ({ renderedText: [] as string[] }));

vi.mock('jspdf', () => ({
  jsPDF: class {
    internal = { pageSize: { getWidth: () => 148 } };

    setFont() {}
    setFontSize() {}
    setDrawColor() {}
    line() {}
    setFillColor() {}
    roundedRect() {}
    setTextColor() {}
    text(value: string | string[]) {
      renderedText.push(...(Array.isArray(value) ? value : [value]));
    }
    save() {}
  },
}));

describe('payment receipt PDF', () => {
  afterEach(() => {
    renderedText.length = 0;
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
});
