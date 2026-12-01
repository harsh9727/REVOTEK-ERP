import PDFDocument from 'pdfkit';
import type { RecordExportDocument } from '@revotek/shared';

export interface RenderRecordPdfOptions {
  logoBuffer?: Buffer | null;
  photoBuffer?: Buffer | null;
}

const COLORS = {
  primary: '#123B70',
  primaryLight: '#EFF6FF',
  slate900: '#0F172A',
  slate700: '#334155',
  slate500: '#64748B',
  border: '#CBD5E1',
  surface: '#F8FAFC',
  white: '#FFFFFF',
};

function formatDisplayTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
}

export function renderRecordExportPdf(
  documentData: RecordExportDocument,
  options?: RenderRecordPdfOptions,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 40,
      bufferPages: true,
    });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err: Error) => reject(err));

    const margin = 40;
    const pageWidth = 595.28;
    const pageHeight = 841.89;
    const usableWidth = pageWidth - margin * 2;
    const bottomLimit = pageHeight - 54;

    let y = margin;

    const ensureSpace = (neededHeight: number) => {
      if (y + neededHeight > bottomLimit) {
        doc.addPage();
        y = margin;
        drawContinuationHeader();
      }
    };

    const drawContinuationHeader = () => {
      doc
        .fillColor(COLORS.primary)
        .font('Helvetica-Bold')
        .fontSize(9.5)
        .text(`${documentData.company.name} — ${documentData.title}`, margin, y, {
          width: usableWidth,
        });
      y += 14;
      doc
        .moveTo(margin, y)
        .lineTo(pageWidth - margin, y)
        .strokeColor(COLORS.border)
        .lineWidth(0.75)
        .stroke();
      y += 10;
    };

    // Header Banner
    const headerHeight = 82;
    doc.roundedRect(margin, y, usableWidth, headerHeight, 6).fill(COLORS.primary);

    // Company logo or vector emblem
    const logoBoxX = margin + 12;
    const logoBoxY = y + 14;
    const logoSize = 52;
    let logoEmbedded = false;
    if (options?.logoBuffer && options.logoBuffer.length > 0) {
      try {
        doc.save();
        doc.roundedRect(logoBoxX, logoBoxY, logoSize, logoSize, 4).fill(COLORS.white);
        doc.image(options.logoBuffer, logoBoxX + 3, logoBoxY + 3, {
          fit: [logoSize - 6, logoSize - 6],
          align: 'center',
          valign: 'center',
        });
        doc.restore();
        logoEmbedded = true;
      } catch {
        logoEmbedded = false;
      }
    }
    if (!logoEmbedded) {
      doc.save();
      doc.roundedRect(logoBoxX, logoBoxY, logoSize, logoSize, 6).fill(COLORS.white);
      doc
        .fillColor(COLORS.primary)
        .font('Helvetica-Bold')
        .fontSize(17)
        .text('RE', logoBoxX, logoBoxY + 17, { width: logoSize, align: 'center' });
      doc.restore();
    }

    // Optional employee photo on right side of header
    let photoWidthReserve = 0;
    if (options?.photoBuffer && options.photoBuffer.length > 0) {
      try {
        const photoX = pageWidth - margin - 64;
        const photoY = y + 13;
        doc.save();
        doc.roundedRect(photoX, photoY, 52, 56, 4).fill(COLORS.white);
        doc.image(options.photoBuffer, photoX + 2, photoY + 2, {
          fit: [48, 52],
          align: 'center',
          valign: 'center',
        });
        doc.restore();
        photoWidthReserve = 68;
      } catch {
        photoWidthReserve = 0;
      }
    }

    const headerTextX = logoBoxX + logoSize + 14;
    const headerTextWidth = usableWidth - logoSize - 38 - photoWidthReserve;

    doc
      .fillColor(COLORS.white)
      .font('Helvetica-Bold')
      .fontSize(14)
      .text(documentData.company.name.toUpperCase(), headerTextX, y + 12, {
        width: headerTextWidth,
      });

    const contactParts = [
      documentData.company.email,
      documentData.company.phone,
      documentData.company.gstin ? `GSTIN: ${documentData.company.gstin}` : null,
    ].filter(Boolean);

    doc
      .fillColor('#DCE6F5')
      .font('Helvetica')
      .fontSize(8)
      .text(
        contactParts.length > 0
          ? contactParts.join('  |  ')
          : documentData.company.legalName ?? 'Revotek Elevators ERP',
        headerTextX,
        y + 30,
        { width: headerTextWidth, ellipsis: true },
      );

    doc
      .fillColor(COLORS.white)
      .font('Helvetica-Bold')
      .fontSize(11)
      .text(documentData.title, headerTextX, y + 46, {
        width: headerTextWidth,
        ellipsis: true,
      });

    doc
      .fillColor('#DCE6F5')
      .font('Helvetica')
      .fontSize(8)
      .text(
        `${documentData.subtitle ? `${documentData.subtitle}  |  ` : ''}Generated: ${formatDisplayTimestamp(documentData.generatedAt)}`,
        headerTextX,
        y + 62,
        { width: headerTextWidth, ellipsis: true },
      );

    y += headerHeight + 16;

    // Sections (2-column cards)
    for (const section of documentData.sections) {
      if (section.fields.length === 0) continue;
      ensureSpace(64);

      doc
        .fillColor(COLORS.primary)
        .font('Helvetica-Bold')
        .fontSize(10.5)
        .text(section.title, margin, y);
      y += 14;

      const colGap = 16;
      const colWidth = (usableWidth - colGap) / 2;

      for (let i = 0; i < section.fields.length; i += 2) {
        const left = section.fields[i];
        const right = section.fields[i + 1];

        doc.font('Helvetica').fontSize(8.5);
        const leftValH = left
          ? doc.heightOfString(left.value || '—', { width: colWidth - 12 })
          : 12;
        const rightValH = right
          ? doc.heightOfString(right.value || '—', { width: colWidth - 12 })
          : 12;
        const rowHeight = Math.max(leftValH, rightValH, 12) + 18;

        ensureSpace(rowHeight + 6);

        doc
          .roundedRect(margin, y, usableWidth, rowHeight, 3)
          .fillAndStroke(COLORS.surface, '#E2E8F0');

        if (left) {
          doc
            .fillColor(COLORS.slate500)
            .font('Helvetica-Bold')
            .fontSize(7.5)
            .text(left.label.toUpperCase(), margin + 8, y + 4, { width: colWidth - 12 });
          doc
            .fillColor(COLORS.slate900)
            .font('Helvetica')
            .fontSize(8.5)
            .text(left.value || '—', margin + 8, y + 14, { width: colWidth - 12 });
        }

        if (right) {
          const rightX = margin + colWidth + colGap;
          doc
            .fillColor(COLORS.slate500)
            .font('Helvetica-Bold')
            .fontSize(7.5)
            .text(right.label.toUpperCase(), rightX + 4, y + 4, { width: colWidth - 12 });
          doc
            .fillColor(COLORS.slate900)
            .font('Helvetica')
            .fontSize(8.5)
            .text(right.value || '—', rightX + 4, y + 14, { width: colWidth - 12 });
        }

        y += rowHeight + 4;
      }

      y += 10;
    }

    // Tables
    for (const table of documentData.tables) {
      ensureSpace(64);
      doc
        .fillColor(COLORS.primary)
        .font('Helvetica-Bold')
        .fontSize(10.5)
        .text(table.title, margin, y);
      y += 14;

      if (table.rows.length === 0) {
        doc
          .fillColor(COLORS.slate500)
          .font('Helvetica')
          .fontSize(8.5)
          .text('No records found in this section.', margin, y);
        y += 18;
        continue;
      }

      const colCount = Math.max(1, table.columns.length);
      const cellWidth = usableWidth / colCount;

      const drawTableHeader = () => {
        ensureSpace(28);
        doc.rect(margin, y, usableWidth, 20).fill(COLORS.primary);
        doc.fillColor(COLORS.white).font('Helvetica-Bold').fontSize(7.5);
        table.columns.forEach((col, index) => {
          doc.text(col.header, margin + index * cellWidth + 5, y + 6, {
            width: cellWidth - 10,
            ellipsis: true,
          });
        });
        y += 20;
      };

      drawTableHeader();

      table.rows.forEach((row, rowIndex) => {
        doc.font('Helvetica').fontSize(8);
        let rowHeight = 16;
        table.columns.forEach((col) => {
          const h = doc.heightOfString(String(row[col.key] ?? '—'), {
            width: cellWidth - 10,
          });
          rowHeight = Math.max(rowHeight, h + 8);
        });

        if (y + rowHeight > bottomLimit) {
          doc.addPage();
          y = margin;
          drawContinuationHeader();
          drawTableHeader();
        }

        doc
          .rect(margin, y, usableWidth, rowHeight)
          .fillAndStroke(rowIndex % 2 === 0 ? COLORS.white : COLORS.surface, '#E2E8F0');

        doc.fillColor(COLORS.slate700).font('Helvetica').fontSize(8);
        table.columns.forEach((col, index) => {
          doc.text(String(row[col.key] ?? '—'), margin + index * cellWidth + 5, y + 4, {
            width: cellWidth - 10,
          });
        });
        y += rowHeight;
      });

      y += 14;
    }

    // Stamp page numbers & confidentiality footer across every page
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i += 1) {
      doc.switchToPage(i);
      const footerY = pageHeight - 32;
      doc
        .moveTo(margin, footerY - 6)
        .lineTo(pageWidth - margin, footerY - 6)
        .strokeColor(COLORS.border)
        .lineWidth(0.5)
        .stroke();

      doc
        .fillColor(COLORS.slate500)
        .font('Helvetica')
        .fontSize(7.5)
        .text(
          documentData.securityNotice ??
            'Confidential — Revotek Elevators ERP | Authorized Single-Record Export',
          margin,
          footerY,
          { width: usableWidth - 90 },
        );

      doc
        .fillColor(COLORS.slate700)
        .font('Helvetica-Bold')
        .fontSize(7.5)
        .text(`Page ${i + 1} of ${range.count}`, pageWidth - margin - 80, footerY, {
          width: 80,
          align: 'right',
        });
    }

    doc.end();
  });
}
