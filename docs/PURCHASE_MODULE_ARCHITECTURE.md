# Revotek Elevators ERP — Purchase Management Architecture Plan

## 1. Ownership & Integration Boundaries (Single Source of Truth)
| Domain | Owner Module | Integration Mechanism |
| :--- | :--- | :--- |
| Suppliers Master | Purchase (`suppliers`) | Extended with bank, tax, credit terms & category columns; bank fields masked by RBAC |
| PR, Approval Queue, RFQ, Quotes, Comparisons, PO, Budgets, Evaluations, Returns | Purchase (`purchases.*`) | Core tables in `purchases.ts` & `purchases-ops.ts` |
| GRN Creation, QA Verification & Stock Posting | Inventory (`inventory`) | Purchase views GRN & PO receipt status; Purchase GRN & Return stock movements flow exclusively through `inventory` transaction helpers (`applyStockMovementInTx` / GRN reconciliation) |
| Supplier Bills, Payments, Outstanding & AP Settlement | Finance (`finance`) | `supplier_invoices` & `supplier_payments` remain authoritative; Purchase adds 3-way match verification status & credit note reference cleanly without duplicating bills/payments |
| Approval Policy Rules | Admin (`approval_workflows`) + Purchase (`purchase.settings`) | Configurable thresholds, roles, department approvers & self-approval policy |
| Email Notifications | Shared Mailer (`sendMailMessage` + `isSmtpConfigured`) | Honest SMTP status check; records `emailSent` / `emailError` on RFQ/PO dispatch |
| Documents & Export | Media / DMS + `record-export.service` | Attachments via `media` IDs; PDF & CSV/Excel export support for PR, PO, RFQ, Comparison, Return, Reports |

---

## 2. Additive Database Schema Plan
### Extensions to Existing Tables
1. `suppliers`: `companyName`, `alternatePhone`, `billingAddress`, `shippingAddress`, `panNumber`, `state`, `city`, `pinCode`, `paymentTerms`, `creditPeriodDays`, `bankName`, `bankAccountNumber`, `bankIfscCode`, `bankBranch`, `supplierCategory`, `suppliedProductsSummary`, `notes`, `rating`.
2. `purchase_requests` (+ enum values `'submitted'`, `'partially_converted'`, `'cancelled'`): `requestType`, `priority`, `requestedByEmployeeId`, `warehouseId`, `projectCode`, `projectName`, `customerId`, `siteId`, `buildingName`, `elevatorId`, `taskId`, `amcContractId`, `complaintId`, `estimatedBudget`, `justification`, `attachmentMediaId`, `approvalRemarks`, `revisionComments`.
3. `purchase_orders` (+ enum values `'sent_to_supplier'`, `'acknowledged'`, `'in_progress'`, `'closed'`): `rfqId`, `quotationId`, `warehouseId`, `departmentId`, `projectCode`, `projectName`, `billingAddress`, `deliveryAddress`, `supplierContact`, `discountAmount`, `cgstAmount`, `sgstAmount`, `igstAmount`, `shippingCharges`, `otherCharges`, `roundOffAmount`, `paymentTerms`, `deliveryTerms`, `warrantyTerms`, `qualityRequirements`, `cancellationTerms`, `sentAt`, `acknowledgedAt`, `cancellationReason`, `currentRevision`, `budgetId`, `budgetOverrideApprovedBy`, `budgetOverrideReason`.
4. `purchase_order_items`: `description`, `hsnCode`, `discountPercent`, `discountAmount`, `taxableAmount`, `gstAmount`, `additionalCharges`.
5. `supplier_invoices`: `grnId`, `discountAmount`, `cgstAmount`, `sgstAmount`, `igstAmount`, `otherCharges`, `verificationStatus`, `discrepancyNotes`, `attachmentMediaId`, `verifiedBy`, `verifiedAt`.
6. `purchase_returns` (+ enum `'draft' | 'pending_approval' | 'approved' | 'dispatched' | 'supplier_received' | 'credit_note_pending' | 'completed' | 'rejected' | 'cancelled' | 'recorded'`): `grnId`, `supplierInvoiceId`, `returnReasonCode`, `returnCondition`, `challanNumber`, `creditNoteReference`, `supportingMediaId`, `approvedBy`, `approvedAt`, `approvalRemarks`.

### New Tables (`apps/api/src/db/schema/purchases-ops.ts`)
- `purchase_request_items` (line-level requested, approved, ordered qty tracking)
- `purchase_approvals` (multi-level approval audit trail across PR, PO, Return, Budget, Comparison)
- `purchase_rfqs`, `purchase_rfq_items`, `purchase_rfq_suppliers`
- `supplier_quotations`, `supplier_quotation_items`
- `quotation_comparisons`, `quotation_comparison_items`
- `purchase_order_revisions`
- `purchase_return_items`
- `purchase_budgets`, `purchase_budget_revisions`
- `supplier_evaluations`
- `purchase_reminder_logs`

---

## 3. API & Frontend Architecture
- **Shared Contracts**: Modular files under `packages/shared/src/purchases/` (`purchases.enums.ts`, `purchases.validators.ts`, `purchases.types.ts`, re-exported by `purchases.schema.ts`).
- **Backend Modules**:
  - `purchases.utils.ts` (PR conversion remaining math, PO GST/CGST/SGST/IGST & round-off totals, 3-way match discrepancy calculator, budget utilization & alert threshold evaluation, supplier score calculation)
  - `purchases.scope.ts` (department/requester/creator access scoping + supplier bank visibility guard)
  - `purchases-seed.helper.ts` (`purchase.settings` key in `system_settings` + advisory lock document numbering generator `nextPurchaseDocNumber`)
  - `purchases.repository.ts` (Suppliers, PRs, Approvals, POs & Revisions, GRN sync views, 3-way invoice verification, Returns)
  - `purchases-ops.repository.ts` (RFQs, Quotations, Quotation Comparisons, Budgets, Supplier Performance & Evaluations)
  - `purchases-analytics.repository.ts` (Dashboard KPIs/charts + 20 Purchase Reports)
  - `purchases.service.ts`, `purchases.controller.ts`, `purchases.routes.ts`
- **Frontend Modules (`apps/admin/src/features/purchases/`)**:
  - Sidebar extended with all requested Purchase Management views while keeping existing Suppliers & Supplier Invoices pages accessible cleanly.
  - Reusable `purchase-helpers.ts`, `PurchaseDashboardPage.tsx`, `PurchaseRequestsPage.tsx` (+ 8-tab Detail dialog), `PurchaseApprovalsPage.tsx`, `PurchaseRfqsPage.tsx`, `SupplierQuotationsPage.tsx`, `QuotationComparisonPage.tsx`, `PurchaseOrdersPage.tsx` (+ 10-tab Detail dialog & Amendments), `GoodsReceiptsPage.tsx` (unified PO–GRN receipt reference view), `SupplierInvoicesReturnsPage.tsx` (3-way match invoices + multi-step workflow returns), `PurchaseBudgetsPage.tsx`, `SupplierPerformancePage.tsx`, `PurchaseReportsPage.tsx` (all 20 reports w/ CSV/Excel/Print/PDF filters), `PurchaseSettingsPage.tsx`.
