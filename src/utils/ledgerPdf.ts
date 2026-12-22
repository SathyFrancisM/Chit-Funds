import { jsPDF } from 'jspdf';
import { formatDisplayDate } from './date';
import {
  getLocalizedCompanyName,
  MESSAGE_FOOTERS,
  type ReceiptLanguage,
} from './paymentReceipt';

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
  language?: ReceiptLanguage;
}

export interface PaymentReceiptPdfLabels {
  title: string;
  customerName: string;
  chitName: string;
  amountReceived: string;
  paymentDate: string;
  paymentMode: string;
  totalPaid: string;
  additionalAmountPaid: string;
  nextMonthInstallment: string;
  nextMonthPayableAfterCredit: string;
  advanceCreditAfterNextMonth: string;
  remainingDue: string;
  subscriberFallback: string;
  chitFallback: string;
  closing: string;
}

export function getPaymentReceiptPdfLabels(
  language: ReceiptLanguage = 'en'
): PaymentReceiptPdfLabels {
  if (language === 'ta') {
    return {
      title: 'பணம் செலுத்தியதற்கான உறுதி ரசீது',
      customerName: 'சந்தாதாரர் பெயர்',
      chitName: 'திட்டத்தின் பெயர்',
      amountReceived: 'பெறப்பட்ட தொகை',
      paymentDate: 'செலுத்திய தேதி',
      paymentMode: 'செலுத்திய முறை',
      totalPaid: 'இந்த தவணைக்காக இதுவரை செலுத்திய தொகை',
      additionalAmountPaid: 'கூடுதலாக செலுத்திய தொகை',
      nextMonthInstallment: 'அடுத்த மாத தவணை',
      nextMonthPayableAfterCredit: 'முன்பணம் கழித்த பிறகு அடுத்த மாதம் செலுத்த வேண்டியது',
      advanceCreditAfterNextMonth: 'அடுத்த மாதத்திற்குப் பிறகு மீதமுள்ள முன்பணம்',
      remainingDue: 'மீதமுள்ள தொகை',
      subscriberFallback: 'சந்தாதாரர்',
      chitFallback: 'சீட்டுத் திட்டம்',
      closing: MESSAGE_FOOTERS.ta,
    };
  }

  return {
    title: 'Payment Receipt',
    customerName: 'Customer name',
    chitName: 'Chit name',
    amountReceived: 'Amount received',
    paymentDate: 'Payment date',
    paymentMode: 'Payment mode',
    totalPaid: 'Total paid this installment',
    additionalAmountPaid: 'Additional amount paid',
    nextMonthInstallment: "Next month's installment",
    nextMonthPayableAfterCredit: 'Next month payable after credit',
    advanceCreditAfterNextMonth: 'Advance credit after next month',
    remainingDue: 'Remaining due',
    subscriberFallback: 'Subscriber',
    chitFallback: 'Chit Scheme',
    closing: MESSAGE_FOOTERS.en,
  };
}

function formatPdfAmount(amount: number): string {
  return `INR ${(amount || 0).toLocaleString('en-IN')}`;
}

function drawTextPaymentReceiptPdf(
  pdf: jsPDF,
  details: PaymentReceiptPdfDetails,
  labels: PaymentReceiptPdfLabels
): void {
  const pageWidth = pdf.internal.pageSize.getWidth();
  const centerX = pageWidth / 2;
  const businessName = getLocalizedCompanyName(details.businessName, details.language);
  let y = 22;

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(16);
  pdf.text(businessName, centerX, y, { align: 'center' });
  y += 11;
  pdf.setFontSize(13);
  pdf.text(labels.title, centerX, y, { align: 'center' });
  y += 8;
  pdf.setDrawColor(180);
  pdf.line(14, y, pageWidth - 14, y);
  y += 12;

  pdf.setFontSize(10);
  pdf.setFont('helvetica', 'normal');
  pdf.text(labels.customerName, 16, y);
  pdf.setFont('helvetica', 'bold');
  pdf.text(details.subscriberName || labels.subscriberFallback, pageWidth - 16, y, { align: 'right' });
  y += 9;
  pdf.setFont('helvetica', 'normal');
  pdf.text(labels.chitName, 16, y);
  pdf.setFont('helvetica', 'bold');
  pdf.text(details.chitName || labels.chitFallback, pageWidth - 16, y, { align: 'right' });
  y += 12;

  pdf.setFillColor(239, 253, 244);
  pdf.roundedRect(14, y - 5, pageWidth - 28, 22, 3, 3, 'F');
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.text(labels.amountReceived, centerX, y + 2, { align: 'center' });
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(16);
  pdf.setTextColor(21, 128, 61);
  pdf.text(formatPdfAmount(details.amountReceived), centerX, y + 11, { align: 'center' });
  pdf.setTextColor(0, 0, 0);
  y += 29;

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10);
  pdf.text(labels.paymentDate, 16, y);
  pdf.setFont('helvetica', 'bold');
  pdf.text(details.paymentDate, pageWidth - 16, y, { align: 'right' });
  y += 9;
  pdf.setFont('helvetica', 'normal');
  pdf.text(labels.paymentMode, 16, y);
  pdf.setFont('helvetica', 'bold');
  pdf.text(details.paymentMode, pageWidth - 16, y, { align: 'right' });
  y += 9;

  if (details.totalPaid !== undefined) {
    pdf.setFont('helvetica', 'normal');
    pdf.text(labels.totalPaid, 16, y);
    pdf.setFont('helvetica', 'bold');
    pdf.text(formatPdfAmount(details.totalPaid || 0), pageWidth - 16, y, { align: 'right' });
    y += 9;
  }

  if ((details.advanceCredit || 0) > 0) {
    pdf.setFont('helvetica', 'normal');
    pdf.text(labels.additionalAmountPaid, 16, y);
    pdf.setFont('helvetica', 'bold');
    pdf.text(formatPdfAmount(details.advanceCredit || 0), pageWidth - 16, y, { align: 'right' });
    y += 9;

    if (details.nextMonthDue !== undefined) {
      pdf.setFont('helvetica', 'normal');
      pdf.text(labels.nextMonthInstallment, 16, y);
      pdf.setFont('helvetica', 'bold');
      pdf.text(formatPdfAmount(details.nextMonthDue), pageWidth - 16, y, { align: 'right' });
      y += 9;
      pdf.setFont('helvetica', 'normal');
      pdf.text(labels.nextMonthPayableAfterCredit, 16, y);
      pdf.setFont('helvetica', 'bold');
      pdf.text(formatPdfAmount(details.nextMonthRemainingDue || 0), pageWidth - 16, y, { align: 'right' });
      y += 9;

      if ((details.remainingCredit || 0) > 0) {
        pdf.setFont('helvetica', 'normal');
        pdf.text(labels.advanceCreditAfterNextMonth, 16, y);
        pdf.setFont('helvetica', 'bold');
        pdf.text(formatPdfAmount(details.remainingCredit || 0), pageWidth - 16, y, { align: 'right' });
        y += 9;
      }
    }
  } else if (details.remainingDue !== undefined) {
    pdf.setFont('helvetica', 'normal');
    pdf.text(labels.remainingDue, 16, y);
    pdf.setFont('helvetica', 'bold');
    const hasRemainingDue = details.remainingDue > 0;
    pdf.setTextColor(hasRemainingDue ? 185 : 21, hasRemainingDue ? 28 : 128, hasRemainingDue ? 28 : 61);
    pdf.text(formatPdfAmount(details.remainingDue || 0), pageWidth - 16, y, { align: 'right' });
    pdf.setTextColor(0, 0, 0);
    y += 9;
  }

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.text(labels.closing, centerX, Math.min(Math.max(y + 6, 180), 200), { align: 'center' });
}

function drawTamilReceiptImage(
  pdf: jsPDF,
  details: PaymentReceiptPdfDetails,
  labels: PaymentReceiptPdfLabels
): boolean {
  if (typeof document === 'undefined') return false;

  const canvas = document.createElement('canvas');
  const width = 1240;
  const height = Math.round(width * (210 / 148));
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const pxPerMm = width / 148;
  const px = (mm: number) => mm * pxPerMm;
  const fontFamily = '"Noto Sans Tamil", "Nirmala UI", "Latha", "Tamil Sangam MN", Arial, sans-serif';

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  const drawText = (
    text: string,
    xMm: number,
    yMm: number,
    options: {
      size?: number;
      weight?: 'normal' | 'bold';
      align?: 'left' | 'right' | 'center';
      color?: string;
      maxWidthMm?: number;
    } = {}
  ) => {
    const {
      size = 10,
      weight = 'normal',
      align = 'left',
      color = '#000000',
      maxWidthMm,
    } = options;
    let fontSize = size;
    const setFont = () => {
      ctx.font = `${weight} ${Math.max(1, Math.round(px(fontSize * 0.3528)))}px ${fontFamily}`;
    };
    setFont();
    if (maxWidthMm) {
      while (fontSize > 5 && ctx.measureText(text).width > px(maxWidthMm)) {
        fontSize -= 0.5;
        setFont();
      }
    }
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(text, px(xMm), px(yMm));
  };

  const drawRow = (
    label: string,
    value: string,
    yMm: number,
    color = '#000000'
  ) => {
    drawText(label, 16, yMm, { size: 10, maxWidthMm: 62, color });
    drawText(value, pageWidth - 16, yMm, {
      size: 10,
      weight: 'bold',
      align: 'right',
      color,
      maxWidthMm: 60,
    });
  };

  const businessName = getLocalizedCompanyName(details.businessName, details.language);
  drawText(businessName, pageWidth / 2, 22, {
    size: 16,
    weight: 'bold',
    align: 'center',
    maxWidthMm: 120,
  });
  drawText(labels.title, pageWidth / 2, 33, {
    size: 13,
    weight: 'bold',
    align: 'center',
    maxWidthMm: 120,
  });

  ctx.fillStyle = '#B4B4B4';
  ctx.fillRect(px(14), px(41), px(pageWidth - 28), Math.max(1, px(0.3)));

  drawRow(
    labels.customerName,
    details.subscriberName || labels.subscriberFallback,
    53
  );
  drawRow(labels.chitName, details.chitName || labels.chitFallback, 62);

  ctx.fillStyle = '#EFFDF4';
  ctx.fillRect(px(14), px(69), px(pageWidth - 28), px(22));
  drawText(labels.amountReceived, pageWidth / 2, 76, {
    size: 9,
    align: 'center',
  });
  drawText(formatPdfAmount(details.amountReceived), pageWidth / 2, 85, {
    size: 16,
    weight: 'bold',
    align: 'center',
    color: '#15803D',
  });

  let y = 103;
  drawRow(labels.paymentDate, details.paymentDate, y);
  y += 9;
  drawRow(labels.paymentMode, details.paymentMode, y);
  y += 9;

  if (details.totalPaid !== undefined) {
    drawRow(labels.totalPaid, formatPdfAmount(details.totalPaid || 0), y);
    y += 9;
  }

  if ((details.advanceCredit || 0) > 0) {
    drawRow(labels.additionalAmountPaid, formatPdfAmount(details.advanceCredit || 0), y);
    y += 9;

    if (details.nextMonthDue !== undefined) {
      drawRow(labels.nextMonthInstallment, formatPdfAmount(details.nextMonthDue), y);
      y += 9;
      drawRow(
        labels.nextMonthPayableAfterCredit,
        formatPdfAmount(details.nextMonthRemainingDue || 0),
        y
      );
      y += 9;

      if ((details.remainingCredit || 0) > 0) {
        drawRow(
          labels.advanceCreditAfterNextMonth,
          formatPdfAmount(details.remainingCredit || 0),
          y
        );
        y += 9;
      }
    }
  } else if (details.remainingDue !== undefined) {
    const hasRemainingDue = details.remainingDue > 0;
    drawRow(
      labels.remainingDue,
      formatPdfAmount(details.remainingDue || 0),
      y,
      hasRemainingDue ? '#B91C1C' : '#15803D'
    );
    y += 9;
  }

  const closingY = Math.min(Math.max(y + 6, 182), 200);
  drawText(labels.closing, pageWidth / 2, closingY, {
    size: 9,
    align: 'center',
    color: '#374151',
    maxWidthMm: 120,
  });

  pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, pageWidth, pageHeight);
  return true;
}

export async function downloadPaymentReceiptPdf(details: PaymentReceiptPdfDetails): Promise<void> {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a5' });
  const language: ReceiptLanguage = details.language === 'ta' ? 'ta' : 'en';
  const labels = getPaymentReceiptPdfLabels(language);
  const localizedDetails: PaymentReceiptPdfDetails = {
    ...details,
    language,
    businessName: getLocalizedCompanyName(details.businessName, language),
  };

  if (language === 'ta') {
    const renderedAsImage = drawTamilReceiptImage(pdf, localizedDetails, labels);
    if (!renderedAsImage) {
      drawTextPaymentReceiptPdf(pdf, localizedDetails, labels);
    }
  } else {
    drawTextPaymentReceiptPdf(pdf, localizedDetails, labels);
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
