import { and, eq, gte, inArray, isNull, lte, sql, type SQL } from 'drizzle-orm';
import type {
  FinanceDashboardQuery,
  FinanceDashboardSummary,
  FinanceReportDataset,
  FinanceReportQuery,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  amcContracts,
  commercialDocuments,
  customerPayments,
  customers,
  departments,
  expenseCategories,
  expenses,
  financeAccounts,
  financeIncomes,
  financeJournalEntries,
  financeJournalLines,
  purchaseOrders,
  stockMovements,
  supplierInvoices,
  supplierPayments,
  suppliers,
} from '../../db/schema/index.js';
import { financeAccountingRepository, LEDGER_JOURNAL_STATUSES } from './finance-accounting.repository.js';
import { financeOpsRepository } from './finance-ops.repository.js';
import { financePlanningRepository } from './finance-planning.repository.js';
import { ensureFinanceSeedDefaults } from './finance-seed.helper.js';
import { resolveDashboardDateRange, round2 } from './finance.utils.js';

const APPROVED_EXPENSE_STATUSES = ['approved', 'partially_paid', 'fully_paid'];
const RECOGNIZED_INVOICE_STATUSES = ['approved', 'issued', 'sent', 'viewed', 'partially_paid', 'paid'];
const APPROVED_INCOME_STATUSES = ['approved', 'partially_received', 'fully_received'];

function monthKey(dateStr: string): string {
  return dateStr.slice(0, 7);
}

export const financeAnalyticsRepository = {
  async getDashboardSummary(query: FinanceDashboardQuery): Promise<FinanceDashboardSummary> {
    const settings = await ensureFinanceSeedDefaults();
    const range = resolveDashboardDateRange(
      query.period,
      query.fromDate,
      query.toDate,
      settings.financialYearStartMonth,
    );
    const db = getDb();
    const todayStr = new Date().toISOString().slice(0, 10);
    const currentMonthStart = `${todayStr.slice(0, 7)}-01`;

    const invoiceRows = await db
      .select({
        id: commercialDocuments.id,
        issueDate: commercialDocuments.issueDate,
        dueDate: commercialDocuments.dueDate,
        invoiceType: commercialDocuments.invoiceType,
        amcContractId: commercialDocuments.amcContractId,
        customerId: commercialDocuments.customerId,
        customerName: customers.companyName,
        totalAmount: commercialDocuments.totalAmount,
        paidAmount: commercialDocuments.paidAmount,
        status: commercialDocuments.status,
      })
      .from(commercialDocuments)
      .innerJoin(customers, eq(commercialDocuments.customerId, customers.id))
      .where(and(isNull(commercialDocuments.deletedAt), eq(commercialDocuments.documentType, 'invoice')));

    const incomeRows = await db
      .select({
        id: financeIncomes.id,
        incomeDate: financeIncomes.incomeDate,
        category: financeIncomes.category,
        totalAmount: financeIncomes.totalAmount,
        invoiceDocumentId: financeIncomes.invoiceDocumentId,
        status: financeIncomes.status,
      })
      .from(financeIncomes)
      .where(isNull(financeIncomes.deletedAt));

    const expenseRows = await db
      .select({
        id: expenses.id,
        expenseDate: expenses.expenseDate,
        categoryName: expenseCategories.name,
        departmentName: departments.name,
        amount: expenses.amount,
        totalAmount: expenses.totalAmount,
        supplierInvoiceId: expenses.supplierInvoiceId,
        status: expenses.status,
      })
      .from(expenses)
      .innerJoin(expenseCategories, eq(expenses.categoryId, expenseCategories.id))
      .leftJoin(departments, eq(expenses.departmentId, departments.id))
      .where(isNull(expenses.deletedAt));

    const supplierBillRows = await db
      .select({
        id: supplierInvoices.id,
        supplierId: supplierInvoices.supplierId,
        supplierName: suppliers.name,
        invoiceDate: supplierInvoices.invoiceDate,
        dueDate: supplierInvoices.dueDate,
        totalAmount: supplierInvoices.totalAmount,
        paidAmount: supplierInvoices.paidAmount,
        status: supplierInvoices.status,
      })
      .from(supplierInvoices)
      .innerJoin(suppliers, eq(supplierInvoices.supplierId, suppliers.id))
      .where(isNull(supplierInvoices.deletedAt));

    const custPaymentRows = await db
      .select({
        paymentDate: customerPayments.paymentDate,
        amount: customerPayments.amount,
        status: customerPayments.status,
      })
      .from(customerPayments)
      .where(and(gte(customerPayments.paymentDate, range.fromDate), lte(customerPayments.paymentDate, range.toDate)));

    const supPaymentRows = await db
      .select({
        paymentDate: supplierPayments.paymentDate,
        amount: supplierPayments.amount,
        status: supplierPayments.status,
      })
      .from(supplierPayments)
      .where(and(gte(supplierPayments.paymentDate, range.fromDate), lte(supplierPayments.paymentDate, range.toDate)));

    const cashBankAccounts = await db
      .select()
      .from(financeAccounts)
      .where(and(eq(financeAccounts.isActive, true), sql`${financeAccounts.accountNature} IN ('cash', 'bank')`));

    const postedLines = await db
      .select({
        accountId: financeJournalLines.accountId,
        debitAmount: financeJournalLines.debitAmount,
        creditAmount: financeJournalLines.creditAmount,
      })
      .from(financeJournalLines)
      .innerJoin(financeJournalEntries, eq(financeJournalLines.journalEntryId, financeJournalEntries.id))
      .where(inArray(financeJournalEntries.status, LEDGER_JOURNAL_STATUSES));

    const lineBalanceByAccount = new Map<string, number>();
    for (const line of postedLines) {
      const delta = Number(line.debitAmount) - Number(line.creditAmount);
      lineBalanceByAccount.set(line.accountId, round2((lineBalanceByAccount.get(line.accountId) ?? 0) + delta));
    }

    let cashInHand = 0;
    let totalBankBalance = 0;
    for (const acc of cashBankAccounts) {
      const signedOpening =
        acc.openingBalanceType === 'credit' ? -Number(acc.openingBalance) : Number(acc.openingBalance);
      const net = round2(signedOpening + (lineBalanceByAccount.get(acc.id) ?? 0));
      if (acc.accountNature === 'cash') cashInHand = round2(cashInHand + net);
      else totalBankBalance = round2(totalBankBalance + net);
    }

    let billedInvoiceRevenue = 0;
    let directNonInvoiceIncome = 0;
    let currentMonthRevenue = 0;
    let customerOutstanding = 0;
    let overdueReceivables = 0;
    let amcRevenue = 0;
    let installationRevenue = 0;
    let otherSegmentRevenue = 0;

    const monthlyMap = new Map<
      string,
      { revenue: number; expenses: number; directIncome: number; collected: number; billed: number; inflow: number; outflow: number }
    >();
    const ensureMonth = (m: string) => {
      if (!monthlyMap.has(m)) {
        monthlyMap.set(m, { revenue: 0, expenses: 0, directIncome: 0, collected: 0, billed: 0, inflow: 0, outflow: 0 });
      }
      return monthlyMap.get(m)!;
    };

    const custOutstandingMap = new Map<string, { outstanding: number; overdue: number }>();
    for (const inv of invoiceRows) {
      if (!RECOGNIZED_INVOICE_STATUSES.includes(inv.status)) continue;
      const tot = Number(inv.totalAmount);
      const paid = Number(inv.paidAmount);
      const due = Math.max(0, round2(tot - paid));
      const effectiveDueDate = inv.dueDate ?? inv.issueDate;

      if (due > 0 && ['approved', 'issued', 'sent', 'viewed', 'partially_paid'].includes(inv.status)) {
        customerOutstanding = round2(customerOutstanding + due);
        const isOver = effectiveDueDate < todayStr;
        if (isOver) overdueReceivables = round2(overdueReceivables + due);
        const entry = custOutstandingMap.get(inv.customerName) ?? { outstanding: 0, overdue: 0 };
        entry.outstanding = round2(entry.outstanding + due);
        if (isOver) entry.overdue = round2(entry.overdue + due);
        custOutstandingMap.set(inv.customerName, entry);
      }

      if (inv.issueDate >= currentMonthStart && inv.issueDate <= todayStr) {
        currentMonthRevenue = round2(currentMonthRevenue + tot);
      }
      if (inv.issueDate >= range.fromDate && inv.issueDate <= range.toDate) {
        billedInvoiceRevenue = round2(billedInvoiceRevenue + tot);
        const m = ensureMonth(monthKey(inv.issueDate));
        m.revenue = round2(m.revenue + tot);
        m.billed = round2(m.billed + tot);
        if (inv.amcContractId || inv.invoiceType === 'amc') amcRevenue = round2(amcRevenue + tot);
        else if (inv.invoiceType === 'new_installation' || inv.invoiceType === 'modernization') {
          installationRevenue = round2(installationRevenue + tot);
        } else {
          otherSegmentRevenue = round2(otherSegmentRevenue + tot);
        }
      }
    }

    for (const inc of incomeRows) {
      if (!APPROVED_INCOME_STATUSES.includes(inc.status) || inc.invoiceDocumentId) continue;
      const amt = Number(inc.totalAmount);
      if (inc.incomeDate >= currentMonthStart && inc.incomeDate <= todayStr) {
        currentMonthRevenue = round2(currentMonthRevenue + amt);
      }
      if (inc.incomeDate >= range.fromDate && inc.incomeDate <= range.toDate) {
        directNonInvoiceIncome = round2(directNonInvoiceIncome + amt);
        const m = ensureMonth(monthKey(inc.incomeDate));
        m.directIncome = round2(m.directIncome + amt);
        m.revenue = round2(m.revenue + amt);
        if (inc.category === 'amc_contract_income') amcRevenue = round2(amcRevenue + amt);
        else if (inc.category === 'new_elevator_installation' || inc.category === 'elevator_modernization') {
          installationRevenue = round2(installationRevenue + amt);
        } else {
          otherSegmentRevenue = round2(otherSegmentRevenue + amt);
        }
      }
    }

    let totalExpenses = 0;
    let currentMonthExpenses = 0;
    const categoryExpenseMap = new Map<string, number>();
    const departmentExpenseMap = new Map<string, number>();

    for (const exp of expenseRows) {
      if (!APPROVED_EXPENSE_STATUSES.includes(exp.status) || exp.supplierInvoiceId) continue;
      const amt = Number(exp.totalAmount) > 0 ? Number(exp.totalAmount) : Number(exp.amount);
      if (exp.expenseDate >= currentMonthStart && exp.expenseDate <= todayStr) {
        currentMonthExpenses = round2(currentMonthExpenses + amt);
      }
      if (exp.expenseDate >= range.fromDate && exp.expenseDate <= range.toDate) {
        totalExpenses = round2(totalExpenses + amt);
        const m = ensureMonth(monthKey(exp.expenseDate));
        m.expenses = round2(m.expenses + amt);
        categoryExpenseMap.set(exp.categoryName, round2((categoryExpenseMap.get(exp.categoryName) ?? 0) + amt));
        const depName = exp.departmentName || 'General / Unassigned';
        departmentExpenseMap.set(depName, round2((departmentExpenseMap.get(depName) ?? 0) + amt));
      }
    }

    let supplierOutstanding = 0;
    let overduePayables = 0;
    const supOutstandingMap = new Map<string, { outstanding: number; overdue: number }>();

    for (const bill of supplierBillRows) {
      if ((bill.status as string) === 'cancelled') continue;
      const tot = Number(bill.totalAmount);
      const paid = Number(bill.paidAmount);
      const due = Math.max(0, round2(tot - paid));
      if (due > 0 && ['pending', 'partially_paid', 'unpaid', 'overdue', 'on_hold'].includes(bill.status as string)) {
        supplierOutstanding = round2(supplierOutstanding + due);
        const isOver = bill.dueDate < todayStr;
        if (isOver) overduePayables = round2(overduePayables + due);
        const entry = supOutstandingMap.get(bill.supplierName) ?? { outstanding: 0, overdue: 0 };
        entry.outstanding = round2(entry.outstanding + due);
        if (isOver) entry.overdue = round2(entry.overdue + due);
        supOutstandingMap.set(bill.supplierName, entry);
      }
      if (bill.invoiceDate >= currentMonthStart && bill.invoiceDate <= todayStr) {
        currentMonthExpenses = round2(currentMonthExpenses + tot);
      }
      if (bill.invoiceDate >= range.fromDate && bill.invoiceDate <= range.toDate) {
        totalExpenses = round2(totalExpenses + tot);
        const m = ensureMonth(monthKey(bill.invoiceDate));
        m.expenses = round2(m.expenses + tot);
        categoryExpenseMap.set(
          'Material & Supplier Bills',
          round2((categoryExpenseMap.get('Material & Supplier Bills') ?? 0) + tot),
        );
      }
    }

    let totalPaymentsReceived = 0;
    for (const pay of custPaymentRows) {
      if (pay.status === 'reversed') continue;
      const amt = Number(pay.amount);
      totalPaymentsReceived = round2(totalPaymentsReceived + amt);
      const m = ensureMonth(monthKey(pay.paymentDate));
      m.collected = round2(m.collected + amt);
      m.inflow = round2(m.inflow + amt);
    }

    let totalPaymentsMade = 0;
    for (const sp of supPaymentRows) {
      if (sp.status === 'reversed' || sp.status === 'cancelled') continue;
      const amt = Number(sp.amount);
      totalPaymentsMade = round2(totalPaymentsMade + amt);
      const m = ensureMonth(monthKey(sp.paymentDate));
      m.outflow = round2(m.outflow + amt);
    }

    const totalRevenue = round2(billedInvoiceRevenue + directNonInvoiceIncome);
    const netProfitLoss = round2(totalRevenue - totalExpenses);
    const sortedMonths = Array.from(monthlyMap.keys()).sort();

    return {
      accountingBasis: {
        mode: 'indian_accrual_with_cash_tracking',
        revenueBasisNote:
          'Revenue combines recognized GST Sales Invoices (commercial_documents excluding drafts/cancelled) plus approved non-invoice direct income entries.',
        profitBasisNote:
          'Net Profit / Loss = Total Recognized Revenue - (Approved Direct/Payroll Expenses + Verified Supplier Bills); supplier bills linked to expenses and internal transfers are excluded to prevent double-counting.',
        doubleCountPreventionNote:
          'Invoices with linked income rows and supplier bills linked to expenses are deduplicated; bank/cash transfers affect account balances only.',
      },
      range: {
        period: query.period,
        fromDate: range.fromDate,
        toDate: range.toDate,
        financialYear: range.financialYear,
      },
      kpis: {
        totalRevenue,
        totalExpenses,
        totalIncome: directNonInvoiceIncome,
        totalPaymentsReceived,
        totalPaymentsMade,
        customerOutstanding,
        supplierOutstanding,
        netProfitLoss,
        cashInHand,
        totalBankBalance,
        overdueReceivables,
        overduePayables,
        currentMonthRevenue,
        currentMonthExpenses,
      },
      charts: {
        monthlyRevenueVsExpenses: sortedMonths.map((m) => ({
          month: m,
          revenue: monthlyMap.get(m)!.revenue,
          expenses: monthlyMap.get(m)!.expenses,
        })),
        incomeVsExpenseTrend: sortedMonths.map((m) => ({
          month: m,
          income: monthlyMap.get(m)!.directIncome,
          expense: monthlyMap.get(m)!.expenses,
        })),
        profitLossSeries: sortedMonths.map((m) => ({
          month: m,
          netProfit: round2(monthlyMap.get(m)!.revenue - monthlyMap.get(m)!.expenses),
        })),
        cashFlowSeries: sortedMonths.map((m) => ({
          month: m,
          inflow: monthlyMap.get(m)!.inflow,
          outflow: monthlyMap.get(m)!.outflow,
        })),
        customerOutstandingAnalysis: Array.from(custOutstandingMap.entries())
          .map(([customerName, v]) => ({ customerName, ...v }))
          .sort((a, b) => b.outstanding - a.outstanding)
          .slice(0, 8),
        supplierOutstandingAnalysis: Array.from(supOutstandingMap.entries())
          .map(([supplierName, v]) => ({ supplierName, ...v }))
          .sort((a, b) => b.outstanding - a.outstanding)
          .slice(0, 8),
        expenseCategoryBreakdown: Array.from(categoryExpenseMap.entries())
          .map(([categoryName, total]) => ({ categoryName, total }))
          .sort((a, b) => b.total - a.total),
        paymentCollectionTrend: sortedMonths.map((m) => ({
          month: m,
          collected: monthlyMap.get(m)!.collected,
          billed: monthlyMap.get(m)!.billed,
        })),
        departmentWiseExpenses: Array.from(departmentExpenseMap.entries())
          .map(([departmentName, total]) => ({ departmentName, total }))
          .sort((a, b) => b.total - a.total),
        amcVsInstallationRevenue: [
          { segment: 'AMC Revenue', revenue: amcRevenue },
          { segment: 'Installation & Modernization', revenue: installationRevenue },
          { segment: 'Repairs, Spares & Services', revenue: otherSegmentRevenue },
        ],
      },
    };
  },

  async getGstSummary(fromDate?: string, toDate?: string) {
    const db = getDb();
    const invConds: SQL[] = [
      isNull(commercialDocuments.deletedAt),
      eq(commercialDocuments.documentType, 'invoice'),
      sql`${commercialDocuments.status} IN ('approved', 'issued', 'sent', 'viewed', 'partially_paid', 'paid')`,
    ];
    if (fromDate) invConds.push(gte(commercialDocuments.issueDate, fromDate));
    if (toDate) invConds.push(lte(commercialDocuments.issueDate, toDate));

    const outInvoices = await db
      .select({
        documentNumber: commercialDocuments.documentNumber,
        issueDate: commercialDocuments.issueDate,
        customerName: customers.companyName,
        customerGstin: customers.gstin,
        subtotalAmount: commercialDocuments.subtotalAmount,
        cgstAmount: commercialDocuments.cgstAmount,
        sgstAmount: commercialDocuments.sgstAmount,
        igstAmount: commercialDocuments.igstAmount,
        taxAmount: commercialDocuments.taxAmount,
        totalAmount: commercialDocuments.totalAmount,
      })
      .from(commercialDocuments)
      .innerJoin(customers, eq(commercialDocuments.customerId, customers.id))
      .where(and(...invConds));

    const billConds: SQL[] = [isNull(supplierInvoices.deletedAt)];
    if (fromDate) billConds.push(gte(supplierInvoices.invoiceDate, fromDate));
    if (toDate) billConds.push(lte(supplierInvoices.invoiceDate, toDate));

    const inBills = await db
      .select({
        invoiceNumber: supplierInvoices.invoiceNumber,
        invoiceDate: supplierInvoices.invoiceDate,
        supplierName: suppliers.name,
        supplierGstin: suppliers.gstin,
        subtotalAmount: supplierInvoices.subtotalAmount,
        taxAmount: supplierInvoices.taxAmount,
        totalAmount: supplierInvoices.totalAmount,
      })
      .from(supplierInvoices)
      .innerJoin(suppliers, eq(supplierInvoices.supplierId, suppliers.id))
      .where(and(...billConds));

    const outputTaxable = round2(outInvoices.reduce((s, i) => s + Number(i.subtotalAmount), 0));
    const outputCgst = round2(outInvoices.reduce((s, i) => s + Number(i.cgstAmount), 0));
    const outputSgst = round2(outInvoices.reduce((s, i) => s + Number(i.sgstAmount), 0));
    const outputIgst = round2(outInvoices.reduce((s, i) => s + Number(i.igstAmount), 0));
    const outputGstTotal = round2(outInvoices.reduce((s, i) => s + Number(i.taxAmount), 0));

    const inputTaxable = round2(inBills.reduce((s, b) => s + Number(b.subtotalAmount), 0));
    const inputGstTotal = round2(inBills.reduce((s, b) => s + Number(b.taxAmount), 0));
    const netGstPayable = round2(outputGstTotal - inputGstTotal);

    return {
      filingNotice:
        'Preparation dataset for accountant GSTR-1 / GSTR-3B reconciliation only. Verify on the GST portal before statutory submission.',
      summary: {
        outputTaxable,
        outputCgst,
        outputSgst,
        outputIgst,
        outputGstTotal,
        inputTaxable,
        inputGstTotal,
        netGstPayable,
      },
      gstr1SalesRows: outInvoices,
      gstr3bPurchaseRows: inBills,
    };
  },

  async getFinancialReport(query: FinanceReportQuery): Promise<FinanceReportDataset> {
    const settings = await ensureFinanceSeedDefaults();
    const fromDate = query.fromDate || '2026-04-01';
    const toDate = query.toDate || new Date().toISOString().slice(0, 10);
    const db = getDb();
    const basisNote = 'Indian Accrual Basis (Cash Flow / Collection reports reflect actual settled cash)';

    switch (query.reportType) {
      case 'trial_balance': {
        const tb = await financeAccountingRepository.getTrialBalance(fromDate, toDate);
        return {
          reportType: query.reportType,
          title: 'Trial Balance',
          description: `Posted general ledger balances (${fromDate} to ${toDate})`,
          accountingBasis: basisNote,
          columns: [
            { key: 'code', header: 'Account Code' },
            { key: 'name', header: 'Account Name' },
            { key: 'groupType', header: 'Group' },
            { key: 'debitBalance', header: 'Debit (INR)' },
            { key: 'creditBalance', header: 'Credit (INR)' },
          ],
          rows: tb.rows,
          summary: [
            { label: 'Total Debit', value: tb.totalDebit.toFixed(2) },
            { label: 'Total Credit', value: tb.totalCredit.toFixed(2) },
          ],
        };
      }

      case 'accounts_receivable':
      case 'outstanding_ageing': {
        const rows = await financeOpsRepository.listReceivablesAgeing(toDate);
        const totalDue = round2(rows.reduce((s, r) => s + r.balanceDue, 0));
        return {
          reportType: query.reportType,
          title: 'Accounts Receivable & Ageing Report',
          description: `Open customer invoices aged as of ${toDate}`,
          accountingBasis: basisNote,
          columns: [
            { key: 'documentNumber', header: 'Invoice #' },
            { key: 'partyName', header: 'Customer' },
            { key: 'dueDate', header: 'Due Date' },
            { key: 'daysOverdue', header: 'Days Overdue' },
            { key: 'ageingBucket', header: 'Ageing Bucket' },
            { key: 'balanceDue', header: 'Balance Due (INR)' },
          ],
          rows: rows.map((r) => ({
            documentNumber: r.documentNumber,
            partyName: r.partyName,
            dueDate: r.dueDate,
            daysOverdue: r.daysOverdue,
            ageingBucket: r.ageingBucket,
            balanceDue: r.balanceDue,
          })),
          summary: [
            { label: 'Open Invoices', value: String(rows.length) },
            { label: 'Total Receivable', value: totalDue.toFixed(2) },
          ],
        };
      }

      case 'accounts_payable': {
        const rows = await financeOpsRepository.listPayablesAgeing(toDate);
        const totalDue = round2(rows.reduce((s, r) => s + r.balanceDue, 0));
        return {
          reportType: query.reportType,
          title: 'Accounts Payable Ageing Report',
          description: `Open supplier bills aged as of ${toDate}`,
          accountingBasis: basisNote,
          columns: [
            { key: 'documentNumber', header: 'Bill #' },
            { key: 'partyName', header: 'Supplier' },
            { key: 'dueDate', header: 'Due Date' },
            { key: 'daysOverdue', header: 'Days Overdue' },
            { key: 'ageingBucket', header: 'Ageing Bucket' },
            { key: 'balanceDue', header: 'Balance Due (INR)' },
          ],
          rows: rows.map((r) => ({
            documentNumber: r.documentNumber,
            partyName: r.partyName,
            dueDate: r.dueDate,
            daysOverdue: r.daysOverdue,
            ageingBucket: r.ageingBucket,
            balanceDue: r.balanceDue,
          })),
          summary: [
            { label: 'Open Bills', value: String(rows.length) },
            { label: 'Total Payable', value: totalDue.toFixed(2) },
          ],
        };
      }

      case 'gst_summary':
      case 'tax_liability': {
        const gst = await this.getGstSummary(fromDate, toDate);
        return {
          reportType: query.reportType,
          title: query.reportType === 'tax_liability' ? 'Tax Liability Summary' : 'GST Summary (Output vs Input)',
          description: gst.filingNotice,
          accountingBasis: basisNote,
          columns: [
            { key: 'documentNumber', header: 'Invoice #' },
            { key: 'issueDate', header: 'Date' },
            { key: 'customerName', header: 'Customer' },
            { key: 'customerGstin', header: 'GSTIN' },
            { key: 'subtotalAmount', header: 'Taxable (INR)' },
            { key: 'taxAmount', header: 'GST (INR)' },
            { key: 'totalAmount', header: 'Total (INR)' },
          ],
          rows: gst.gstr1SalesRows.map((r) => ({ ...r, customerGstin: r.customerGstin || 'Unregistered' })),
          summary: [
            { label: 'Output GST', value: gst.summary.outputGstTotal.toFixed(2) },
            { label: 'Input GST', value: gst.summary.inputGstTotal.toFixed(2) },
            { label: 'Net GST Payable', value: gst.summary.netGstPayable.toFixed(2) },
          ],
        };
      }

      case 'amc_profitability': {
        const contracts = await db
          .select({ id: amcContracts.id, contractNumber: amcContracts.contractNumber, customerName: customers.companyName, contractValue: amcContracts.contractValue })
          .from(amcContracts)
          .innerJoin(customers, eq(amcContracts.customerId, customers.id))
          .where(isNull(amcContracts.deletedAt));
        const invs = await db
          .select()
          .from(commercialDocuments)
          .where(and(eq(commercialDocuments.documentType, 'invoice'), isNull(commercialDocuments.deletedAt)));
        const exps = await db
          .select()
          .from(expenses)
          .where(and(isNull(expenses.deletedAt), sql`${expenses.status} IN ('approved', 'partially_paid', 'fully_paid')`));
        const moves = await db.select().from(stockMovements).where(eq(stockMovements.movementType, 'stock_out'));

        const rows = contracts.map((c) => {
          const invoiced = round2(invs.filter((i) => i.amcContractId === c.id && i.status !== 'cancelled').reduce((s, i) => s + Number(i.totalAmount), 0));
          const collected = round2(invs.filter((i) => i.amcContractId === c.id && i.status !== 'cancelled').reduce((s, i) => s + Number(i.paidAmount), 0));
          const directExp = round2(exps.filter((e) => e.amcContractId === c.id).reduce((s, e) => s + Number(e.amount), 0));
          const sparesCost = round2(
            moves
              .filter((m) => m.amcContractId === c.id)
              .reduce((s, m) => s + Math.abs(Number(m.quantity)) * Number(m.unitCost), 0),
          );
          const totalCost = round2(directExp + sparesCost);
          const grossProfit = round2(invoiced - totalCost);
          return {
            contractNumber: c.contractNumber,
            customerName: c.customerName,
            contractValue: Number(c.contractValue),
            invoiced,
            collected,
            totalCost,
            grossProfit,
            marginPercent: invoiced > 0 ? round2((grossProfit / invoiced) * 100) : 0,
          };
        });
        return {
          reportType: query.reportType,
          title: 'AMC Profitability Report',
          description: 'AMC contract revenue vs direct expenses & issued spare parts cost',
          accountingBasis: basisNote,
          columns: [
            { key: 'contractNumber', header: 'AMC #' },
            { key: 'customerName', header: 'Customer' },
            { key: 'contractValue', header: 'Contract Value' },
            { key: 'invoiced', header: 'Invoiced' },
            { key: 'totalCost', header: 'Direct + Material Cost' },
            { key: 'grossProfit', header: 'Gross Profit' },
            { key: 'marginPercent', header: 'Margin %' },
          ],
          rows,
          summary: [{ label: 'AMC Contracts Analyzed', value: String(rows.length) }],
        };
      }

      case 'budget_vs_actual': {
        const rows = await financePlanningRepository.listBudgets();
        return {
          reportType: query.reportType,
          title: 'Budget vs Actual Report',
          description: `Company budgets (${settings.financialYear}) with committed and actual spend`,
          accountingBasis: basisNote,
          columns: [
            { key: 'budgetNumber', header: 'Budget #' },
            { key: 'scopeLabel', header: 'Scope' },
            { key: 'allocatedAmount', header: 'Allocated (INR)' },
            { key: 'committedAmount', header: 'Committed (INR)' },
            { key: 'actualAmount', header: 'Actual (INR)' },
            { key: 'remainingAmount', header: 'Remaining (INR)' },
            { key: 'utilizationPercent', header: 'Utilization %' },
          ],
          rows: rows.map((r) => ({
            budgetNumber: r.budgetNumber,
            scopeLabel: r.scopeLabel,
            allocatedAmount: r.allocatedAmount,
            committedAmount: r.committedAmount,
            actualAmount: r.actualAmount,
            remainingAmount: r.remainingAmount,
            utilizationPercent: r.utilizationPercent,
          })),
          summary: [{ label: 'Budgets Tracked', value: String(rows.length) }],
        };
      }

      case 'payroll_expense_summary': {
        const rows = await financePlanningRepository.getPayrollFinanceSummary();
        return {
          reportType: query.reportType,
          title: 'Payroll Expense Summary',
          description: 'HR Payroll runs synchronized cleanly without duplicate posting',
          accountingBasis: basisNote,
          columns: [
            { key: 'runNumber', header: 'Payroll Run #' },
            { key: 'payrollMonth', header: 'Month' },
            { key: 'totalEmployees', header: 'Employees' },
            { key: 'totalGross', header: 'Gross Pay' },
            { key: 'totalNetPay', header: 'Net Pay' },
            { key: 'status', header: 'Status' },
          ],
          rows: rows.map((r) => ({ ...r, journalPosted: r.journalPosted ? 'Yes' : 'No' })),
          summary: [{ label: 'Payroll Runs', value: String(rows.length) }],
        };
      }

      case 'credit_debit_notes': {
        const rows = await financePlanningRepository.listCreditDebitNotes('all');
        return {
          reportType: query.reportType,
          title: 'Credit & Debit Notes Report',
          description: 'Customer and supplier adjustments with GST split',
          accountingBasis: basisNote,
          columns: [
            { key: 'noteNumber', header: 'Note #' },
            { key: 'noteType', header: 'Type' },
            { key: 'noteDate', header: 'Date' },
            { key: 'partyName', header: 'Party' },
            { key: 'totalAmount', header: 'Total (INR)' },
            { key: 'status', header: 'Status' },
          ],
          rows: rows.map((r) => ({
            noteNumber: r.noteNumber,
            noteType: r.noteType,
            noteDate: r.noteDate,
            partyName: r.partyName,
            totalAmount: r.totalAmount,
            status: r.status,
          })),
          summary: [{ label: 'Notes Count', value: String(rows.length) }],
        };
      }

      case 'purchase_report': {
        const pos = await db
          .select({ poNumber: purchaseOrders.poNumber, orderDate: purchaseOrders.orderDate, supplierName: suppliers.name, totalAmount: purchaseOrders.totalAmount, status: purchaseOrders.status })
          .from(purchaseOrders)
          .innerJoin(suppliers, eq(purchaseOrders.supplierId, suppliers.id))
          .where(isNull(purchaseOrders.deletedAt));
        return {
          reportType: query.reportType,
          title: 'Purchase Report',
          description: 'Cross-module Purchase Order spend register',
          accountingBasis: basisNote,
          columns: [
            { key: 'poNumber', header: 'PO #' },
            { key: 'orderDate', header: 'Date' },
            { key: 'supplierName', header: 'Supplier' },
            { key: 'totalAmount', header: 'Total (INR)' },
            { key: 'status', header: 'Status' },
          ],
          rows: pos,
          summary: [{ label: 'Purchase Orders', value: String(pos.length) }],
        };
      }

      case 'customer_ledger':
      case 'supplier_ledger': {
        const partyType = query.reportType === 'customer_ledger' ? 'customer' : 'supplier';
        const partyId = query.reportType === 'customer_ledger' ? query.customerId : query.supplierId;
        if (!partyId) {
          return {
            reportType: query.reportType,
            title: query.reportType === 'customer_ledger' ? 'Customer Ledger' : 'Supplier Ledger',
            description: `Select a ${partyType} filter to generate a running party statement.`,
            accountingBasis: basisNote,
            columns: [
              { key: 'date', header: 'Date' },
              { key: 'ref', header: 'Ref #' },
              { key: 'type', header: 'Voucher' },
              { key: 'debit', header: 'Debit' },
              { key: 'credit', header: 'Credit' },
              { key: 'balance', header: 'Balance' },
            ],
            rows: [],
            summary: [{ label: 'Action', value: `Select ${partyType}` }],
          };
        }
        const stmt = await financeOpsRepository.getPartyStatement(partyType, partyId);
        return {
          reportType: query.reportType,
          title: `${partyType === 'customer' ? 'Customer' : 'Supplier'} Ledger — ${stmt.partyName}`,
          description: `GSTIN: ${stmt.partyGstin || 'N/A'}`,
          accountingBasis: basisNote,
          columns: [
            { key: 'date', header: 'Date' },
            { key: 'ref', header: 'Ref #' },
            { key: 'type', header: 'Voucher' },
            { key: 'debit', header: 'Debit' },
            { key: 'credit', header: 'Credit' },
            { key: 'balance', header: 'Balance' },
          ],
          rows: stmt.entries,
          summary: [{ label: 'Closing Balance', value: stmt.closingBalance.toFixed(2) }],
        };
      }

      case 'profit_loss':
      case 'balance_sheet':
      case 'cash_flow':
      case 'general_ledger':
      case 'sales_report':
      case 'expense_report':
      case 'income_report':
      case 'bank_book':
      case 'cash_book':
      case 'project_profitability':
      case 'department_wise_expense':
      case 'payment_collection':
      default: {
        const dash = await this.getDashboardSummary({ period: 'custom', fromDate, toDate });
        const accs = await financeAccountingRepository.listAccounts(false);

        if (query.reportType === 'balance_sheet') {
          const bsRows = accs
            .filter((a) => ['assets', 'liabilities', 'capital_equity'].includes(a.groupType))
            .map((a) => ({ code: a.code, name: a.name, groupType: a.groupType, balance: a.currentBalance }));
          return {
            reportType: query.reportType,
            title: 'Balance Sheet',
            description: `Assets, Liabilities & Equity position as of ${toDate}`,
            accountingBasis: basisNote,
            columns: [
              { key: 'code', header: 'Account Code' },
              { key: 'name', header: 'Account' },
              { key: 'groupType', header: 'Group' },
              { key: 'balance', header: 'Balance (INR)' },
            ],
            rows: bsRows,
            summary: [
              { label: 'Cash in Hand', value: dash.kpis.cashInHand.toFixed(2) },
              { label: 'Bank Balance', value: dash.kpis.totalBankBalance.toFixed(2) },
              { label: 'Net Operating Surplus', value: dash.kpis.netProfitLoss.toFixed(2) },
            ],
          };
        }

        if (query.reportType === 'bank_book' || query.reportType === 'cash_book') {
          const nature = query.reportType === 'bank_book' ? 'bank' : 'cash';
          const bookAccs = accs
            .filter((a) => a.accountNature === nature)
            .map((a) => ({ code: a.code, name: a.name, bankName: a.bankName || 'Cash Desk', maskedAccountNumber: a.maskedAccountNumber || '—', currentBalance: a.currentBalance }));
          return {
            reportType: query.reportType,
            title: nature === 'bank' ? 'Bank Book Summary' : 'Cash Book Summary',
            description: `Active ${nature} ledger balances (${fromDate} to ${toDate})`,
            accountingBasis: 'Cash & Bank Ledger Basis',
            columns: [
              { key: 'code', header: 'Code' },
              { key: 'name', header: 'Account' },
              { key: 'bankName', header: 'Bank / Desk' },
              { key: 'maskedAccountNumber', header: 'Account #' },
              { key: 'currentBalance', header: 'Balance (INR)' },
            ],
            rows: bookAccs,
            summary: [{ label: 'Total Balance', value: round2(bookAccs.reduce((s, r) => s + r.currentBalance, 0)).toFixed(2) }],
          };
        }

        if (query.reportType === 'cash_flow' || query.reportType === 'payment_collection') {
          return {
            reportType: query.reportType,
            title: query.reportType === 'cash_flow' ? 'Cash Flow Statement' : 'Payment Collection Report',
            description: `Cash inflow vs outflow (${fromDate} to ${toDate})`,
            accountingBasis: 'Cash Settlement Basis',
            columns: [
              { key: 'month', header: 'Month' },
              { key: 'inflow', header: 'Customer Collections (INR)' },
              { key: 'outflow', header: 'Supplier & Expense Outflow (INR)' },
            ],
            rows: dash.charts.cashFlowSeries,
            summary: [
              { label: 'Total Collected', value: dash.kpis.totalPaymentsReceived.toFixed(2) },
              { label: 'Total Disbursed', value: dash.kpis.totalPaymentsMade.toFixed(2) },
            ],
          };
        }

        if (query.reportType === 'department_wise_expense') {
          return {
            reportType: query.reportType,
            title: 'Department-wise Expense Report',
            description: `Approved expenses grouped by department (${fromDate} to ${toDate})`,
            accountingBasis: basisNote,
            columns: [
              { key: 'departmentName', header: 'Department' },
              { key: 'total', header: 'Total Expense (INR)' },
            ],
            rows: dash.charts.departmentWiseExpenses,
            summary: [{ label: 'Departments', value: String(dash.charts.departmentWiseExpenses.length) }],
          };
        }

        // Profit & Loss and general monthly financial summary
        return {
          reportType: query.reportType,
          title:
            query.reportType === 'profit_loss'
              ? 'Profit & Loss Statement'
              : `${query.reportType.replace(/_/g, ' ').toUpperCase()}`,
          description: `${fromDate} to ${toDate} — ${dash.accountingBasis.profitBasisNote}`,
          accountingBasis: basisNote,
          columns: [
            { key: 'month', header: 'Month' },
            { key: 'revenue', header: 'Recognized Revenue (INR)' },
            { key: 'expenses', header: 'Operating & Bill Expenses (INR)' },
          ],
          rows: dash.charts.monthlyRevenueVsExpenses,
          summary: [
            { label: 'Total Revenue', value: dash.kpis.totalRevenue.toFixed(2) },
            { label: 'Total Expenses', value: dash.kpis.totalExpenses.toFixed(2) },
            { label: 'Net Profit / Loss', value: dash.kpis.netProfitLoss.toFixed(2) },
          ],
        };
      }
    }
  },
};
