import PDFDocument from 'pdfkit';
import type { ReportDataset } from '@revotek/shared';

export function renderReportPdf(dataset: ReportDataset): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const isLandscape = dataset.columns.length > 5;
    const doc = new PDFDocument({
      size: 'A4',
      layout: isLandscape ? 'landscape' : 'portrait',
      margin: 36,
    });
    const chunks: Buffer[] = [];

    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err: Error) => reject(err));

    const pageWidth = isLandscape ? 841.89 : 595.28;
    const pageHeight = isLandscape ? 595.28 : 841.89;
    const margin = 36;
    const usableWidth = pageWidth - margin * 2;
    const maxY = pageHeight - 44;

    doc
      .fillColor('#123B70')
      .fontSize(15)
      .font('Helvetica-Bold')
      .text('REVOTEK ELEVATORS — ERP REPORT', margin, margin);

    doc.fillColor('#111827').fontSize(12).text(dataset.title, margin, margin + 22);
    doc
      .fillColor('#64748B')
      .fontSize(8.5)
      .font('Helvetica')
      .text(
        `${dataset.description} | Generated: ${new Date().toISOString().slice(0, 10)}`,
        margin,
        margin + 38,
      );

    let y = margin + 58;
    if (dataset.summary.length > 0) {
      doc.fillColor('#123B70').fontSize(8.5).font('Helvetica-Bold');
      doc.text(
        dataset.summary.map((s) => `${s.label}: ${s.value}`).join('   |   '),
        margin,
        y,
        { width: usableWidth },
      );
      y += 18;
    }

    const cols = dataset.columns;
    const colWidth = Math.floor(usableWidth / Math.max(1, cols.length));

    const drawHeader = () => {
      doc.moveTo(margin, y).lineTo(pageWidth - margin, y).strokeColor('#CBD5E1').stroke();
      y += 6;
      doc.fillColor('#111827').fontSize(8).font('Helvetica-Bold');
      cols.forEach((col, i) => {
        doc.text(col.header, margin + i * colWidth, y, {
          width: colWidth - 4,
          ellipsis: true,
        });
      });
      y += 16;
      doc.moveTo(margin, y - 3).lineTo(pageWidth - margin, y - 3).strokeColor('#E2E8F0').stroke();
      doc.font('Helvetica').fontSize(7.5).fillColor('#1E293B');
    };

    drawHeader();

    for (const row of dataset.rows) {
      if (y > maxY) {
        doc.addPage();
        y = margin;
        drawHeader();
      }
      cols.forEach((col, i) => {
        doc.text(String(row[col.key] ?? ''), margin + i * colWidth, y, {
          width: colWidth - 4,
          ellipsis: true,
        });
      });
      y += 14;
    }

    doc.end();
  });
}
