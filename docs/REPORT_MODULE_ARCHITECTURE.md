# Revotek Elevators ERP — Report Management Module Architecture

Date: 2026-12-06  
Status: Architecture Blueprint (Pending Approval Before Phase 1 Implementation)

---

## 1. Architectural Principles & Stack Alignment

1. **Contract-First Monorepo Design**:
   - `packages/shared/src/reports/`: All Zod schemas, filter operators, custom builder AST definitions, export scope/format enums, report catalog DTOs, and dashboard/execution types exported via `packages/shared/src/index.ts`.
   - `apps/api/src/modules/reports/`: Modular backend engine separated into catalog/library, module query registry, allowlisted custom query compiler, branded PDF/Excel/CSV export workers, scheduler integration, sharing, settings, and analytics.
   - `apps/admin/src/features/reports/`: React + Vite + TypeScript pages reusing `DataTable`, `DataTableFilterDrawer`, `ActiveFilterChips`, `DashboardChartCard` (`Recharts`), `DownloadFormatDialog`, `RecordDetailDialog`, and Tailwind/shadcn UI.
2. **Mobile-Ready API Design**:
   - All report endpoints use cookie + Bearer-compatible `requireAuth`, standardized JSON envelopes (`{ success, data, meta }`), server-side pagination/sorting, and return signed download URLs (`Cloudinary`) or binary PDF/XLSX/CSV streams cleanly usable by the future Employee Mobile App.
3. **Zero Record Duplication & Backward Compatibility**:
   - Module databases remain the single source of truth; reports query live module tables directly.
   - All existing `/api/v1/reports/:domain`, `/api/v1/exports/records/:entityType/:id/*`, and module `/reports` endpoints remain intact.

---

## 2. Additive Database Design (`0031_*` Migration)

New schema file `apps/api/src/db/schema/reports.ts` (re-exported in `apps/api/src/db/schema/index.ts`):

1. **`report_definitions`**:
   - `id` (uuid PK), `code` (unique varchar e.g. `REP-HR-001`), `name`, `description`, `module` (varchar), `category` (enum: `hr`, `attendance`, `leave`, `payroll`, `tasks`, `crm`, `customers`, `sites_elevators`, `amc`, `complaints`, `service`, `inventory`, `purchases`, `finance`, `documents`, `notifications`, `admin`, `ceo`, `custom`), `reportType` (enum: `summary`, `detailed`, `transaction`, `analytical`, `comparison`, `performance`, `compliance`, `financial`, `custom`), `isSystem` (boolean), `isTemplate` (boolean), `dataSourceKey` (varchar — points to registered module query or allowlisted custom entity), `definitionJson` (jsonb — selected columns, formats, joins, filters, grouping, aggregations, default sort), `availableFiltersJson` (jsonb), `availableColumnsJson` (jsonb), `requiredPermissions` (jsonb `string[]`), `ownerUserId` (FK -> `users.id`), `departmentId` (nullable FK -> `departments.id`), `visibility` (`private | shared | department | company`), `isConfidential` (boolean), `isActive` (boolean), `archivedAt`, `deletedAt`, actor/timestamps.
   - Indexes: `(module, is_active)`, `(category)`, `(owner_user_id)`, unique `(code)`.
2. **`report_favorites`**:
   - `id`, `reportId` (FK -> `report_definitions.id` cascade), `userId` (FK -> `users.id` cascade), `createdAt`.
   - Unique index: `(report_id, user_id)`.
3. **`report_saved_filters`**:
   - `id`, `reportId` (nullable FK -> `report_definitions.id`), `userId` (FK -> `users.id`), `name`, `filterConfigJson` (jsonb), `isDefault` (boolean), timestamps.
4. **`report_shares`**:
   - `id`, `reportId` (FK -> `report_definitions.id` cascade), `shareTargetType` (`user | department | role`), `targetUserId` (nullable FK -> `users.id`), `targetDepartmentId` (nullable FK -> `departments.id`), `targetRoleId` (nullable FK -> `roles.id`), `canEdit` (boolean default false), `canExport` (boolean default true), `sharedByUserId` (FK -> `users.id`), timestamps.
   - Check/unique constraint preventing duplicate target shares.
5. **`report_schedules`**:
   - `id`, `reportId` (FK -> `report_definitions.id`), `name`, `frequency` (`daily | weekly | monthly | quarterly | yearly | custom`), `cronOrIntervalConfig` (jsonb — dayOfWeek, dayOfMonth, intervalDays, executionTime `HH:MM`, timezone default `'Asia/Kolkata'`), `savedFiltersJson` (jsonb), `exportFormat` (`pdf | xlsx | csv`), `isEnabled` (boolean), `isPaused` (boolean), `nextRunAt` (timestamptz), `lastRunAt` (timestamptz), `lastStatus` (varchar), `lastError` (text), `ownerUserId` (FK -> `users.id`), actor/timestamps, `deletedAt`.
   - Index: `(is_enabled, is_paused, next_run_at)`.
6. **`report_schedule_recipients`**:
   - `id`, `scheduleId` (FK -> `report_schedules.id` cascade), `recipientType` (`user | external_email`), `userId` (nullable FK -> `users.id`), `email` (nullable varchar), `isActive` (boolean).
7. **`report_executions`** (covers Report History + Scheduled Job Runs):
   - `id`, `reportId` (FK -> `report_definitions.id`), `scheduleId` (nullable FK -> `report_schedules.id`), `triggerType` (`manual | scheduled | api`), `executedByUserId` (nullable FK -> `users.id`), `appliedFiltersJson` (jsonb), `status` (`pending | processing | completed | failed | cancelled | expired`), `recordCount` (integer), `durationMs` (integer), `errorMessage` (text), `idempotencyKey` (unique nullable varchar — prevents duplicate scheduled runs), `startedAt`, `completedAt`, `createdAt`.
   - Indexes: `(report_id, created_at)`, `(executed_by_user_id, created_at)`, `(status, created_at)`.
8. **`report_exports`** (Downloadable Files & Export History):
   - `id`, `executionId` (FK -> `report_executions.id` cascade), `reportId` (FK -> `report_definitions.id`), `requestedByUserId` (FK -> `users.id`), `exportFormat` (`pdf | xlsx | csv`), `exportScope` (`current_page | selected_rows | filtered | full`), `fileName` (varchar), `fileSizeBytes` (integer), `mediaAssetId` (nullable FK -> `media_assets.id`), `status` (`pending | processing | completed | failed | cancelled | expired`), `failureReason` (text), `downloadCount` (integer default 0), `lastDownloadedAt` (timestamptz), `expiresAt` (timestamptz), `createdAt`.

*Reused Existing Tables*:
- `system_settings`: Reuses `'company_profile'` + adds `'report_settings'` JSONB configuration.
- `audit_logs`: Records all report create/edit/archive/execute/export/download/share/schedule/settings mutations.
- `media_assets`: Stores generated background export files privately (`category: 'generated_report'`, `deliveryType: 'authenticated'`).

---

## 3. Backend Module Architecture (`apps/api/src/modules/reports/`)

1. **`report-registry.ts`**:
   - Catalog of ~90+ built-in system reports mapped cleanly to modules and required RBAC permissions + filter/column definitions.
2. **`report-scope.guard.ts`**:
   - Evaluates **both** `reports.*` RBAC permissions AND underlying module permissions (`employees.read`, `payroll.read`, `finance.read`, etc.).
   - Integrates `resolveHrAccessScope` / `crm` / `customers` row-level filters and applies field masking (`maskDocumentNumber`, `maskBankAccount`, `maskStatutoryId`) whenever an actor lacks confidential privileges.
3. **`adapters/` (Module-Wise Query Engine)**:
   - Parameterized Drizzle query adapters per domain (`hr`, `attendance`, `leave`, `payroll`, `tasks`, `crm`, `customers`, `sites-elevators`, `amc`, `complaints`, `service`, `inventory`, `purchases`, `finance`, `documents`, `notifications`, `admin`, `ceo`) supporting global filters (`DateRange`, `Today`, `Yesterday`, `ThisWeek`, `ThisMonth`, `PreviousMonth`, `Custom`, `FinancialYear`, `Department`, `Employee`, `Customer`, `Supplier`, `Site`, `Elevator`, `Status`, `Priority`, `AmountRange`, `CreatedBy`), AND/OR filter groups, server-side sorting, server-side pagination, and summary totals.
4. **`custom-builder.compiler.ts` (No-Code Allowlist Compiler)**:
   - Strict `ALLOWED_DATA_SOURCES` map defining base tables, permitted explicit `LEFT JOIN` relationships, typed fields (`text`, `number`, `currency`, `date`, `percent`, `boolean`, `enum`), masking rules, permitted operators (`eq`, `neq`, `contains`, `not_contains`, `gt`, `lt`, `between`, `is_empty`, `is_not_empty`), AND/OR predicate compilation via Drizzle SQL bindings, and safe `GROUP BY` + `SUM`/`COUNT`/`AVG`/`MIN`/`MAX` + subtotals/grand totals. **Zero dynamic/raw SQL string execution.**
5. **`exporters/` (`pdf-exporter.ts`, `excel-exporter.ts`, `csv-exporter.ts`)**:
   - **PDF**: Builds on `record-export-pdf.ts` branding (`company_profile` + `company_logo` from `media_assets`), report category badge, generated timestamp, applied filters summary, dynamic multi-page table with navy headers, totals row, page numbers (`Page X of Y`), and confidentiality footer.
   - **Excel**: Server-side `ExcelJS` workbook with Summary sheet + Data sheet(s), numeric cell types, `₹#,##0.00` INR formatting, `yyyy-mm-dd` date formatting, frozen header row (`ySplit: 1`), auto-filter, navy header fill.
   - **CSV**: UTF-8 BOM + strict CSV escaping.
   - **Async Background Job**: Exports exceeding configured sync row limit (or explicitly queued) create a `report_exports` job, generate asynchronously, upload buffer to Cloudinary (`authenticated` delivery), and serve time-limited signed URLs.
6. **`report-scheduler.service.ts`**:
   - Integrated into `apps/api/src/server.ts` background interval (alongside `notificationSchedulerService`) with atomic DB lock (`idempotencyKey = scheduleId + windowIso`), `Asia/Kolkata` schedule calculator, per-recipient RBAC verification before execution, and `sendMailMessage()` email delivery with report attachments.

---

## 4. API Endpoint Architecture (`/api/v1/reports`)

- **Dashboard & Library**:
  - `GET /reports/dashboard` — Live PostgreSQL KPI cards & usage analytics charts
  - `GET /reports/library` — Search, filter by category/module/type/favorites/recent/my
  - `POST /reports/library` — Create custom report (`reports.custom.create`)
  - `GET /reports/library/:id` — Report metadata, columns, filters & sharing info
  - `PATCH /reports/library/:id` — Edit custom report (`reports.custom.edit`)
  - `POST /reports/library/:id/duplicate` — Clone system/custom report
  - `POST /reports/library/:id/archive` — Archive custom report (`reports.custom.archive`)
  - `POST /reports/library/:id/favorite` — Toggle favorite
- **Builder Metadata**:
  - `GET /reports/builder/sources` — Allowlisted modules, entities, joins, and field descriptors
  - `POST /reports/builder/preview` — Dry-run preview before saving
- **Execution & Saved Filters**:
  - `POST /reports/:reportId/execute` — Paginated, sorted, filtered preview dataset + summary totals + `executionId`
  - `GET/POST/DELETE /reports/saved-filters` — Per-user saved filter presets
- **Exports & History**:
  - `POST /reports/:reportId/export` — Sync download stream or async job creation (`pdf | xlsx | csv`, `current_page | selected_rows | filtered | full`)
  - `GET /reports/exports` — Export History list
  - `GET /reports/exports/:exportId/status` — Poll background export status
  - `GET /reports/exports/:exportId/download` — Audited download stream or Cloudinary signed URL
  - `GET /reports/executions` — Execution History (`pending`, `processing`, `completed`, `failed`, `cancelled`, `expired`)
- **Scheduling, Sharing & Settings**:
  - `GET/POST/PATCH/DELETE /reports/schedules` + `POST /reports/schedules/:id/toggle` + `POST /reports/schedules/:id/retry`
  - `GET/POST/DELETE /reports/library/:id/shares` + `GET /reports/shared-with-me`
  - `GET/PUT /reports/settings` (`reports.settings.manage`)
- **Backward Compatibility**:
  - `GET /reports/:domain` and `GET /reports/:domain/pdf` remain intact (`reports.routes.ts`), with `payroll` fixed to check `payroll.export` (not non-existent `reports.export`).

---

## 5. Frontend Sidebar & Page Structure (`apps/admin`)

### Sidebar Group: `Reports` (`apps/admin/src/config/navigation.ts`)
- Report Dashboard (`/reports/dashboard`)
- All Reports (`/reports/library`)
- My Reports (`/reports/my`)
- Favorites (`/reports/favorites`)
- Custom Report Builder (`/reports/builder`)
- CEO Business Reports (`/reports/ceo`)
- Module Reports (collapsible/grouped sub-routes):
  - HR Reports (`/reports/hr`), Attendance Reports (`/reports/attendance`), Leave Reports (`/reports/leave`), Payroll Reports (`/reports/payroll`), Task Reports (`/reports/tasks`), CRM Reports (`/reports/crm`), Customer Reports (`/reports/customers`), Site & Elevator Reports (`/reports/sites-elevators`), AMC Reports (`/reports/amc`), Complaint Reports (`/reports/complaints`), Service Reports (`/reports/service`), Inventory Reports (`/reports/inventory`), Purchase Reports (`/reports/purchases`), Finance Reports (`/reports/finance`), Document Reports (`/reports/documents`), Notification Reports (`/reports/notifications`), Administration Reports (`/reports/admin`), Sales Reports (`/reports/sales`)
- Scheduled Reports (`/reports/schedules`)
- Export History (`/reports/exports`)
- Report History (`/reports/history`)
- Shared Reports (`/reports/shared`)
- Report Settings (`/reports/settings`)

### Shared Viewer & Builder Components
- **`ReportViewerPage`**: Unified execution view rendering `DataTable` (dark navy header, white header text, search, filter trigger beside search, right-side `DataTableFilterDrawer`, `ActiveFilterChips`, Clear All, server-side pagination/sorting, column visibility, sticky header, record count), row actions (`View Record` via `RecordDetailDialog`, `Open Original ERP Record`, `Download Individual Record` via `/exports/records/...`), Export Menu (`Current Page`, `Selected Rows`, `All Filtered`, `Complete Report` across PDF/Excel/CSV + Print button), and Favorite/Share actions.
- **`CustomReportBuilderPage`**: Step/panel no-code builder with Data Source selector, Column configurator (reorder, rename, date/INR/percent/number formatting), AND/OR Filter Builder, Grouping/Aggregations, live Preview, and Save/Template/Share actions.
