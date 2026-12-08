import PDFDocument from 'pdfkit';

export interface AmcVisitPdfInput {
  id: string;
  visitNumber: string | null;
  visitType: string;
  status: string;
  scheduledDate: string;
  completedDate: string | null;
  contractNumber: string;
  planType: string;
  customerName: string;
  siteName: string | null;
  siteAddress: string | null;
  elevatorCode: string | null;
  elevatorName: string | null;
  technicianName: string | null;
  technicianSummary: string | null;
  elevatorConditionOnExit: string | null;
  customerConfirmed: boolean | null;
  verificationRemarks: string | null;
  verifiedAt: string | null;
  checklistSummary: Record<string, unknown> | null;
  notes: string | null;
}

export function renderAmcServiceReportPdf(visit: AmcVisitPdfInput): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48 });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err: Error) => reject(err));

    doc
      .fillColor('#123B70')
      .fontSize(18)
      .font('Helvetica-Bold')
      .text('REVOTEK ELEVATORS PVT. LTD.', 48, 48);

    doc
      .fillColor('#64748B')
      .fontSize(10)
      .font('Helvetica')
      .text('AMC Preventive Maintenance & Service Report', 48, 70);

    doc
      .fillColor('#111827')
      .fontSize(10)
      .font('Helvetica-Bold')
      .text(`Visit #: ${visit.visitNumber ?? visit.id.slice(0, 8)}`, 320, 48, { align: 'right' })
      .font('Helvetica')
      .text(`Contract #: ${visit.contractNumber}`, 320, 64, { align: 'right' })
      .text(`Status: ${visit.status.replace(/_/g, ' ').toUpperCase()}`, 320, 80, { align: 'right' });

    doc.moveTo(48, 108).lineTo(547, 108).strokeColor('#CBD5E1').stroke();

    let y = 124;
    const drawRow = (label: string, value: string | null | undefined) => {
      doc
        .fillColor('#475569')
        .fontSize(9.5)
        .font('Helvetica-Bold')
        .text(label, 48, y, { width: 150 });
      doc
        .fillColor('#0F172A')
        .fontSize(9.5)
        .font('Helvetica')
        .text(value && value.trim() ? value : '—', 205, y, { width: 342 });
      y += 20;
    };

    drawRow('Customer', visit.customerName);
    drawRow('Site', visit.siteName);
    drawRow('Site Address', visit.siteAddress);
    drawRow(
      'Elevator Unit',
      visit.elevatorCode
        ? `${visit.elevatorCode}${visit.elevatorName ? ` — ${visit.elevatorName}` : ''}`
        : visit.elevatorName,
    );
    drawRow('AMC Plan / Visit Type', `${visit.planType} / ${visit.visitType.replace(/_/g, ' ')}`);
    drawRow('Scheduled Date', visit.scheduledDate);
    drawRow('Completed Date', visit.completedDate);
    drawRow('Assigned Technician', visit.technicianName);
    drawRow('Exit Condition', visit.elevatorConditionOnExit);
    drawRow(
      'Customer Confirmation',
      visit.customerConfirmed === true
        ? 'Confirmed'
        : visit.customerConfirmed === false
          ? 'Not Confirmed / Refused'
          : 'Pending',
    );
    drawRow('Verified At', visit.verifiedAt);

    if (visit.checklistSummary && typeof visit.checklistSummary === 'object') {
      const total = visit.checklistSummary.total ?? '-';
      const completed = visit.checklistSummary.completed ?? '-';
      const na = visit.checklistSummary.notApplicable ?? visit.checklistSummary.skipped ?? 0;
      const failed = visit.checklistSummary.failed ?? 0;
      drawRow(
        'Checklist Summary',
        `Total: ${total}, Completed: ${completed}, N/A: ${na}, Failed: ${failed}`,
      );
    }

    y += 8;
    doc.moveTo(48, y).lineTo(547, y).strokeColor('#E2E8F0').stroke();
    y += 14;

    doc.fillColor('#123B70').fontSize(11).font('Helvetica-Bold').text('Technician Work Summary', 48, y);
    y += 18;
    doc
      .fillColor('#1E293B')
      .fontSize(9.5)
      .font('Helvetica')
      .text(visit.technicianSummary || visit.notes || 'No work summary recorded.', 48, y, {
        width: 499,
      });

    if (visit.verificationRemarks) {
      y = Math.max(y + 40, doc.y + 18);
      doc.fillColor('#123B70').fontSize(11).font('Helvetica-Bold').text('Supervisor Verification Remarks', 48, y);
      y += 18;
      doc.fillColor('#1E293B').fontSize(9.5).font('Helvetica').text(visit.verificationRemarks, 48, y, {
        width: 499,
      });
    }

    doc.end();
  });
}
