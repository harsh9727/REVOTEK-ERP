import PDFDocument from 'pdfkit';
import type { ReportColumnMeta, ReportDefinitionItem } from '@revotek/shared';
import type { ReportBrandingContext } from '../report-branding.helper.js';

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

function formatPdfCell(val: unknown, col: ReportColumnMeta, currencySymbol: string): string {
  if (val === null || val === undefined || val === '') return '—';
  if (col.format === 'currency') {
    const n = Number(val);
    return Number.isFinite(n)
      ? `${currencySymbol}${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
      : String(val);
  }
  if (col.format === 'number') {
    const n = Number(val);
    return Number.isFinite(n) ? n.toLocaleString('en-IN') : String(val);
  }
  if (col.format === 'percentage') {
    const n = Number(val);
    return Number.isFinite(n) ? `${n}%` : String(val);
  }
  if (col.format === 'boolean') {
    return val === true || val === 'true' ? 'Yes' : 'No';
  }
  return String(val);
}

export function renderEnterpriseReportPdf(params: {
  report: ReportDefinitionItem;
  columns: ReportColumnMeta[];
  rows: Array<Record<string, unknown>>;
  summary: Array<{ label: string; value: string }>;
  totals: Record<string, number>;
  branding: ReportBrandingContext;
  executedByName: string;
  appliedFiltersText: string;
}): Promise<Buffer> {
  const { report, columns, rows, summary, totals, branding, executedByName, appliedFiltersText } =
    params;

  return new Promise((resolve, reject) => {
    const orientationSetting = branding.settings.pdfOrientation;
    const isLandscape =
      orientationSetting === 'landscape' ||
      (orientationSetting === 'auto' && columns.length > 5);

    const doc = new PDFDocument({
      size: branding.settings.defaultPageSize || 'A4',
      layout: isLandscape ? 'landscape' : 'portrait',
      margin: 34,
      bufferPages: true,
    });

    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err: Error) => reject(err));

    const pageWidth = isLandscape ? 841.89 : 595.28;
    const pageHeight = isLandscape ? 595.28 : 841.89;
    const margin = 34;
    const usableWidth = pageWidth - margin * 2;
    const bottomLimit = pageHeight - 48;
    const currencySym = branding.settings.currencySymbol || '₹';

    let y = margin;

    // Header Banner
    const bannerHeight = 76;
    doc.roundedRect(margin, y, usableWidth, bannerHeight, 6).fill(COLORS.primary);

    let textStartX = margin + 14;
    if (branding.logoBuffer && branding.logoBuffer.length > 0) {
      try {
        doc.save();
        doc.roundedRect(margin + 12, y + 12, 50, 50, 4).fill(COLORS.white);
        doc.image(branding.logoBuffer, margin + 15, y + 15, {
          fit: [44, 44],
          align: 'center',
          valign: 'center',
        });
        doc.restore();
        textStartX = margin + 72;
      } catch {
        // Skip invalid image gracefully
      }
    }

    doc
      .fillColor(COLORS.white)
      .font('Helvetica-Bold')
      .fontSize(13)
      .text(branding.company.name.toUpperCase(), textStartX, y + 12, {
        width: usableWidth - (textStartX - margin) - 180,
        ellipsis: true,
      });

    doc
      .font('Helvetica-Bold')
      .fontSize(10.5)
      .text(`${report.name} (${report.code})`, textStartX, y + 31, {
        width: usableWidth - (textStartX - margin) - 180,
        ellipsis: true,
      });

    const contactParts = [
      branding.company.gstin ? `GSTIN: ${branding.company.gstin}` : null,
      branding.company.phone,
      branding.company.email,
    ].filter(Boolean);
    doc
      .font('Helvetica')
      .fontSize(7.5)
      .text(contactParts.join(' | ') || 'Revotek Elevators ERP', textStartX, y + 48, {
        width: usableWidth - (textStartX - margin) - 180,
        ellipsis: true,
      });

    doc
      .font('Helvetica')
      .fontSize(7.5)
      .text(
        `Generated: ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC\nBy: ${executedByName}\nRows: ${rows.length}`,
        pageWidth - margin - 175,
        y + 14,
        { width: 165, align: 'right' },
      );

    y += bannerHeight + 10;

    // Header text + Applied Filters box
    const filterLine = `Filters: ${appliedFiltersText}`;
    if (branding.settings.headerText || appliedFiltersText) {
      doc
        .fillColor(COLORS.slate700)
        .font('Helvetica')
        .fontSize(8)
        .text(
          branding.settings.headerText
            ? `${branding.settings.headerText} — ${filterLine}`
            : filterLine,
          margin,
          y,
          { width: usableWidth },
        );
      y += 14;
    }

    // KPI Summary Strip
    if (summary.length > 0) {
      doc
        .fillColor(COLORS.primary)
        .font('Helvetica-Bold')
        .fontSize(8)
        .text(
          summary.map((s) => `${s.label}: ${s.value}`).join('   |   '),
          margin,
          y,
          { width: usableWidth },
        );
      y += 14;
    }

    const colWidth = Math.floor(usableWidth / Math.max(1, columns.length));

    const drawTableHeader = () => {
      doc.rect(margin, y, usableWidth, 20).fill(COLORS.primary);
      doc.fillColor(COLORS.white).font('Helvetica-Bold').fontSize(7.5);
      columns.forEach((col, i) => {
        const align =
          col.format === 'currency' || col.format === 'number' || col.format === 'percentage'
            ? 'right'
            : 'left';
        doc.text(col.header, margin + i * colWidth + 4, y + 6, {
          width: colWidth - 8,
          align,
          ellipsis: true,
        });
      });
      y += 20;
    };

    const drawContinuationHeader = () => {
      doc
        .fillColor(COLORS.primary)
        .font('Helvetica-Bold')
        .fontSize(9)
        .text(`${branding.company.name} — ${report.name} (${report.code})`, margin, y, {
          width: usableWidth,
        });
      y += 14;
      drawTableHeader();
    };

    drawTableHeader();

    rows.forEach((row, idx) => {
      let rowHeight = 16;
      columns.forEach((col) => {
        const str = formatPdfCell(row[col.key], col, currencySym);
        const h = doc.heightOfString(str, { width: Math.max(20, colWidth - 8) });
        rowHeight = Math.max(rowHeight, Math.min(48, h + 6));
      });

      if (y + rowHeight > bottomLimit) {
        doc.addPage();
        y = margin;
        drawContinuationHeader();
      }

      doc
        .rect(margin, y, usableWidth, rowHeight)
        .fillAndStroke(idx % 2 === 0 ? COLORS.white : COLORS.surface, '#E2E8F0');

      doc.fillColor(COLORS.slate700).font('Helvetica').fontSize(7.5);
      columns.forEach((col, i) => {
        const str = formatPdfCell(row[col.key], col, currencySym);
        const align =
          col.format === 'currency' || col.format === 'number' || col.format === 'percentage'
            ? 'right'
            : 'left';
        doc.text(str, margin + i * colWidth + 4, y + 4, {
          width: colWidth - 8,
          align,
          ellipsis: true,
        });
      });

      y += rowHeight;
    });

    // Totals row if any numeric totals exist
    if (Object.keys(totals).length > 0 && rows.length > 0) {
      if (y + 20 > bottomLimit) {
        doc.addPage();
        y = margin;
        drawContinuationHeader();
      }
      doc.rect(margin, y, usableWidth, 20).fillAndStroke(COLORS.primaryLight, COLORS.primary);
      doc.fillColor(COLORS.slate900).font('Helvetica-Bold').fontSize(7.5);
      columns.forEach((col, i) => {
        let cellText = i === 0 ? 'TOTAL' : '';
        if (totals[col.key] !== undefined) {
          cellText = formatPdfCell(totals[col.key], col, currencySym);
        }
        const align =
          col.format === 'currency' || col.format === 'number' ? 'right' : 'left';
        doc.text(cellText, margin + i * colWidth + 4, y + 6, {
          width: colWidth - 8,
          align,
          ellipsis: true,
        });
      });
      y += 22;
    }

    // Stamp page numbers & confidentiality banner on every buffered page
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i += 1) {
      doc.switchToPage(i);
      const footerY = pageHeight - 28;
      doc
        .moveTo(margin, footerY - 5)
        .lineTo(pageWidth - margin, footerY - 5)
        .strokeColor(COLORS.border)
        .lineWidth(0.5)
        .stroke();

      const confidentiality = branding.settings.includeConfidentialityLabel
        ? branding.settings.footerText ||
          (report.isConfidential
            ? 'CONFIDENTIAL — Restricted ERP Financial / Payroll Report'
            : 'Confidential — Revotek Elevators ERP | Authorized Export')
        : branding.settings.footerText || 'Revotek Elevators ERP';

      doc
        .fillColor(COLORS.slate500)
        .font('Helvetica')
        .fontSize(7.5)
        .text(confidentiality, margin, footerY, { width: usableWidth - 95 });

      doc
        .fillColor(COLORS.slate700)
        .font('Helvetica-Bold')
        .fontSize(7.5)
        .text(`Page ${i + 1} of ${range.count}`, pageWidth - margin - 85, footerY, {
          width: 85,
          align: 'right',
        });
    }

    doc.end();
  });
}
