import { formatDisplayDate } from './date';

export interface LedgerPdfRow {
  date: string;
  member: string;
  chit: string;
  type: string;
  incoming: number;
  outgoing: number;
  method: string;
  status: string;
}

export interface LedgerPdfSummary {
  incoming: number;
  outgoing: number;
  pending: number;
  advance: number;
  closingBalance: number;
}

export interface PaymentReceiptPdfDetails {
  businessName: string;
  subscriberName: string;
  chitName: string;
  amountReceived: number;
  paymentDate: string;
  paymentMode: string;
  totalPaid?: number;
  remainingDue?: number;
  advanceCredit?: number;
  nextMonthDue?: number;
  nextMonthRemainingDue?: number;
  remainingCredit?: number;
}

export async function downloadPaymentReceiptPdf(details: PaymentReceiptPdfDetails): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a5' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const centerX = pageWidth / 2;
  let y = 22;

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(16);
  pdf.text(details.businessName || 'Chit Fund', centerX, y, { align: 'center' });
  y += 11;
  pdf.setFontSize(13);
  pdf.text('Payment Receipt', centerX, y, { align: 'center' });
  y += 8;
  pdf.setDrawColor(180);
  pdf.line(14, y, pageWidth - 14, y);
  y += 12;

  pdf.setFontSize(10);
  pdf.setFont('helvetica', 'normal');
  pdf.text('Customer name', 16, y);
  pdf.setFont('helvetica', 'bold');
  pdf.text(details.subscriberName || 'Subscriber', pageWidth - 16, y, { align: 'right' });
  y += 9;
  pdf.setFont('helvetica', 'normal');
  pdf.text('Chit name', 16, y);
  pdf.setFont('helvetica', 'bold');
  pdf.text(details.chitName || 'Chit Scheme', pageWidth - 16, y, { align: 'right' });
  y += 12;

  pdf.setFillColor(239, 253, 244);
  pdf.roundedRect(14, y - 5, pageWidth - 28, 22, 3, 3, 'F');
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.text('Amount received', centerX, y + 2, { align: 'center' });
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(16);
  pdf.setTextColor(21, 128, 61);
  pdf.text(`INR ${details.amountReceived.toLocaleString('en-IN')}`, centerX, y + 11, { align: 'center' });
  pdf.setTextColor(0, 0, 0);
  y += 29;

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10);
  pdf.text('Payment date', 16, y);
  pdf.setFont('helvetica', 'bold');
  pdf.text(details.paymentDate, pageWidth - 16, y, { align: 'right' });
  y += 9;
  pdf.setFont('helvetica', 'normal');
  pdf.text('Payment mode', 16, y);
  pdf.setFont('helvetica', 'bold');
  pdf.text(details.paymentMode, pageWidth - 16, y, { align: 'right' });
  y += 9;

  if (details.totalPaid !== undefined) {
    pdf.setFont('helvetica', 'normal');
    pdf.text('Total paid this installment', 16, y);
    pdf.setFont('helvetica', 'bold');
    pdf.text(`INR ${(details.totalPaid || 0).toLocaleString('en-IN')}`, pageWidth - 16, y, { align: 'right' });
    y += 9;
  }

  if ((details.advanceCredit || 0) > 0) {
    pdf.setFont('helvetica', 'normal');
    pdf.text('Additional amount paid', 16, y);
    pdf.setFont('helvetica', 'bold');
    pdf.text(`INR ${(details.advanceCredit || 0).toLocaleString('en-IN')}`, pageWidth - 16, y, { align: 'right' });
    y += 9;

    if (details.nextMonthDue !== undefined) {
      pdf.setFont('helvetica', 'normal');
      pdf.text("Next month's installment", 16, y);
      pdf.setFont('helvetica', 'bold');
      pdf.text(`INR ${details.nextMonthDue.toLocaleString('en-IN')}`, pageWidth - 16, y, { align: 'right' });
      y += 9;
      pdf.setFont('helvetica', 'normal');
      pdf.text('Next month payable after credit', 16, y);
      pdf.setFont('helvetica', 'bold');
      pdf.text(`INR ${(details.nextMonthRemainingDue || 0).toLocaleString('en-IN')}`, pageWidth - 16, y, { align: 'right' });
      y += 9;

      if ((details.remainingCredit || 0) > 0) {
        pdf.setFont('helvetica', 'normal');
        pdf.text('Advance credit after next month', 16, y);
        pdf.setFont('helvetica', 'bold');
        pdf.text(`INR ${(details.remainingCredit || 0).toLocaleString('en-IN')}`, pageWidth - 16, y, { align: 'right' });
        y += 9;
      }
    }
  } else if (details.remainingDue !== undefined) {
    pdf.setFont('helvetica', 'normal');
    pdf.text('Remaining due', 16, y);
    pdf.setFont('helvetica', 'bold');
    const hasRemainingDue = details.remainingDue > 0;
    pdf.setTextColor(hasRemainingDue ? 185 : 21, hasRemainingDue ? 28 : 128, hasRemainingDue ? 28 : 61);
    pdf.text(`INR ${(details.remainingDue || 0).toLocaleString('en-IN')}`, pageWidth - 16, y, { align: 'right' });
    pdf.setTextColor(0, 0, 0);
  }

  const filename = `payment-receipt-${Date.now()}.pdf`;
  pdf.save(filename);
}

export async function downloadLedgerPdf(
  businessName: string,
  title: string,
  selectedSubject: string,
  period: string,
  rows: LedgerPdfRow[],
  summary: LedgerPdfSummary
): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const left = 12;
  const right = 285;
  let y = 16;
  let page = 1;
  const lineHeight = 7;

  const drawHeader = () => {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(15);
    pdf.text(businessName || 'Chit Fund', left, y);
    y += 8;
    pdf.setFontSize(12);
    pdf.text(title, left, y);
    y += 7;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);
    pdf.text(`For: ${selectedSubject || 'All chits'}    Period: ${period}`, left, y);
    pdf.text(`Generated: ${formatDisplayDate(new Date())}`, right, y, { align: 'right' });
    y += 7;
    pdf.setFont('helvetica', 'bold');
    pdf.text('Date', left, y);
    pdf.text('Member / Party', 37, y);
    pdf.text('Chit', 95, y);
    pdf.text('Type', 143, y);
    pdf.text('Incoming', 180, y, { align: 'right' });
    pdf.text('Outgoing', 209, y, { align: 'right' });
    pdf.text('Mode', 222, y);
    pdf.text('Status', 270, y, { align: 'right' });
    y += 2;
    pdf.line(left, y, right, y);
    y += 5;
    pdf.setFont('helvetica', 'normal');
  };

  drawHeader();
  rows.forEach((row) => {
    if (y > 180) {
      pdf.setFontSize(8);
      pdf.text(`Page ${page}`, right, 202, { align: 'right' });
      pdf.addPage();
      page += 1;
      y = 16;
      drawHeader();
    }
    pdf.setFontSize(8);
    pdf.text(formatDisplayDate(row.date), left, y);
    pdf.text(row.member.slice(0, 28), 37, y);
    pdf.text(row.chit.slice(0, 24), 95, y);
    pdf.text(row.type.slice(0, 16), 143, y);
    if (row.incoming > 0) pdf.text(row.incoming.toLocaleString('en-IN'), 180, y, { align: 'right' });
    if (row.outgoing > 0) pdf.text(row.outgoing.toLocaleString('en-IN'), 209, y, { align: 'right' });
    pdf.text(row.method.slice(0, 14), 222, y);
    pdf.text(row.status.slice(0, 16), 270, y, { align: 'right' });
    y += lineHeight;
  });

  if (y > 170) {
    pdf.setFontSize(8);
    pdf.text(`Page ${page}`, right, 202, { align: 'right' });
    pdf.addPage();
    page += 1;
    y = 16;
  }

  y += 2;
  pdf.line(left, y, right, y);
  y += 7;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9);
  pdf.text(`Incoming: ${summary.incoming.toLocaleString('en-IN')}`, left, y);
  pdf.text(`Outgoing: ${summary.outgoing.toLocaleString('en-IN')}`, 73, y);
  pdf.text(`Pending: ${summary.pending.toLocaleString('en-IN')}`, 140, y);
  pdf.text(`Advance: ${summary.advance.toLocaleString('en-IN')}`, 195, y);
  y += 7;
  pdf.text(`Closing balance: ${summary.closingBalance.toLocaleString('en-IN')}`, left, y);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.text(`Page ${page}`, right, 202, { align: 'right' });
  const filename = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now()}.pdf`;
  pdf.save(filename);
}
