# Revotek Elevators ERP — Finance Management Module Architecture & Implementation Plan

**Architecture Date:** 2026-12-04  
**Base Accounting Standard:** Configurable Indian Accrual Accounting (Primary P&L / Balance Sheet / GST Liability basis) with real-time Cash Flow & Cash Collected metrics reported separately to prevent conflation of billed revenue, recognized revenue, and cash collected.  
**Monetary Precision Policy:** All monetary columns use PostgreSQL `NUMERIC(14, 2)` (rates/quantities `NUMERIC(12, 2)` / `NUMERIC(5, 2)`), computed server-side in integer minor units (`paise`, i.e., `Math.round(value * 100)`) with explicit half-up rounding (`round2`) and optional invoice `round_off_amount`.

---

## 1. Domain Boundaries & Single-Source-of-Truth Rules

| Entity / Function | Authoritative Table(s) | Ownership Rule |
| --- | --- | --- |
| Customer Master & Tax Identity | `customers` | Owned by Customer Management; Finance reads `gstin`, `pan`, `state`, `billingAddress`. |
| Sales Invoices & Revisions | `commercial_documents` (`document_type = 'invoice'`) + `commercial_document_items` + `finance_credit_debit_notes` | Finance extends `commercial_documents` additively (invoice sub-type, FY, GST breakup CGST/SGST/IGST, place of supply, HSN/SAC, discount, cancellation reason, revision link) — zero duplicate invoice tables. |
| Income (Non-Invoice) | `finance_incomes` | Holds direct/miscellaneous non-invoice income or approved manual income entries (`invoice_document_id` null when recognized independently; excludes linked invoice receipts from duplicate revenue summation). |
| Expenses & Claims | `expense_categories` + `expenses` | Extended additively with workflow statuses (`draft`, `submitted`, `pending_approval`, `approved`, `rejected`, `partially_paid`, `fully_paid`, `cancelled`), `expense_type`, `employee_id`, `department_id`, `supplier_id`, `supplier_invoice_id`, `payroll_run_id`, `customer_id`, `site_id`, `project_code`, `taxable_amount`, `gst_amount`, `discount_amount`, `total_amount`, `payment_mode`, `account_id`, `bill_number`, `duplicate_flag`, `attachment_media_id`, `recurring_template_id`. |
| Customer Payments & Allocations | `customer_payments` + `finance_payment_allocations` | Extended additively with verification/reversal statuses (`pending_verification`, `confirmed`, `partially_allocated`, `fully_allocated`, `reversed`), `bank_account_id`, `bank_charges`, `allocated_amount`, `unallocated_amount`, `proof_media_id`; allocation table supports 1-to-many & unallocated advances. |
| Supplier Bills & Payments | `suppliers` + `supplier_invoices` + `supplier_payments` + `finance_supplier_payment_allocations` | Purchase creates POs/quotes; Inventory owns GRN (`goods_receipts`); Finance owns AP bills, payment verification, multi-bill allocations, vendor ledger & debit/credit adjustments. |
| Cash & Bank + Reconciliation | `finance_accounts` + `finance_bank_reconciliations` + `finance_bank_reconciliation_lines` | Tracks Cash-in-Hand and Company Bank Accounts (bank account details masked unless user has privileged bank/admin permission), internal contra transfers (never income/expense), and CSV/Excel statement matching. |
| Double-Entry General Ledger | `finance_account_groups` + `finance_accounts` + `finance_journal_entries` + `finance_journal_lines` | Balanced `SUM(debit) = SUM(credit)` postings (`Receipt`, `Payment`, `Contra`, `Journal`, `Sales`, `Purchase`), idempotency key per source event, immutable posted entries + reversal workflow. |
| GST, Budgets, Recurring & Approvals | `finance_tax_rates`, `finance_credit_debit_notes`, `finance_budgets`, `finance_budget_revisions`, `finance_recurring_templates`, `finance_recurring_logs`, `finance_approval_requests`, `finance_follow_ups`, `finance_settings` | Dedicated tables strictly for Finance entities missing from ERP. |

---

## 2. Backend Module Layout (`apps/api/src/modules/finance/`)

Keep existing route mounts (`/api/v1/finance` & CRUD router) backward compatible and organize cleanly into focused modules:
- `finance.utils.ts`: Integer-paise math, GST intra/inter-state splitter, GSTIN regex validator, FY helper (`FY2026-27`), bank masking utility, advisory lock sequence generator (`INV-`, `RCPT-`, `EXP-`, `SPAY-`, `INC-`, `JV-`, `CN-`, `DN-`, `FINBUD-`).
- `finance.scope.ts`: Role/permission checks, bank-detail visibility guard, department/self-scope filters, self-approval blocker.
- `finance-seed.helper.ts`: Idempotent seeding of default `finance_settings`, Chart of Accounts groups & starter ledger accounts (`Cash in Hand`, `Primary Bank Account`, `Accounts Receivable`, `Accounts Payable`, `Output CGST/SGST/IGST`, `Input CGST/SGST/IGST`, `AMC Revenue`, `Installation Revenue`, `Salary Expense`, `Purchase Expense`), GST tax slabs (0%, 5%, 12%, 18%, 28%), and starter income/expense categories.
- `finance.repository.ts`: Preserved legacy methods + enhanced Expenses, Income, Customer/Supplier Payments, Multi-Allocations, AR/AP & Follow-ups.
- `finance-invoices.repository.ts`: GST Sales Invoices (over `commercial_documents` where `documentType = 'invoice'`), amendments, cancellations, Credit Notes & Debit Notes, and PDF generation via `pdfkit`.
- `finance-accounting.repository.ts`: Chart of Accounts, Cash & Bank Accounts, Internal Transfers, Bank Reconciliation, Balanced Double-Entry Journal Vouchers, auto-posting hooks, Trial Balance, Customer/Supplier/General Ledgers.
- `finance-planning.repository.ts`: Multi-stage Approval Workflows, Finance Budgets & Revisions (75%/90%/100% alerts + overrides), Recurring Transactions scheduler/generator, Payroll HR-Finance summary & posting, Notification alerts.
- `finance-analytics.repository.ts`: Live Dashboard (14 KPIs, 10 Charts, FY/Period filters), GST/GSTR-1/GSTR-3B summaries, AMC & Project Profitability, and 25 exportable Financial Reports.
- `finance.service.ts` & `finance.controller.ts` & `finance.routes.ts`: Clean validation, RBAC enforcement, audit logging (`recordAuditEvent`), paginated responses.

---

## 3. Frontend Module Layout (`apps/admin/src/features/finance/`)

17 Sidebar items under **Finance Management** (mapping cleanly in `navigation.ts` and `App.tsx`):
1. `/finance/dashboard` -> `FinanceDashboardPage.tsx`
2. `/finance/income` -> `FinanceIncomePage.tsx`
3. `/finance/expenses` -> `ExpensesPage.tsx` (upgraded with claims, GST, attachments, approval, filter drawer)
   *(keeps `/finance/expense-categories` route active for backward compatibility & category settings tab)*
4. `/finance/sales-invoices` -> `SalesInvoicesPage.tsx`
5. `/finance/customer-payments` -> `PaymentsPage.tsx` (upgraded with multi-invoice allocation, advances, verification, reversal, PDF receipt)
6. `/finance/supplier-payments` -> `PaymentsPage.tsx` (upgraded with multi-bill allocation, advances, proof, ledger)
7. `/finance/receivables` -> `AccountsReceivablePage.tsx` *(also preserves `/finance/outstanding`)*
8. `/finance/payables` -> `AccountsPayablePage.tsx`
9. `/finance/cash-bank` -> `CashBankPage.tsx`
10. `/finance/accounting` -> `AccountingLedgersPage.tsx`
11. `/finance/gst` -> `GstTaxPage.tsx`
12. `/finance/credit-notes` -> `CreditDebitNotesPage.tsx` (`mode="credit"`)
13. `/finance/debit-notes` -> `CreditDebitNotesPage.tsx` (`mode="debit"`)
14. `/finance/budgets` -> `FinanceBudgetsPage.tsx`
15. `/finance/recurring` -> `RecurringTransactionsPage.tsx`
16. `/finance/reports` -> `FinanceReportsPage.tsx`
17. `/finance/settings` -> `FinanceSettingsPage.tsx`

---

## 4. Phased Delivery Plan

- **Phase 1 (Current):** Project Audit (`docs/FINANCE_MODULE_AUDIT.md`), Architecture Plan (`docs/FINANCE_MODULE_ARCHITECTURE.md`), Comprehensive Shared Contracts (`packages/shared/src/finance/*`), Complete Additive DB Schema & Migration (`0028_*`), RBAC Catalog Updates (`finance.*`), Backend Settings & Finance Dashboard Foundation, Seed Helper, Sidebar Navigation (17 items), Placeholder-free Phase 1 Routes (`FinanceDashboardPage`, `FinanceSettingsPage`, `ModuleRoutePage`/routes), Verification (typecheck, lint, unit tests, build).
- **Phase 2:** Income Management, Expanded Expense Management (Claims/Advances/Duplicate Detection), Categories, Approval Workflow Foundation.
- **Phase 3:** GST-Compatible Sales Invoices (over `commercial_documents`), Concurrency-safe FY Numbering, Invoice Preview/PDF/Email/WhatsApp payload, Revision & Cancellation.
- **Phase 4:** Customer Payments, Multi-Invoice Allocations, Unallocated Advances, Payment Reversal, Accounts Receivable Ageing & Follow-ups.
- **Phase 5:** Supplier Payments Multi-Bill Allocation, Accounts Payable Ageing, Due Calendar & Statements.
- **Phase 6:** Cash & Bank Accounts, Internal Transfers, Daily/Monthly Cash & Bank Books, CSV/Excel Statement Bank Reconciliation.
- **Phase 7:** Chart of Accounts, Double-Entry Journal Vouchers, Idempotent Auto-Posting, Reversals, General Ledger, Customer/Supplier Ledgers & Trial Balance.
- **Phase 8:** GST & Tax Management (HSN/SAC, GSTIN validation, GSTR-1 & GSTR-3B datasets) + Credit Notes & Debit Notes.
- **Phase 9:** Finance Budgets (75%/90%/100% alerts & overrides), Recurring Transactions Engine, Payroll HR-Finance Integration, Cross-Module Approvals.
- **Phase 10:** AMC & Project Profitability Analytics, All 25 Exportable Financial Reports (PDF/Excel/CSV), Full Dashboard Charts.
- **Phase 11:** Complete End-to-End Integration, Security & IDOR Audit, Media Confidentiality Fixes, Comprehensive Vitest API + UI Suites, Final Reports.
