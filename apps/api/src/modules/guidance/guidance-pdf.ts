import PDFDocument from 'pdfkit';
import {
  GUIDANCE_BOOK_CHAPTERS,
  GUIDANCE_BOOK_META,
  type GuidanceModuleChapter,
} from '@revotek/shared';

const COLORS = {
  navy: '#123B70',
  blue: '#1D4ED8',
  lightBlue: '#EFF6FF',
  slate900: '#0F172A',
  slate700: '#334155',
  slate500: '#64748B',
  border: '#CBD5E1',
  surface: '#F8FAFC',
  white: '#FFFFFF',
  emerald: '#047857',
};

function sanitizePdfText(value: string): string {
  return value.replace(/[\r\n\t]+/g, ' ').trim();
}

export function renderGuidanceBookPdf(chapters: GuidanceModuleChapter[]): Promise<Buffer> {
  const targetChapters = chapters.length > 0 ? chapters : GUIDANCE_BOOK_CHAPTERS;
  const isFullBook = targetChapters.length > 1;

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 44,
      bufferPages: true,
      info: {
        Title: isFullBook
          ? GUIDANCE_BOOK_META.bookTitle
          : `${targetChapters[0]!.title} — Revotek ERP Guide`,
        Author: 'Revotek Elevators ERP',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err: Error) => reject(err));

    const margin = 44;
    const pageWidth = 595.28;
    const pageHeight = 841.89;
    const usableWidth = pageWidth - margin * 2;
    const bottomLimit = pageHeight - 54;

    let y = margin;

    const drawHeaderBar = (label: string) => {
      doc
        .fillColor(COLORS.navy)
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .text('REVOTEK ELEVATORS ERP  •  SYSTEM REFERENCE BOOK', margin, 22);
      doc
        .fillColor(COLORS.slate500)
        .font('Helvetica')
        .fontSize(8.5)
        .text(sanitizePdfText(label), margin, 22, { width: usableWidth, align: 'right' });
      doc
        .moveTo(margin, 36)
        .lineTo(pageWidth - margin, 36)
        .strokeColor(COLORS.border)
        .lineWidth(0.75)
        .stroke();
    };

    const ensureSpace = (needed: number, headerLabel: string) => {
      if (y + needed > bottomLimit) {
        doc.addPage();
        drawHeaderBar(headerLabel);
        y = 48;
      }
    };

    const drawSectionHeading = (title: string, headerLabel: string) => {
      ensureSpace(34, headerLabel);
      y += 6;
      doc.rect(margin, y, 4, 15).fill(COLORS.navy);
      doc
        .fillColor(COLORS.navy)
        .font('Helvetica-Bold')
        .fontSize(11.5)
        .text(title, margin + 10, y + 1);
      y += 22;
    };

    if (isFullBook) {
      // Cover banner
      doc.rect(margin, 80, usableWidth, 165).fill(COLORS.navy);
      doc
        .fillColor('#93C5FD')
        .font('Helvetica-Bold')
        .fontSize(10)
        .text('REVOTEK ELEVATORS ERP', margin + 24, 108);
      doc
        .fillColor(COLORS.white)
        .font('Helvetica-Bold')
        .fontSize(22)
        .text('System Reference Book', margin + 24, 130, { width: usableWidth - 48 });
      doc
        .fillColor('#E2E8F0')
        .font('Helvetica')
        .fontSize(10.5)
        .text(GUIDANCE_BOOK_META.bookSubtitle, margin + 24, 164, {
          width: usableWidth - 48,
        });
      doc
        .fillColor('#BFDBFE')
        .font('Helvetica-Bold')
        .fontSize(9.5)
        .text(
          `${GUIDANCE_BOOK_META.version}  •  ${targetChapters.length} Module Chapters`,
          margin + 24,
          214,
        );

      // Table of Contents
      y = 278;
      doc
        .fillColor(COLORS.navy)
        .font('Helvetica-Bold')
        .fontSize(13)
        .text('Table of Contents', margin, y);
      y += 22;

      for (const chapter of targetChapters) {
        ensureSpace(24, 'Table of Contents');
        doc
          .rect(margin, y, usableWidth, 22)
          .fillAndStroke(COLORS.surface, COLORS.border);
        doc
          .fillColor(COLORS.navy)
          .font('Helvetica-Bold')
          .fontSize(9.5)
          .text(`Chapter ${chapter.chapterNumber}`, margin + 10, y + 6, { width: 70 });
        doc
          .fillColor(COLORS.slate900)
          .font('Helvetica-Bold')
          .fontSize(9.5)
          .text(chapter.title, margin + 84, y + 6, { width: 190 });
        doc
          .fillColor(COLORS.slate500)
          .font('Helvetica')
          .fontSize(8.5)
          .text(sanitizePdfText(chapter.tagline), margin + 276, y + 6.5, {
            width: usableWidth - 286,
            lineBreak: false,
            ellipsis: true,
          });
        y += 26;
      }
    }

    targetChapters.forEach((chapter, index) => {
      if (isFullBook || index > 0) {
        doc.addPage();
      }
      const headerLabel = `Chapter ${chapter.chapterNumber}: ${chapter.title}`;
      drawHeaderBar(headerLabel);
      y = 48;

      // Chapter Hero Card
      const heroHeight = 74;
      doc.rect(margin, y, usableWidth, heroHeight).fill(COLORS.navy);
      doc
        .fillColor('#93C5FD')
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .text(`CHAPTER ${chapter.chapterNumber}`, margin + 16, y + 12);
      doc
        .fillColor(COLORS.white)
        .font('Helvetica-Bold')
        .fontSize(16)
        .text(chapter.title, margin + 16, y + 25, { width: usableWidth - 32 });
      doc
        .fillColor('#E2E8F0')
        .font('Helvetica')
        .fontSize(9.5)
        .text(sanitizePdfText(chapter.tagline), margin + 16, y + 48, {
          width: usableWidth - 32,
        });
      y += heroHeight + 14;

      // 1. Overview
      drawSectionHeading('1. Module Overview', headerLabel);
      doc.font('Helvetica').fontSize(9.5).fillColor(COLORS.slate700);
      const overviewHeight = doc.heightOfString(chapter.overview, { width: usableWidth });
      ensureSpace(overviewHeight + 10, headerLabel);
      doc.text(chapter.overview, margin, y, { width: usableWidth, align: 'left' });
      y += overviewHeight + 10;

      // 2. How It Works
      drawSectionHeading('2. How It Works', headerLabel);
      for (const paragraph of chapter.howItWorks) {
        doc.font('Helvetica').fontSize(9.5).fillColor(COLORS.slate700);
        const h = doc.heightOfString(paragraph, { width: usableWidth });
        ensureSpace(h + 8, headerLabel);
        doc.text(paragraph, margin, y, { width: usableWidth });
        y += h + 8;
      }

      // 3. Workflow Steps
      drawSectionHeading('3. End-to-End Operational Flow', headerLabel);
      for (const step of chapter.workflowSteps) {
        doc.font('Helvetica').fontSize(9);
        const descH = doc.heightOfString(step.description, { width: usableWidth - 46 });
        const outH = doc.heightOfString(`Output: ${step.output}`, { width: usableWidth - 46 });
        const boxH = Math.max(46, descH + outH + 28);
        ensureSpace(boxH + 6, headerLabel);

        doc.rect(margin, y, usableWidth, boxH).fillAndStroke(COLORS.surface, COLORS.border);
        doc.circle(margin + 18, y + 16, 10).fill(COLORS.navy);
        doc
          .fillColor(COLORS.white)
          .font('Helvetica-Bold')
          .fontSize(9)
          .text(String(step.stepNumber), margin + 8, y + 12.5, {
            width: 20,
            align: 'center',
          });

        doc
          .fillColor(COLORS.slate900)
          .font('Helvetica-Bold')
          .fontSize(9.5)
          .text(step.title, margin + 36, y + 8, { width: usableWidth - 150 });
        doc
          .fillColor(COLORS.blue)
          .font('Helvetica-Bold')
          .fontSize(8)
          .text(step.actorRole, margin + 36, y + 9, {
            width: usableWidth - 46,
            align: 'right',
          });
        doc
          .fillColor(COLORS.slate700)
          .font('Helvetica')
          .fontSize(8.8)
          .text(step.description, margin + 36, y + 22, { width: usableWidth - 46 });
        doc
          .fillColor(COLORS.emerald)
          .font('Helvetica-Bold')
          .fontSize(8.3)
          .text(`Output: ${step.output}`, margin + 36, y + 24 + descH, {
            width: usableWidth - 46,
          });
        y += boxH + 6;
      }

      // 4. Connected Modules
      drawSectionHeading('4. Connected Modules & Integrations', headerLabel);
      for (const conn of chapter.connections) {
        doc.font('Helvetica').fontSize(8.8);
        const detH = doc.heightOfString(conn.details, { width: usableWidth - 20 });
        const boxH = detH + 28;
        ensureSpace(boxH + 6, headerLabel);

        doc.rect(margin, y, usableWidth, boxH).fillAndStroke(COLORS.white, COLORS.border);
        const dirText =
          conn.direction === 'inbound'
            ? 'RECEIVES FROM'
            : conn.direction === 'outbound'
              ? 'FEEDS INTO'
              : 'TWO-WAY SYNC';
        doc
          .fillColor(COLORS.navy)
          .font('Helvetica-Bold')
          .fontSize(9.5)
          .text(`${conn.targetModuleTitle}  (${conn.relationLabel})`, margin + 10, y + 7, {
            width: usableWidth - 110,
          });
        doc
          .fillColor(COLORS.blue)
          .font('Helvetica-Bold')
          .fontSize(7.5)
          .text(dirText, margin + 10, y + 8.5, { width: usableWidth - 20, align: 'right' });
        doc
          .fillColor(COLORS.slate700)
          .font('Helvetica')
          .fontSize(8.8)
          .text(conn.details, margin + 10, y + 21, { width: usableWidth - 20 });
        y += boxH + 5;
      }

      // 5. Key Screens
      drawSectionHeading('5. Key Screens & Access', headerLabel);
      for (const scr of chapter.screens) {
        doc.font('Helvetica').fontSize(8.8);
        const lineText = `${scr.label} (${scr.path}) — ${scr.purpose}${scr.permission ? ` [Permission: ${scr.permission}]` : ''}`;
        const h = doc.heightOfString(lineText, { width: usableWidth - 16 });
        ensureSpace(h + 8, headerLabel);
        doc
          .fillColor(COLORS.slate700)
          .font('Helvetica')
          .fontSize(8.8)
          .text(`• ${lineText}`, margin + 6, y, { width: usableWidth - 12 });
        y += h + 5;
      }

      // 6. Best Practices
      if (chapter.bestPractices.length > 0) {
        drawSectionHeading('6. Operational Best Practices', headerLabel);
        for (const tip of chapter.bestPractices) {
          const h = doc.heightOfString(tip, { width: usableWidth - 16 });
          ensureSpace(h + 8, headerLabel);
          doc
            .fillColor(COLORS.slate700)
            .font('Helvetica')
            .fontSize(9)
            .text(`• ${tip}`, margin + 6, y, { width: usableWidth - 12 });
          y += h + 5;
        }
      }
    });

    // Page footers
    const range = doc.bufferedPageRange();
    for (let i = 0; i < range.count; i += 1) {
      doc.switchToPage(i);
      doc
        .moveTo(margin, pageHeight - 38)
        .lineTo(pageWidth - margin, pageHeight - 38)
        .strokeColor(COLORS.border)
        .lineWidth(0.5)
        .stroke();
      doc
        .fillColor(COLORS.slate500)
        .font('Helvetica')
        .fontSize(8)
        .text('Revotek Elevators ERP — Internal Reference Guide', margin, pageHeight - 30);
      doc
        .fillColor(COLORS.slate500)
        .font('Helvetica')
        .fontSize(8)
        .text(`Page ${i + 1} of ${range.count}`, margin, pageHeight - 30, {
          width: usableWidth,
          align: 'right',
        });
    }

    doc.end();
  });
}
