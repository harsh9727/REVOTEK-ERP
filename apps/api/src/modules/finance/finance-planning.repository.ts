import { and, desc, eq, isNull, lte, type SQL } from 'drizzle-orm';
import type {
  CreateCreditDebitNoteInput,
  CreateFinanceBudgetInput,
  CreateRecurringTemplateInput,
  CreditDebitNoteItem,
  CreditDebitNoteStatus,
  CreditDebitNoteType,
  FinanceBudgetItem,
  FinanceBudgetScope,
  FinanceBudgetStatus,
  RecurringDirection,
  RecurringFrequency,
  RecurringTemplateItem,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  commercialDocumentItems,
  commercialDocuments,
  customers,
  departments,
  expenseCategories,
  expenses,
  financeAccounts,
  financeApprovalRequests,
  financeBudgetRevisions,
  financeBudgets,
  financeCreditDebitNotes,
  financeIncomes,
  financeJournalEntries,
  financeJournalLines,
  financeRecurringLogs,
  financeRecurringTemplates,
  financeTaxRates,
  payrollRuns,
  supplierInvoices,
  suppliers,
} from '../../db/schema/index.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/app-error.js';
import { ensureFinanceSeedDefaults } from './finance-seed.helper.js';
import {
  generateNextFinanceSequenceNumber,
  getFinancialYearForDate,
  round2,
  splitGstAmount,
} from './finance.utils.js';

function advanceRecurringDate(dateStr: string, frequency: string): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (frequency === 'weekly') d.setUTCDate(d.getUTCDate() + 7);
  else if (frequency === 'monthly') d.setUTCMonth(d.getUTCMonth() + 1);
  else if (frequency === 'quarterly') d.setUTCMonth(d.getUTCMonth() + 3);
  else if (frequency === 'half_yearly') d.setUTCMonth(d.getUTCMonth() + 6);
  else d.setUTCFullYear(d.getUTCFullYear() + 1);
  return d.toISOString().slice(0, 10);
}

export const financePlanningRepository = {
  // ---------------- Phase 8: GST Tax Rates & Credit/Debit Notes ----------------
  async listTaxRates() {
    await ensureFinanceSeedDefaults();
    const db = getDb();
    return db.select().from(financeTaxRates).orderBy(financeTaxRates.hsnSacCode);
  },

  async createTaxRate(
    input: {
      hsnSacCode: string;
      description: string;
      gstRatePercent: number;
      effectiveFrom: string;
    },
    actorUserId: string,
  ) {
    const db = getDb();
    const half = round2(input.gstRatePercent / 2);
    const [created] = await db
      .insert(financeTaxRates)
      .values({
        hsnSacCode: input.hsnSacCode.trim(),
        description: input.description.trim(),
        gstRatePercent: input.gstRatePercent.toFixed(2),
        cgstPercent: half.toFixed(2),
        sgstPercent: (input.gstRatePercent - half).toFixed(2),
        igstPercent: input.gstRatePercent.toFixed(2),
        effectiveFrom: input.effectiveFrom,
        isActive: true,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();
    return created;
  },

  async listCreditDebitNotes(noteType?: string): Promise<CreditDebitNoteItem[]> {
    const db = getDb();
    const conds: SQL[] = [];
    if (noteType && noteType !== 'all') {
      conds.push(eq(financeCreditDebitNotes.noteType, noteType));
    }

    const rows = await db
      .select({
        id: financeCreditDebitNotes.id,
        noteNumber: financeCreditDebitNotes.noteNumber,
        noteType: financeCreditDebitNotes.noteType,
        noteDate: financeCreditDebitNotes.noteDate,
        customerName: customers.companyName,
        supplierName: suppliers.name,
        custInvoiceNo: commercialDocuments.documentNumber,
        supInvoiceNo: supplierInvoices.invoiceNumber,
        taxableAmount: financeCreditDebitNotes.taxableAmount,
        cgstAmount: financeCreditDebitNotes.cgstAmount,
        sgstAmount: financeCreditDebitNotes.sgstAmount,
        igstAmount: financeCreditDebitNotes.igstAmount,
        totalAmount: financeCreditDebitNotes.totalAmount,
        status: financeCreditDebitNotes.status,
        reason: financeCreditDebitNotes.reason,
        createdAt: financeCreditDebitNotes.createdAt,
      })
      .from(financeCreditDebitNotes)
      .leftJoin(customers, eq(financeCreditDebitNotes.customerId, customers.id))
      .leftJoin(suppliers, eq(financeCreditDebitNotes.supplierId, suppliers.id))
      .leftJoin(
        commercialDocuments,
        eq(financeCreditDebitNotes.originalInvoiceDocumentId, commercialDocuments.id),
      )
      .leftJoin(
        supplierInvoices,
        eq(financeCreditDebitNotes.originalSupplierInvoiceId, supplierInvoices.id),
      )
      .where(conds.length ? and(...conds) : undefined)
      .orderBy(desc(financeCreditDebitNotes.noteDate), desc(financeCreditDebitNotes.createdAt));

    return rows.map((r) => ({
      id: r.id,
      noteNumber: r.noteNumber,
      noteType: r.noteType as CreditDebitNoteType,
      noteDate: r.noteDate,
      partyName: r.customerName || r.supplierName || 'Unspecified',
      originalReference: r.custInvoiceNo || r.supInvoiceNo || null,
      taxableAmount: r.taxableAmount,
      cgstAmount: r.cgstAmount,
      sgstAmount: r.sgstAmount,
      igstAmount: r.igstAmount,
      totalAmount: r.totalAmount,
      status: r.status as CreditDebitNoteStatus,
      reason: r.reason,
      createdAt: r.createdAt.toISOString(),
    }));
  },

  async createCreditDebitNote(input: CreateCreditDebitNoteInput, actorUserId: string) {
    const settings = await ensureFinanceSeedDefaults();
    const db = getDb();
    return db.transaction(async (tx) => {
      const isCredit = input.noteType.includes('credit');
      const prefix = isCredit ? settings.creditNotePrefix : settings.debitNotePrefix;
      const noteNumber = await generateNextFinanceSequenceNumber(
        tx,
        'finance_credit_debit_notes',
        'note_number',
        prefix,
        isCredit ? 73051 : 73052,
      );
      const gst = splitGstAmount(input.taxableAmount, input.gstRatePercent, input.isInterstate);
      const fy = getFinancialYearForDate(input.noteDate, settings.financialYearStartMonth);

      const [created] = await tx
        .insert(financeCreditDebitNotes)
        .values({
          noteNumber,
          noteType: input.noteType,
          noteDate: input.noteDate,
          financialYear: fy,
          customerId: input.customerId || null,
          supplierId: input.supplierId || null,
          originalInvoiceDocumentId: input.originalInvoiceDocumentId || null,
          originalSupplierInvoiceId: input.originalSupplierInvoiceId || null,
          taxableAmount: input.taxableAmount.toFixed(2),
          gstRatePercent: input.gstRatePercent.toFixed(2),
          cgstAmount: gst.cgstAmount.toFixed(2),
          sgstAmount: gst.sgstAmount.toFixed(2),
          igstAmount: gst.igstAmount.toFixed(2),
          totalAmount: gst.totalAmount.toFixed(2),
          isInterstate: input.isInterstate,
          reason: input.reason.trim(),
          refundReference: input.refundReference?.trim() || null,
          status: 'pending_approval',
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();
      if (!created) throw new BadRequestError('Failed to create credit/debit note');

      await tx.insert(financeApprovalRequests).values({
        entityType: 'credit_debit_note',
        entityId: created.id,
        referenceNumber: created.noteNumber,
        stageLevel: 1,
        approverRoleCode: 'finance_manager',
        amount: created.totalAmount,
        decision: 'pending',
        createdBy: actorUserId,
        updatedBy: actorUserId,
      });

      return created;
    });
  },

  async decideOrApplyCreditDebitNote(
    id: string,
    action: 'approved' | 'applied' | 'cancelled',
    actorUserId: string,
  ) {
    const settings = await ensureFinanceSeedDefaults();
    const db = getDb();
    return db.transaction(async (tx) => {
      const [note] = await tx
        .select()
        .from(financeCreditDebitNotes)
        .where(eq(financeCreditDebitNotes.id, id))
        .for('update')
        .limit(1);
      if (!note) throw new NotFoundError('Credit / Debit note not found');
      if (note.status === 'applied' || note.status === 'cancelled') {
        throw new ConflictError(`Note is already '${note.status}'`);
      }
      if (
        (action === 'approved' || action === 'applied') &&
        !settings.allowSelfApproval &&
        note.createdBy &&
        note.createdBy === actorUserId
      ) {
        throw new ForbiddenError('Self-approval of Credit/Debit notes is disabled.');
      }

      if (action === 'applied') {
        const noteAmt = Number(note.totalAmount);
        // Customer Credit Note reduces invoice outstanding; Supplier Debit Note reduces supplier bill outstanding
        if (note.noteType === 'customer_credit_note' && note.originalInvoiceDocumentId) {
          const [inv] = await tx
            .select()
            .from(commercialDocuments)
            .where(eq(commercialDocuments.id, note.originalInvoiceDocumentId))
            .for('update')
            .limit(1);
          if (inv) {
            const nextPaid = Math.min(Number(inv.totalAmount), round2(Number(inv.paidAmount) + noteAmt));
            const nextStatus = nextPaid >= Number(inv.totalAmount) - 0.01 ? 'paid' : 'partially_paid';
            await tx
              .update(commercialDocuments)
              .set({
                paidAmount: nextPaid.toFixed(2),
                status: nextStatus,
                updatedBy: actorUserId,
                updatedAt: new Date(),
              })
              .where(eq(commercialDocuments.id, inv.id));
          }
        } else if (note.noteType === 'supplier_debit_note' && note.originalSupplierInvoiceId) {
          const [bill] = await tx
            .select()
            .from(supplierInvoices)
            .where(eq(supplierInvoices.id, note.originalSupplierInvoiceId))
            .for('update')
            .limit(1);
          if (bill) {
            const nextPaid = Math.min(Number(bill.totalAmount), round2(Number(bill.paidAmount) + noteAmt));
            const nextStatus = nextPaid >= Number(bill.totalAmount) - 0.01 ? 'paid' : 'partially_paid';
            await tx
              .update(supplierInvoices)
              .set({
                paidAmount: nextPaid.toFixed(2),
                status: nextStatus,
                updatedBy: actorUserId,
                updatedAt: new Date(),
              })
              .where(eq(supplierInvoices.id, bill.id));
          }
        }
      }

      const [updated] = await tx
        .update(financeCreditDebitNotes)
        .set({
          status: action,
          ...(action === 'approved' || action === 'applied'
            ? { approvedBy: actorUserId, approvedAt: new Date() }
            : {}),
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(financeCreditDebitNotes.id, id))
        .returning();
      return updated;
    });
  },

  // ---------------- Phase 9: Budgets, Recurring & HR-Payroll Integration ----------------
  async listBudgets(): Promise<FinanceBudgetItem[]> {
    const db = getDb();
    const budgets = await db
      .select({
        b: financeBudgets,
        deptName: departments.name,
        catName: expenseCategories.name,
      })
      .from(financeBudgets)
      .leftJoin(departments, eq(financeBudgets.departmentId, departments.id))
      .leftJoin(expenseCategories, eq(financeBudgets.expenseCategoryId, expenseCategories.id))
      .orderBy(desc(financeBudgets.createdAt));

    const allExpenses = await db
      .select()
      .from(expenses)
      .where(isNull(expenses.deletedAt));

    return budgets.map(({ b, deptName, catName }) => {
      const matching = allExpenses.filter((e) => {
        if (b.departmentId && e.departmentId !== b.departmentId) return false;
        if (b.expenseCategoryId && e.categoryId !== b.expenseCategoryId) return false;
        if (b.amcContractId && e.amcContractId !== b.amcContractId) return false;
        if (b.projectCode && e.projectCode !== b.projectCode) return false;
        return true;
      });
      const committed = round2(
        matching
          .filter((e) => ['pending', 'pending_approval', 'submitted'].includes(e.status))
          .reduce((s, e) => s + (Number(e.totalAmount) > 0 ? Number(e.totalAmount) : Number(e.amount)), 0),
      );
      const actual = round2(
        matching
          .filter((e) => ['approved', 'partially_paid', 'fully_paid'].includes(e.status))
          .reduce((s, e) => s + (Number(e.totalAmount) > 0 ? Number(e.totalAmount) : Number(e.amount)), 0),
      );
      const allocated = Number(b.allocatedAmount);
      const used = round2(committed + actual);
      const utilizationPercent = allocated > 0 ? round2((used / allocated) * 100) : 0;
      const alertLevel: FinanceBudgetItem['alertLevel'] =
        utilizationPercent >= 100
          ? 'exceeded_100'
          : utilizationPercent >= 90
            ? 'critical_90'
            : utilizationPercent >= 75
              ? 'warning_75'
              : 'ok';

      return {
        id: b.id,
        budgetNumber: b.budgetNumber,
        financialYear: b.financialYear,
        periodMonth: b.periodMonth,
        scopeType: b.scopeType as FinanceBudgetScope,
        scopeLabel: deptName || catName || b.projectCode || b.scopeType.toUpperCase(),
        allocatedAmount: allocated,
        committedAmount: committed,
        actualAmount: actual,
        remainingAmount: round2(allocated - used),
        utilizationPercent,
        alertLevel,
        status: b.status as FinanceBudgetStatus,
        createdAt: b.createdAt.toISOString(),
      };
    });
  },

  async createBudget(input: CreateFinanceBudgetInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const budgetNumber = await generateNextFinanceSequenceNumber(
        tx,
        'finance_budgets',
        'budget_number',
        'FBUD-',
        73061,
      );
      const [created] = await tx
        .insert(financeBudgets)
        .values({
          budgetNumber,
          financialYear: input.financialYear,
          periodMonth: input.periodMonth ?? null,
          scopeType: input.scopeType,
          departmentId: input.departmentId || null,
          expenseCategoryId: input.expenseCategoryId || null,
          amcContractId: input.amcContractId || null,
          projectCode: input.projectCode?.trim() || null,
          allocatedAmount: input.allocatedAmount.toFixed(2),
          status: 'pending_approval',
          notes: input.notes?.trim() || null,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();
      return created;
    });
  },

  async reviseOrApproveBudget(
    id: string,
    payload: { action: 'approve' | 'reject' | 'revise'; newAmount?: number; reason?: string; isOverride?: boolean },
    actorUserId: string,
  ) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(financeBudgets)
        .where(eq(financeBudgets.id, id))
        .for('update')
        .limit(1);
      if (!existing) throw new NotFoundError('Finance budget not found');

      if (payload.action === 'revise') {
        if (!payload.newAmount || payload.newAmount <= 0 || !payload.reason?.trim()) {
          throw new BadRequestError('Revised amount and mandatory reason are required');
        }
        await tx.insert(financeBudgetRevisions).values({
          budgetId: id,
          previousAmount: existing.allocatedAmount,
          newAmount: payload.newAmount.toFixed(2),
          reason: payload.reason.trim(),
          isOverride: Boolean(payload.isOverride),
          approvedBy: actorUserId,
        });
        const [updated] = await tx
          .update(financeBudgets)
          .set({
            allocatedAmount: payload.newAmount.toFixed(2),
            status: 'active',
            updatedBy: actorUserId,
            updatedAt: new Date(),
          })
          .where(eq(financeBudgets.id, id))
          .returning();
        return updated;
      }

      const [updated] = await tx
        .update(financeBudgets)
        .set({
          status: payload.action === 'approve' ? 'active' : 'rejected',
          approvedBy: actorUserId,
          approvedAt: new Date(),
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(financeBudgets.id, id))
        .returning();
      return updated;
    });
  },

  async listRecurringTemplates(): Promise<RecurringTemplateItem[]> {
    const db = getDb();
    const templates = await db
      .select()
      .from(financeRecurringTemplates)
      .orderBy(desc(financeRecurringTemplates.createdAt));
    const logs = await db
      .select()
      .from(financeRecurringLogs)
      .orderBy(desc(financeRecurringLogs.createdAt));

    const latestLog = new Map<string, typeof financeRecurringLogs.$inferSelect>();
    for (const l of logs) {
      if (!latestLog.has(l.templateId)) latestLog.set(l.templateId, l);
    }

    return templates.map((t) => {
      const l = latestLog.get(t.id);
      return {
        id: t.id,
        templateCode: t.templateCode,
        title: t.title,
        direction: t.direction as RecurringDirection,
        frequency: t.frequency as RecurringFrequency,
        startDate: t.startDate,
        endDate: t.endDate,
        nextExecutionDate: t.nextExecutionDate,
        amount: t.amount,
        isPaused: t.isPaused,
        lastRunAt: l ? l.createdAt.toISOString() : null,
        lastRunStatus: l ? l.status : null,
      };
    });
  },

  async createRecurringTemplate(input: CreateRecurringTemplateInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const templateCode = await generateNextFinanceSequenceNumber(
        tx,
        'finance_recurring_templates',
        'template_code',
        'REC-',
        73071,
      );
      const [created] = await tx
        .insert(financeRecurringTemplates)
        .values({
          templateCode,
          title: input.title,
          direction: input.direction,
          frequency: input.frequency,
          startDate: input.startDate,
          endDate: input.endDate || null,
          nextExecutionDate: input.nextExecutionDate,
          amount: input.amount.toFixed(2),
          gstRatePercent: input.gstRatePercent.toFixed(2),
          customerId: input.customerId || null,
          supplierId: input.supplierId || null,
          expenseCategoryId: input.expenseCategoryId || null,
          incomeCategory: input.incomeCategory || null,
          autoApprove: input.autoApprove,
          isPaused: false,
          description: input.description?.trim() || null,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();
      return created;
    });
  },

  async toggleRecurringPause(id: string, isPaused: boolean, actorUserId: string) {
    const db = getDb();
    const [updated] = await db
      .update(financeRecurringTemplates)
      .set({ isPaused, updatedBy: actorUserId, updatedAt: new Date() })
      .where(eq(financeRecurringTemplates.id, id))
      .returning();
    if (!updated) throw new NotFoundError('Recurring template not found');
    return updated;
  },

  async runDueRecurringTemplates(actorUserId: string) {
    const settings = await ensureFinanceSeedDefaults();
    const db = getDb();
    const todayStr = new Date().toISOString().slice(0, 10);
    const dueTemplates = await db
      .select()
      .from(financeRecurringTemplates)
      .where(
        and(
          eq(financeRecurringTemplates.isPaused, false),
          lte(financeRecurringTemplates.nextExecutionDate, todayStr),
        ),
      );

    let generatedCount = 0;
    for (const tpl of dueTemplates) {
      if (tpl.endDate && tpl.nextExecutionDate > tpl.endDate) continue;

      await db.transaction(async (tx) => {
        // Deduplicate per (templateId, executionDate)
        const [already] = await tx
          .select({ id: financeRecurringLogs.id })
          .from(financeRecurringLogs)
          .where(
            and(
              eq(financeRecurringLogs.templateId, tpl.id),
              eq(financeRecurringLogs.executionDate, tpl.nextExecutionDate),
            ),
          )
          .limit(1);
        if (already) return;

        try {
          let entityType = 'expense';
          let entityId: string | null = null;
          const gst = splitGstAmount(Number(tpl.amount), Number(tpl.gstRatePercent), false);

          if (tpl.direction === 'expense' && tpl.expenseCategoryId) {
            const expenseNumber = await generateNextFinanceSequenceNumber(
              tx,
              'expenses',
              'expense_number',
              settings.expensePrefix,
              73011,
            );
            const [exp] = await tx
              .insert(expenses)
              .values({
                expenseNumber,
                categoryId: tpl.expenseCategoryId,
                expenseType: 'recurring',
                expenseDate: tpl.nextExecutionDate,
                vendorName: tpl.title,
                amount: tpl.amount,
                taxableAmount: tpl.amount,
                gstRatePercent: tpl.gstRatePercent,
                gstAmount: gst.gstAmount.toFixed(2),
                cgstAmount: gst.cgstAmount.toFixed(2),
                sgstAmount: gst.sgstAmount.toFixed(2),
                totalAmount: gst.totalAmount.toFixed(2),
                recurringTemplateId: tpl.id,
                description: tpl.description || `Recurring: ${tpl.title}`,
                status: tpl.autoApprove ? 'approved' : 'draft',
                createdBy: actorUserId,
                updatedBy: actorUserId,
              })
              .returning();
            if (!exp) throw new BadRequestError('Failed to generate recurring expense');
            entityType = 'expense';
            entityId = exp.id;
          } else if (tpl.direction === 'income') {
            const incomeNumber = await generateNextFinanceSequenceNumber(
              tx,
              'finance_incomes',
              'income_number',
              settings.incomePrefix,
              73012,
            );
            const [inc] = await tx
              .insert(financeIncomes)
              .values({
                incomeNumber,
                category: tpl.incomeCategory || 'other_income',
                incomeDate: tpl.nextExecutionDate,
                customerId: tpl.customerId,
                amount: tpl.amount,
                taxableAmount: tpl.amount,
                gstRatePercent: tpl.gstRatePercent,
                cgstAmount: gst.cgstAmount.toFixed(2),
                sgstAmount: gst.sgstAmount.toFixed(2),
                totalAmount: gst.totalAmount.toFixed(2),
                description: tpl.description || `Recurring: ${tpl.title}`,
                status: tpl.autoApprove ? 'approved' : 'draft',
                createdBy: actorUserId,
                updatedBy: actorUserId,
              })
              .returning();
            if (!inc) throw new BadRequestError('Failed to generate recurring income');
            entityType = 'finance_income';
            entityId = inc.id;
          } else if (tpl.direction === 'sales_invoice' && tpl.customerId) {
            const fy = getFinancialYearForDate(
              tpl.nextExecutionDate,
              settings.financialYearStartMonth,
            );
            const documentNumber = await generateNextFinanceSequenceNumber(
              tx,
              'commercial_documents',
              'document_number',
              `${settings.invoicePrefix}${fy.replace('FY', '')}-`,
              73014,
            );
            const [doc] = await tx
              .insert(commercialDocuments)
              .values({
                documentNumber,
                documentType: 'invoice',
                invoiceType: 'amc',
                financialYear: fy,
                customerId: tpl.customerId,
                issueDate: tpl.nextExecutionDate,
                dueDate: advanceRecurringDate(tpl.nextExecutionDate, 'monthly'),
                subject: tpl.title,
                status: 'draft',
                subtotalAmount: tpl.amount,
                cgstAmount: gst.cgstAmount.toFixed(2),
                sgstAmount: gst.sgstAmount.toFixed(2),
                taxAmount: gst.gstAmount.toFixed(2),
                totalAmount: gst.totalAmount.toFixed(2),
                paidAmount: '0.00',
                sourceRecurringId: tpl.id,
                createdBy: actorUserId,
                updatedBy: actorUserId,
              })
              .returning();
            if (!doc) throw new BadRequestError('Failed to generate recurring sales invoice');
            await tx.insert(commercialDocumentItems).values({
              documentId: doc.id,
              description: tpl.title,
              quantity: '1.00',
              unitPrice: tpl.amount,
              taxRatePercent: tpl.gstRatePercent,
              lineSubtotal: tpl.amount,
              lineTax: gst.gstAmount.toFixed(2),
              lineTotal: gst.totalAmount.toFixed(2),
              taxableAmount: tpl.amount,
              cgstAmount: gst.cgstAmount.toFixed(2),
              sgstAmount: gst.sgstAmount.toFixed(2),
            });
            entityType = 'commercial_document';
            entityId = doc.id;
          }

          await tx.insert(financeRecurringLogs).values({
            templateId: tpl.id,
            executionDate: tpl.nextExecutionDate,
            status: 'generated',
            generatedEntityType: entityType,
            generatedEntityId: entityId,
          });

          await tx
            .update(financeRecurringTemplates)
            .set({
              nextExecutionDate: advanceRecurringDate(tpl.nextExecutionDate, tpl.frequency),
              updatedBy: actorUserId,
              updatedAt: new Date(),
            })
            .where(eq(financeRecurringTemplates.id, tpl.id));

          generatedCount += 1;
        } catch (err) {
          await tx
            .insert(financeRecurringLogs)
            .values({
              templateId: tpl.id,
              executionDate: tpl.nextExecutionDate,
              status: 'failed',
              errorMessage: err instanceof Error ? err.message : 'Execution error',
            })
            .onConflictDoNothing();
        }
      });
    }

    return { processed: dueTemplates.length, generatedCount };
  },

  async getPayrollFinanceSummary() {
    const db = getDb();
    const runs = await db.select().from(payrollRuns).orderBy(desc(payrollRuns.payrollMonth));
    const journals = await db
      .select({ id: financeJournalEntries.id, sourceEntityId: financeJournalEntries.sourceEntityId })
      .from(financeJournalEntries)
      .where(eq(financeJournalEntries.sourceModule, 'payroll'));
    const postedSet = new Set(journals.map((j) => j.sourceEntityId).filter(Boolean));
    return runs.map((r) => ({
      id: r.id,
      runNumber: r.runNumber,
      payrollMonth: r.payrollMonth,
      totalEmployees: r.totalEmployees,
      totalGross: r.totalGross,
      totalDeductions: r.totalDeductions,
      totalNetPay: r.totalNetPay,
      status: r.status,
      journalPosted: postedSet.has(r.id),
    }));
  },

  async postPayrollJournal(payrollRunId: string, actorUserId: string) {
    const settings = await ensureFinanceSeedDefaults();
    const db = getDb();
    return db.transaction(async (tx) => {
      const idemKey = `payroll-${payrollRunId}`;
      const [existingJournal] = await tx
        .select()
        .from(financeJournalEntries)
        .where(eq(financeJournalEntries.idempotencyKey, idemKey))
        .limit(1);
      if (existingJournal) return existingJournal;

      const [run] = await tx
        .select()
        .from(payrollRuns)
        .where(eq(payrollRuns.id, payrollRunId))
        .limit(1);
      if (!run) throw new NotFoundError('Payroll run not found');
      if (run.status === 'draft') {
        throw new BadRequestError('Payroll run must be approved or paid before journal posting');
      }

      const [salExpAcc] = await tx
        .select()
        .from(financeAccounts)
        .where(eq(financeAccounts.code, '5002'))
        .limit(1);
      const [salPayAcc] = await tx
        .select()
        .from(financeAccounts)
        .where(eq(financeAccounts.code, run.status === 'paid' ? '1010' : '2300'))
        .limit(1);
      if (!salExpAcc || !salPayAcc) {
        throw new NotFoundError('Starter payroll Chart of Accounts codes (5002/2300/1010) missing');
      }

      const voucherNumber = await generateNextFinanceSequenceNumber(
        tx,
        'finance_journal_entries',
        'voucher_number',
        settings.journalVoucherPrefix,
        73031,
      );
      const todayStr = new Date().toISOString().slice(0, 10);
      const [entry] = await tx
        .insert(financeJournalEntries)
        .values({
          voucherNumber,
          voucherType: 'journal',
          entryDate: todayStr,
          financialYear: getFinancialYearForDate(todayStr, settings.financialYearStartMonth),
          narration: `Payroll Journal for ${run.runNumber} (${run.payrollMonth})`,
          totalDebit: run.totalNetPay,
          totalCredit: run.totalNetPay,
          status: 'posted',
          sourceModule: 'payroll',
          sourceEntityType: 'payroll_run',
          sourceEntityId: run.id,
          idempotencyKey: idemKey,
          postedBy: actorUserId,
          postedAt: new Date(),
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();
      if (!entry) throw new BadRequestError('Failed to create payroll journal');

      await tx.insert(financeJournalLines).values([
        {
          journalEntryId: entry.id,
          accountId: salExpAcc.id,
          debitAmount: run.totalNetPay,
          creditAmount: '0.00',
          description: `Monthly payroll expense ${run.payrollMonth}`,
        },
        {
          journalEntryId: entry.id,
          accountId: salPayAcc.id,
          debitAmount: '0.00',
          creditAmount: run.totalNetPay,
          description: run.status === 'paid' ? 'Bank payout for payroll' : 'Salary payable accrued',
        },
      ]);

      return entry;
    });
  },
};
