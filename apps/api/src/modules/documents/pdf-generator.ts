import PDFDocument from 'pdfkit';
import type { CommercialDocumentItem } from '@revotek/shared';

export function renderCommercialDocumentPdf(docData: CommercialDocumentItem): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48 });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err: Error) => reject(err));

    // Brand Header
    doc
      .fillColor('#123B70')
      .fontSize(18)
      .font('Helvetica-Bold')
      .text('REVOTEK ELEVATORS', 48, 48);

    doc
      .fillColor('#64748B')
      .fontSize(9)
      .font('Helvetica')
      .text('Elevator Installation • AMC • Modernization • Breakdown Service', 48, 70);

    doc
      .fillColor('#111827')
      .fontSize(14)
      .font('Helvetica-Bold')
      .text(docData.documentType.replace(/_/g, ' ').toUpperCase(), 350, 48, { align: 'right' });

    doc
      .fontSize(10)
      .font('Helvetica')
      .text(`No: ${docData.documentNumber}`, 350, 68, { align: 'right' })
      .text(`Date: ${docData.issueDate}`, 350, 82, { align: 'right' })
      .text(`Status: ${docData.status.replace(/_/g, ' ').toUpperCase()}`, 350, 96, {
        align: 'right',
      });

    doc.moveTo(48, 120).lineTo(547, 120).strokeColor('#E2E8F0').stroke();

    // Customer & Subject
    doc.fillColor('#111827').fontSize(10).font('Helvetica-Bold').text('Bill To / Customer:', 48, 134);
    doc
      .font('Helvetica')
      .text(docData.customerName, 48, 148)
      .text(docData.siteName ? `Site: ${docData.siteName}` : '', 48, 162);

    doc.font('Helvetica-Bold').text('Subject:', 48, 188);
    doc.font('Helvetica').text(docData.subject, 100, 188, { width: 440 });

    // Line items header
    let y = 224;
    doc.rect(48, y, 499, 22).fill('#123B70');
    doc.fillColor('#FFFFFF').fontSize(9).font('Helvetica-Bold');
    doc.text('#', 54, y + 6, { width: 24 });
    doc.text('Description', 80, y + 6, { width: 210 });
    doc.text('Qty', 295, y + 6, { width: 45, align: 'right' });
    doc.text('Rate', 345, y + 6, { width: 65, align: 'right' });
    doc.text('Tax %', 415, y + 6, { width: 45, align: 'right' });
    doc.text('Total', 465, y + 6, { width: 76, align: 'right' });

    y += 26;
    doc.fillColor('#111827').font('Helvetica').fontSize(9);

    docData.items.forEach((item, index) => {
      if (y > 700) {
        doc.addPage();
        y = 48;
      }
      doc.text(String(index + 1), 54, y, { width: 24 });
      doc.text(item.description, 80, y, { width: 210 });
      doc.text(item.quantity, 295, y, { width: 45, align: 'right' });
      doc.text(item.unitPrice, 345, y, { width: 65, align: 'right' });
      doc.text(`${item.taxRatePercent}%`, 415, y, { width: 45, align: 'right' });
      doc.text(item.lineTotal, 465, y, { width: 76, align: 'right' });
      y += 22;
      doc.moveTo(48, y - 4).lineTo(547, y - 4).strokeColor('#E2E8F0').stroke();
    });

    y += 12;
    doc.font('Helvetica').fontSize(10);
    doc.text('Subtotal (INR):', 340, y, { width: 110, align: 'right' });
    doc.text(docData.subtotalAmount, 460, y, { width: 81, align: 'right' });
    y += 16;
    doc.text('Tax / GST (INR):', 340, y, { width: 110, align: 'right' });
    doc.text(docData.taxAmount, 460, y, { width: 81, align: 'right' });
    y += 18;
    doc.font('Helvetica-Bold').fontSize(11).fillColor('#123B70');
    doc.text('Grand Total (INR):', 340, y, { width: 110, align: 'right' });
    doc.text(docData.totalAmount, 460, y, { width: 81, align: 'right' });

    if (docData.notes) {
      y += 34;
      doc.fillColor('#64748B').font('Helvetica-Bold').fontSize(9).text('Notes & Terms:', 48, y);
      doc.font('Helvetica').text(docData.notes, 48, y + 14, { width: 499 });
    }

    doc.end();
  });
}
