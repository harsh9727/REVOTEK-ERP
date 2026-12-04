import { ConflictError } from '../errors/app-error.js';

export function assertEmployeeDeletable(counts: {
  attendanceCount: number;
  payrollCount: number;
  leaveCount: number;
  assetCount: number;
}): void {
  if (
    counts.attendanceCount > 0 ||
    counts.payrollCount > 0 ||
    counts.leaveCount > 0 ||
    counts.assetCount > 0
  ) {
    throw new ConflictError(
      'This employee cannot be deleted because attendance, payroll, or other related records exist. Please deactivate the employee instead.',
    );
  }
}

export function assertPayrollRunDeletable(status: string): void {
  throw new ConflictError(
    `Payroll runs (${status}) cannot be permanently deleted through a standard CRUD action to preserve financial and statutory history.`,
  );
}

export function assertExpenseEditableOrDeletable(status: string): void {
  if (!['draft', 'pending', 'pending_approval', 'submitted'].includes(status)) {
    throw new ConflictError(
      `Expenses in '${status}' status cannot be edited or deleted to preserve financial transaction history.`,
    );
  }
}

export function assertAmcContractDeletable(status: string): void {
  if (status !== 'draft') {
    throw new ConflictError(
      `AMC contracts in '${status}' status cannot be deleted to preserve contract history. Cancel the contract instead if needed.`,
    );
  }
}

export function assertInventoryItemDeletable(
  movementCount: number,
  totalStockOnHand: number,
): void {
  if (movementCount > 0 || totalStockOnHand > 0) {
    throw new ConflictError(
      'This item cannot be deleted because stock movement history or stock balance exists. Please deactivate the item instead.',
    );
  }
}

export function assertPurchaseOrderDeletable(
  status: string,
  hasReceiptsOrInvoices: boolean,
): void {
  if (hasReceiptsOrInvoices || (status !== 'draft' && status !== 'pending_approval')) {
    throw new ConflictError(
      'Approved, received, or invoiced purchase orders cannot be deleted to preserve procurement history.',
    );
  }
}

export function assertLeaveRequestDeletable(status: string): void {
  if (status !== 'pending') {
    throw new ConflictError(
      'Approved or reviewed leave requests cannot be deleted to preserve attendance and leave history.',
    );
  }
}

export function assertPerformanceReviewDeletable(status: string): void {
  if (status !== 'draft') {
    throw new ConflictError('Submitted or acknowledged performance reviews cannot be deleted.');
  }
}
