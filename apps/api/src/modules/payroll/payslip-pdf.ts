import PDFDocument from 'pdfkit';
import type { PayslipItem } from '@revotek/shared';

export function renderPayslipPdf(payslip: PayslipItem): Promise<Buffer> {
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
      .fontSize(9)
      .font('Helvetica')
      .text('Salary Payslip', 48, 70);

    doc
      .fillColor('#111827')
      .fontSize(11)
      .font('Helvetica-Bold')
      .text(`Payslip #: ${payslip.payslipNumber}`, 320, 48, { align: 'right' })
      .font('Helvetica')
      .fontSize(10)
      .text(`Payroll Month: ${payslip.payrollMonth}`, 320, 66, { align: 'right' })
      .text(`Status: ${payslip.runStatus.toUpperCase()}`, 320, 82, { align: 'right' });

    doc.moveTo(48, 110).lineTo(547, 110).strokeColor('#E2E8F0').stroke();

    doc
      .fillColor('#111827')
      .fontSize(11)
      .font('Helvetica-Bold')
      .text('Employee Details', 48, 128);

    doc
      .fontSize(10)
      .font('Helvetica')
      .text(`Employee Name: ${payslip.employeeName}`, 48, 148)
      .text(`Employee Code: ${payslip.employeeCode}`, 48, 164)
      .text(`Payable Days: ${payslip.payableDays}`, 48, 180);

    doc
      .fontSize(11)
      .font('Helvetica-Bold')
      .text('Earnings & Deductions (INR)', 48, 214);

    const rows: Array<[string, string]> = [
      ['Gross Earnings (Basic + HRA + Allowances)', `INR ${Number(payslip.grossPay).toFixed(2)}`],
      ['Statutory Deductions (PF + ESI + PT)', `(-) INR ${Number(payslip.statutoryDeductions).toFixed(2)}`],
      ['Salary Advance Recovery', `(-) INR ${Number(payslip.advanceDeduction).toFixed(2)}`],
      ['Employee Loan EMI Recovery', `(-) INR ${Number(payslip.loanEmiDeduction).toFixed(2)}`],
    ];

    let y = 238;
    doc.fontSize(10).font('Helvetica');
    for (const [label, amount] of rows) {
      doc.fillColor('#111827').text(label, 48, y);
      doc.text(amount, 350, y, { align: 'right' });
      y += 22;
    }

    doc.moveTo(48, y + 6).lineTo(547, y + 6).strokeColor('#123B70').stroke();
    y += 18;

    doc
      .fillColor('#123B70')
      .fontSize(13)
      .font('Helvetica-Bold')
      .text('Net Take-Home Salary', 48, y)
      .text(`INR ${Number(payslip.netPay).toFixed(2)}`, 340, y, { align: 'right' });

    doc
      .fillColor('#64748B')
      .fontSize(8)
      .font('Helvetica')
      .text(
        'This is a computer-generated payslip issued by Revotek Elevators ERP.',
        48,
        y + 50,
      );

    doc.end();
  });
}
