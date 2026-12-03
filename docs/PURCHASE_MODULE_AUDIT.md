# Revotek Elevators ERP — Existing Purchase Module Audit Report

## 1. Executive Summary
An existing starter Purchase Management module exists in the ERP monorepo (`packages/shared`, `apps/api`, `apps/admin`), providing basic CRUD for **Suppliers**, **Purchase Requests**, **Purchase Orders**, **Goods Receipts**, **Supplier Invoices**, and single-item **Purchase Returns**. However, it lacks structural PR line items, RFQ & Supplier Quotation workflows, Quotation Comparison & justified selection, configurable multi-level Approvals, Purchase Budgets, Supplier Performance scoring, 3-way PO–GRN–Invoice reconciliation, PO amendment history, live Purchase Dashboard & Reports, Purchase Settings, and SMTP vendor dispatch.

---

## 2. Classification of Existing Capabilities

### 2.1 Fully Implemented Features
- **Basic Supplier Master CRUD**: Auto-numbered (`SUP-XXXX`), list, create, update, safe delete (blocks delete if PO/Invoice/Payment exists), PDF export.
- **Basic Purchase Order Multi-Line Creation & Pagination**: Multi-line tax/subtotal/total math, PO listing with server-side filters (`status`, `supplierId`, `orderFrom`, `orderTo`), PO PDF export, `assertPurchaseOrderDeletable` guard.
- **Supplier Bill Payment Recording (Finance)**: `financeRepository.recordSupplierPayment` validates bill balance and updates `supplier_invoices.paid_amount` + status (`pending -> partially_paid -> paid`) atomically.
- **Payables Outstanding View (Finance)**: `GET /finance/outstanding` surfaces unpaid `supplier_invoices` alongside customer receivables.
- **Inventory Enterprise GRN Engine**: `inventoryOpsRepository.createGrn` & `verifyGrn` cleanly manage QA inspection (`accepted`, `rejected`, `damaged`) and post accepted stock into `stock_balances` & `stock_movements`.

### 2.2 Partially Implemented Features
- **Purchase Requests (`purchase_requests`)**: Only stores department, dates, free-text `notes`, and status (`draft | pending_approval | approved | rejected | converted`) — lacks item lines (`purchase_request_items`), priority, PR type, site/customer/elevator/task/AMC linkage, send-back revision, partial conversion, and creation audit log.
- **Goods Receipts Link (`POST /purchases/receipts` vs `POST /inventory/grn`)**: Two divergent code paths write to `goods_receipts`. Purchase `createGoodsReceipt` omits `supplierId`, leaves `acceptedQuantity`/`pendingQuantity` at `'0'`, and skips QA inspection.
- **Supplier Invoices (`supplier_invoices`)**: Captures header totals against optional PO, but has no GRN link, 3-way matching discrepancy status, line breakdown, or edit/void controls.
- **Purchase Returns (`purchase_returns`)**: Single-item header only (`itemId`, `quantity`, `unitCost`), skips approval flow, skips GRN/Invoice reference, and has no credit note reference or PDF export.
- **Role-Based Access Control**: `purchases.read`, `purchases.approve`, `suppliers.read` exist, but `purchase_manager`, `purchase_executive` roles and granular `purchase.*` permissions are missing; `department_manager` lacks PR permissions; `purchases.approve` is overloaded for routine creates/edits.

### 2.3 Missing Features
- **Purchase Dashboard** (`/purchases/dashboard`) & **20 Purchase Reports** (`/purchases/reports`).
- **Centralized Multi-Level Purchase Approvals** (`/purchases/approvals`) connected to `approval_workflows` rules and department/amount/emergency policies.
- **RFQ Management** (`/purchases/rfqs`) with multi-supplier dispatch & honest SMTP mail reporting.
- **Supplier Quotations** (`/purchases/quotations`) & **Quotation Comparison** (`/purchases/comparisons`) with non-lowest selection justification & lock.
- **Purchase Budgets** (`/purchases/budgets`) with department/project tracking, committed vs actual accounting, revisions, and 75%/90%/100% alerts.
- **Supplier Performance & Evaluations** (`/purchases/performance`) using real delivery/rejection/return metrics + weighted scorecard.
- **PO Amendment / Revision Workflow**, cancel with reason, email PO to supplier, and multi-tab PR & PO detail views.
- **Purchase Settings** (`/purchases/settings`).

---

## 3. Data Consistency & Security Risks Found
1. **Race-prone `count(*) + 1` document numbering** in `createSupplier`, `createPurchaseRequest`, `createSupplierInvoice`, `createPurchaseReturn`, and `recordSupplierPayment` without PostgreSQL advisory locks (`pg_advisory_xact_lock`).
2. **PR-to-PO conversion race & duplicate conversion**: Missing row-level lock (`FOR UPDATE`) and missing line-level ordered vs remaining quantity tracking on PRs.
3. **Silent supplier bank data exposure**: Extended supplier master must guard sensitive bank fields for authorized finance/purchase/admin roles only.
4. **In-memory PO pagination**: `purchasesRepository.listPurchaseOrders` slices all matching rows in Node memory instead of `LIMIT/OFFSET` + `count(*)`.
5. **Missing PR creation audit log**: `purchasesService.createPurchaseRequest` does not call `recordAuditEvent`.
6. **Divergent GRN paths**: Needs unified reconciliation without duplicating GRN/stock ownership away from Inventory.
7. **Missing email confirmation guard**: Existing SMTP helper throws/errors if unconfigured; RFQ/PO email actions must surface actual SMTP status honestly rather than faking delivery.
