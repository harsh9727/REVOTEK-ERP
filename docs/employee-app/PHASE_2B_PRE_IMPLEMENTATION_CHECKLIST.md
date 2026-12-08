# Revotek ERP — Phase 2B Pre-Implementation Verification & Approval Gate

**Date:** 2026-12-08  
**Gate Scope:** Pre-Phase 2B verification of test failures, Phase 2A security regressions, Admin Web compatibility, RBAC seed synchronization, deployment risks, and Phase 2B implementation dependencies.  
**Execution Status:** Verification completed cleanly. **Phase 2B implementation has NOT started** — awaiting explicit user approval.

---

## 1. Verification Results Summary

| Check | Command | Latest Post-Edit Result | Status |
|---|---|---|---|
| **TypeScript Typecheck** | `pnpm.cmd typecheck` | Exit code `0` across `@revotek/shared`, `@revotek/api`, `@revotek/admin` | **PASS** |
| **Workspace Lint** | `pnpm.cmd lint` (`eslint .`) | Exit code `0` (`0` errors, `0` warnings) | **PASS** |
| **API Security Regression Suite** | `pnpm.cmd --filter @revotek/api exec vitest run src/__tests__/phase2a-security.test.ts` | `1/1` file, `16/16` tests passed | **PASS** |
| **Full API Test Suite** | `pnpm.cmd --filter @revotek/api test` | **`50/50` files passed, `199/199` tests passed** (includes resolved `hr-phase16.test.ts` `8/8` & `amc.test.ts` `3/3`) | **PASS** |
| **Admin Web Test Suite** | `pnpm.cmd --filter @revotek/admin test` | `1/1` file (`App.test.tsx`), `58/58` tests passed | **PASS** |
| **Shared Package Suite** | `pnpm.cmd --filter @revotek/shared test` | `1/1` file (`shared.test.ts`), `5/5` tests passed | **PASS** |
| **RBAC Catalog Verification** | Direct source check (`apps/api/src/db/seed/rbac-catalog.ts:629-641`) | All `19` roles present; `employee` defines `24` permissions (`documents.read` excluded) | **PASS** |
| **Live DB RBAC State (Read-Only)** | `SELECT` check on `revotek_erp` (`roles`, `role_permissions`, `permissions`) | `19` roles in DB; `employee` currently has `25` rows (`has_documents_read: true` stale until sync approved) | **ACTION PENDING APPROVAL** |

---

## 2. Previously Reported API Test Failures — Investigation & Resolution

Both pre-existing failures were reproduced via `pnpm.cmd --filter @revotek/api exec vitest run src/__tests__/hr-phase16.test.ts src/__tests__/amc.test.ts`, confirmed unrelated to Phase 2A changes (`git log` verified zero Phase 2A edits touched `notifications/*`, `amc/*`, `hr-phase16.test.ts`, or `amc.test.ts`), and resolved with minimal, non-weakening fixes:

### A. `hr-phase16.test.ts:413`
- **Reproduced Failure:** `AssertionError: expected undefined to be true` at `expect(passedCategories?.has('task')).toBe(true)`.
- **Affected by Phase 2A?** **No.** Pre-existing test/signature drift from Notification Enterprise refactoring.
- **Root Cause:** `notifications.routes.ts:188-195` invokes `notificationsRepository.listFeed(auth.user.id, { ...query, scope: effectiveScope, allowedCategories, permissions, roleCodes, canViewAll })` (2 arguments, with `allowedCategories` inside arg `[1]`). `hr-phase16.test.ts:412` still inspected legacy positional arg `[2]` (`mock.calls[0]?.[2]`), yielding `undefined`.
- **Safe Scoped Fix Applied (`apps/api/src/__tests__/hr-phase16.test.ts:412`):** Changed mock inspection from `mock.calls[0]?.[2]` to `mock.calls[0]?.[1]?.allowedCategories`. All assertions (`has('task') === true`, `has('hr') === false`, `has('finance') === false`) remain unchanged.
- **Verification Status:** `hr-phase16.test.ts` passes **`8/8`**.

### B. `amc.test.ts:77`
- **Reproduced Failure:** `AssertionError: expected 422 to be 400` on `POST /api/v1/amc/contracts` with `startDate: '2026-12-01'`, `endDate: '2026-11-01'`.
- **Affected by Phase 2A?** **No.** Pre-existing discrepancy between Zod validation and an older test expectation.
- **Root Cause:** `amc.controller.ts:79` parses `req.body` with `createAmcContractSchema` (`packages/shared/src/amc/amc.validators.ts:103-106`), whose `.refine((d) => d.endDate >= d.startDate)` rejects `endDate < startDate` via `ZodError` -> `422 VALIDATION_ERROR` (`error-handler.ts:17-30`) before reaching `amcService.createContract` (`amc.service.ts:69`, `startDate >= endDate` -> `400 BadRequestError`). Removing the `.refine` rule from `packages/shared` would break shared form/client validation.
- **Safe Scoped Fix Applied (`apps/api/src/__tests__/amc.test.ts:77-96`):** Aligned the `endDate < startDate` check to assert `422` + `error.code === 'VALIDATION_ERROR'`, and added a same-day (`startDate === endDate`) request confirming `amcService.createContract` still returns `400` (`"after start date"`). Both validation layers are now tested without weakening behavior.
- **Verification Status:** `amc.test.ts` passes **`3/3`**.

---

## 3. RBAC Seed Verification & Safe Idempotent Synchronization Procedure

### Verification Findings
1. **Catalog Verified:** `apps/api/src/db/seed/rbac-catalog.ts:629-641` confirms the `employee` role now lists `24` permissions and does **not** contain `'documents.read'` (`'dms.read'` and `'dms.create'` remain intact for DMS access).
2. **Seed Script Behavior Verified (`apps/api/src/db/seed/rbac-seed.ts:97-108`):** `seedRbacAndAdmin()` loops over `targetCodes` and runs `insert(rolePermissions)...onConflictDoNothing()`. It **adds new grants only** and **never deletes revoked catalog grants** from existing `role_permissions` rows.
3. **Live Database State (Read-Only Check on `revotek_erp`):** `employee` currently has `25` rows in `role_permissions`, including `documents.read` (`has_documents_read: true`).
4. **Runtime Defense-in-Depth:** Even before database sync, `documents.service.ts` (`resolveDocumentListScope` and `assertCanAccessCommercialDocument`) enforces server-side `403 ForbiddenError` on commercial `/api/v1/documents/*` routes for generic `employee` users. However, `/api/v1/auth/me` and Admin UI Role Matrix will still reflect `documents.read` on `employee` until synchronized.
5. **Approval Guard:** No database permissions were modified during this verification step.

### Safe Idempotent Sync Procedure (Execute Only Upon Explicit Approval)

**Option A — Surgical Single-Grant Sync (Recommended for Production / Shared DBs — preserves any intentional admin customizations to other roles):**
1. Backup / snapshot check `role_permissions` rows for `employee`.
2. Preview the target row before deletion (read-only):
   ```sql
   SELECT r.code AS role_code, p.code AS permission_code
   FROM role_permissions rp
   JOIN roles r ON r.id = rp.role_id
   JOIN permissions p ON p.id = rp.permission_id
   WHERE r.code = 'employee' AND p.code = 'documents.read';
   ```
3. Run the idempotent transaction (safe to run multiple times; affects only `(employee, documents.read)` and leaves all custom roles untouched):
   ```sql
   BEGIN;

   DELETE FROM role_permissions rp
   USING roles r, permissions p
   WHERE rp.role_id = r.id
     AND rp.permission_id = p.id
     AND r.code = 'employee'
     AND p.code = 'documents.read';

   COMMIT;
   ```
4. Re-verify read-only: confirm `SELECT COUNT(*)` for `(employee, documents.read)` returns `0` (and `employee` has `24` seeded permissions).

**Option B — System-Role Catalog Reconciler Update to `rbac-seed.ts` (Optional for Dev/CI Environments):**
- Update `rbac-seed.ts` for `roleDef.isSystem === true && roleDef.permissionCodes[0] !== '*'` to remove any `role_permissions` entries whose permission code is no longer in `roleDef.permissionCodes` (excluding `ceo_super_admin` wildcard), **only** after confirming production admins do not customize built-in system roles directly in UI without updating `rbac-catalog.ts`.

---

## 4. Remaining Deployment Risks (Reviewed from Phase 2A Report)

1. **Stale `documents.read` DB Grant on `employee` Until Sync Runs:** Mitigated at runtime by `documents.service.ts`, but `/auth/me` permission lists and UI role matrix remain inconsistent until the approved SQL sync runs.
2. **Mobile Token Delivery Missing (`HIGH-06`):** `POST /api/v1/auth/login` still returns cookie-only sessions without JSON `accessToken` / rotating `refreshToken`; blocks mobile app authentication until Phase 2B.
3. **iOS Push Notification Drop (`MEDIUM-07`):** `notification-dispatcher.service.ts:330` still filters `platform = 'android'` only and lacks native Expo/FCM/APNs transport (deferred to Phase 2B).
4. **Audit Log Metadata Gaps (`LOW-03`):** `audit_logs.user_agent` and `audit_logs.module` remain null on `recordAuditEvent` inserts (Phase 2B observability enhancement).
5. **In-Memory Rate-Limit Store & SMTP `503` Oracle:** `express-rate-limit` uses in-memory storage (sufficient for single-node API; requires Redis store before multi-instance horizontal scaling). Password reset SMTP failures still return `503` per `auth-rbac.test.ts:312` contract, mitigated by `5 req / 15m` per-email OTP rate limits.

---

## 5. Phase 2B Implementation Dependency Checklist

Verify all items below are ready/approved before starting **Phase 2B (Database & Core Mobile API Foundations)**:

### Prerequisite Approvals & Database Readiness
- [ ] User approval received to begin Phase 2B.
- [ ] User approval received to run the idempotent RBAC sync (`DELETE` stale `documents.read` on `employee` role) on dev/staging/prod databases.
- [ ] PostgreSQL backup/snapshot verified prior to Phase 2B additive Drizzle migrations.

### Schema & Additive Migration Targets (Confirmed from `PHASE_1_FINAL_AUDIT_REPORT.md`)
- [ ] Extend `user_sessions`: `refresh_token_hash`, `refresh_expires_at`, `device_id` (+ device metadata).
- [ ] Extend `sites`: `latitude`, `longitude`, `geofence_radius_meters`.
- [ ] Extend `notification_user_devices`: `device_id`, `os_version`, `device_model` + deduplication constraint/index.
- [ ] Add `action_location_events` table (foreground action-based GPS, accuracy, `capturedAt`, `isMockLocation`, Haversine distance flags).
- [ ] Add `mobile_idempotency_keys` table (offline mutation replay deduplication).
- [ ] Confirm product scope for optional tables (`company_announcements` + `announcement_reads`, `hr_employee_requests`) before generating migrations.

### Backend API & Domain Fixes Scoped for Phase 2B
- [ ] Mobile opt-in Auth (`POST /api/v1/auth/login` returning `accessToken` + rotating `refreshToken` + `employee` metadata for mobile clients, `POST /api/v1/auth/refresh`, phone/employeeCode login, preserve Web `HttpOnly` cookie compatibility).
- [ ] `Idempotency-Key` middleware for attendance, task, visit, and expense mutations.
- [ ] Push notification fixes: support `inArray(platform, ['android', 'ios'])` in `notification-dispatcher.service.ts:330`, Expo/FCM/APNs dispatch in `notification-providers.ts`, and push routing from `tasks.scope.ts`.
- [ ] Missing mobile self-service endpoints: `/dashboard/my`, `PATCH /hr/me`, `/attendance/me/today`, `/attendance/me/check-in`, `/attendance/me/check-out`, `/finance/expenses/my`, `/payroll/my-structure|advances|loans`, `GET /amc/visits/:visitId`, `GET /customers/sites/:id`, `GET /customers/elevators/:id`, Visit Service Report PDF, `GET/PATCH/DELETE` task comments.
- [ ] Field-execution & lifecycle bug fixes: half-day leave check-in `409` collision fix, `reviewCorrectionRequest` metrics recalculation, `generateDueRecurringAndAmcTasks` scheduling (`status = 'assigned'`, `linked_task_id`, `server.ts` scheduler hook), bidirectional `tasks -> amc_visits` sync (`technicianSummary`, `elevatorConditionOnExit`, `customerConfirmed`, `verified`).
- [ ] Offline telemetry & upload readiness: client `capturedAt` bounds validation, delta `updatedAfter` support, and review/configuration of `< 500 KB` image upload limit vs deterministic client compression.

### Environment & External Credentials (Ops / Infrastructure)
- [ ] Expo Push / Firebase (`FCM v1` service account) & Apple (`APNs` key) credentials provisioned for push notification integration testing.
- [ ] Target `sites` geocoding/lat-lng rollout plan agreed (advisory `site_coords_missing` mode initially).

---

**Gate Status:** All pre-implementation checks are complete and green (`199/199` API, `58/58` Admin, `5/5` Shared, `typecheck`, `lint`). Stopping here and awaiting explicit user approval for RBAC DB synchronization and Phase 2B implementation.
