# Revotek ERP — Guidance & Knowledge Center Module Audit

**Audit Phase:** Phase 1 (Read-Only Repository Audit — No Source Code or DB Modified)  
**Date:** 2026-12-06  
**Repository:** `d:\Revotek-ERP` (`apps/admin`, `apps/api`, `packages/shared`)  
**Prerequisite Architecture Docs Reviewed:** Complete codebase audit under `docs/architecture/`

---

## 1. Executive Summary

Revotek ERP already has a mature modular monolith architecture with **24 backend modules**, **17 frontend feature directories** (`198` sidebar routes across `14` navigation groups), **198 PostgreSQL tables**, and **1,183 exports** in `@revotek/shared`. However, business users, managers, and new staff currently have no in-app centralized guidance system explaining module purpose, field meanings, cross-module data impacts, troubleshooting steps, or bilingual ERP glossary definitions.

This audit evaluates every existing subsystem to ensure the **Guidance & Knowledge Center** module reuses existing infrastructure (`DataTable`, `DataTableFilterDrawer`, `FormFields`, `Cloudinary`/`media_assets`, `rbac-catalog.ts`, `audit_logs`, `notifications`, and `system_settings`) without duplicating business tables, auth systems, or file storage.

---

## 2. Existing Infrastructure & Reusable Assets Audit

| Subsystem | Existing File(s) | Reusable Capability | Design Constraint for Guidance Center |
|---|---|---|---|
| **Navigation & Routing** | [navigation.ts](file:///D:/Revotek-ERP/apps/admin/src/config/navigation.ts), [App.tsx](file:///D:/Revotek-ERP/apps/admin/src/App.tsx) | `NAV_MODULES` sidebar config + `filterNavigationByPermissions()` + `findBreadcrumbTrail()` + `React.lazy()` route loading | Add 1 new `guidance` group in `NAV_MODULES` with permission-filtered sub-items; zero duplicate nav components |
| **UI Components & Design System** | `apps/admin/src/components/shared/*`, `components/ui/*` | `DataTable`, `DataTableFilterDrawer`, `DataTableSearch`, `useDebounce`, `FormFields`, `StateViews`, `RecordDetailDialog`, `ConfirmDeleteDialog`, `ToastProvider`, `Dialog`, `Tabs`, `Badge`, `Card`, 16 Radix primitives | Reuse `DataTable` + `DataTableFilterDrawer` for Field Dictionary, FAQs, Glossary, Impact Matrix & Admin tables; reuse `useDebounce` for top unified search |
| **RBAC & Authentication** | [auth.ts](file:///D:/Revotek-ERP/apps/api/src/middleware/auth.ts), [rbac-catalog.ts](file:///D:/Revotek-ERP/apps/api/src/db/seed/rbac-catalog.ts), [permissions.tsx](file:///D:/Revotek-ERP/apps/admin/src/lib/auth/permissions.tsx) | Cookie/Bearer auth, `ceo_super_admin` wildcard, `requirePermission()` / `requireAnyPermission()`, `role_permissions` matrix | Seed `guidance.*` permissions cleanly in `PERMISSION_CATALOG` + `INITIAL_ROLES`; never build a parallel auth/role system |
| **Media & Attachments** | [media.service.ts](file:///D:/Revotek-ERP/apps/api/src/modules/media/media.service.ts), [media.schema.ts](file:///D:/Revotek-ERP/packages/shared/src/media/media.schema.ts), [cloudinary-upload.ts](file:///D:/Revotek-ERP/apps/admin/src/lib/media/cloudinary-upload.ts) | Signed Cloudinary XHR upload + `media_assets` table + authenticated signed download URLs | Reuse `media_assets` directly (extend `MEDIA_CATEGORIES` with `'guidance_attachment'`) instead of creating separate binary upload pipelines or `guidance_attachments` blobs |
| **Catalog Sync Pattern** | [report-library.repository.ts](file:///D:/Revotek-ERP/apps/api/src/modules/reports/report-library.repository.ts), [rbac-seed.ts](file:///D:/Revotek-ERP/apps/api/src/db/seed/rbac-seed.ts) | Idempotent system catalog sync (`onConflictDoUpdate` / `syncSystemReportCatalog`) | Use a dedicated idempotent `syncGuidanceKnowledgeCatalog()` helper to seed/refresh verified system-derived metadata without overwriting human-edited custom articles |
| **Notifications & Audit Trail** | [audit.service.ts](file:///D:/Revotek-ERP/apps/api/src/modules/audit/audit.service.ts), [notification-dispatcher.service.ts](file:///D:/Revotek-ERP/apps/api/src/modules/notifications/notification-dispatcher.service.ts) | `recordAuditEvent()` (`audit_logs`) & `dispatchDomainEvent()` (`notifications`) | Log all Guidance CRUD/publish/archive actions into `audit_logs` instead of building a duplicate `guidance_audit_logs` table; emit `system` notification on major guide publications if enabled |
| **System Settings** | [system-settings.ts](file:///D:/Revotek-ERP/apps/api/src/db/schema/system-settings.ts), [admin.repository.ts](file:///D:/Revotek-ERP/apps/api/src/modules/admin/admin.repository.ts) | `system_settings` key/value JSONB table (`getSetting` / `upsertSetting`) | Store `guidance_settings` inside `system_settings` rather than creating a separate settings table |
| **Export Utilities** | [csv.ts](file:///D:/Revotek-ERP/apps/api/src/shared/utils/csv.ts), [html.ts](file:///D:/Revotek-ERP/apps/api/src/shared/utils/html.ts), [table-export.ts](file:///D:/Revotek-ERP/apps/admin/src/lib/export/table-export.ts) | Formula-safe CSV export, ExcelJS lazy workbook export, `escapeHtml()` | Reuse CSV/Excel export on Field Dictionary / Glossary tables and extend `escapeHtml` / safe rich-block sanitization for article rendering |

---

## 3. Codebase Ground-Truth Mapping Across All 21 ERP Domains

A critical goal of this module is eliminating generic documentation by tying every guide, field, function, relationship, and impact rule to verified code paths.

| # | ERP Domain | Actual Status in Codebase | Verified FE Location | Verified BE Location & Tables | Documentation Focus & Nuance |
|---|---|---|---|---|---|
| 1 | Dashboard | **Verified Implemented** | `features/dashboard/` | `dashboard/` (read aggregates) | CEO KPIs & date presets; aggregates 10+ modules read-only |
| 2 | Authentication | **Verified Implemented** | `features/auth/` | `auth/`, `identity.ts` (`users`, `user_sessions`, `login_events`, `password_reset_tokens`) | Scrypt login, CSRF, lockouts, SMTP OTP recovery |
| 3 | HR Management | **Verified Implemented** | `features/hr/` | `hr/`, `hr.ts`, `hr-lifecycle.ts` (`17` tables) | Depts, designations, reviews, recruitment, onboarding, exit, skills, training, assets |
| 4 | Employee Management | **Verified Implemented** *(shares `hr/`)* | `features/hr/EmployeesPage.tsx`, `EmployeeDocumentsPage.tsx` | `hr/` (`employees`, `employee_documents`) | Explain masked sensitive fields (`hr.scope.ts`), work locations, user account linking |
| 5 | Attendance Management | **Verified Implemented** *(routed `/hr/*`)* | `features/attendance/` | `attendance/`, `attendance.ts` (`shifts`, `holidays`, `attendance_records`, `corrections`) | Explain check-in/out, shift changes, correction approval, payroll attendance preview link |
| 6 | Leave Management | **Verified Implemented** *(shares `attendance/`)* | `features/attendance/LeaveManagementPage.tsx` | `attendance/` (`leave_types`, `leave_balances`, `leave_balance_transactions`, `leave_requests`) | Document transactional balance deductions & cancellation reversal |
| 7 | Task Management | **Verified Implemented** | `features/tasks/` (`16` modes + `TaskDetailDrawerModal`) | `tasks/`, `tasks.ts`, `tasks-field.ts` (`23` tables) | Document status machine, Kanban, Calendar, field check-in/out, checklists, task material requests, recurring rules |
| 8 | CRM Management | **Verified Implemented** | `features/crm/` (`13` files) | `crm/`, `crm.ts`, `crm-ops.ts` (`12` tables) | Duplicate lead phone detection, Enquiries -> Opportunities pipeline, site visits, AMC renewal sync, Convert-to-Customer |
| 9 | Customer Management | **Verified Implemented** | `features/customers/` (`Customer360Modal`) | `customers/`, `customers.ts`, `customers-ops.ts` (`9` tables) | Customer 360 profile, archive vs soft-delete, technician customer-id scoping |
| 10 | Site, Building & Elevator | **Verified Implemented** *(shares `customers/`)* | `features/customers/SitesPage.tsx`, `ElevatorsPage.tsx` | `customers/` (`sites`, `elevators`, `elevator_service_history`) | **Note:** No separate `buildings` table exists — `sites` models project/building locations housing `elevators` |
| 11 | Complaint & Service | **Partially Implemented (Fragmented)** | `ServiceComplaintModal` (`tasks/`), `ServiceHistoryPage` (`customers/`), read-only tabs in `Customer360Modal` / `AmcContractDetailModal`, `/documents/service-reports` | `tasks` (`/tasks/complaints` -> `service_complaints`), `customers` (`/service-history`), `amc` (`coverage-check`) | **Documentation must clarify:** No standalone Complaint Queue UI page yet; complaints spawn linked Tasks (`tasks.complaintId`) |
| 12 | Document Management | **Verified Implemented** | `features/documents/` (DMS Vault + Commercial Docs) | `dms/`, `documents/`, `media/` (`13` tables) | Separate DMS versioning/permissions/legal-hold vault vs Commercial Docs (Estimates, Contracts, Invoices, Receipts) |
| 13 | AMC Management | **Verified Implemented** | `features/amc/` (`10` files) | `amc/`, `amc.ts`, `amc-ops.ts` (`9` tables) | Contract pricing/GST, `pg_advisory` numbering, holiday-aware PM visit generation, billing milestone -> Finance/Commercial Invoice creation |
| 14 | Inventory Management | **Verified Implemented** | `features/inventory/` (`17` files) | `inventory/`, `inventory.ts`, `inventory-ops.ts` (`19` tables) | Weighted-avg ledger (`lockOrCreateBalance` `FOR UPDATE`), GRN verification updating PO status, Issues, Returns, Transfers, Serials, Tools. *(Note bug: 3 Inventory pages still call `/employees` instead of `/hr/employees`)* |
| 15 | Purchase Management | **Verified Implemented** | `features/purchases/` (`17` files) | `purchases/`, `purchases.ts`, `purchases-ops.ts` (`22` tables) | PR -> Approval -> RFQ -> Quote -> Comparison -> PO -> GRN 3-way match -> Supplier Invoice & Purchase Budget overrides |
| 16 | Payroll Management | **Verified Implemented** | `features/payroll/` (`4` files) | `payroll/`, `payroll.ts` (`6` tables) | `fixed_30` vs calendar proration, PF/ESI/PT/OT slabs, advances & loans deduction, monthly draft/approve/pay runs, PDF payslips |
| 17 | Finance Management | **Verified Implemented** | `features/finance/` (`17` files) | `finance/`, `finance.ts`, `finance-ops.ts` (`23` tables) | Expenses, income, GST sales invoices, multi-invoice payment allocations, AR/AP ageing, balanced double-entry journals (`idempotencyKey`), bank recon, budgets |
| 18 | Notification Management | **Verified Implemented** | `features/notifications/` + `Header.tsx` | `notifications/`, `notifications.ts`, `notifications-ops.ts` (`11` tables) | SSE live alerts (`NotificationStreamHub`), rules, templates, quiet hours, 60s scheduler, multi-channel logs |
| 19 | Report Management | **Verified Implemented** | `features/reports/` (`12` files) + module report pages | `reports/`, `exports/`, `reports.ts` (`8` tables) | System catalog, No-Code Builder (`ALLOWED_BUILDER_SOURCES`), saved filters, schedules, shares, PDF/Excel/CSV exports + 46-entity Record Export |
| 20 | Administration | **Verified Implemented** | `features/admin/` (`19` files) | `admin/`, `users/`, `roles/`, `audit/` | Users/Roles/Permission Matrix, org hierarchy, workflows, 3-stage access requests, audit diff logs, backups, security policy, feature flags |
| 21 | Settings | **Distributed Across Modules** | 15 `*SettingsPage` components in 14 folders | `system_settings` + module settings endpoints | Explain where global company/system/security settings live vs module-level policy pages |

---

## 4. Real-Code Example Verification: AMC Contract Creation (`createAmcContractSchema`)

Unlike generic ERPs, inspecting [amc.validators.ts](file:///D:/Revotek-ERP/packages/shared/src/amc/amc.validators.ts#L58-L112) & [amc.repository.ts](file:///D:/Revotek-ERP/apps/api/src/modules/amc/amc.repository.ts) verifies exact behavior:
- **`contractNumber`**: Auto-generated transactionally (`generateNextAmcContractNumber(tx)`), NOT manually entered.
- **`customerId` / `siteId` / `elevatorIds`**: Mandatory UUID selections validated against active Customer/Site/Elevator ownership (`validateCustomerSiteAndElevators`). Note `buildingId` is optional (`sites` acts as primary site/building container).
- **`startDate` / `endDate`**: Strict `YYYY-MM-DD`, validated `endDate >= startDate`.
- **`contractValue` / `baseAmount` / GST**: Either `baseAmount > 0` or `contractValue > 0`; computes discount (`none | flat | percent`) + CGST/SGST or `isInterstateGst` (IGST) breakup (`calculateAmcPricing`).
- **`visitFrequency` & `autoGenerateVisits`**: When `autoGenerateVisits: true`, automatically shifts scheduled visit dates off holidays (`getHolidayDateSet`) and generates `amc_visits` inside the same `db.transaction` (`createContractWithVisitsTransaction`).
- **True Cross-Module Impact on Create:** Writes `amc_contracts`, `amc_contract_elevators`, `amc_visits` (if enabled), and `amc_billing_schedules` (if `autoGenerateBilling: true`), writes `audit_logs`, and fires `dispatchDomainEvent`. **Finance invoices & Tasks are NOT auto-created on AMC contract creation** — invoices are generated later when clicking *Generate Invoice* on a billing milestone (`POST /amc/billing/milestones/:id/generate-invoice`), and Tasks are created when assigning a visit (`POST /amc/visits/:id/assign`) or running sync.

---

## 5. Gaps, Risks & Security Considerations

1. **Stored XSS Risk in Rich Content Guides:** Allowing headings, tables, links, and callouts in Guidance Administration requires strict structured JSON block rendering (like safe React block renderers for `heading`, `paragraph`, `list`, `table`, `callout`, `code`, `steps`, `image`) OR strict HTML/Markdown sanitization without `dangerouslySetInnerHTML` — **structured JSON content blocks + plain-text/validated URL rendering eliminates stored XSS completely**.
2. **Draft Leakage Prevention:** Unpublished/Draft/In-Review guides (`status !== 'published'`) MUST be filtered out at the SQL repository layer for non-editors (`!hasPermission('guidance.manage') && !hasPermission('guidance.publish')`).
3. **RBAC Role-Wise Filtering:** Guides, FAQs, and Field Dictionary entries tagged with `visibleRoleCodes` or `requiredPermissionCode` should respect the caller's roles/permissions (`ceo_super_admin` sees everything) so technicians are not cluttered with Payroll/Finance admin configuration guides unless permitted.
4. **No Internal Secret / Raw Credential Exposure:** Guidance entries may name public business concepts, UI field labels, permission codes, and functional table purposes, but MUST NOT surface `.env` values, raw SQL connection strings, internal JWT/session hashing internals, or password/OTP bypass steps.
5. **Search Scalability:** Unified search across articles, fields, features, workflows, FAQs, troubleshooting, and glossary requires PostgreSQL `GIN` or trigram/text indexes + debounced `query` (`300–400ms`) + strict server pagination (never loading all documentation payloads on dashboard mount).
6. **Avoid Static Code-Only Generation:** Auto-extracted metadata (route paths, Zod field keys, DB columns) should populate verification badges (`Verified Implemented`, `Partially Implemented`, `Planned`, `Requires Business Confirmation`) and technical reference metadata, while business purpose, common mistakes, tutorials, and Gujarati translations are curated in seeded structured catalogs editable by authorized admins.
