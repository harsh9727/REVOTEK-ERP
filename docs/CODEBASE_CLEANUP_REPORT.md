# Revotek ERP — Codebase Cleanup & Dead Code Audit Report

**Audit Phase:** Phase 1 (Read-Only Audit — No Code Modified)  
**Date:** 2026-12-06  
**Repository:** `d:\Revotek-ERP` (`main` branch, 727 tracked files via `git ls-files`, clean working tree)  
**Scope:** Root workspace, `apps/admin`, `apps/api`, `packages/shared`, caches, and build artifacts

---

## 1. Executive Summary

Revotek ERP is cleanly structured as a `pnpm` monorepo (`apps/admin`, `apps/api`, `packages/shared`). No `console.*` statements exist in production frontend or backend TypeScript sources, TypeScript builds succeed across all workspaces, and there are zero explicit `as any` / `: any` suppressions in non-test backend source files.

However, the audit identified several concrete cleanup opportunities:
- **3 completely unused frontend files** (2 legacy placeholder pages + 1 unused UI primitive) and **1 unmounted `ErrorBoundary` component**.
- **2 unused frontend npm dependencies** (`date-fns` with 0 imports; `@radix-ui/react-separator` used only by the unused `separator.tsx` primitive).
- **Significant helper duplication** across both frontend (currency/date formatters, blob downloads, CSV export helpers, status badge variants) and backend (15 copies of `getActorMeta`, 27 pagination meta calculations, 3 inconsistent CSV escapers, duplicate HTML escapers, duplicate image fetchers).
- **Large monolithic files** (`App.tsx` at 1,916 lines / 66.2 KB importing 138 pages eagerly; 58 frontend files >400 lines; backend services/repositories up to 117.3 KB).
- **Local dev & build cache footprint:** ~350 MB across `node_modules` and `dist/` directories (detailed breakdown in Section 4).

---

## 2. Classification & File/Symbol Inventory

Legend:
- **Safe to delete**: Zero runtime, test, route, script, or config references verified across the entire monorepo.
- **Keep**: Active or intentional infrastructure / standard UI primitives / test-harness helpers.
- **Uncertain**: Fallback/legacy compatibility symbol needing explicit confirmation before removal.

### 2.1 Frontend (`apps/admin/src`)

| Item / Path | Symbol(s) | Status | Classification | Evidence & Recommendation |
|---|---|---|---|---|
| `apps/admin/src/features/foundation/FoundationStatusPage.tsx` | `FoundationStatusPage` | 191 lines, 0 imports anywhere in `src/` or `__tests__` | **Safe to delete** | Legacy Phase 2 placeholder superseded by `DashboardOverviewPage` (`/`) and `SystemHealthPage` (`/admin/system-health`). |
| `apps/admin/src/features/finance/FinanceModuleRouteShell.tsx` | `FinanceModuleRouteShell` | 69 lines, 0 imports anywhere in `src/` or `__tests__` | **Safe to delete** | Early Finance shell replaced by dedicated Finance route pages in `App.tsx`. |
| `apps/admin/src/components/ui/separator.tsx` | `Separator` | 21 lines, 0 imports in `src/`; sole consumer of `@radix-ui/react-separator` | **Safe to delete** *(or Keep as unused UI primitive)* | Deleting removes both dead component and `@radix-ui/react-separator` dependency. |
| `apps/admin/src/components/shared/ErrorBoundary.tsx` | `ErrorBoundary` | 46 lines, 0 imports in `src/` | **Keep (Wire In)** | Top-level error boundary exists cleanly but is not wrapping `<App />` in `main.tsx` / `AppProviders.tsx`. Recommend wiring into app root in Phase 6/7. |
| `apps/admin/src/features/modules/ModuleRoutePage.tsx` | `ModuleRoutePage` | Imported in `App.tsx:103` for `placeholderRoutes` (`App.tsx:357–373`) | **Uncertain / Keep** | Evaluates to `[]` at runtime today because all `NAV_MODULES` paths are in `IMPLEMENTED_PATHS`, but provides a safe fallback for future routes. |
| `apps/admin/src/components/shared/FormFields.tsx` | `useUnsavedChangesWarning`, `FormSection` | 0 external callers | **Keep** | Reusable form utilities; harmless overhead and tree-shaken if unused. |
| `apps/admin/src/components/ui/{dialog,dropdown-menu,select,sheet}.tsx` | `DialogTrigger`, `DialogClose`, `DropdownMenuGroup`, `DropdownMenuSub`, `SelectGroup`, `SheetTrigger`, `SheetClose` | Exported UI primitives without external callers | **Keep** | Standard shadcn/ui compound exports; tree-shaken by Rollup/Vite. |
| `apps/admin/public/sw.js` | Service Worker | Referenced by `NotificationSettingsPage.tsx` | **Keep** | Active Web Push support. |

### 2.2 Backend (`apps/api/src`) & Shared (`packages/shared/src`)

All `.ts` files in `apps/api/src` and `packages/shared/src` are reachable from `server.ts`, `db/schema/index.ts`, `db/pre-migrate-enums.ts`, `db/seed/rbac-seed.ts`, or `scripts/test-email.ts`. No completely dead `.ts` files were found, **but unused exports and asymmetric route mounts exist**:

| Item / Path | Line(s) | Symbol(s) / Route | Classification | Notes |
|---|---|---|---|---|
| `apps/api/src/app.ts` | 97–99 | `/purchase` alias mounting `createPurchasesRouter()` only | **Uncertain** | `/purchases` mounts both `createPurchasesRouter()` and `createPurchasesCrudRouter()`; `/purchase` omits CRUD patch/delete routes. Audit callers before deprecating alias. |
| `apps/api/src/modules/customers/customers.scope.ts` | 244 | `getAccessibleCustomerIdsFilter` | **Safe to delete** (export/fn) | 0 callers in `apps/api`, `packages/shared`, or `apps/admin`. |
| `apps/api/src/modules/notifications/notifications.utils.ts` | 10 | `PRIVILEGED_ADMIN_ROLES` | **Safe to delete** | 0 callers across monorepo. |
| `packages/shared/src/constants/brand.ts` | 1 | `BRAND_COLORS` | **Safe to delete** | 0 callers across monorepo. |
| `packages/shared/src/finance/finance.validators.ts` | 313 | `EXPENSE_STATUS_VALUES` | **Safe to delete** | 0 callers across monorepo. |
| `packages/shared/src/media/media.schema.ts` | 34 | `IMAGE_UPLOAD_MIME_TYPES` | **Safe to delete** | 0 callers across monorepo. |
| `packages/shared/src/notifications/notifications.enums.ts` | 106 | `NOTIFICATION_PRIORITY_RANK` | **Safe to delete** | 0 callers across monorepo. |
| `packages/shared/src/purchases/purchases.validators.ts` | 108 | `delegateApprovalSchema` | **Safe to delete** | 0 callers across monorepo. |
| Multiple shared files (`packages/shared/src/...`) | e.g., `RequestRestoreInput` (`admin.schema.ts:150`), unused types in `documents.schema.ts`, `tasks.types.ts` | Exported-only types/constants | **Safe to clean** | Remove unused internal/legacy type exports after verifying zero external consumers. |
| Internal-only exports (`apps/api/src/...`) | e.g., `db/index.ts:9` (`getPool`), `hr.scope.ts:139,174`, `report-scope.guard.ts:12`, `code-gen.ts:5` | `export` keyword | **Keep function, remove `export`** | Used only inside their defining modules; un-exporting tightens module encapsulation. |
| Test-only exports (`apps/api/src/...`) | e.g., `env.ts:74,94` (`parseEnv`, `resetEnvCache`), `finance.utils.ts:53` (`isValidGstin`), etc. | Exported helpers | **Keep** | Directly unit-tested in `__tests__/`. |

### 2.3 Documentation & Root Directory

- Root files present: `.env.example` (897 B), `.gitignore` (302 B), `.prettierrc` (106 B), `cspell.json` (1,114 B), `eslint.config.mjs` (763 B), `package.json` (1,281 B), `pnpm-lock.yaml` (283.7 KB), `pnpm-workspace.yaml` (94 B), `README.md` (3,946 B), `tsconfig.base.json` (506 B).
- `docs/`: **68 Markdown files** (historical phase prompts/plans/audits from ERP modules). Recommending **Keep** or optional `docs/archive/` organization after user review — do not auto-delete documentation.
- `Revotek_ERP_Documentation/`: **17 files** (legacy/reference documentation). **Keep / Archive decision with user.**

---

## 3. Duplicated Logic & Consolidation Targets

| Duplication Category | Current Locations | Proposed Shared Home | Risk |
|---|---|---|---|
| **INR Currency Formatters (`formatInr` / `INR_FORMATTER`)** | `finance-helpers.ts:1,7`, `inventory-helpers.ts:7,13`, `purchase-helpers.ts:4,10`, `ReportViewerPage.tsx:108`, `AmcBillingPage.tsx:22`, `AmcContractsPage.tsx:130`, `AmcDashboardPage.tsx:33`, `AmcRenewalsPage.tsx:35`, `CrmBadges.tsx:74`, `DashboardOverviewPage.tsx:50`, `CommercialDocumentsPage.tsx:81`, plus inline `toLocaleString('en-IN')` in 11+ pages | `apps/admin/src/lib/formatters.ts` | Low |
| **Date / Timestamp Formatters** | Inline `toLocaleString()` / `toLocaleDateString()` across 15+ Admin, Notification, Report, CRM pages (`AccessRequestsPage.tsx:205`, `UsersManagementPage.tsx:497`, `ExportHistoryPage.tsx:132`, etc.) | `apps/admin/src/lib/formatters.ts` | Low |
| **Browser Blob / CSV Downloads** | `saveBlobDownload` (`record-download.ts:5`), `triggerDownload` (`table-export.ts:16`), `downloadCsvFile` duplicated verbatim in `inventory-helpers.ts:104–126` & `purchase-helpers.ts:103–125`, plus manual `createObjectURL` in 12+ pages | Export shared `saveBlobDownload` & reuse `exportRowsToCsv` from `apps/admin/src/lib/export/table-export.ts` | Low |
| **Frontend `hasAnyPerm`, `formatStatusLabel`, `statusBadgeVariant`** | `finance-helpers.ts`, `inventory-helpers.ts`, `purchase-helpers.ts`, `CrmBadges.tsx` | `apps/admin/src/lib/auth/permissions.tsx` & `apps/admin/src/lib/formatters.ts` | Low |
| **Backend `getActorMeta` / `getMeta`** | Duplicated 15 times across route/controller files (`admin.routes.ts:29`, `amc.controller.ts:34`, `hr.controller.ts:40`, `users.controller.ts`, etc.) | `apps/api/src/shared/http/actor-meta.ts` (or `request-context.ts`) | Low |
| **Backend Pagination `totalPages` Builder** | Duplicated 27 times across services/controllers (`admin.routes.ts`, `hr.service.ts`, `tasks.service.ts`, `users.service.ts`, etc.) | `apps/api/src/shared/http/pagination.ts` | Low |
| **Backend CSV Escaping** | `admin.routes.ts:173–177`, `exporters/csv-exporter.ts:3–10` (missing formula sanitization), `users.service.ts:482–485` (missing formula sanitization) | `apps/api/src/shared/utils/csv.ts` (with unified formula-injection guard) | Low (Fixes security gap too) |
| **Backend Image Fetcher (`fetchImageBufferSafely`)** | `record-export.service.ts:146–159` & `report-branding.helper.ts:18–31` | `apps/api/src/shared/media/remote-image.ts` (with SSRF allowlist & timeout) | Low–Medium |
| **Backend HTML Escaping** | `mailer.ts:230–237` (`escapeHtml`) & `notification-template.service.ts:1–8` (`escapeTemplateHtml`) | `apps/api/src/shared/utils/html.ts` | Low |
| **Backend Sequence Number Advisory Lock Helpers** | `finance.utils.ts:154–171` & `purchases-seed.helper.ts:82–99` | `apps/api/src/shared/db/sequence.ts` | Medium |

---

## 4. Cache & Build Artifact Footprint

Measured on Windows workspace `d:\Revotek-ERP` (no deletions performed):

| Directory / Artifact | Measured Size | Status / Notes |
|---|---|---|
| `node_modules/` (workspace root) | `328.52 MB` | Active pnpm virtual store & links |
| `apps/admin/node_modules/` | `21.70 MB` (`21.67 MB` in `.vite` pre-bundle cache) | `.vite` regenerates on `vite dev` — safe to clear in Phase 4 cache hygiene if stale |
| `apps/api/node_modules/` | `0.03 MB` | Minimal workspace shims |
| `apps/admin/dist/` | `3.66 MB` | Generated on `pnpm build`; ignored by `.gitignore` |
| `apps/api/dist/` | `6.59 MB` | Generated on `pnpm build`; ignored by `.gitignore` |
| `packages/shared/dist/` | `1.47 MB` | Generated on `pnpm build`; ignored by `.gitignore` |
| `coverage/`, `.turbo/`, `.next/` | Absent (`0 MB`) | Not present |

**Note on `.gitignore`**: Root [`.gitignore`](file:///D:/Revotek-ERP/.gitignore) ignores `node_modules`, `dist`, `.vite`, `coverage`, `.turbo`, `.env`, and log files. Ensure `apps/admin/.vite` / `tsconfig.tsbuildinfo` patterns are covered if incremental builds are enabled later.

---

## 5. Largest Source Files Requiring Modularization Review

| App | File | Size | Recommendation (Later Phase — Carefully Scoped) |
|---|---|---|---|
| Admin | [App.tsx](file:///D:/Revotek-ERP/apps/admin/src/App.tsx) | 66.2 KB (1,916 lines) | Split routes into lazy-loaded domain route groups (Phase 5/7) |
| Admin | [TaskDetailDrawerModal.tsx](file:///D:/Revotek-ERP/apps/admin/src/features/tasks/TaskDetailDrawerModal.tsx) | 59.6 KB (1,236 lines) | Split tabs/sub-panels into focused sub-components |
| Admin | [ReportViewerPage.tsx](file:///D:/Revotek-ERP/apps/admin/src/features/reports/ReportViewerPage.tsx) | 43.3 KB (1,166 lines) | Extract export toolbar, filter bar, and chart/table views |
| Admin | [EmployeesPage.tsx](file:///D:/Revotek-ERP/apps/admin/src/features/hr/EmployeesPage.tsx) | 42.0 KB (968 lines) | Extract employee create/edit modal & table columns |
| Admin | [UsersManagementPage.tsx](file:///D:/Revotek-ERP/apps/admin/src/features/admin/UsersManagementPage.tsx) | 41.8 KB (1,145 lines) | Extract user detail drawer, invite modal, and bulk dialogs |
| API | [record-export.service.ts](file:///D:/Revotek-ERP/apps/api/src/modules/exports/record-export.service.ts) | 117.3 KB | Split domain export builders by module + reuse branding helper |
| API | [inventory-ops.repository.ts](file:///D:/Revotek-ERP/apps/api/src/modules/inventory/inventory-ops.repository.ts) | 86.4 KB | Split by subdomain (transfers/issues/stock counts) only if touching inventory |
| API | [hr.repository.ts](file:///D:/Revotek-ERP/apps/api/src/modules/hr/hr.repository.ts) | 80.7 KB | Modularize cleanly only if refactoring HR queries |
