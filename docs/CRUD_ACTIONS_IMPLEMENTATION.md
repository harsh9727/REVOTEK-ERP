# Global CRUD Table Actions & Individual Record Download Architecture

Implemented across **Revotek Elevators ERP** (`apps/admin`, `apps/api`, `packages/shared`) using React + Vite + TypeScript, Tailwind CSS, shadcn/ui, Lucide React icons, Express.js, Drizzle ORM, PostgreSQL, PDFKit, and ExcelJS.

---

## 1. Reusable UI Architecture (`apps/admin/src/components/shared/`)

| Component / Hook | Purpose |
|---|---|
| `DataTableActions.tsx` | Renders standardized **View (`Eye`)**, **Edit (`Pencil`)**, **Delete (`Trash2`)**, **Download (`Download`)** dropdown (`Download PDF` / `Download Excel`), plus an optional overflow menu (`MoreHorizontal`) for domain-specific workflow actions (Approve, Reject, Convert, Renew, Dispatch, Reset Password, etc.). Includes Radix `Tooltip`s, `aria-label`s, keyboard support, loading states, and subtle neutral/primary/destructive/emerald hover states. |
| `ConfirmDeleteDialog.tsx` | Mandatory confirmation popup (`Confirm Delete` title, warning copy, `Cancel`, and loading-safe `Confirm Delete` button) preventing accidental or duplicate destructive calls. |
| `RecordDetailDialog.tsx` | Sectioned, read-only detail dialog showing live database fields in clean 2-column responsive cards without exposing edit controls directly inside View mode. |
| `DownloadFormatDialog.tsx` | Reusable format selector supporting `Download PDF` and `Download Excel` (`.xlsx`). |
| `useCrudHelpers.ts` | `useRecordDownload` (triggers authenticated blob/JSON downloads with toast feedback) and `useConfirmDeleteState` (manages delete dialog target, duplicate-click prevention, API calls, error surfacing, and React Query cache invalidation). |
| `apps/admin/src/components/ui/tooltip.tsx` | shadcn/Radix Tooltip primitives mounted globally via `TooltipProvider` in `AppProviders.tsx`. |
| `apps/admin/src/lib/export/record-download.ts` | Downloads authenticated individual PDF streams via `GET /api/v1/exports/:entityType/:id/pdf` and generates branded, multi-worksheet `.xlsx` workbooks (`Summary` + `Details` + related table tabs) from authenticated `GET /api/v1/exports/:entityType/:id/data` payloads via ExcelJS. |

---

## 2. Backend Individual Record Export & Security (`apps/api/src/modules/exports/`)

- **Routes (`record-export.routes.ts`)** mounted at `/api/v1/exports`:
  - `GET /api/v1/exports/:entityType/:id/data` — returns a permission-checked, masked `RecordExportDocument` payload used by `.xlsx` workbook generation.
  - `GET /api/v1/exports/:entityType/:id/pdf` — renders a branded A4 PDF stream via `record-export-pdf.ts` (`PDFKit`) with Revotek corporate styling (`#123B70`), company logo (fetched server-side when configured, otherwise clean vector monogram), optional employee profile photo buffer (never exposing Cloudinary URLs), multi-page header/table pagination, generation timestamp/actor, confidentiality notice, and `Page X of Y` footer numbering.
- **Security Controls**:
  - Protected by `requireAuth` and per-entity RBAC permission checks inside `record-export.service.ts`.
  - Dedicated export rate limiter (**60 requests per 15 minutes** per user/IP).
  - HR scope enforcement (`resolveHrAccessScope` & `assertReadableEmployee`) ensures employees can only export their own permitted records, Department Managers only authorized team records, and HR/CEO according to granted scope.
  - Aadhaar, PAN, bank account numbers, UAN, and ESIC values are masked by default (`maskDocumentNumber`, `maskBankAccount`, `maskStatutoryId`).
  - Private Cloudinary asset URLs are never included in exported files or responses; authorized images are fetched server-side into memory buffers with MIME and size validation.
  - Audit log payloads scrub sensitive keys (`password`, `passwordHash`, `token`, `tokenHash`, `csrfToken`, `otp`, `secret`) with `[REDACTED]`.
  - All exports write immutable entries to `auditLogs` (`record.export_pdf` / `record.export_xlsx`).

---

## 3. Safe Delete Guards & Backend CRUD Endpoints (`apps/api/src/modules/crud-ops/`, `apps/api/src/shared/guards/crud-guards.ts`)

| Domain Rule | Implementation |
|---|---|
| **Employees** | `DELETE /api/v1/hr/employees/:employeeId` runs `assertEmployeeDeletable`: blocks deletion with `409 Conflict` if attendance, payroll, leave, or asset allocation records exist and instructs HR to deactivate the employee instead. |
| **Attendance & Leave** | Approved/reviewed leave requests cannot be deleted (`assertLeaveRequestDeletable`). Approved attendance records are preserved. |
| **Payroll** | `DELETE /api/v1/payroll/runs/:id` enforces `assertPayrollRunDeletable`, rejecting permanent payroll run deletion (`409 Conflict`) to preserve financial and statutory history. |
| **Performance** | `assertPerformanceReviewDeletable` blocks deletion of submitted or acknowledged reviews. |
| **AMC Contracts** | `assertAmcContractDeletable` restricts deletion to `draft` contracts; active/renewed/expired contracts preserve contract & visit history. |
| **Inventory** | `assertInventoryItemDeletable` blocks deleting items with stock movements or positive stock balance and directs users to deactivate the item instead. Stock movement ledger rows are read-only/immutable. |
| **Purchases** | `assertPurchaseOrderDeletable` blocks deleting approved/received/invoiced POs or POs linked to GRNs/supplier invoices. |
| **Finance** | `assertExpenseEditableOrDeletable` restricts edits/deletes to `pending` expenses; approved/paid expenses and payment ledgers are immutable. |
| **Audit Logs** | Strictly read-only / immutable (no edit or delete actions exposed). |

---

## 4. Audited Module & CRUD Table Coverage

| Module | Pages / Tables | Actions Enabled | Export Entity Type |
|---|---|---|---|
| **HR** | `EmployeesPage` | View, Edit, Delete (guarded), Download (PDF/XLSX), Profile | `employee` |
| **HR** | `DepartmentsPage`, `DesignationsPage` | View, Edit, Delete (dependency-checked), Download | `department`, `designation` |
| **HR** | `EmployeeDocumentsPage` | View, Delete (soft/audit-logged), Download + Verify | `employee_document` |
| **HR** | `RecruitmentPage` (Openings & Candidates) | View, Edit, Delete, Download + Stage/Interview actions | `job_opening`, `candidate` |
| **HR** | `PerformanceManagementPage` (Reviews & Goals) | View, Edit, Delete (draft-only), Download + Submit/Acknowledge | `performance_review`, `goal` |
| **HR** | `TrainingSkillsPage` (Programs & Enrollments) | View, Edit, Delete, Download | `training_program`, `training_enrollment` |
| **HR** | `EmployeeAssetsPage` | View, Delete/Guard, Download + Return Asset | `asset_allocation` |
| **HR** | `EmployeeExitPage` | View, Edit/Clearance, Download + Relieving/Experience Letters | `employee_exit` |
| **Attendance** | `AttendancePage`, `HolidaysPage`, `ShiftsPage` | View, Edit, Delete (holidays/shifts/guarded), Download | `attendance`, `holiday`, `shift` |
| **Attendance** | `LeaveManagementPage` (Requests & Types) | View, Edit, Delete (pending/types), Download + Approve/Reject | `leave_request`, `leave_type` |
| **Payroll** | `SalaryStructuresPage`, `PayslipsPage`, `AdvancesLoansPage`, `MonthlyPayrollPage` | View, Edit (draft/structure/attendance review), Delete (guarded/blocked on runs), Download + Approve/Pay | `salary_structure`, `payslip`, `advance_loan`, `payroll_run` |
| **Tasks** | `TasksPage` | View, Edit/Manage, Delete (archive w/ confirmation), Download | `task` |
| **CRM** | `CrmLeadsPage`, `CrmFollowUpsPage`, `CrmSourcesPage` | View, Edit, Delete, Download + Stage/Convert | `lead` |
| **Customers** | `CustomersPage`, `CustomerContactsPage`, `SitesPage`, `ElevatorsPage`, `ServiceHistoryPage` | View, Edit, Delete (dependency-guarded), Download | `customer`, `site`, `elevator`, `service_history` |
| **Documents & AMC** | `CommercialDocumentsPage`, `AmcContractsPage`, `AmcVisitsPage` | View, Edit, Delete (draft-guarded), Download + Print/Renew/Visit actions | `commercial_document`, `amc_contract`, `amc_visit` |
| **Inventory** | `InventoryItemsPage`, `InventorySetupPage`, `InventoryMovementsPage` | View, Edit, Delete (movement-guarded on items; immutable on movements), Download | `inventory_item`, `stock_movement` |
| **Purchases** | `SuppliersPage`, `PurchaseRequestsPage`, `PurchaseOrdersPage`, `GoodsReceiptsPage`, `SupplierInvoicesReturnsPage` | View, Edit, Delete (approval/GRN-guarded), Download + Workflow actions | `supplier`, `purchase_request`, `purchase_order`, `goods_receipt`, `supplier_invoice` |
| **Finance** | `ExpensesPage`, `PaymentsPage`, `OutstandingReportsPage` | View, Edit (pending expenses), Delete (pending expenses only; ledgers immutable), Download | `expense`, `customer_payment`, `supplier_payment` |
| **Admin** | `UsersManagementPage`, `WorkflowsPage`, `AuditLogsPage` | View, Edit (Users/Workflows), Delete/Archive w/ ConfirmDeleteDialog (Users/Workflows; Audit Logs immutable + Export) | `audit_log` |
