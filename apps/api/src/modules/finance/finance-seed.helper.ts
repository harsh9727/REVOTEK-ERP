import { eq } from 'drizzle-orm';
import type { FinanceSettingsItem, UpdateFinanceSettingsInput } from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  expenseCategories,
  financeAccountGroups,
  financeAccounts,
  financeSettings,
  financeTaxRates,
} from '../../db/schema/index.js';

const DEFAULT_GROUPS: Array<{ code: string; name: string; groupType: string; normalBalance: string }> = [
  { code: 'GRP-ASSET', name: 'Assets', groupType: 'assets', normalBalance: 'debit' },
  { code: 'GRP-LIAB', name: 'Liabilities', groupType: 'liabilities', normalBalance: 'credit' },
  { code: 'GRP-CAP', name: 'Capital / Equity', groupType: 'capital_equity', normalBalance: 'credit' },
  { code: 'GRP-INC', name: 'Income', groupType: 'income', normalBalance: 'credit' },
  { code: 'GRP-DEXP', name: 'Direct Expenses', groupType: 'direct_expenses', normalBalance: 'debit' },
  { code: 'GRP-IEXP', name: 'Indirect Expenses', groupType: 'indirect_expenses', normalBalance: 'debit' },
];

const DEFAULT_ACCOUNTS: Array<{
  code: string;
  name: string;
  groupType: string;
  accountNature: string;
  openingBalanceType: 'debit' | 'credit';
}> = [
  { code: '1001', name: 'Cash in Hand (Main Office)', groupType: 'assets', accountNature: 'cash', openingBalanceType: 'debit' },
  { code: '1010', name: 'Primary Current Bank Account', groupType: 'assets', accountNature: 'bank', openingBalanceType: 'debit' },
  { code: '1100', name: 'Accounts Receivable (Debtors)', groupType: 'assets', accountNature: 'receivable', openingBalanceType: 'debit' },
  { code: '1200', name: 'Input GST Recoverable (CGST/SGST/IGST)', groupType: 'assets', accountNature: 'tax', openingBalanceType: 'debit' },
  { code: '2100', name: 'Accounts Payable (Creditors)', groupType: 'liabilities', accountNature: 'payable', openingBalanceType: 'credit' },
  { code: '2200', name: 'Output GST Payable (CGST/SGST/IGST)', groupType: 'liabilities', accountNature: 'tax', openingBalanceType: 'credit' },
  { code: '2300', name: 'Salary & Statutory Payables', groupType: 'liabilities', accountNature: 'payable', openingBalanceType: 'credit' },
  { code: '3001', name: 'Owner Capital & Retained Earnings', groupType: 'capital_equity', accountNature: 'ledger', openingBalanceType: 'credit' },
  { code: '4001', name: 'AMC Contract Revenue', groupType: 'income', accountNature: 'income', openingBalanceType: 'credit' },
  { code: '4002', name: 'Elevator Installation & Modernization Revenue', groupType: 'income', accountNature: 'income', openingBalanceType: 'credit' },
  { code: '4003', name: 'Repair, Maintenance & Spare Sales Revenue', groupType: 'income', accountNature: 'income', openingBalanceType: 'credit' },
  { code: '5001', name: 'Material & Spare Parts Cost', groupType: 'direct_expenses', accountNature: 'expense', openingBalanceType: 'debit' },
  { code: '5002', name: 'Payroll & Field Technician Wages', groupType: 'direct_expenses', accountNature: 'expense', openingBalanceType: 'debit' },
  { code: '6001', name: 'Office Rent, Utilities & General Admin', groupType: 'indirect_expenses', accountNature: 'expense', openingBalanceType: 'debit' },
  { code: '6002', name: 'Travel, Fuel & Vehicle Maintenance', groupType: 'indirect_expenses', accountNature: 'expense', openingBalanceType: 'debit' },
];

const DEFAULT_GST_RATES: Array<{ hsnSacCode: string; description: string; rate: number }> = [
  { hsnSacCode: '9954', description: 'Elevator Installation & Erection Services', rate: 18 },
  { hsnSacCode: '9987', description: 'Elevator AMC, Repair & Maintenance Services', rate: 18 },
  { hsnSacCode: '8428', description: 'Lifts, Elevators & Traction Machinery Parts', rate: 18 },
  { hsnSacCode: '8431', description: 'Elevator Spare Parts & Accessories', rate: 18 },
  { hsnSacCode: '9965', description: 'Freight & Goods Transport Services', rate: 5 },
  { hsnSacCode: '0000', description: 'Zero-Rated / Exempt Supplies', rate: 0 },
];

const DEFAULT_EXPENSE_CATEGORIES: Array<{ code: string; name: string; description: string }> = [
  { code: 'EMP', name: 'Employee Expenses', description: 'Employee reimbursements and claims' },
  { code: 'PAYROLL', name: 'Salary Expenses', description: 'Monthly salary and statutory payroll payouts' },
  { code: 'OFFICE', name: 'Office Expenses', description: 'General office supplies and consumables' },
  { code: 'RENT', name: 'Rent', description: 'Office and warehouse premises rent' },
  { code: 'ELECTRICITY', name: 'Electricity', description: 'Power and utility bills' },
  { code: 'INTERNET', name: 'Internet', description: 'Broadband and telecom services' },
  { code: 'TRAVEL', name: 'Travel Expenses', description: 'Business travel and accommodation' },
  { code: 'FUEL', name: 'Petrol / Fuel', description: 'Technician and fleet fuel reimbursements' },
  { code: 'VEHICLE', name: 'Vehicle Maintenance', description: 'Service vehicle upkeep and repairs' },
  { code: 'MATERIAL', name: 'Material Expenses', description: 'Direct site material purchases' },
  { code: 'PROJECT', name: 'Project Expenses', description: 'New installation and modernization site expenses' },
  { code: 'AMC', name: 'AMC Expenses', description: 'AMC contract maintenance consumables' },
  { code: 'MARKETING', name: 'Marketing Expenses', description: 'Promotions and client acquisition' },
  { code: 'ADMIN', name: 'Administrative Expenses', description: 'Legal, compliance, and admin costs' },
  { code: 'PROF', name: 'Professional Fees', description: 'CA, audit, and consultancy fees' },
  { code: 'OTHER', name: 'Other Expenses', description: 'Miscellaneous approved expenses' },
];

export async function ensureFinanceSeedDefaults(): Promise<FinanceSettingsItem> {
  const db = getDb();

  const [existing] = await db
    .select()
    .from(financeSettings)
    .where(eq(financeSettings.configKey, 'default'))
    .limit(1);

  let settingsRow = existing;
  if (!settingsRow) {
    const [inserted] = await db
      .insert(financeSettings)
      .values({
        configKey: 'default',
        companyLegalName: 'Revotek Elevators Pvt. Ltd.',
        companyGstin: '',
        companyPan: '',
        companyStateCode: '24',
        companyStateName: 'Gujarat',
        companyAddress: 'Ahmedabad, Gujarat, India',
        financialYear: 'FY2026-27',
        financialYearStartMonth: 4,
        currencyCode: 'INR',
        roundingPolicy: 'half_up',
        invoicePrefix: 'INV-',
        receiptPrefix: 'RCPT-',
        paymentVoucherPrefix: 'SPAY-',
        journalVoucherPrefix: 'JV-',
        creditNotePrefix: 'CN-',
        debitNotePrefix: 'DN-',
        incomePrefix: 'INC-',
        expensePrefix: 'EXP-',
        defaultGstRatePercent: '18.00',
        defaultPaymentTerms: 'Net 30 Days',
        defaultCreditPeriodDays: 30,
        defaultInvoiceTerms: '1. Interest @ 18% p.a. will be charged on overdue bills.\n2. Subject to Ahmedabad Jurisdiction.',
        defaultReceiptNotes: 'Thank you for your business with Revotek Elevators.',
      })
      .onConflictDoNothing()
      .returning();
    settingsRow =
      inserted ??
      (await db.select().from(financeSettings).where(eq(financeSettings.configKey, 'default')).limit(1))[0];
  }

  // Seed Chart of Accounts Groups idempotently
  const existingGroups = await db.select({ code: financeAccountGroups.code }).from(financeAccountGroups);
  if (existingGroups.length === 0) {
    await db.insert(financeAccountGroups).values(DEFAULT_GROUPS).onConflictDoNothing();
  }

  // Seed starter Chart of Accounts & Cash/Bank Accounts idempotently
  const existingAccounts = await db.select({ code: financeAccounts.code }).from(financeAccounts);
  if (existingAccounts.length === 0) {
    const allGroups = await db.select().from(financeAccountGroups);
    const groupMap = new Map(allGroups.map((g) => [g.groupType, g.id]));
    await db
      .insert(financeAccounts)
      .values(
        DEFAULT_ACCOUNTS.map((acc) => ({
          code: acc.code,
          name: acc.name,
          groupId: groupMap.get(acc.groupType) ?? null,
          groupType: acc.groupType,
          accountNature: acc.accountNature,
          openingBalance: '0.00',
          openingBalanceType: acc.openingBalanceType,
          isSystem: true,
          isActive: true,
        })),
      )
      .onConflictDoNothing();
  }

  // Seed starter GST slabs
  const existingTaxes = await db.select({ id: financeTaxRates.id }).from(financeTaxRates).limit(1);
  if (existingTaxes.length === 0) {
    await db
      .insert(financeTaxRates)
      .values(
        DEFAULT_GST_RATES.map((t) => ({
          hsnSacCode: t.hsnSacCode,
          description: t.description,
          gstRatePercent: t.rate.toFixed(2),
          cgstPercent: (t.rate / 2).toFixed(2),
          sgstPercent: (t.rate / 2).toFixed(2),
          igstPercent: t.rate.toFixed(2),
          effectiveFrom: '2026-04-01',
          isActive: true,
        })),
      )
      .onConflictDoNothing();
  }

  // Seed standard expense categories if missing
  const existingCats = await db.select({ code: expenseCategories.code }).from(expenseCategories);
  const existingCatCodes = new Set(existingCats.map((c) => c.code));
  const missingCats = DEFAULT_EXPENSE_CATEGORIES.filter((c) => !existingCatCodes.has(c.code));
  if (missingCats.length > 0) {
    await db
      .insert(expenseCategories)
      .values(missingCats.map((c) => ({ ...c, isActive: true })))
      .onConflictDoNothing();
  }

  return mapSettingsRow(settingsRow!);
}

function mapSettingsRow(row: typeof financeSettings.$inferSelect): FinanceSettingsItem {
  return {
    companyLegalName: row.companyLegalName,
    companyGstin: row.companyGstin,
    companyPan: row.companyPan,
    companyStateCode: row.companyStateCode,
    companyStateName: row.companyStateName,
    companyAddress: row.companyAddress,
    financialYear: row.financialYear,
    financialYearStartMonth: row.financialYearStartMonth,
    currencyCode: row.currencyCode,
    roundingPolicy: row.roundingPolicy as FinanceSettingsItem['roundingPolicy'],
    invoicePrefix: row.invoicePrefix,
    receiptPrefix: row.receiptPrefix,
    paymentVoucherPrefix: row.paymentVoucherPrefix,
    journalVoucherPrefix: row.journalVoucherPrefix,
    creditNotePrefix: row.creditNotePrefix,
    debitNotePrefix: row.debitNotePrefix,
    incomePrefix: row.incomePrefix,
    expensePrefix: row.expensePrefix,
    defaultGstRatePercent: Number(row.defaultGstRatePercent),
    defaultPaymentTerms: row.defaultPaymentTerms,
    defaultCreditPeriodDays: row.defaultCreditPeriodDays,
    defaultInvoiceTerms: row.defaultInvoiceTerms,
    defaultReceiptNotes: row.defaultReceiptNotes,
    allowSelfApproval: row.allowSelfApproval,
    level1ApprovalLimit: Number(row.level1ApprovalLimit),
    level2ApprovalLimit: Number(row.level2ApprovalLimit),
    requireApprovalForExpenses: row.requireApprovalForExpenses,
    requireApprovalForInvoices: row.requireApprovalForInvoices,
    requireApprovalForSupplierPayments: row.requireApprovalForSupplierPayments,
    enableOverduePaymentAlerts: row.enableOverduePaymentAlerts,
    overdueReminderDaysBefore: row.overdueReminderDaysBefore,
    autoPostApprovedJournals: row.autoPostApprovedJournals,
  };
}

export async function updateFinanceSettings(
  input: UpdateFinanceSettingsInput,
  actorUserId: string,
): Promise<FinanceSettingsItem> {
  await ensureFinanceSeedDefaults();
  const db = getDb();
  const [updated] = await db
    .update(financeSettings)
    .set({
      companyLegalName: input.companyLegalName,
      companyGstin: input.companyGstin ?? '',
      companyPan: input.companyPan ?? '',
      companyStateCode: input.companyStateCode,
      companyStateName: input.companyStateName,
      companyAddress: input.companyAddress ?? '',
      financialYear: input.financialYear,
      financialYearStartMonth: input.financialYearStartMonth,
      currencyCode: input.currencyCode,
      roundingPolicy: input.roundingPolicy,
      invoicePrefix: input.invoicePrefix,
      receiptPrefix: input.receiptPrefix,
      paymentVoucherPrefix: input.paymentVoucherPrefix,
      journalVoucherPrefix: input.journalVoucherPrefix,
      creditNotePrefix: input.creditNotePrefix,
      debitNotePrefix: input.debitNotePrefix,
      incomePrefix: input.incomePrefix,
      expensePrefix: input.expensePrefix,
      defaultGstRatePercent: input.defaultGstRatePercent.toFixed(2),
      defaultPaymentTerms: input.defaultPaymentTerms,
      defaultCreditPeriodDays: input.defaultCreditPeriodDays,
      defaultInvoiceTerms: input.defaultInvoiceTerms ?? '',
      defaultReceiptNotes: input.defaultReceiptNotes ?? '',
      allowSelfApproval: input.allowSelfApproval,
      level1ApprovalLimit: input.level1ApprovalLimit.toFixed(2),
      level2ApprovalLimit: input.level2ApprovalLimit.toFixed(2),
      requireApprovalForExpenses: input.requireApprovalForExpenses,
      requireApprovalForInvoices: input.requireApprovalForInvoices,
      requireApprovalForSupplierPayments: input.requireApprovalForSupplierPayments,
      enableOverduePaymentAlerts: input.enableOverduePaymentAlerts,
      overdueReminderDaysBefore: input.overdueReminderDaysBefore,
      autoPostApprovedJournals: input.autoPostApprovedJournals,
      updatedBy: actorUserId,
      updatedAt: new Date(),
    })
    .where(eq(financeSettings.configKey, 'default'))
    .returning();
  return mapSettingsRow(updated!);
}
