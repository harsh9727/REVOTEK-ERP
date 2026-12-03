function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function computeAvailableStock(params: {
  quantityOnHand: number;
  reservedQty: number;
}): number {
  return round2(Math.max(0, params.quantityOnHand - params.reservedQty));
}

export function computeWeightedAverageCost(params: {
  currentQty: number;
  currentUnitCost: number;
  incomingQty: number;
  incomingUnitCost: number;
}): number {
  const safeCurQty = Math.max(0, params.currentQty);
  const totalQty = safeCurQty + params.incomingQty;
  if (totalQty <= 0) return round2(params.currentUnitCost);
  const totalVal = safeCurQty * params.currentUnitCost + params.incomingQty * params.incomingUnitCost;
  return round2(totalVal / totalQty);
}

export function evaluateReturnAccounting(params: {
  issuedQty: number;
  alreadyUsedQty: number;
  alreadyReturnedQty: number;
  alreadyDamagedQty: number;
  newUsedQty: number;
  newReturnQty: number;
  condition: 'good' | 'damaged' | 'defective' | 'under_inspection' | 'scrap';
}) {
  const alreadyAccounted = round2(
    params.alreadyUsedQty + params.alreadyReturnedQty + params.alreadyDamagedQty,
  );
  const newTotal = round2(params.newUsedQty + params.newReturnQty);
  const remainingUnaccounted = round2(Math.max(0, params.issuedQty - alreadyAccounted));

  if (newTotal > remainingUnaccounted + 0.001) {
    return {
      valid: false as const,
      remainingUnaccounted,
      message: `Used + returned quantity (${newTotal}) exceeds remaining unreturned quantity (${remainingUnaccounted}).`,
    };
  }

  const goodReturnQty = params.condition === 'good' ? round2(params.newReturnQty) : 0;
  const damagedOrQuarantineQty =
    params.condition !== 'good' ? round2(params.newReturnQty) : 0;
  const totalAccountedAfter = round2(alreadyAccounted + newTotal);

  return {
    valid: true as const,
    goodReturnQty,
    damagedOrQuarantineQty,
    remainingAfter: round2(Math.max(0, params.issuedQty - totalAccountedAfter)),
    isFullySettled: totalAccountedAfter >= params.issuedQty - 0.001,
  };
}

export function evaluateTransferReceipt(params: {
  transferQty: number;
  alreadyReceivedQty: number;
  alreadyDamagedQty: number;
  alreadyShortageQty: number;
  incomingReceivedQty: number;
  incomingDamagedQty: number;
  incomingShortageQty: number;
}) {
  const accountedBefore = round2(
    params.alreadyReceivedQty + params.alreadyDamagedQty + params.alreadyShortageQty,
  );
  const incomingTotal = round2(
    params.incomingReceivedQty + params.incomingDamagedQty + params.incomingShortageQty,
  );
  const pending = round2(Math.max(0, params.transferQty - accountedBefore));

  if (incomingTotal > pending + 0.001) {
    return {
      valid: false as const,
      pending,
      message: `Receipt quantity (${incomingTotal}) exceeds pending in-transit quantity (${pending}).`,
    };
  }

  const remainingAfter = round2(Math.max(0, pending - incomingTotal));
  return {
    valid: true as const,
    remainingAfter,
    isCompleted: remainingAfter <= 0.001,
  };
}

export function evaluatePurchaseReceiptOverrun(params: {
  orderedQty: number;
  alreadyReceivedQty: number;
  incomingReceivedQty: number;
  allowException?: boolean;
}) {
  const pending = round2(Math.max(0, params.orderedQty - params.alreadyReceivedQty));
  if (params.incomingReceivedQty > pending + 0.001 && !params.allowException) {
    return {
      valid: false as const,
      pending,
      message: `Received quantity (${params.incomingReceivedQty}) exceeds remaining PO quantity (${pending}).`,
    };
  }
  return {
    valid: true as const,
    pendingAfter: round2(Math.max(0, pending - params.incomingReceivedQty)),
  };
}
