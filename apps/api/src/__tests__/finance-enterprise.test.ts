import { describe, expect, it } from 'vitest';
import {
  createAccountTransferSchema,
  createCreditDebitNoteSchema,
  createExpenseSchema,
  createIncomeSchema,
  createJournalEntrySchema,
  createSalesInvoiceSchema,
  FINANCE_REPORT_TYPES,
} from '@revotek/shared';
import { financeAccountingRepository } from '../modules/finance/finance-accounting.repository.js';
import { computeSalesInvoiceTotals } from '../modules/finance/finance-invoices.repository.js';
import { financeOpsRepository } from '../modules/finance/finance-ops.repository.js';
import { financeRepository } from '../modules/finance/finance.repository.js';
import { BadRequestError } from '../shared/errors/app-error.js';

describe('Finance Management Enterprise Suite (Phases 2-10 Business Rules & Edge Cases)', () => {
  it('computes GST sales invoice line totals with discount, intra-state CGST+SGST, inter-state IGST, and nearest-rupee rounding', () => {
    const intra = computeSalesInvoiceTotals(
      [
        {
          description: 'Annual Gold AMC',
          hsnSacCode: '9987',
          unitCode: 'NOS',
          quantity: 2,
          unitPrice: 10000.33,
          discountPercent: 10,
          taxRatePercent: 18,
        },
      ],
      false,
      'nearest_rupee',
    );
    expect(Number(intra.igstAmount)).toBe(0);
    expect(Number(intra.cgstAmount) + Number(intra.sgstAmount)).toBeCloseTo(Number(intra.taxAmount), 2);
    expect(Number(intra.totalAmount) % 1).toBe(0);

    const inter = computeSalesInvoiceTotals(
      [
        {
          description: 'Traction Drive Kit',
          hsnSacCode: '8428',
          unitCode: 'SET',
          quantity: 1,
          unitPrice: 50000,
          discountPercent: 0,
          taxRatePercent: 18,
        },
      ],
      true,
      'half_up',
    );
    expect(Number(inter.cgstAmount)).toBe(0);
    expect(Number(inter.sgstAmount)).toBe(0);
    expect(Number(inter.igstAmount)).toBe(9000);
    expect(Number(inter.totalAmount)).toBe(59000);
  });

  it('rejects zero and negative financial amounts across schemas', () => {
    expect(
      createExpenseSchema.safeParse({
        categoryId: '11111111-1111-4111-8111-111111111111',
        expenseDate: '2026-12-04',
        vendorName: 'Test Vendor',
        amount: 0,
        description: 'Zero expense',
      }).success,
    ).toBe(false);

    expect(
      createIncomeSchema.safeParse({
        category: 'service_charges',
        incomeDate: '2026-12-04',
        amount: -100,
        description: 'Negative income',
      }).success,
    ).toBe(false);

    expect(
      createCreditDebitNoteSchema.safeParse({
        noteType: 'customer_credit_note',
        noteDate: '2026-12-04',
        taxableAmount: -50,
        gstRatePercent: 18,
        reason: 'Negative note',
      }).success,
    ).toBe(false);
  });

  it('rejects imbalanced double-entry journal vouchers and single-sided lines', async () => {
    await expect(
      financeAccountingRepository.createJournalEntry(
        {
          voucherType: 'journal',
          entryDate: '2026-12-04',
          narration: 'Unbalanced entry test',
          postImmediately: true,
          lines: [
            { accountId: '11111111-1111-4111-8111-111111111111', debitAmount: 5000, creditAmount: 0 },
            { accountId: '22222222-2222-4222-8222-222222222222', debitAmount: 0, creditAmount: 4500 },
          ],
        },
        'actor-1',
      ),
    ).rejects.toThrow(BadRequestError);

    expect(
      createJournalEntrySchema.safeParse({
        voucherType: 'journal',
        entryDate: '2026-12-04',
        narration: 'Only one line',
        lines: [{ accountId: '11111111-1111-4111-8111-111111111111', debitAmount: 100, creditAmount: 0 }],
      }).success,
    ).toBe(false);
  });

  it('prevents internal contra transfer onto the same account', async () => {
    const parsed = createAccountTransferSchema.parse({
      fromAccountId: '11111111-1111-4111-8111-111111111111',
      toAccountId: '11111111-1111-4111-8111-111111111111',
      transferDate: '2026-12-04',
      amount: 1000,
      bankCharges: 0,
    });
    await expect(
      financeAccountingRepository.createInternalTransfer(parsed, 'actor-1'),
    ).rejects.toThrow(BadRequestError);
  });

  it('enforces mandatory audit reasons on cancellations and reversals', async () => {
    await expect(
      financeRepository.cancelExpense('11111111-1111-4111-8111-111111111111', '', 'actor-1'),
    ).rejects.toThrow(BadRequestError);

    await expect(
      financeOpsRepository.cancelIncome('11111111-1111-4111-8111-111111111111', 'no', 'actor-1'),
    ).rejects.toThrow(BadRequestError);

    await expect(
      financeOpsRepository.reverseCustomerPayment('11111111-1111-4111-8111-111111111111', ' ', 'actor-1'),
    ).rejects.toThrow(BadRequestError);

    await expect(
      financeAccountingRepository.reverseJournalEntry('11111111-1111-4111-8111-111111111111', 'x', 'actor-1'),
    ).rejects.toThrow(BadRequestError);
  });

  it('validates all 25 report types and sales invoice schema lines', () => {
    expect(new Set(FINANCE_REPORT_TYPES).size).toBe(25);
    expect(
      createSalesInvoiceSchema.safeParse({
        customerId: '11111111-1111-4111-8111-111111111111',
        invoiceType: 'amc',
        issueDate: '2026-12-04',
        subject: 'AMC Quarterly Billing',
        isInterstate: false,
        items: [],
      }).success,
    ).toBe(false);
  });
});
