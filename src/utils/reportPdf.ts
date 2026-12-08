import { formatDisplayDate } from './date';

export interface ReportPdfColumn {
  label: string;
  width?: number;
}

export interface ReportPdfOptions {
  businessName?: string;
  title: string;
  subtitle?: string;
  columns: ReportPdfColumn[];
  rows: Array<Array<string | number>>;
  filename: string;
  orientation?: 'portrait' | 'landscape';
}

export async function downloadReportPdf({
  businessName,
  title,
  subtitle,
  columns,
  rows,
  filename,
  orientation = 'landscape',
}: ReportPdfOptions): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 10;
  const tableWidth = pageWidth - margin * 2;
  const totalColumnWidth = columns.reduce((total, column) => total + (column.width || 1), 0);
  const columnWidths = columns.map((column) => tableWidth * (column.width || 1) / totalColumnWidth);
  const pageNumber = () => `Page ${pdf.getNumberOfPages()}`;
  let y = margin;

  const drawPageHeader = () => {
    if (businessName) {
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(10);
      pdf.text(businessName, margin, y);
      y += 6;
    }

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(15);
    pdf.text(title, margin, y);
    y += 6;

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    if (subtitle) {
      pdf.text(subtitle, margin, y);
      y += 5;
    }
    pdf.text(`Generated: ${formatDisplayDate(new Date())}`, pageWidth - margin, y, { align: 'right' });
    y += 5;

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7);
    let x = margin;
    columns.forEach((column, index) => {
      const cellWidth = columnWidths[index];
      pdf.setFillColor(238, 240, 242);
      pdf.rect(x, y - 3.5, cellWidth, 7, 'F');
      pdf.text(pdf.splitTextToSize(column.label, cellWidth - 3), x + 1.5, y);
      x += cellWidth;
    });
    y += 5;
    pdf.setFont('helvetica', 'normal');
  };

  const drawFooter = () => {
    pdf.setFontSize(7);
    pdf.text(pageNumber(), pageWidth - margin, pageHeight - 5, { align: 'right' });
  };

  drawPageHeader();
  if (rows.length === 0) {
    pdf.setFontSize(9);
    pdf.text('No records found.', margin, y + 4);
  } else {
    rows.forEach((row) => {
      const cellLines = columns.map((_, index) => {
        const value = String(row[index] ?? '—').replace(/₹/g, 'INR ');
        return pdf.splitTextToSize(value, columnWidths[index] - 3);
      });
      const rowHeight = Math.max(5, ...cellLines.map((lines) => lines.length * 3.5 + 2));
      if (y + rowHeight > pageHeight - 12) {
        drawFooter();
        pdf.addPage();
        y = margin;
        drawPageHeader();
      }

      let x = margin;
      cellLines.forEach((lines, index) => {
        pdf.setDrawColor(220, 220, 220);
        pdf.rect(x, y - 3, columnWidths[index], rowHeight);
        pdf.text(lines, x + 1.5, y);
        x += columnWidths[index];
      });
      y += rowHeight;
    });
  }

  drawFooter();
  const safeFilename = filename.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/-+/g, '-');
  pdf.save(safeFilename.toLowerCase().endsWith('.pdf') ? safeFilename : `${safeFilename}.pdf`);
}
