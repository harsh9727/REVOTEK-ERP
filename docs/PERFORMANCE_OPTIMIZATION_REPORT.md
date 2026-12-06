# Revotek ERP — Performance Optimization Report

**Audit Phase:** Phase 1 (Static Code, Query Pattern, & Build Baseline Audit)  
**Date:** 2026-12-06  
**Scope:** Backend Express & Drizzle/PostgreSQL queries (`apps/api`), Frontend React rendering & network fetching (`apps/admin`).

---

## 1. Measurement Disclosure (Baseline Status)

| Metric Category | Baseline Value | Measurement Status |
|---|---|---|
| `@revotek/shared` build (`tsc`) | `3.66s` | Observed in Phase 1 |
| `@revotek/api` build (`tsc`) | `33.24s` | Observed in Phase 1 |
| `@revotek/admin` Vite production build | `23.95s` (`2,730` modules) | Observed in Phase 1 |
| `@revotek/admin` main JS bundle (`index-*.js`) | `2,845,439 B` (`707.61 kB` gzip) | Observed in Phase 1 |
| Live HTTP API latency (`p50` / `p95`) | Not measured | Live HTTP load/runtime profiling not executed in Phase 1 |
| Live PostgreSQL `EXPLAIN ANALYZE` query plans | Not measured | Live DB profiling not executed in Phase 1 |

---

## 2. Backend Performance Bottlenecks (`apps/api`)

### P1 — Buggy Unfiltered Full-Table Scan (`users`) in Admin Backups
- **Location:** [admin-operations.service.ts#L118-L128](file:///D:/Revotek-ERP/apps/api/src/modules/admin/admin-operations.service.ts#L118-L128)
- **Observed Code:** Collects `userIds` from `backupHistory` rows, checks `userIds.length > 0`, and then executes:
  ```ts
  await db.select({ id: users.id, fullName: users.fullName }).from(users)
  ```
  **missing** `.where(inArray(users.id, userIds))` — loading every row in `users` on every backup list request.
- **Fix (Phase 7):** Add `.where(inArray(users.id, userIds))`.

### P2 — Per-Request Auth Middleware Query Overhead (3–4 DB Queries per Request)
- **Location:** `apps/api/src/middleware/auth.ts:54,70-72`
- **Observed Behavior:** Every authenticated API request executes `findActiveSessionContext`, `getUserRolesAndPermissions` (`userRoles`/`roles`/`rolePermissions`/`permissions`), AND `adminSecurityService.getSecurityPolicy()` (`system_settings` table) sequentially with no in-memory TTL cache.
- **Fix (Phase 7):** Cache `securityPolicy` and role-to-permission mappings with short TTL (e.g., 30–60s) + explicit cache invalidation whenever roles/permissions/security settings are mutated. Avoid per-request `getSecurityPolicy()` DB hits on non-session-mutating requests.

### P3 — Database Pool & Drizzle Initialization Gaps
- **Location:** [apps/api/src/db/index.ts#L9-L24](file:///D:/Revotek-ERP/apps/api/src/db/index.ts#L9-L24)
- **Observed Issues:**
  1. `getPool()` creates a singleton `pg.Pool` without `poolInstance.on('error', ...)` — an idle connection drop can throw an unhandled error event.
  2. `getPool()` does not set `statement_timeout` / `query_timeout` safeguards against runaway report queries.
  3. `getDb()` calls `drizzle(getPool(), { schema })` on every call instead of memoizing the Drizzle instance alongside `poolInstance`.
- **Fix (Phase 7):** Memoize `dbInstance`, attach a Pino error listener to `poolInstance`, and apply safe default query timeouts.

### P4 — Unbounded `SELECT *` & In-Memory Filtering in Report Adapters
- **Locations:**
  - `apps/api/src/modules/reports/adapters/supply-finance-gov.adapter.ts:178,1014,1050,1246,1262,1299` (`amcVisits`, `notifications`, `loginEvents`, `securityEvents`, `backupHistory`, `auditLogs`)
  - `apps/api/src/modules/reports/adapters/operations-crm.adapter.ts:45,98,170,221,419,479,521,645,785,842` (`taskSiteVisits`, `customerPayments`, `elevatorServiceHistory`, `serviceComplaints`)
- **Observed Impact:** Several report adapters select full columns without `WHERE` pushdown or row limits and filter/aggregate in Node.js memory — high memory pressure as audit/visit/notification tables grow.
- **Fix (Phase 7):** Push date range & status filters into PostgreSQL `WHERE` clauses, project needed columns explicitly, and enforce safe max-row/timeout caps.

### P5 — Sequential N+1 Queries & Unstreamed Bulk ZIP Fetching
- **Locations:**
  - `apps/api/src/modules/dms/dms.service.ts:274-316` (`bulkDownloadZip` — runs per-document `findRawById`, `loadDmsGrantOverlayForDocuments(scope, [raw.id])` inside loop, `fetch(signed.signedUrl)` with no fetch timeout/size limit, and buffers the entire ZIP in RAM).
  - Sequential `await` loops in `access-requests.service.ts:490-519`, `amc.repository.ts:954-1055`, `tasks-field.repository.ts:1386-1555`, `notification-dispatcher.service.ts:148-356`, `notification-scheduler.service.ts:46-330`, `payroll.repository.ts:973-1020`, `purchases-ops.repository.ts:185-210`.
- **Fix (Phase 7):** Batch `loadDmsGrantOverlayForDocuments(scope, docIds)` before looping, add `AbortSignal.timeout` + size guard on remote fetches, and convert hot N+1 DB lookups into batched `inArray` / bulk updates carefully without changing business semantics.

### P6 — Missing PostgreSQL Foreign-Key & Filter Indexes (`apps/api/src/db/schema/*.ts`)
- **Observed Gaps:** Child & log tables lacking leading indexes on high-cardinality FK/join columns:
  - `payroll.ts`: `payroll_items.payrollRunId`, `salary_advances.employeeId`, `employee_loans.employeeId`
  - `purchases.ts`: `purchase_order_items.purchaseOrderId`, `goods_receipt_items.goodsReceiptId`, and header FK columns (`purchase_requests`, `purchase_orders`, `goods_receipts`, `supplier_invoices`)
  - `amc.ts`: `amc_contract_elevators.elevatorId`, `amc_visits.elevatorId`
  - `documents.ts`: `commercial_documents.siteId`, `leadId`
  - `notifications-ops.ts`: `notification_delivery_logs.recipientUserId`, `notification_user_devices.userId`
  - `tasks.ts` / `tasks-field.ts` / `dms.ts`: several child FK columns
- **Rule:** Add missing indexes via an **additive** Drizzle migration only if/when schema additions are approved (never delete or alter historical migrations!).

---

## 3. Frontend Performance Bottlenecks (`apps/admin`)

### F1 — Eager Import of All 138 Pages in `App.tsx`
- Covered in detail in [BUNDLE_SIZE_ANALYSIS.md](file:///D:/Revotek-ERP/docs/BUNDLE_SIZE_ANALYSIS.md) — **2,778.75 kB** (`707.61 kB` gzip) initial JS parse/eval cost on every route load.

### F2 — Redundant Notification Polling Alongside Active SSE Stream
- **Location:** `apps/admin/src/components/layout/Header.tsx:70-84` & [useNotificationStream.ts](file:///D:/Revotek-ERP/apps/admin/src/features/notifications/useNotificationStream.ts)
- **Observed Behavior:** `Header.tsx` keeps an active `EventSource('/api/v1/notifications/stream')` subscription that immediately invalidates `['notifications']` on events, **AND** still configures `refetchInterval: 30_000` on `notificationsQuery`.
- **Fix (Phase 7):** Rely on SSE push + window focus/reconnect invalidation (or increase fallback poll to e.g. `120_000`–`300_000`ms only when SSE is disconnected).

### F3 — Inline `filterConfig` / `statusOptions` Array Literals Causing `DataTable` Re-computations
- **Locations:** 19+ list pages (`AccessRequestsPage.tsx:251`, `AuditLogsPage.tsx:160`, `UsersManagementPage.tsx:565`, `LeaveManagementPage.tsx:302`, `ExpensesPage.tsx:328`, `MonthlyPayrollPage.tsx:464`, etc.) + `DataTable.tsx:217-240, 316-367, 465, 475` + `useDataTableFilters.ts:97-125`.
- **Observed Impact:** Fresh array literals recreated on every parent state update trigger `mergedFilterConfigs` recomputation, chip/callback recreation, and full `processedRows` client-side filter/sort recalculation + toolbar `.map(...)` allocations.
- **Fix (Phase 7):** Hoist static `filterConfig`/`statusOptions` constants outside components (or `useMemo`) and memoize `DataTableToolbar` / derived props inside `DataTable.tsx`.

### F4 — Root Layout & Dashboard Re-renders
- `App.tsx` does not wrap routes in `ErrorBoundary` or `Suspense`; long-page modals/drawers (up to 1,236 lines) re-render full forms when local state toggles unless sub-sections are split.
