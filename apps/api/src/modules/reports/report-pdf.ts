import PDFDocument from 'pdfkit';
import type { ReportDataset } from '@revotek/shared';

export function renderReportPdf(dataset: ReportDataset): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40 });
    const chunks: Buffer[] = [];

    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err: Error) => reject(err));

    doc
      .fillColor('#123B70')
      .fontSize(16)
      .font('Helvetica-Bold')
      .text('REVOTEK ELEVATORS — ERP REPORT', 40, 40);

    doc.fillColor('#111827').fontSize(13).text(dataset.title, 40, 66);
    doc.fillColor('#64748B').fontSize(9).font('Helvetica').text(dataset.description, 40, 84);

    let y = 108;
    if (dataset.summary.length > 0) {
      doc.fillColor('#123B70').fontSize(9).font('Helvetica-Bold');
      doc.text(dataset.summary.map((s) => `${s.label}: ${s.value}`).join('   |   '), 40, y);
      y += 20;
    }

    doc.moveTo(40, y).lineTo(555, y).strokeColor('#CBD5E1').stroke();
    y += 10;

    const previewCols = dataset.columns.slice(0, 5);
    const colWidth = Math.floor(515 / Math.max(1, previewCols.length));

    doc.fillColor('#111827').fontSize(8.5).font('Helvetica-Bold');
    previewCols.forEach((col, i) => {
      doc.text(col.header, 40 + i * colWidth, y, { width: colWidth - 4, ellipsis: true });
    });
    y += 16;

    doc.font('Helvetica').fontSize(8);
    for (const row of dataset.rows.slice(0, 35)) {
      if (y > 760) {
        doc.addPage();
        y = 40;
      }
      previewCols.forEach((col, i) => {
        doc.text(String(row[col.key] ?? ''), 40 + i * colWidth, y, {
          width: colWidth - 4,
          ellipsis: true,
        });
      });
      y += 15;
    }

    doc.end();
  });
}
