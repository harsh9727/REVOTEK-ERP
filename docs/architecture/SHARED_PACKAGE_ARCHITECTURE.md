# Revotek ERP — Shared Package Architecture (`@revotek/shared`)

**Audit Phase:** Phase 1 (Read-Only Package Audit — No Code Modified)  
**Date:** 2026-12-06  
**Package Path:** `packages/shared/` (`@revotek/shared@0.1.0`, ESM `"type": "module"`)  
**Total Exports:** **1,183** top-level symbols across **23** domain folders (`0` symbol name collisions, **0** circular imports)

---

## 1. Design Role & Dependency Hygiene

`@revotek/shared` serves as the single source of truth for validation contracts, enum value tuples, state transition maps, and DTO TypeScript interfaces shared between `apps/admin` (React forms & tables) and `apps/api` (Express request validation & repository response contracts).

- **Runtime Dependencies:** Only **`zod` (`^3.25.0`)**.
- **Compiler Configuration:** [tsconfig.json](file:///D:/Revotek-ERP/packages/shared/tsconfig.json) (`module: NodeNext`, `moduleResolution: NodeNext`, `composite: true`).
- **Environment Isolation:** **Clean.** Zero imports from `node:*`, `drizzle-orm`, `pg`, `express`, `react`, `process`, or `window`. Only pure Zod validators, `as const` enums/maps, TypeScript types, and 3 isomorphic helper functions (`isImageUpload`, `priorityToSeverity`, `severityToPriority`).

---

## 2. Subfolder & Contract Organization

| # | Folder / File | Pattern | Key Exports | Consumers |
|---|---|---|---|---|
| 1 | `constants/brand.ts` | Single file | `APP_CONSTANTS` (`companyName`, `productName`, `apiBasePath`, `timezone: 'Asia/Kolkata'`, pagination defaults) | `apps/admin`, `apps/api` |
| 2 | `api/response.ts` | Single file | `paginationQuerySchema`, `PaginationQuery`, `PaginationMeta`, `ApiSuccessResponse<T>`, `ApiErrorResponse` | All controllers & UI fetchers |
| 3 | `health/health.schema.ts` | Single file | `healthStatusSchema`, `HealthStatus` | Health endpoints & admin health page |
| 4 | `auth/auth.schema.ts` | Single file | `loginInputSchema`, `strongPasswordSchema`, `changePasswordInputSchema`, `forgot/verify/reset` OTP schemas, `AuthenticatedUserSummary` | Auth routes, `PermissionProvider`, login UI |
| 5 | `rbac/rbac.schema.ts` | Single file | `USER_STATUSES`, user CRUD & reset/suspend schemas, role CRUD & `duplicateRoleInputSchema`, `UserListItem`, `RoleListItem`, `RoleDetailResponse`, `PermissionItem` | Users/Roles modules |
| 6 | `admin/admin.schema.ts` | Single file | `ACCESS_REQUEST_*`, workflows, company/system/security/module settings, backups, audit query, `AdminDashboardSummary`, `AdminSystemHealthResponse` | Admin module |
| 7 | `dashboard/dashboard.schema.ts` | Single file | `DASHBOARD_DATE_PRESETS`, `dashboardFilterQuerySchema`, `DashboardOverviewData`, `DashboardChartDataset` | Dashboard overview & analytics |
| 8 | `media/media.schema.ts` | Single file | `MEDIA_CATEGORIES`, size limits (`500 KB` img, `10 MB` doc), `DOCUMENT_ALLOWED_EXTENSION_LIST`, `isImageUpload()`, upload signature & confirm schemas | Media API & Cloudinary uploader |
| 9 | `exports/record-export.schema.ts` | Single file | `RECORD_EXPORT_ENTITIES` (`46` entity keys), `RecordExportDocument` | Record PDF/Excel export engine |
| 10 | `hr/hr.schema.ts` | Single file | Calendar-validated `isoDateSchema` & `optionalIsoDateSchema`, dept/desig/emp/doc/review/goal schemas & DTOs | HR, Attendance, HR Lifecycle |
| 11 | `hr/hr-lifecycle.schema.ts` | Single file | Recruitment, candidates, interviews, onboarding, exits, skills, training, employee assets schemas & 11 DTOs | HR lifecycle UI & API |
| 12 | `attendance/attendance.schema.ts` | Single file | Shifts, holidays, attendance check-in/out/correction, leave types/balances/requests schemas & 9 DTOs | Attendance & Leave pages/API |
| 13 | `payroll/payroll.schema.ts` | Single file | `PAYROLL_RUN_STATUSES`, `PAYROLL_PRORATION_BASIS`, policy, salary structures, advances, loans, runs, payslips | Payroll UI & API |
| 14 | `documents/documents.schema.ts` | Single file | `COMMERCIAL_DOCUMENT_TYPES`, `COMMERCIAL_DOCUMENT_STATUSES`, `ALLOWED_DOCUMENT_STATUS_TRANSITIONS`, document & line-item schemas | Commercial Documents & Finance |
| 15–23 | `amc/`, `crm/`, `customers/`, `dms/`, `finance/`, `inventory/`, `notifications/`, `purchases/`, `reports/`, `tasks/` | **Modular 4-file layout** (`*.enums.ts`, `*.validators.ts`, `*.types.ts`, `*.schema.ts` barrel) | Complete enum arrays, transition maps, Zod request validators, and DTO response interfaces for all 10 major enterprise modules | Both `apps/admin` and `apps/api` |

> [!TIP]
> The newer **4-file modular pattern** (`*.enums.ts`, `*.validators.ts`, `*.types.ts`, `*.schema.ts`) used across the 10 large modules (`amc`, `crm`, `customers`, `dms`, `finance`, `inventory`, `notifications`, `purchases`, `reports`, `tasks`) prevents monolithic 800-line schema files and enforces an acyclic internal import graph.

---

## 3. Dependency DAG Within `@revotek/shared`

```mermaid
flowchart BT
  Constants["constants/brand.ts"] --> Api["api/response.ts"]
  Api --> Domains["All Domain Schemas"]
  HrSchema["hr/hr.schema.ts (isoDateSchema)"] --> Att["attendance/attendance.schema.ts"]
  HrSchema --> HrLife["hr/hr-lifecycle.schema.ts"]
  Enums["module.enums.ts"] --> Validators["module.validators.ts"]
  Enums --> Types["module.types.ts"]
  Validators --> Barrel["module.schema.ts"]
  Types --> Barrel
  Enums --> Barrel
  All["24 Module Exports"] --> Index["src/index.ts"]
```

---

## 4. Identified Overlap, Schema Drift & Recommendations

| Finding | Exact Location(s) | Impact / Recommended Fix |
|---|---|---|
| **9 Duplicate `isoDateSchema` / `optionalUuidSchema` Definitions** | `amc`, `crm`, `customers`, `dms`, `documents`, `finance`, `inventory`, `purchases`, `tasks` validators copy regex-only date/UUID validators locally | Move calendar-validated `isoDateSchema`, `optionalIsoDateSchema`, `optionalUuidSchema` from `hr/hr.schema.ts` into shared `packages/shared/src/validation/common.ts`. |
| **Password Policy Schema Mismatch** | `auth/auth.schema.ts` (`strongPasswordSchema` requires a special char) vs `rbac/rbac.schema.ts` (`createUserInputSchema.password`, `adminResetPasswordSchema.newPassword` omit special char check) | Align shared Zod validation and runtime `adminSecurityService.assertPasswordMeetsPolicy()` under one shared helper/baseline. |
| **User Status Type Incomplete in `auth.schema.ts`** | `AuthenticatedUserSummary.status` allows only `'active' \| 'inactive' \| 'locked'`, omitting `'suspended' \| 'invited'` in `USER_STATUSES` | Import `UserStatus` from `rbac/rbac.schema.ts` cleanly. |
| **Overlapping Commercial Invoice vs Sales Invoice Schemas** | `documents/documents.schema.ts` (`createCommercialDocumentSchema`) vs `finance/finance.validators.ts` (`createSalesInvoiceSchema`) | Both mutate `commercial_documents`; clarify or share base line-item tax/discount fields. |
| **Customer Type Enums Divergence** | `customers/customers.enums.ts` (`CUSTOMER_TYPES`) vs `crm/crm.enums.ts` (`CRM_CUSTOMER_TYPES`) + inline subset in `convertLeadOptionsSchema` | Standardize lead-to-customer conversion mapping explicitly in `crm.types.ts` / `customers.enums.ts`. |
| **Shared `dateFormat` / Settings Overlap** | `admin.schema.ts`, `finance.validators.ts`, `reports.validators.ts` redefine `z.enum(['DD/MM/YYYY', 'YYYY-MM-DD', 'DD MMM YYYY'])` | Extract shared `DATE_FORMAT_OPTIONS` constant into `constants/brand.ts` or `validation/common.ts`. |
| **Dual Re-exports in Inventory & Purchases Validators** | `inventory.validators.ts:447-453`, `purchases.validators.ts:427-437` re-export enums already exported via `*.enums.ts` | Remove redundant re-exports so `*.schema.ts` owns the barrel surface cleanly. |
