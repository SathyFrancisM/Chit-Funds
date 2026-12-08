import { afterEach, describe, expect, it, vi } from 'vitest';
import { downloadReportPdf } from './reportPdf';

const { renderedText, savedFiles } = vi.hoisted(() => ({
  renderedText: [] as string[],
  savedFiles: [] as string[],
}));

vi.mock('jspdf', () => ({
  jsPDF: class {
    internal = { pageSize: { getWidth: () => 297, getHeight: () => 210 } };

    addPage() {}
    getNumberOfPages() { return 1; }
    setFont() {}
    setFontSize() {}
    setFillColor() {}
    setDrawColor() {}
    rect() {}
    text(value: string | string[]) {
      renderedText.push(...(Array.isArray(value) ? value : [value]));
    }
    splitTextToSize(value: string) { return [value]; }
    save(filename: string) { savedFiles.push(filename); }
  },
}));

describe('report PDF download', () => {
  afterEach(() => {
    renderedText.length = 0;
    savedFiles.length = 0;
  });

  it('creates a PDF containing the report title, column labels, and row data', () => {
    downloadReportPdf({
      businessName: 'Sample Chit Fund',
      title: 'Cashbook',
      columns: [{ label: 'Date' }, { label: 'Amount' }],
      rows: [['08/12/2026', 'INR 5,000']],
      filename: 'company cashbook',
    });

    expect(renderedText.join('\n')).toContain('Sample Chit Fund');
    expect(renderedText.join('\n')).toContain('Cashbook');
    expect(renderedText.join('\n')).toContain('Date');
    expect(renderedText.join('\n')).toContain('INR 5,000');
    expect(savedFiles).toEqual(['company-cashbook.pdf']);
  });

  it('saves an empty report as a PDF with an explicit empty-state message', () => {
    downloadReportPdf({
      title: 'Empty report',
      columns: [{ label: 'Date' }],
      rows: [],
      filename: 'empty-report.pdf',
    });

    expect(renderedText.join('\n')).toContain('No records found.');
    expect(savedFiles).toEqual(['empty-report.pdf']);
  });
});
