# Revotek Elevators ERP — Report Management Module Audit

Date: 2026-12-06  
Scope: Complete read-only audit of `packages/shared`, `apps/api`, `apps/admin`, PostgreSQL schema (`apps/api/src/db/schema/`), RBAC catalog, export/chart/UI utilities, scheduler, mailer, storage, and audit infrastructure.

---

## 1. Executive Summary

Revotek ERP already has strong building blocks across its 14+ operational modules—including a centralized `reports` endpoint (`GET /api/v1/reports/:domain`, `GET /api/v1/reports/:domain/pdf`), a 45-entity single-record export service (`/api/v1/exports/records/:entityType/:id/*`), a rich `DataTable` + `DataTableFilterDrawer` + `ActiveFilterChips` + `ExcelJS`/`CSV`/`Print` frontend component system, `PDFKit` generators, `Cloudinary` private media storage, `Nodemailer` SMTP transport, persistent scheduling patterns (`notification_schedules` / `notification_job_runs`), and `audit_logs`.

However, reporting is currently **fragmented** between `/api/v1/reports/:domain` and 10 separate module-level `/reports` endpoints, lacks persistence/scheduling/sharing/favorites/custom query building, hardcodes row limits (`200–300` rows), uses client-side only filtering in `OperationalReportPage.tsx`, misses RBAC scope filtering on centralized reports, and has a permission mismatch bug (`reports.export` referenced in `reports.routes.ts` does not exist in `rbac-catalog.ts`).

---

## 2. Existing Functionality Available for Reuse

### 2.1 Backend Reporting & Export Infrastructure
- **Centralized Reports Router (`apps/api/src/modules/reports/`)**:
  - `reports.routes.ts`: `GET /api/v1/reports/:domain` and `GET /api/v1/reports/:domain/pdf` with `?subType=...` support and audit logging (`reports.view`, `reports.export_pdf`).
  - `reports.repository.ts`: Query implementations for `hr` (with 8 subtypes), `attendance`, `payroll`, `tasks`, `crm` (with 4 subtypes), `customers`, `documents`, `sales`, `amc`, `inventory`, `purchases`, `finance`.
  - `report-pdf.ts`: `renderReportPdf(dataset)` using `pdfkit` for landscape/portrait tabular PDF rendering.
- **Individual Record Export Engine (`apps/api/src/modules/exports/`)**:
  - `record-export.routes.ts`, `record-export.service.ts`, `record-export-pdf.ts`, `packages/shared/src/exports/record-export.schema.ts`.
  - Supports 45 entity types (`RECORD_EXPORT_ENTITIES`) with rate limiting (`60 req / 15m`), RBAC authorization, `getCompanyBranding()` (reading `system_settings['company_profile']` + latest `company_logo` from `media_assets`), logo embedding, multi-page repeating table headers, `Page X of Y` footers, and security notices.
- **Module-Specific Reporting Endpoints (Must Be Preserved for Backward Compatibility)**:
  - `amc.routes.ts`: `GET /amc/reports`, `GET /amc/reports/export`
  - `crm.routes.ts`: `GET /crm/reports`
  - `customers.routes.ts`: `GET /customers/reports`
  - `dms.routes.ts`: `GET /dms/reports`, `GET /dms/reports/pdf`
  - `finance.routes.ts`: `GET /finance/reports`
  - `inventory.routes.ts`: `GET /inventory/reports`, `GET /inventory/reports/export`
  - `notifications.routes.ts`: `GET /notifications/reports`, `GET /notifications/reports/pdf`
  - `payroll.routes.ts`: `GET /payroll/reports/statutory`
  - `purchases.routes.ts`: `GET /purchases/reports`, `GET /purchases/reports/export`
  - `tasks.routes.ts`: `GET /tasks/reports/summary`

### 2.2 Frontend UI, Table, Filters, Charts & Client Export Utilities
- **Table & Filter Ecosystem (`apps/admin/src/components/shared/`)**:
  - `DataTable.tsx`: Navy header (`bg-primary text-primary-foreground` in `components/ui/table.tsx`), search input with debounce, status & date-range support, server-side pagination/sorting props (`totalItems`, `queryState`, `onQueryChange`), column visibility toggle, row selection + bulk actions, `onExportAll`, loading/empty/error states.
  - `DataTableFilterDrawer.tsx`, `ActiveFilterChips.tsx`, `filter-types.ts`, `useDataTableFilters.ts`: Full right-side slide-over `FilterDrawer` with preset date helpers, validation, URL param sync, and removable filter chips.
  - `DataTableToolbar.tsx`: Integrated toolbar with search, filter trigger + active badge count, column chooser, Print (`window.print`), Excel, CSV, and bulk action menus.
  - `DownloadFormatDialog.tsx` & `RecordDetailDialog.tsx`: Reusable modals for single-record detail inspection and format selection (`PDF` / `Excel`).
- **Export Helpers (`apps/admin/src/lib/export/`)**:
  - `table-export.ts`: `exportRowsToCsv` (RFC-safe quoting) and `exportRowsToExcel` (`ExcelJS` with navy header fill `#123B70`, bold white font, auto column widths).
  - `record-download.ts`: Multi-sheet `ExcelJS` workbook generation + `PDF` blob downloads from `/exports/records/:entityType/:id/*`.
- **Charts & Dashboards**:
  - `Recharts` integrated via `DashboardChartCard` (`apps/admin/src/features/dashboard/DashboardCharts.tsx`) supporting role restriction cards, empty PostgreSQL state, `AreaChart`, `BarChart`, and `PieChart`.
  - Existing domain dashboards: `DashboardOverviewPage.tsx`, `BusinessAnalyticsPage.tsx`, `AmcDashboardPage.tsx`, `FinanceDashboardPage.tsx`, `InventoryDashboardPage.tsx`, `NotificationDashboardPage.tsx`, `PurchaseDashboardPage.tsx`, `HrDashboardPage.tsx`.
- **Existing Reports Page & Sidebar (`apps/admin/src/features/reports/OperationalReportPage.tsx`, `apps/admin/src/config/navigation.ts`)**:
  - Currently mounts 10 routes under Sidebar `Reports`: `/reports/hr`, `/reports/attendance`, `/reports/payroll`, `/reports/tasks`, `/reports/crm`, `/reports/sales`, `/reports/amc`, `/reports/inventory`, `/reports/purchases`, `/reports/finance`.

### 2.3 Platform Infrastructure
- **Scheduler (`apps/api/src/server.ts`, `notification-scheduler.service.ts`)**: Runs a 60s `setInterval` tick with graceful shutdown, overlap lock, `notification_schedules`, and `notification_job_runs` history pattern.
- **Email (`apps/api/src/shared/mail/mailer.ts`)**: `Nodemailer` SMTP transport with `attachments?: MailAttachmentInput[]` support, startup validation, and failure reporting.
- **Media Storage (`apps/api/src/modules/media/media.service.ts`)**: `Cloudinary` v2 with `authenticated` delivery mode and 300s private signed download URLs (`media_assets` table).
- **Audit Logging (`apps/api/src/modules/audit/audit.service.ts`)**: `recordAuditEvent()` writing to `audit_logs` with automatic sensitive-key sanitization.
- **Company Settings (`apps/api/src/modules/admin/admin.repository.ts`, `system_settings`)**: Stores `company_profile` (name, legalName, gstin, pan, email, phone, address, currencyCode, financialYearStartMonth) and `system_config`.

---

## 3. Existing Database Entities & Module-Wise Data Sources

All 29 schema files in `apps/api/src/db/schema/` were audited:

| Report Module | Authoritative PostgreSQL Tables (`apps/api/src/db/schema/`) | Key Notes / Data Availability |
|---|---|---|
| **HR Management** | `employees`, `departments`, `designations`, `employee_documents`, `employee_exits`, `employee_onboardings`, `onboarding_checklist_items`, `performance_reviews`, `performance_goals`, `skills`, `employee_skills`, `training_programs`, `training_enrollments`, `employee_asset_allocations` | Full coverage; PII fields (`documentNumber`, bank/statutory fields) require masking & `hr.scope.ts`. |
| **Attendance** | `attendance_records`, `shifts`, `shift_change_requests`, `attendance_correction_requests`, `holidays` | Daily/monthly, late (`lateMinutes`), early leaving (`earlyExitMinutes`), overtime (`overtimeMinutes`, `overtimeApproved`), absenteeism, summary all derivable. |
| **Leave Management** | `leave_types`, `leave_balances`, `leave_balance_transactions`, `leave_requests`, `employees`, `departments` | Balances, history, pending approvals, dept-wise & monthly summaries supported. |
| **Payroll** | `payroll_runs`, `payroll_items`, `salary_structures`, `salary_advances`, `employee_loans`, `payroll_attendance_reviews`, `departments` | Sensitive compensation & bank fields (`bankAccountNumber`, `uanNumber`, `esicNumber`). Non-payroll employees must only see approved/paid self payslips. |
| **Tasks** | `tasks`, `task_assignments`, `task_status_history`, `task_progress_updates`, `task_checklists`, `field_teams`, `departments`, `employees` | Total, pending, completed, overdue (`dueDate < today`), employee-wise, dept performance, completion rate all derivable. |
| **CRM** | `leads`, `lead_sources`, `lead_follow_ups`, `crm_enquiries`, `crm_opportunities`, `crm_opportunity_history`, `crm_lost_reasons`, `crm_site_visits`, `crm_communications` | Master, conversion, pipeline, follow-ups, lost leads, salesperson performance, monthly trends supported. |
| **Customers** | `customers`, `customer_contacts`, `customer_addresses`, `customer_status_history`, `customer_documents`, `commercial_documents`, `customer_payments`, `finance_incomes` | Customer business & outstanding balance cross-reference invoices (`commercial_documents` / `finance_incomes`) and `customer_payments`. |
| **Sites, Buildings & Elevators** | `sites`, `elevators`, `elevator_service_history`, `customers`, `tasks`, `amc_contracts` | **Schema Gap Note**: Separate `buildings` table does not exist in `customers.ts` (`sites` holds `siteName`, `siteCode`, `address`, `city`, `state`; `elevators` links directly to `customerId` and `siteId` with `buildingWing`/`floorCount` columns). Building Master report must clearly surface `sites` + elevator wing/building attributes or show explicit unavailable-subtable note rather than fabricating a separate `buildings` entity. |
| **AMC Management** | `amc_contracts`, `amc_contract_elevators`, `amc_visits`, `amc_packages`, `amc_contract_amendments`, `amc_renewal_followups`, `amc_billing_schedules` | Active/expired/upcoming expiry, renewal pipeline, customer/elevator-wise AMC, AMC revenue (`amc_billing_schedules` + `contractValue`), PM visit compliance (`amc_visits`) supported. **AMC Profitability**: Computed only from verified `amc_billing_schedules`/paid revenue minus linked task material costs (`task_material_requests` / `inventory_material_issues`) + recorded direct expenses (`expenses` linked to contract/site), returning explicit `unavailable` if cost links do not exist for a contract. |
| **Complaints** | `service_complaints`, `tasks`, `task_assignments`, `customers`, `sites`, `elevators`, `employees` | Uses `service_complaints` in `tasks-field.ts` (register, pending, resolved, priority, resolution time, customer-wise, technician-wise). |
| **Service Management** | `task_site_visits`, `amc_visits`, `elevator_service_history`, `tasks`, `task_customer_confirmations`, `employees` | Technician visits, daily service, PM vs breakdown (`taskType`), service history, technician metrics derivable. |
| **Inventory** | `items`, `item_categories`, `units`, `warehouses`, `stock_balances`, `stock_movements`, `inventory_material_issues`, `inventory_material_issue_items`, `inventory_material_returns`, `inventory_tools` | Summary, ledger, low stock (`quantityAvailable <= reorderLevel`), out of stock (`<= 0`), movements, valuation (`stock_balances * unitCost`), consumption (`inventory_material_issues`). **Dead Stock**: Derivable by joining `stock_balances > 0` with `MAX(stock_movements.createdAt)` past a configurable threshold (e.g., 90/180 days). |
| **Purchase** | `suppliers`, `purchase_requests`, `purchase_request_items`, `purchase_rfqs`, `supplier_quotations`, `quotation_comparisons`, `purchase_orders`, `purchase_order_items`, `goods_receipts`, `goods_receipt_items`, `supplier_invoices`, `purchase_returns`, `purchase_budgets` | All 7 requested purchase reports have direct PostgreSQL tables (`pending GRN` derived from `purchase_orders` minus `goods_receipts`). |
| **Finance** | `finance_incomes`, `expenses`, `expense_categories`, `customer_payments`, `supplier_payments`, `finance_payment_allocations`, `finance_supplier_payment_allocations`, `commercial_documents`, `finance_accounts`, `finance_journal_entries`, `finance_journal_lines`, `finance_credit_debit_notes`, `finance_budgets` | Income, Expense, Cash Flow (`finance_incomes` + `customer_payments` vs `expenses` + `supplier_payments` / ledger cash accounts), Receivables (`commercial_documents` unpaid), Payables (`supplier_invoices` + approved unpaid `expenses`), Outstanding, Payments, Monthly Financial Summary, Profitability (Income/Invoiced Revenue minus Approved/Posted Expenses & COGS using `finance` accounting status rules). |
| **Document Management** | `dms_documents`, `dms_categories`, `dms_folders`, `dms_document_versions`, `dms_document_approvals`, `dms_document_permissions`, `dms_document_shares`, `commercial_documents`, `employee_documents`, `customer_documents` | Document Register, Expired/Upcoming Expiry, Pending Approvals (`dms_document_approvals`), Category-wise Documents fully backed by `dms.ts`. |
| **Notifications** | `notifications`, `notification_recipients`, `notification_delivery_logs`, `notification_rules`, `notification_schedules` | History, unread (`readAt IS NULL`), failed deliveries (`status = 'failed'`), module-wise volume all directly backed. |
| **Administration** | `users`, `roles`, `permissions`, `user_roles`, `role_permissions`, `login_events`, `audit_logs`, `user_sessions` | User activity, login history (`login_events`), audit logs (`audit_logs`), permission/role changes (`audit_logs` filtered on `roles`/`permissions` actions), user access history supported. |

---

## 4. Missing Report Functionality & Gaps Identified

1. **No Report Management Persistence Schema**: Missing tables for catalogued `report_definitions`, saved custom reports, templates, saved filter presets, favorites/recents, async `report_executions`/`report_exports`, `report_schedules`, `report_schedule_recipients`, and `report_shares`.
2. **No Report Management Dashboard**: No KPI cards (`Total Available`, `Generated Today`, `Scheduled`, `Failed Jobs`, `Most Viewed`, `Total Exports`, `Pending Jobs`) or usage charts backed by PostgreSQL execution logs.
3. **No Centralized Report Library UI/API**: Reports lack unique codes, categories, types (`Summary`, `Detailed`, `Transaction`, `Analytical`, `Comparison`, `Performance`, `Compliance`, `Financial`, `Custom`), metadata descriptors, favorites, or recent usage tracking.
4. **Incomplete Module & Filter Coverage in Centralized `/reports`**:
   - Missing dedicated centralized reports for **Leave**, **Sites/Elevators**, **Complaints**, **Service**, **Documents (DMS)**, **Notifications**, **Administration**, and **CEO Business Comparisons**.
   - `GET /api/v1/reports/:domain` accepts only `subType`; no server-side pagination, sorting, date presets, financial year, department, employee, customer, supplier, site, elevator, status, priority, amount range, or AND/OR filter evaluation; hard-truncated at `200–300` rows.
   - `OperationalReportPage.tsx` uses client-side pagination on the `200–300` capped array and opens `/pdf` via `window.open` without preserving table filters, selected rows, or current page/export scope.
5. **No Custom Report Builder**: Zero UI or allowlisted query-compiler backend for choosing approved data sources/joins, columns/formats, dynamic AND/OR filter groups, grouping/aggregations (`Sum`, `Count`, `Avg`, `Min`, `Max`, subtotals, grand totals), preview, save/duplicate/archive/template/share.
6. **PDF/Excel/CSV Export Gaps**:
   - `report-pdf.ts` lacks company logo/contact block from `system_settings` + `media_assets`, applied filters summary, summary totals block, page numbers, confidentiality banner, and truncation removal for large reports.
   - No backend `XLSX` / `CSV` generator or async background export queue + Cloudinary private artifact upload + time-limited signed download links for large reports.
   - `DataTable` currently supports Export All/Filtered via client-side `processedRows` or `onExportAll`, without dedicated *Export Current Page*, *Export Selected Rows*, *Export All Filtered Records*, *Export Complete Report* unified report actions or individual record action triggers from generic report rows.
7. **No Report Scheduling or Report Email Delivery**: `notification_scheduler.service.ts` only handles notifications, not executing reports -> exporting PDF/Excel/CSV -> emailing attachments with duplicate-run prevention.
8. **No Report Sharing, Granular RBAC, or Report Settings**:
   - Missing granular `reports.*` permissions in `rbac-catalog.ts`.
   - **Critical Existing Permission Bug (`apps/api/src/modules/reports/reports.routes.ts:20`)**: `domain === 'payroll'` requires `reports.export`, which does not exist in `rbac-catalog.ts` (`payroll.export` exists instead).
   - **Row-Level / Field-Level Gap**: Centralized `reports.repository.ts` queries do not apply `hr.scope.ts`, `crm.scope.ts`, or `customers.scope.ts` (allowing broader read access than module endpoints when a non-admin holds `reports.read`).
9. **No Shared `packages/shared/src/reports/` Contract Package**: Types are currently tucked inside `packages/shared/src/notifications/`.
10. **No Dedicated CEO Business Reporting Hub**: Financial/operational cross-module comparison (`Month-over-Month`, `Financial Year` comparison, `Income vs Expense`, `Purchase vs Sales`, `AMC Profitability`) is absent as a unified audited report suite.

---

## 5. Existing Permissions & Access Gaps

- **Current**: Only `reports.read` exists under `module: 'reports'`; module exports use scattered codes (`payroll.export`, `finance.export`, `inventory.reports.view`, etc.).
- **Required Additions to `rbac-catalog.ts`** (keeping existing codes 100% intact for backward compatibility):
  - `reports.dashboard.view`
  - `reports.list.view`
  - `reports.module.view`
  - `reports.detail.view`
  - `reports.custom.create`
  - `reports.custom.edit`
  - `reports.custom.archive`
  - `reports.export.pdf`
  - `reports.export.excel`
  - `reports.export.csv`
  - `reports.schedule.manage`
  - `reports.share`
  - `reports.history.view`
  - `reports.settings.manage`
- **Role Restrictions**:
  - Each predefined/custom report must require **both** report access permission AND the underlying module's read/export permission (e.g., Payroll reports require `payroll.read` / `payroll.export`; Finance reports require `finance.read`; HR sensitive identity/salary fields apply `hr.scope.ts` masking).
  - Sharing (`report_shares`) must never escalate access: a recipient can only view/run a shared report if they ALSO hold the underlying module's read permission and row-level scope only returns records visible to the viewer.

---

## 6. Potential Conflicts & Implementation Risks

1. **Arbitrary SQL / Query Injection in Custom Report Builder** *(High)*: Accepting raw SQL/table/column strings from client payloads would expose the database. **Mitigation**: Strict TypeScript/Zod allowlist data-source registry on backend mapping approved entities, safe joins, whitelisted columns, operators, aggregations, and parameterized Drizzle SQL queries.
2. **Confidential Data Leakage (Salary, Bank, UAN/ESIC, Supplier Cost, KYC)** *(High)*: Sharing, exporting, or scheduling reports could leak sensitive payroll/KYC data to unauthorized roles. **Mitigation**: Re-evaluate underlying module permissions + `hr.scope.ts`/`crm.scope.ts`/masking helpers at **execution time** and **recipient dispatch time** (per-recipient rendering or permission check before emailing).
3. **Breaking Existing Module Report Pages** *(Medium)*: 10 modules already have working `/reports` routes and UI pages (`/amc/reports`, `/finance/reports`, `/inventory/reports`, `/purchases/reports`, `/payroll/reports`, `/notifications/reports`, `/dms`, `/crm`, `/customers`, `/tasks`). **Mitigation**: Preserve every existing module route and response contract; fix `reports.routes.ts` (`payroll.export` check) cleanly and wrap/extend centralized `/api/v1/reports` additively.
4. **PostgreSQL Migration Transaction Constraint (`SQLSTATE 55P04`)** *(Medium)*: If adding new enum values + using them as column defaults in the same migration, Drizzle's single transaction fails. **Mitigation**: `apps/api/src/db/pre-migrate-enums.ts` + `ADD VALUE IF NOT EXISTS` in additive migrations.
5. **Memory & Timeout on Large PDF/XLSX Exports** *(Medium)*: Synchronous PDFKit/ExcelJS generation on >5,000 rows blocks HTTP requests. **Mitigation**: Configurable sync threshold (e.g. `<= 1,000` rows stream directly; larger or background-requested exports enqueue `report_executions`/`report_exports` job, generate via worker, upload private asset to Cloudinary, and serve 300s signed download URLs).
6. **Duplicate Scheduled Executions & Emails** *(Medium)*: Multi-process or overlapping 60s ticks could send duplicate emails. **Mitigation**: Database-level unique idempotency key per schedule slot (`scheduleId + scheduledWindow`), `FOR UPDATE SKIP LOCKED` / atomic claim update (`status = 'processing'`), and in-process worker lock.
7. **Schema Gap on "Buildings"** *(Low)*: Prompt mentions Site, Building, and Elevator reports; existing schema (`customers.ts`) has `sites` and `elevators` (with `buildingWing` / `floorCount` fields) but no `buildings` table. **Mitigation**: Map Building Master cleanly to building/wing metadata on `sites`/`elevators` or display explicit schema-based status rather than inventing a duplicate table unless requested.

---

## 7. Recommended 8-Phase Implementation Plan

- **Phase 1 — Database Schema, RBAC Permissions, Report Catalog Seed, Report Dashboard & Library UI**:
  - `packages/shared/src/reports/`, additive migration `0031_*`, `rbac-catalog.ts` permissions, `ReportDefinitions` catalog seed (~90+ module reports), `ReportDashboardPage`, `ReportLibraryPage`, Favorites/Recents.
- **Phase 2 — Module-Wise Reports, Global Filters, Server-Side Preview & DataTable Integration**:
  - Centralized modular query adapters across all 16 domains + Site/Elevator, full `DataTableFilterDrawer` + saved filters + AND/OR conditions, server-side pagination/sorting, column visibility, record view/original-link/download actions, and `/reports/:domain` refactor without breaking existing routes.
- **Phase 3 — Branded PDF, Multi-Sheet Excel, CSV, Print & Background Export History**:
  - Reusable company-branded `PDFKit` generator, `ExcelJS` numeric/INR/frozen-header/multi-sheet workbook generator, RFC-safe CSV, `@media print`, async export queue + Cloudinary private upload + signed download URLs, Export History & Report Execution History UI.
- **Phase 4 — Secure No-Code Custom Report Builder**:
  - Allowlisted backend data-source registry & safe Drizzle query compiler (joins, column config/formats, AND/OR filter builder, `GROUP BY` + `SUM/COUNT/AVG/MIN/MAX` + subtotals/grand totals), preview, save/edit/duplicate/archive/template management UI.
- **Phase 5 — Persistent Scheduled Reports & Email Delivery**:
  - DB-backed `report_schedules` + worker hooked into `server.ts` tick (Daily/Weekly/Monthly/Quarterly/Yearly/Custom, timezone-aware `Asia/Kolkata`, duplicate-execution lock, Nodemailer attachment delivery, pause/resume/retry, execution logs UI).
- **Phase 6 — Report Sharing, Row/Field Security Hardening & Audit Logs**:
  - `report_shares` (users/departments) with strict execution-time RBAC + field masking + row scope enforcement (`hr.scope.ts`, `crm.scope.ts`, `customers.scope.ts`), Shared Reports & Audit Log views.
- **Phase 7 — CEO Business Reports & Multi-Period Comparisons**:
  - All 15 CEO KPIs & comparison reports (Monthly Revenue, Income vs Expense, Accounting-Compliant Profitability, MoM & FY comparisons, Customer Growth, AMC New vs Renewal & Profitability where verified costs exist, Purchase vs Sales, Inventory Valuation, Department/Employee/Service performance) with documented formula definitions.
- **Phase 8 — Report Settings, Performance Indexing, Full QA & Documentation**:
  - `ReportSettingsPage` (reusing `system_settings['company_profile']` + `company_logo`), DB indexes verification, comprehensive Vitest suites (`mocked` clearly separated from `PostgreSQL` live migration/seed checks), `typecheck`, `lint`, `build`, and `docs/REPORT_MODULE_IMPLEMENTATION.md`.
