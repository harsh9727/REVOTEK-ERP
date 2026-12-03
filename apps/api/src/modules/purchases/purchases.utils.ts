export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export interface ComputedPoLine {
  itemId: string;
  prItemId?: string | null;
  description?: string | null;
  hsnCode?: string | null;
  orderedQuantity: number;
  unitCost: number;
  discountPercent: number;
  discountAmount: number;
  taxableAmount: number;
  taxRate: number;
  gstAmount: number;
  additionalCharges: number;
  lineTotal: number;
}

export function calculatePoTotals(params: {
  items: Array<{
    itemId: string;
    prItemId?: string | null;
    description?: string | null;
    hsnCode?: string | null;
    orderedQuantity: number;
    unitCost: number;
    discountPercent?: number;
    taxRate: number;
    additionalCharges?: number;
  }>;
  shippingCharges?: number;
  otherCharges?: number;
  isInterstateTax?: boolean;
}) {
  let subtotalAmount = 0;
  let totalDiscount = 0;
  let totalTax = 0;
  let extraLineCharges = 0;

  const computedLines: ComputedPoLine[] = params.items.map((line) => {
    const gross = round2(line.orderedQuantity * line.unitCost);
    const discPct = line.discountPercent ?? 0;
    const discAmt = round2((gross * discPct) / 100);
    const taxable = round2(gross - discAmt);
    const gstAmt = round2((taxable * line.taxRate) / 100);
    const addChg = round2(line.additionalCharges ?? 0);
    const lineTotal = round2(taxable + gstAmt + addChg);

    subtotalAmount = round2(subtotalAmount + gross);
    totalDiscount = round2(totalDiscount + discAmt);
    totalTax = round2(totalTax + gstAmt);
    extraLineCharges = round2(extraLineCharges + addChg);

    return {
      itemId: line.itemId,
      prItemId: line.prItemId ?? null,
      description: line.description || null,
      hsnCode: line.hsnCode || null,
      orderedQuantity: line.orderedQuantity,
      unitCost: line.unitCost,
      discountPercent: discPct,
      discountAmount: discAmt,
      taxableAmount: taxable,
      taxRate: line.taxRate,
      gstAmount: gstAmt,
      additionalCharges: addChg,
      lineTotal,
    };
  });

  const shipping = round2(params.shippingCharges ?? 0);
  const other = round2((params.otherCharges ?? 0) + extraLineCharges);
  const taxableTotal = round2(subtotalAmount - totalDiscount);
  const cgstAmount = params.isInterstateTax ? 0 : round2(totalTax / 2);
  const sgstAmount = params.isInterstateTax ? 0 : round2(totalTax - cgstAmount);
  const igstAmount = params.isInterstateTax ? totalTax : 0;
  const rawTotal = taxableTotal + totalTax + shipping + other;
  const grandTotal = Math.round(rawTotal);
  const roundOffAmount = round2(grandTotal - rawTotal);

  return {
    computedLines,
    subtotalAmount,
    discountAmount: totalDiscount,
    taxableAmount: taxableTotal,
    taxAmount: totalTax,
    cgstAmount,
    sgstAmount,
    igstAmount,
    shippingCharges: shipping,
    otherCharges: other,
    roundOffAmount,
    grandTotal: round2(rawTotal + roundOffAmount),
  };
}

export function evaluatePrLineConversion(params: {
  approvedQuantity: number;
  alreadyOrderedQuantity: number;
  incomingOrderQuantity: number;
}) {
  const remaining = round2(Math.max(0, params.approvedQuantity - params.alreadyOrderedQuantity));
  if (params.incomingOrderQuantity > remaining + 0.001) {
    return {
      valid: false as const,
      remaining,
      message: `Requested PO quantity (${params.incomingOrderQuantity}) exceeds remaining approved PR quantity (${remaining}).`,
    };
  }
  const remainingAfter = round2(Math.max(0, remaining - params.incomingOrderQuantity));
  return {
    valid: true as const,
    remainingAfter,
    isFullyConverted: remainingAfter <= 0.001,
  };
}

export function evaluateThreeWayMatch(params: {
  poTotalAmount: number | null;
  poSubtotalAmount: number | null;
  poTaxAmount: number | null;
  grnAcceptedValue: number | null;
  hasVerifiedGrn: boolean;
  invoiceSubtotal: number;
  invoiceTax: number;
  invoiceTotal: number;
}) {
  const issues: string[] = [];

  if (params.poTotalAmount !== null) {
    const subtotalDiff = round2(params.invoiceSubtotal - (params.poSubtotalAmount ?? 0));
    const taxDiff = round2(params.invoiceTax - (params.poTaxAmount ?? 0));
    const totalDiff = round2(params.invoiceTotal - params.poTotalAmount);
    if (Math.abs(subtotalDiff) > 1) {
      issues.push(`Subtotal differs from PO by INR ${subtotalDiff.toFixed(2)}`);
    }
    if (Math.abs(taxDiff) > 1) {
      issues.push(`GST/Tax differs from PO by INR ${taxDiff.toFixed(2)}`);
    }
    if (Math.abs(totalDiff) > 1) {
      issues.push(`Total invoice differs from PO by INR ${totalDiff.toFixed(2)}`);
    }
  }

  if (!params.hasVerifiedGrn && params.poTotalAmount !== null) {
    issues.push('No verified GRN linked yet');
  } else if (
    params.hasVerifiedGrn &&
    params.grnAcceptedValue !== null &&
    params.invoiceSubtotal > params.grnAcceptedValue + 1
  ) {
    issues.push(
      `Billed subtotal (INR ${params.invoiceSubtotal.toFixed(2)}) exceeds accepted GRN value (INR ${params.grnAcceptedValue.toFixed(2)})`,
    );
  }

  return {
    status: issues.length === 0 ? ('verified' as const) : ('discrepancy' as const),
    discrepancyNotes: issues.length > 0 ? issues.join('; ') : null,
    issues,
  };
}

export function evaluateBudgetUtilization(params: {
  allocatedAmount: number;
  committedAmount: number;
  actualAmount: number;
  warningPercent?: number;
  criticalPercent?: number;
}) {
  const warnAt = params.warningPercent ?? 75;
  const critAt = params.criticalPercent ?? 90;
  const totalConsumed = round2(params.committedAmount + params.actualAmount);
  const remainingAmount = round2(params.allocatedAmount - totalConsumed);
  const utilizationPercent =
    params.allocatedAmount > 0 ? round2((totalConsumed / params.allocatedAmount) * 100) : 0;

  let alertLevel: 'ok' | 'warning_75' | 'critical_90' | 'exceeded_100' = 'ok';
  if (utilizationPercent > 100) alertLevel = 'exceeded_100';
  else if (utilizationPercent >= critAt) alertLevel = 'critical_90';
  else if (utilizationPercent >= warnAt) alertLevel = 'warning_75';

  return {
    allocatedAmount: round2(params.allocatedAmount),
    committedAmount: round2(params.committedAmount),
    actualAmount: round2(params.actualAmount),
    remainingAmount,
    utilizationPercent,
    alertLevel,
  };
}

export function computeSupplierOverallScore(scores: {
  qualityScore: number;
  deliveryScore: number;
  pricingScore: number;
  communicationScore: number;
  supportScore: number;
}): number {
  const weighted =
    scores.qualityScore * 0.3 +
    scores.deliveryScore * 0.25 +
    scores.pricingScore * 0.2 +
    scores.communicationScore * 0.1 +
    scores.supportScore * 0.15;
  return round2(weighted);
}
