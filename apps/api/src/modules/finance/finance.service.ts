import type {
  CreateExpenseCategoryInput,
  CreateExpenseInput,
  RecordCustomerPaymentInput,
  RecordSupplierPaymentInput,
} from '@revotek/shared';
import { recordAuditEvent } from '../audit/audit.service.js';
import { financeRepository } from './finance.repository.js';

interface ActorMeta {
  actorUserId: string;
  ipAddress: string | null;
  requestId: string;
}

export const financeService = {
  listExpenseCategories: () => financeRepository.listExpenseCategories(),
  createExpenseCategory: (input: CreateExpenseCategoryInput, meta: ActorMeta) =>
    financeRepository.createExpenseCategory(input, meta.actorUserId),

  listExpenses: () => financeRepository.listExpenses(),
  async createExpense(input: CreateExpenseInput, meta: ActorMeta) {
    const created = await financeRepository.createExpense(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'finance.expense_create',
      entityType: 'expense',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async decideExpense(id: string, status: 'approved' | 'rejected', meta: ActorMeta) {
    const updated = await financeRepository.decideExpense(id, status, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: `finance.expense_${status}`,
      entityType: 'expense',
      entityId: id,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  listCustomerPayments: () => financeRepository.listCustomerPayments(),
  async recordCustomerPayment(input: RecordCustomerPaymentInput, meta: ActorMeta) {
    const created = await financeRepository.recordCustomerPayment(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'finance.customer_payment',
      entityType: 'customer_payment',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  listSupplierPayments: () => financeRepository.listSupplierPayments(),
  async recordSupplierPayment(input: RecordSupplierPaymentInput, meta: ActorMeta) {
    const created = await financeRepository.recordSupplierPayment(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'finance.supplier_payment',
      entityType: 'supplier_payment',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  listOutstanding: () => financeRepository.listOutstanding(),
};
