import PDFDocument from 'pdfkit';
import type { PurchaseOrderDetail, PurchaseRequestDetail, QuotationComparisonRecord } from '@revotek/shared';

function collectPdfBuffer(build: (doc: PDFKit.PDFDocument) => void): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    build(doc);
    doc.end();
  });
}

export async function renderPurchaseOrderPdf(po: PurchaseOrderDetail): Promise<Buffer> {
  return collectPdfBuffer((doc) => {
    doc.fillColor('#0f2d56').fontSize(18).text('REVOTEK ELEVATORS — PURCHASE ORDER', { align: 'left' });
    doc.moveDown(0.3);
    doc
      .fillColor('#334155')
      .fontSize(10)
      .text(`PO Number: ${po.poNumber}  |  Date: ${po.orderDate}  |  Revision: ${po.currentRevision ?? 1}`)
      .text(`Status: ${po.status.toUpperCase()}  |  Expected Delivery: ${po.expectedDate || 'TBD'}`)
      .text(`Supplier: ${po.supplierName} (${po.supplierGstin || 'Unregistered GST'})`)
      .text(`Delivery Address: ${po.deliveryAddress || po.warehouseName || 'Central Warehouse'}`);

    doc.moveDown(0.8);
    doc.fillColor('#0f2d56').fontSize(11).text('Ordered Items');
    doc.moveDown(0.3);

    po.items.forEach((line, idx) => {
      doc
        .fillColor('#0f172a')
        .fontSize(9.5)
        .text(
          `${idx + 1}. [${line.itemSku}] ${line.itemName} — Qty: ${line.orderedQuantity} × INR ${line.unitCost} | GST ${line.taxRate}% | Line Total: INR ${line.lineTotal}`,
        );
    });

    doc.moveDown(0.8);
    doc
      .fillColor('#0f2d56')
      .fontSize(11)
      .text(`Subtotal: INR ${po.subtotalAmount}  |  Tax: INR ${po.taxAmount}  |  Grand Total: INR ${po.totalAmount}`);

    if (po.paymentTerms || po.deliveryTerms || po.warrantyTerms) {
      doc.moveDown(0.6);
      doc
        .fillColor('#475569')
        .fontSize(9)
        .text(`Payment Terms: ${po.paymentTerms || 'Standard'}`)
        .text(`Delivery Terms: ${po.deliveryTerms || 'Standard'}`)
        .text(`Warranty Terms: ${po.warrantyTerms || 'OEM Standard'}`);
    }
  });
}

export async function renderPurchaseRequestPdf(pr: PurchaseRequestDetail): Promise<Buffer> {
  return collectPdfBuffer((doc) => {
    doc.fillColor('#0f2d56').fontSize(18).text('REVOTEK ELEVATORS — PURCHASE REQUEST');
    doc.moveDown(0.3);
    doc
      .fillColor('#334155')
      .fontSize(10)
      .text(`PR Number: ${pr.requestNumber}  |  Date: ${pr.requestedDate}  |  Required By: ${pr.requiredByDate}`)
      .text(`Department: ${pr.departmentName || 'General'}  |  Priority: ${(pr.priority || 'medium').toUpperCase()}`)
      .text(`Type: ${(pr.requestType || 'general_purchase').replace(/_/g, ' ').toUpperCase()}  |  Status: ${pr.status.toUpperCase()}`)
      .text(`Notes: ${pr.notes}`);

    doc.moveDown(0.6);
    doc.fillColor('#0f2d56').fontSize(11).text('Requested Line Items');
    doc.moveDown(0.3);
    (pr.items ?? []).forEach((line, idx) => {
      doc
        .fillColor('#0f172a')
        .fontSize(9.5)
        .text(
          `${idx + 1}. ${line.itemName} — Req: ${line.requestedQuantity} | Approved: ${line.approvedQuantity} | Ordered: ${line.orderedQuantity} | Est Cost: INR ${line.estimatedUnitCost}`,
        );
    });
  });
}

export async function renderQuotationComparisonPdf(comp: QuotationComparisonRecord): Promise<Buffer> {
  return collectPdfBuffer((doc) => {
    doc.fillColor('#0f2d56').fontSize(18).text('REVOTEK ELEVATORS — QUOTATION COMPARISON');
    doc.moveDown(0.3);
    doc
      .fillColor('#334155')
      .fontSize(10)
      .text(`Comparison #: ${comp.comparisonNumber}  |  Title: ${comp.title}`)
      .text(`RFQ: ${comp.rfqNumber || '—'}  |  PR: ${comp.prNumber || '—'}  |  Status: ${comp.status.toUpperCase()}`);

    doc.moveDown(0.6);
    doc.fillColor('#0f2d56').fontSize(11).text('Selected Vendor Quotations');
    doc.moveDown(0.3);
    comp.selections.forEach((s, idx) => {
      doc
        .fillColor('#0f172a')
        .fontSize(9.5)
        .text(
          `${idx + 1}. ${s.itemName} -> Supplier: ${s.supplierName} (${s.quotationCode}) | Qty ${s.selectedQuantity} × INR ${s.unitPrice} = INR ${s.lineTotal} | Lowest: ${s.isLowestPrice ? 'Yes' : 'No'}`,
        );
      if (s.selectionReason) {
        doc.fillColor('#64748b').fontSize(8.5).text(`   Selection Justification: ${s.selectionReason}`);
      }
    });
  });
}
