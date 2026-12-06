# Revotek ERP — Architecture Improvement Plan

**Audit Phase:** Phase 1 Complete (Awaiting Review & Approval Before Refactoring)  
**Date:** 2026-12-06  
**Guiding Rule:** Preserve existing stack (React 19 + Vite + Express 5 + Drizzle/PostgreSQL + Cloudinary + pnpm), preserve all ERP workflows/routes/permissions, and never split files purely to inflate file counts.

---

## 1. Comparison: Existing Structure vs Recommended Component Standards

### Frontend (`apps/admin/src`)
- **What Already Works Well:** Strict `tsconfig` + ESLint, centralized `AppProviders`, route-level `React.lazy` splitting + vendor chunks, Zod-validated `clientEnv`, centralized `apiClient` with CSRF handling, and rich `DataTable` + `DataTableFilterDrawer` + `FormFields` abstractions.
- **Architectural Gaps vs Target Standard:**
  1. `App.tsx` is a single **2,297-line** file declaring `142+` lazy imports and `216` `<Route>` entries alongside a separate `IMPLEMENTED_PATHS` set that duplicates `NAV_MODULES`.
  2. Hooks & helpers are scattered across `src/hooks/` (`2` files), `components/shared/useCrudHelpers.ts`, `components/shared/FormFields.tsx`, and `features/notifications/` instead of consolidated cleanly under `src/hooks/` and `src/lib/`.
  3. **Zero custom API query/mutation hooks per module** (`156` feature files call `apiGet`/`useQuery` directly with unstandardized query keys, and Inventory calls nonexistent `GET /employees` instead of `/hr/employees`).
  4. **Monolithic feature modals/pages:** Top 10 feature files span **712 to 1,174 lines** (`TaskDetailDrawerModal`, `ReportViewerPage`, `UsersManagementPage`, `EmployeesPage`, `AmcContractsPage`, `Customer360Modal`, `LeadDetailModal`, `RecruitmentPage`, `DmsDocumentDetailModal`, `CustomersPage`).
  5. **Complaint & Service Management** lacks a dedicated operational queue/list page (spread across a create modal in `tasks/` and read-only tabs in `customers/` & `amc/`).

### Backend (`apps/api/src`)
- **What Already Works Well:** Clear modular monolith under `modules/*`, Zod contract sharing with `@revotek/shared`, per-module `*.scope.ts` IDOR/field-masking guards, transactional Drizzle writes (`140+` `db.transaction` blocks), structured Pino logging with request IDs, and robust `audit.service.ts`.
- **Architectural Gaps vs Target Standard:**
  1. `admin.routes.ts` (`41` routes) and `notifications.routes.ts` (`41` routes) skip the standard `*.controller.ts` layer used by the other `21` modules.
  2. `actor-meta.ts` (`getActorMeta` + `buildPaginationMeta`) exists, yet **14 other modules** still duplicate local `getActorMeta`/`getMeta` helpers and **27 list methods** duplicate pagination math.
  3. **Circular module dependencies** (`admin ↔ auth`, `amc ↔ tasks`, `notifications ↔ amc/inventory/purchases`).
  4. Multiple list endpoints lack pagination envelopes, and high-volume child FK columns across `purchases`, `payroll`, `inventory`, `finance`, `amc`, and `admin` lack database indexes.

---

## 2. Prioritized Improvement Backlog

### Priority 1 — Critical / Bugs & Security Gaps (High Impact, Low–Medium Risk)

| ID | Problem Found | Location | Recommended Fix | Estimated Benefit |
|---|---|---|---|---|
| **IMP-01** | Inventory UI calls `GET /employees`, which does not exist (`hr.routes.ts` mounts at `/hr/employees`) | `InventoryMaterialIssuesPage.tsx`, `InventorySetupPage.tsx`, `InventoryToolsPage.tsx` | Switch calls to `GET /hr/employees` cleanly | Fixes broken employee dropdowns in Inventory module |
| **IMP-02** | `/admin/access-requests` route in `App.tsx` lacks `<RequirePermission>` wrapper | [App.tsx](file:///D:/Revotek-ERP/apps/admin/src/App.tsx) | Evaluate intended access (`admin.read` vs self-service access requests); if self-service is allowed for all employees, document intentionally; otherwise add `<RequirePermission>` | Clear, intentional access control |
| **IMP-03** | Unindexed high-traffic PostgreSQL FK columns | `purchases*`, `payroll`, `inventory-ops`, `amc`, `documents`, `admin` schemas | Generate one **additive** Drizzle migration creating missing FK B-tree indexes | Faster joins/lookups on POs, GRNs, payroll items, and stock movements |
| **IMP-04** | Direct Axios call bypassing error normalizer (`extractApiError`) | `DocumentLibraryPage.tsx:204` (`apiClient.post(..., { responseType: 'blob' })`) | Add `apiPostBlob(url, body)` in `lib/api/client.ts` | Consistent error messages on ZIP export failures |

### Priority 2 — Coupling, Circular Dependencies & Modularity (Medium Priority, Low–Medium Risk)

| ID | Problem Found | Location | Recommended Fix | Estimated Benefit |
|---|---|---|---|---|
| **IMP-05** | Monolithic `App.tsx` (`2,297` lines) | `apps/admin/src/App.tsx` | Split route definitions into per-domain route arrays/modules (`src/routes/*.tsx` or `app/routes/`) and derive fallback checks cleanly | Easy route maintenance & clean code reviews |
| **IMP-06** | Layer inversions (`Header → features/notifications`, `record-download → DownloadFormatDialog`, `customers → CrmBadges`) | `Header.tsx`, `record-download.ts`, 6 files in `features/customers/` | Move `useNotificationStream` to `src/hooks/`, `notification-helpers` to `src/lib/`, `RecordDownloadFormat` to `@revotek/shared`, and point `customers/` to `lib/formatters.ts` | Clean acyclic frontend architecture |
| **IMP-07** | `DataTable.tsx` ↔ `DataTableActions.tsx` type cycle, render-time ref mutations & per-row `TooltipProvider` | `DataTable.tsx`, `DataTableActions.tsx`, `DataTableSearch.tsx` | Extract `table-types.ts`, move ref sync into `useEffect`, remove redundant `<TooltipProvider>` from `DataTableToolbar` & `DataTableActions` | Cleaner React 19 concurrent safety & lighter table rendering |
| **IMP-08** | Backend circular deps (`admin ↔ auth`, `amc ↔ tasks`, `notifications ↔ amc/inventory/purchases`) | `apps/api/src/modules/*` | Extract shared `auth.context.ts` out to `shared/auth/`, introduce domain event/reminder registration so `notifications` does not import domain repos | Cleaner backend module boundaries |
| **IMP-09** | `14` backend controllers duplicate `getActorMeta`; `27` methods duplicate `pagination` calculation | `apps/api/src/modules/*` | Gradually migrate all modules onto shared [actor-meta.ts](file:///D:/Revotek-ERP/apps/api/src/shared/http/actor-meta.ts) | Removes boilerplate across 14 controllers & services |
| **IMP-10** | Split `admin.routes.ts` & `notifications.routes.ts` inline handlers into controllers | `admin.routes.ts`, `notifications.routes.ts` | Extract `admin.controller.ts` & `notifications.controller.ts` matching the other 21 modules | Uniform backend layering |

### Priority 3 — Oversized Files, UX Consistency & Schema Hygiene (Medium–Low Priority)

| ID | Problem Found | Location | Recommended Fix | Estimated Benefit |
|---|---|---|---|---|
| **IMP-11** | Monolithic `TaskDetailDrawerModal.tsx` (`1,174` lines), `ReportViewerPage.tsx` (`1,112`), `UsersManagementPage.tsx` (`1,094`), `EmployeesPage.tsx` (`923`), `Customer360Modal.tsx` (`816`) | `features/tasks`, `reports`, `admin`, `hr`, `customers` | Decompose into tab panels + custom `use*Mutations` hooks | Much simpler testing & maintenance |
| **IMP-12** | Fragmented Complaint & Service Desk UI | `ServiceComplaintModal` (`tasks/`) + read-only tabs | Build dedicated `/service/complaints` operational queue + SLA status tracking using existing `service_complaints` backend table | Closes functional visibility gap for Elevator Service |
| **IMP-13** | Raw `<select>` controls (`42` files) + duplicated KPI cards + ad-hoc `filterConfig` omission (`56/94` tables) | Across `features/*` | Standardize KPI cards (`KpiStatCard`), gradually migrate raw `<select>` to UI `<Select>` / `SelectField`, and add `NotFoundPage` + 401 interceptor | Uniform UI, accessibility, and graceful session expiry |
| **IMP-14** | `@revotek/shared` duplicate `isoDateSchema` / `optionalUuidSchema` & `password` rule drift | `packages/shared/src/*` | Extract shared `common.validators.ts` and unify password rules between `auth.schema.ts` and `rbac.schema.ts` | Single consistent validation rule set |
| **IMP-15** | Multi-instance scheduler locking (`server.ts` 60s `setInterval`) | `server.ts`, `notification-scheduler.service.ts`, `report-scheduler.service.ts` | Wrap periodic scheduler ticks in PostgreSQL advisory lock (`pg_try_advisory_lock`) if deploying >1 API replica | Prevents duplicate emails/digest runs in scaled deployments |

---

## 3. Controlled Implementation Phases (Post-Approval Roadmap)

1. **Phase 2 — Architecture Review (Current Next Step):** User reviews this 10-document architecture pack and confirms priorities / scope exclusions (e.g., whether to include Complaint Desk UI or DB index migration).
2. **Phase 3A — High-Priority Fixes & Boundary Cleanup (Low Risk):** Fix Inventory `/hr/employees` lookup, `apiPostBlob`, FE layer inversions (`Header`, `customers -> lib/formatters`, `DataTable` cycle/hooks), missing `404` page + `401` interceptor, and shared `@revotek/shared` common validators.
3. **Phase 3B — Backend Layering & Decoupling:** Adopt shared `getActorMeta`/`buildPaginationMeta`, break `admin ↔ auth` & `notifications ↔ domain` cycles, extract `admin.controller.ts`/`notifications.controller.ts`, and add optional additive FK index migration.
4. **Phase 3C — Monolith Decomposition (Targeted Modules):** Split `TaskDetailDrawerModal`, `UsersManagementPage`, `ReportViewerPage`, `EmployeesPage`, `Customer360Modal`, and `App.tsx` route groups without altering routes or contracts.
5. **Phase 4 — Verification & Regression:** Full sequential `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`, and API/RBAC/DB compatibility verification.
