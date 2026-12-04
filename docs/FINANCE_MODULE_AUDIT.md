# Revotek Elevators ERP — Finance Management Module Existing Project Audit

**Audit Date:** 2026-12-04  
**Scope:** Full-stack audit of `packages/shared`, `apps/api` (schema, migrations, routes, repositories, RBAC, notifications, exports, media, audit), and `apps/admin` (UI pages, shared components, navigation, routing, tests).

---

## 1. Existing Finance Implementation

### 1.1 Shared Contracts (`packages/shared/src/finance/finance.schema.ts`)
- Exported via `packages/shared/src/index.ts`.
- Currently defines only:
  - Constants: `PAYMENT_MODES` (`['bank_transfer', 'upi', 'cheque', 'cash', 'card']`), `EXPENSE_STATUSES` (`['pending', 'approved', 'rejected']`).
  - Zod schemas: `createExpenseCategorySchema`, `updateExpenseCategorySchema`, `createExpenseSchema`, `updateExpenseSchema`, `recordCustomerPaymentSchema`, `recordSupplierPaymentSchema`.
  - Basic list interfaces: `ExpenseCategoryItem`, `ExpenseItem`, `CustomerPaymentItem`, `SupplierPaymentItem`, `OutstandingItem`.

### 1.2 Database Schema (`apps/api/src/db/schema/finance.ts` & related)
- **Existing tables in `finance.ts`:**
  1. `expense_categories` (`id`, `code`, `name`, `description`, `is_active`, actor/audit timestamps)
  2. `expenses` (`id`, `expense_number`, `category_id`, `expense_date`, `vendor_name`, `amount`, `description`, `status`, `approved_by`, `approved_at`, `amc_contract_id`, `amc_visit_id`, `task_id`, actor/audit/soft-delete timestamps)
  3. `customer_payments` (`id`, `receipt_number`, `customer_id`, `invoice_document_id -> commercial_documents.id`, `payment_date`, `amount`, `payment_mode`, `reference_no`, `notes`, actor/audit timestamps)
  4. `supplier_payments` (`id`, `voucher_number`, `supplier_id`, `supplier_invoice_id -> supplier_invoices.id`, `payment_date`, `amount`, `payment_mode`, `reference_no`, `notes`, actor/audit timestamps)
- **Existing financial entities owned by sibling modules (must be reused, NOT duplicated):**
  - `commercial_documents` & `commercial_document_items` (`documents.ts`): holds all customer invoices (`document_type = 'invoice'`), estimates, contracts, receipts, work orders, service reports. Connected directly to `amc_billing_schedules`, `customer_payments`, `customers`, `dms_documents`, and PDF export.
  - `supplier_invoices` (`purchases.ts`): holds supplier bills, `verificationStatus` (`sent_to_finance` etc.), `purchaseOrderId`, `grnId`, `paidAmount`, `status`.
  - `purchase_orders`, `purchase_order_items`, `purchase_budgets`, `purchase_returns`, `suppliers` (`purchases.ts`, `purchases-ops.ts`).
  - `amc_contracts`, `amc_billing_schedules`, `amc_packages` (`amc.ts`, `amc-ops.ts`).
  - `payroll_runs`, `payroll_items`, `salary_structures`, `salary_advances`, `employee_loans`, `employee_exits` (`payroll.ts`, `hr-lifecycle.ts`).
  - `customers` (`customers.ts`): stores `gstin`, `pan`, `taxCategory`, `billingAddress`.
  - `items`, `stock_balances`, `stock_movements`, `inventory_material_issue_items` (`inventory.ts`, `inventory-ops.ts`).
  - `media_assets` (`media.ts`, already defines `'finance_document'` confidential category), `audit_logs` (`audit.ts`), `notifications` (`notifications.ts`, already defines `'finance'` category), `system_settings` (`system-settings.ts`).

### 1.3 Existing APIs & Integration Touchpoints
- `/api/v1/finance` (`apps/api/src/modules/finance/finance.routes.ts` & `crud-ops.routes.ts`):
  - `GET/POST/PATCH/DELETE /expense-categories`, `GET/POST/PATCH/DELETE /expenses`, `PATCH /expenses/:id/decision`
  - `GET/POST /customer-payments` (updates `commercialDocuments` and `amcBillingSchedules`)
  - `GET/POST /supplier-payments` (row locks `supplierInvoices` with `FOR UPDATE` + advisory lock `73021` for `SPAY-XXXX`)
  - `GET /outstanding` (unions open `commercialDocuments` invoices and open `supplierInvoices`)
- Existing cross-module integrations:
  - `amc-ops.repository.ts`: generates `commercialDocuments` invoices from milestones and sums `expenses.amcContractId` + `stockMovements` for contract profitability.
  - `payroll.repository.ts`: automatically creates an approved `expenses` record (`EXP-XXXX`, category `PAYROLL`) when a payroll run moves to `'paid'`.
  - `customers.repository.ts`: computes Customer 360° financial summary from `commercialDocuments` and `customerPayments`.
  - `dashboard.repository.ts` & `reports.repository.ts`: query `expenses`, `commercialDocuments`, `customerPayments`, and `financeRepository.listOutstanding()`.
  - `record-export.service.ts`: already supports `'commercial_document'`, `'supplier_invoice'`, `'expense'`, `'customer_payment'`, `'supplier_payment'` PDF/Excel-data export.
  - `notifications.repository.ts`: already emits `'Overdue Invoice'` finance alerts linking to `/finance/outstanding`.

### 1.4 Existing Frontend (`apps/admin`)
- Pages: `ExpensesPage.tsx` (expenses & categories), `PaymentsPage.tsx` (customer & supplier payments), `OutstandingReportsPage.tsx` (simple combined list for both outstanding & reports).
- Sidebar (`navigation.ts`): 6 items under `Finance Management` (`/finance/expenses`, `/finance/expense-categories`, `/finance/customer-payments`, `/finance/supplier-payments`, `/finance/outstanding`, `/finance/reports`).
- Shared reusable UI: `DataTable` (server-side pagination/sorting, search debounce, right-side `DataTableFilterDrawer`, `ActiveFilterChips`, Excel/CSV export), `DataTableActions`, `FormFields` (with `FileUploadField` Cloudinary integration), `RecordDetailDialog`, `DownloadFormatDialog`, `ConfirmDeleteDialog`, `StateViews`, `recharts` (`DashboardCharts`).

---

## 2. Missing Functionality (Gap Analysis)

1. **Finance Dashboard & Settings**: No live Finance Dashboard (14 KPIs, 10 analytical charts, financial year & date filters) and no centralized Finance Settings (`companyGst`, prefixes, FY, tax rules, approval limits, rounding policy).
2. **Sidebar Structure**: Needs expansion from 6 items to the 17 requested modules (`Dashboard`, `Income Management`, `Expense Management`, `Sales Invoices`, `Customer Payments`, `Supplier Payments`, `Accounts Receivable`, `Accounts Payable`, `Cash & Bank Management`, `Accounting & Ledgers`, `GST & Tax Management`, `Credit Notes`, `Debit Notes`, `Budget Management`, `Recurring Transactions`, `Financial Reports`, `Finance Settings`).
3. **Income Management**: Non-invoice / direct income ledger, drafts, approval workflow, customer/site/elevator/AMC/service references, duplicate-income prevention vs invoices.
4. **Expanded Expense Management**: GST/tax/discount breakdown, Draft -> Submitted -> Pending Approval -> Approved/Rejected -> Partially Paid -> Fully Paid -> Cancelled statuses, employee/travel/petrol claims, reimbursements, employee advance links, duplicate bill detection, receipt attachments, and supplier-bill/payroll double-count protection.
5. **GST-Compatible Sales Invoices**: Additive GST split (`CGST`, `SGST`, `IGST`, `roundOff`, HSN/SAC, `invoiceType`, `financialYear`, controlled revision/amendment, cancellation with reason, PDF/Print/SMTP email, WhatsApp-ready share payload via clean integration check).
6. **Multi-Allocation Payments & Advances**: Customer & Supplier payment verification/reversal, multi-invoice/multi-bill allocations, unallocated advance tracking, bank account linkage, concurrency-safe `RCPT-` / `EXP-` / `INV-` / `JV-` numbering via PostgreSQL advisory locks.
7. **Accounts Receivable & Accounts Payable Workbenches**: Due-date ageing (`Current`, `1-30`, `31-60`, `61-90`, `90+` days), follow-up history/collection remarks, overdue notifications, payment priority, due calendar, customer/supplier statements.
8. **Cash & Bank Management + Reconciliation**: Multiple cash/bank ledger accounts, masked bank account numbers, opening/posted balance calculation, internal contra transfers (excluded from P&L), daily/monthly cash & bank books, CSV/Excel statement import & manual matching without mutating posted entries.
9. **Double-Entry Accounting & General Ledger**: Chart of Accounts (Assets, Liabilities, Equity, Income, Direct/Indirect Expenses), balanced Journal Entries (`Receipt`, `Payment`, `Contra`, `Journal`, `Sales`, `Purchase`), idempotent auto-posting, immutable posted entries with reversal workflows, Trial Balance, General/Customer/Supplier Ledgers.
10. **GST & Tax Management + Credit/Debit Notes**: GST rate & HSN/SAC config, GSTIN validation, Input vs Output GST, GSTR-1 & GSTR-3B preparation datasets, Customer/Supplier Credit & Debit Notes adjusting balances and posting tax-accurate reversals.
11. **Budgets, Recurring Transactions, Approval Workflows & 25 Financial Reports**: Annual/monthly/department/project/AMC budgets (75%/90%/100% alerts & override audit), duplicate-safe recurring schedules, configurable multi-stage approval engine, AMC & Project Profitability (no double-counting of material/payroll costs), and 25 exportable financial reports.
12. **Media Confidentiality & RBAC Gap**: Extend `media.service.ts` access checks to cover `'finance'`/`'expense'`/`'supplier_invoice'` confidential uploads, add `finance.*` RBAC permissions, and protect sensitive bank numbers from non-privileged callers.

---

## 3. Potential Conflicts & Risks to Mitigate

- **Double Counting Risk**:
  - `payroll.repository.ts` already writes approved `expenses` rows (`EXP-XXXX`) when paying payroll; Finance P&L / Payroll integration must recognize that linkage instead of counting `payroll_runs` + `expenses` twice.
  - `commercial_documents` already represents customer invoices; non-invoice `finance_incomes` must exclude invoice-backed receipts from P&L revenue totals.
  - Supplier bills (`supplier_invoices`) are already tracked in AP; P&L must count either validated supplier bills (`supplier_invoices`) OR direct manual `expenses` (`supplier_invoice_id IS NULL`), never both for the same purchase.
- **Migration Risk**: Existing production/dev tables contain `expenses`, `customer_payments`, `supplier_payments`, `commercial_documents`, `supplier_invoices`. All schema changes MUST use additive Drizzle migrations (`ALTER TABLE ... ADD COLUMN IF NOT EXISTS`, `CREATE TABLE IF NOT EXISTS`, `ALTER TYPE ... ADD VALUE IF NOT EXISTS`, zero `DROP` statements).
- **Concurrent Numbering**: Replace existing `count(*)` sequencing in `EXP-` / `RCPT-` / `INV-` generation with `pg_advisory_xact_lock(...)` + `MAX(seq)` inside database transactions, matching `SPAY-`.
- **RBAC Backward Compatibility**: Existing tests (`finance.test.ts`, `security-readiness.test.ts`, `notifications-reports.test.ts`, `App.test.tsx`) assert specific behaviors using `finance.read`, `expenses.read`, `expenses.approve`, `payments.read`, `finance.export`, `invoices.approve`. Preserve all existing route paths and backward-compatible permission checks while layering granular `finance.*` permissions.
