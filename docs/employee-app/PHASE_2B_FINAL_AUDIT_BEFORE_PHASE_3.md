# Revotek ERP — Phase 2B Final Independent Audit Before Phase 3

**Audit Date:** 2026-12-08  
**Audit Scope:** Independent read-only audit of deliverables, codebase (`apps/api`, `packages/shared`, `apps/admin`), and PostgreSQL (`revotek_erp`) prior to Phase 3 (`apps/employee-mobile`).  
**Constraints Respected:** Zero source code, configuration, migration, or database mutations were made during this audit; `apps/employee-mobile` was not created.

---

## 1. Executive Summary

- **Final Readiness Status:** **READY WITH CONDITIONS**
- **Summary Assessment:** The database migration (`0034`), backup archive, RBAC sync (`employee`: 24 permissions, `documents.read` removed), Web Admin regression suite (`58/58`), Shared package tests (`5/5`), build/lint/typecheck gates, and API test suite (`205/205`) all passed cleanly. All claimed mobile endpoints, self-service scoping, Zod schemas, action GPS capture, Expo Push wiring, and PDF generation exist in code.
- **Why Conditions Apply Before Phase 3 Go-Live:** Independent code and lifecycle inspection uncovered **3 High** and **5 Medium** gaps that would break or weaken real mobile client sessions in production if unaddressed—most critically:
  1. **HIGH-01:** `adminSecurityService.cleanupExpiredAuthRecords()` revokes active mobile sessions every 60 seconds once the 2-hour `expires_at` passes, causing legitimate `POST /api/v1/auth/refresh` requests to trigger false-positive token reuse revocation across all devices.
  2. **HIGH-02:** `authRepository.rotateMobileSessionToken()` overwrites `refresh_token_hash` without atomic compare-and-swap or consumed-token history, leaving a concurrent refresh race condition and preventing reuse detection for rotated tokens.
  3. **HIGH-03:** `phase2b-mobile.test.ts` and the API suite are mocked HTTP/unit tests against synthetic `revotek_erp_test` rather than live PostgreSQL integration tests.

---

## 2. Phase 2B Feature-by-Feature Verification Matrix

| Feature / Deliverable | Classification | Verification Evidence & Notes |
|---|---|---|
| Pre-migration PostgreSQL backup (`0034` baseline) | **Implemented and verified** | `C:\Users\Infinity\Revotek-ERP-Backups\revotek_erp_pre_phase2b_2026-12-08T07-19-38-518Z.dump` verified (`980,944` bytes, exact SHA-256 match, `pg_restore --list` exit code `0`, `1,726` lines). Full restore drill not performed. |
| Surgical RBAC sync (`employee` loses `documents.read`) | **Implemented and verified** | Queried `revotek_erp`: `employee` has `24` permissions (`hasDocumentsRead: false`); remaining 18 roles preserved cleanly. |
| Additive DB schema & migration `0034` | **Implemented and verified** | `drizzle.__drizzle_migrations` row `id=35`, `created_at=1796714738924` matches `_journal.json` `0034_phase2b_mobile_foundations`. Columns, FKs, indexes match Drizzle schema. |
| Mobile login (`email`/`identifier`), Bearer tokens & Web cookie compatibility | **Implemented but not live-DB integration-tested** | Code verified (`auth.routes.ts`, `auth.controller.ts`, `auth.service.ts`, `middleware/auth.ts`); HTTP unit tests pass (`6/6` mobile, `58/58` web). |
| Refresh token rotation & reuse detection (`POST /auth/refresh`) | **Partially implemented** | Happy-path & manually revoked reuse paths work in unit tests, **but** blocked in production by **HIGH-01** (60s cleanup kills sessions) and **HIGH-02** (non-atomic overwrite & rotated token reuse blind spot). |
| Device session list/revoke & `logout-all` | **Implemented but not live-DB integration-tested** | `/auth/sessions`, `DELETE /auth/sessions/:sessionId`, `POST /auth/logout-all` verified in `auth.repository.ts`, `auth.service.ts`, and mocked `phase2b-mobile.test.ts`. |
| Employee Home Dashboard (`GET /dashboard/my`) | **Implemented but not live-DB integration-tested** | Verified `dashboard.repository.ts`, `dashboard.service.ts`, `dashboard.routes.ts` (`requireAuth`) and mocked test. |
| Self-Service Profile Update (`PATCH /hr/me`) | **Implemented but not live-DB integration-tested** | Verified `.strict()` Zod allowlist (`updateMyHrProfileSchema`) + `mediaAssets` ownership check (`hr.repository.ts`) + `hr.service.ts`. |
| Expense & Payroll Self-Service (`/finance/expenses/my`, `/payroll/my-*`) | **Implemented but not live-DB integration-tested** | Endpoints enforce own user/employee ID cleanly. Note **MEDIUM-04**: `employee` lacks `finance.expense.submit` & `expenses.read` for creating new expenses/listing categories. |
| Attendance Self-Service (`/attendance/me/today|check-in|check-out`), half-day fix, field GPS & correction metrics | **Implemented but not live-DB integration-tested** | Verified in `attendance.service.ts` & `attendance.repository.ts` + mocked test (`half_day`, `fieldVisitGpsRequired`, `expectedUpdatedAt` `409`). Concurrent un-keyed punch still hits PG `23505` (`500`). |
| Task Self-Service (`GET /tasks/my`), Comments `GET/PATCH/DELETE`, Optimistic Locks | **Implemented but not live-DB integration-tested** | Verified `tasks.routes.ts`, `tasks.service.ts`, `tasks.repository.ts` (`isNull(deletedAt)`, author/admin check, `expectedUpdatedAt`). Note **MEDIUM-02** on concurrent `completeWork`. |
| Scoped Site & Elevator Detail (`GET /customers/sites/:siteId`, `/elevators/:elevatorId`) | **Implemented but not live-DB integration-tested** | Verified `customers.service.ts` & `customers.scope.ts` record-level + technician assignment checks. |
| AMC Visit Detail, PDF & `tasks <-> amc_visits` Sync | **Implemented but not live-DB integration-tested** | Verified `amc.routes.ts`, `amc.service.ts`, `amc-visit-pdf.ts`, `tasks-field.repository.ts` (`completeWork`, `recordCustomerConfirmation`), `tasks.repository.ts` (`verified`). |
| Background Recurring/AMC Task Scheduler (`server.ts` + `generateDueRecurringAndAmcTasks`) | **Partially implemented** | Sets `status: 'assigned'` and writes `amcVisits.linkedTaskId`, **but** lacks PG advisory lock / unique index on `tasks.amc_visit_id` (**MEDIUM-01**). |
| Action-Based Foreground GPS (`action_location_events`) | **Implemented but not live-DB integration-tested** | Haversine distance, `site_coords_missing`, `capturedAt` bounds (`<=5m` future, `<=30d` past), mock flag audit (`location.service.ts`). |
| Offline `Idempotency-Key` Middleware (`mobile_idempotency_keys`) | **Implemented but not live-DB integration-tested** | Atomic `INSERT ... ON CONFLICT DO NOTHING`, payload SHA-256 check (`409` mismatch), `X-Idempotent-Replay: true` replay, stale expired-key pruning missing (**MEDIUM-05**). |
| Audit Context (`user_agent`, `module` via `AsyncLocalStorage`) | **Implemented but not live-DB integration-tested** | `request-context.ts`, `request-id.ts`, `audit.service.ts` verified in code (`recordAuditEvent` is mocked in unit tests). |
| Android & iOS Push + Expo Push Dispatch | **Blocked by external credentials** | Fixed `inArray(platform, ['android', 'ios'])`, deduplicated `deviceId`, added Expo Push API (`exp.host/--/api/v2/push/send`) & `tasks.scope.ts` bridge; live delivery requires real device tokens + `EXPO_ACCESS_TOKEN` / `MOBILE_PUSH_*` + `mobilePushEnabled=true`. |
| Delta Sync (`updatedAfter`) & OpenAPI Docs | **Implemented and verified** | `updatedAfter` wired on `/tasks`, `/attendance/records`, `/amc/visits`, `/notifications`; `openapi.ts` verified with `bearerAuth` and mobile paths (`openApiSpec` test pass). |

---

## 3. Database and Migration Verification (`revotek_erp`)

- **Backup Verification (`C:\Users\Infinity\Revotek-ERP-Backups\revotek_erp_pre_phase2b_2026-12-08T07-19-38-518Z.dump`):**
  - File exists, size `980,944` bytes (`LastWriteTime: 08-12-2026 12:49:40`).
  - Computed SHA-256 (`Get-FileHash`): `79CB906382CFC129C445CCF0507A3BF06D599F0CD7CC468CAD97A8BC68FB9B20` (exact match).
  - `pg_restore.exe --list` exited with `0` (`1,726` total output lines). **Restore testing was NOT performed.**
- **Migration Journal Check:**
  - `drizzle.__drizzle_migrations` latest entry: `id = 35`, `hash = c6634ed2b7e5d035c6e65551931a29790c72e6fb36a47a749bba753366d0ae87`, `created_at = 1796714738924` (matches `_journal.json` `idx: 34, tag: "0034_phase2b_mobile_foundations"`).
- **Schema & Constraints Parity (Read-Only `information_schema` / `pg_indexes` Inspection):**
  - `user_sessions`: `device_id` (`varchar(128)`), `refresh_token_hash` (`varchar(128)`, unique `user_sessions_refresh_token_hash_unique`), `refresh_expires_at` (`timestamptz`), `last_refreshed_at` (`timestamptz`), `idx_user_sessions_device_id (user_id, device_id)`, `user_id -> users(id) ON DELETE CASCADE`.
  - `sites`: `latitude` (`numeric(10,7)`), `longitude` (`numeric(10,7)`), `geofence_radius_meters` (`int4 DEFAULT 250 NOT NULL`).
  - `notification_user_devices`: `device_id` (`varchar(128)`), `os_version` (`varchar(64)`), `device_model` (`varchar(120)`), `idx_notif_devices_user_device (user_id, device_id)`, `user_id -> users(id) ON DELETE CASCADE`.
  - `action_location_events`: `id PK`, `user_id -> users(id) CASCADE`, `employee_id -> employees(id) SET NULL`, `site_id -> sites(id) SET NULL`, `latitude`/`longitude` (`numeric(10,7)`), `accuracy_meters`/`altitude_meters` (`numeric(8,2)`), `geofence_status` (`DEFAULT 'not_evaluated'`), `is_mock_location` (`DEFAULT false`), 3 query indexes (`emp_captured`, `entity`, `action_captured`).
  - `mobile_idempotency_keys`: `id PK`, `user_id -> users(id) CASCADE`, unique `(user_id, method, path, idempotency_key)`, `idx_mobile_idempotency_expires_at`.
- **RBAC State (`roles` / `role_permissions`):**
  - Confirmed 19 roles; `employee` holds exactly `24` permissions and `documents.read` is absent (`false`). Remaining roles unaffected.

---

## 4. Authentication and Security Findings

- **Bearer & Cookie Coexistence (`middleware/auth.ts`):** `Bearer ` header cleanly takes precedence cleanly over `revotek_access` cookie, bypassing CSRF only when `authScheme === 'bearer'` while keeping strict timing-safe `x-csrf-token` validation on cookie mutations (`auth-rbac.test.ts` + `phase2b-mobile.test.ts` verified). `MUST_CHANGE_ALLOWED_PATHS` includes `/api/v1/auth/logout-all` and `/api/v1/auth/sessions` so locked/forced-change mobile users can sign out without accessing ERP data.
- **Session & Password Security:** Password changes/resets update `users.passwordChangedAt`, reject tokens created prior to `passwordChangedAt`, and call `revokeAllUserSessions`. Password reset adheres to `adminSecurityService.assertPasswordMeetsPolicy`. OTP checks use timing-safe hex comparison (`timingSafeHexEquals`).
- **IDOR & Scope Boundaries Verified:**
  - `PATCH /hr/me` uses `.strict()` Zod schema and checks `mediaAssets.ownerUserId` / `relatedEntityId` before linking `profileMediaId`.
  - `GET /finance/expenses/my` overrides `fullAccess: false` and `managedDepartmentIds: []`.
  - `GET /payroll/my-structure|my-advances|my-loans` strictly pass `hrScopeRepository.findUserEmployeeScope(userId).ownEmployeeId` and mask bank/UAN/ESIC fields.
  - `PATCH/DELETE /tasks/:taskId/comments/:commentId` enforce `getTaskDetail` scope + author ownership (`existing.authorUserId === actorUserId || scope.isFullTaskAdmin`).
  - `GET /customers/sites/:siteId`, `/elevators/:elevatorId`, `GET /amc/visits/:visitId`, and `/service-report/pdf` enforce `customers.scope` / `amc.scope`.
- **Weaknesses Found:** Detailed in **HIGH-01**, **HIGH-02**, and **MEDIUM-03** (Section 8).

---

## 5. API Verification

All new and updated endpoints in `auth.routes.ts`, `dashboard.routes.ts`, `hr.routes.ts`, `finance.routes.ts`, `payroll.routes.ts`, `attendance.routes.ts`, `tasks.routes.ts`, `customers.routes.ts`, `amc.routes.ts`, and `notifications.routes.ts` follow standard `{ success, data, meta: { requestId, pagination? } }` / `{ success: false, error: { code, message, details? }, meta: { requestId } }` response envelopes, UUID path validation (`422` via Zod/`errorHandler`), `201` on creation (`check-in`, comments/devices) and `200` on reads/replays, and proper `401`/`403`/`404`/`409` status mapping across controller/service paths.

---

## 6. Offline, GPS & Push Readiness

- **Offline Sync & Replay:** `withMobileIdempotency()` handles `Idempotency-Key` locks deterministically, returning `X-Idempotent-Replay: true` on identical replay and `409 Conflict` on in-progress collisions or body mismatches, and deletes locks on non-`2xx` errors or closed connections. Optimistic concurrency (`expectedUpdatedAt`) prevents silent overwrites on task transitions, field check-in/out/start/complete, and attendance check-out.
- **Action-Based Foreground GPS:** No continuous background tracking exists. Single-action GPS telemetry validates `capturedAt` bounds, evaluates Haversine geofences against `sites`, flags missing site coordinates gracefully (`site_coords_missing`), and creates `mobile.mock_location_detected` audit entries when `isMockLocation: true`.
- **Push Readiness:** Queries both `android` and `ios` tokens; `dispatchPushRelayChannel` supports Expo Push (`ExponentPushToken[...]`) natively as well as generic webhooks. End-to-end delivery remains unverified until external device tokens and credentials are supplied.

---

## 7. Independent Test Verification Results

All 6 verification commands were executed directly during this audit with zero failures and zero skipped tests:

| Command | Exit Code | Result |
|---|---|---|
| `pnpm.cmd typecheck` | `0` | **PASS** (`packages/shared`, `apps/api`, `apps/admin`) |
| `pnpm.cmd lint` | `0` | **PASS** (`eslint .` — `0` errors, `0` warnings) |
| `pnpm.cmd build` | `0` | **PASS** (`packages/shared`, `apps/api`, `apps/admin`) |
| `pnpm.cmd --filter @revotek/shared test` | `0` | **PASS** (`1` file, `5/5` tests passed) |
| `pnpm.cmd --filter @revotek/admin test` | `0` | **PASS** (`1` file, `58/58` tests passed) |
| `pnpm.cmd --filter @revotek/api test` | `0` | **PASS** (`51` files, `205/205` tests passed; `0` failed, `0` skipped) |

**Test Classification Note:** All 51 Vitest files in `@revotek/api` (including `phase2b-mobile.test.ts` `6/6` and `phase2a-security.test.ts` `16/16`) execute real Express routing, Zod validation, services, and authorization logic using mocked repositories (`NODE_ENV=test`, `revotek_erp_test`) rather than live PostgreSQL persistence. Live PostgreSQL state was verified separately via `db:migrate` and read-only SQL schema inspection.

---

## 8. Findings Summary (Critical / High / Medium / Low)

### Critical Findings
- *None observed in the implemented API surface or RBAC isolation.*

### High Findings
1. **HIGH-01 — Cleanup Job Revokes Mobile Refresh Sessions Upon Access Token Expiry (`admin-security.service.ts:470-482`, `middleware/auth.ts:76-82`, `auth.service.ts:325`):**
   - `cleanupExpiredAuthRecords()` revokes every `user_sessions` row whose `expires_at < now()`, even when `refresh_expires_at` is 30 days in the future. After 120 minutes, any mobile `POST /auth/refresh` hits `if (session.revokedAt)`, falsely triggers `refresh_token_reuse_detected`, revokes all user sessions, and returns `401`. Similarly, `middleware/auth.ts` inactivity timeout revokes the whole session rather than invalidating access or skipping mobile refreshable sessions cleanly.
2. **HIGH-02 — Refresh Token Rotation Race Condition & Rotated-Token Reuse Blind Spot (`auth.repository.ts:172-214`, `auth.service.ts:318-379`):**
   - `rotateMobileSessionToken()` updates `user_sessions` by `(id, revokedAt IS NULL)` without matching the presented `refreshTokenHash`, allowing concurrent `/auth/refresh` requests to race cleanly without failing. Moreover, overwriting `refreshTokenHash` in place discards prior hashes, so replaying an already-rotated token fails with generic `401` (`null` lookup) without revoking the compromised session family.
3. **HIGH-03 — Lack of Live PostgreSQL End-to-End Integration Test Execution:**
   - All Phase 2B API tests mock repositories and `getDb()`. Real PostgreSQL queries/constraints for `0034` tables, `audit_logs.user_agent`/`module` writes, and background scheduler behavior are not yet covered by a live-DB integration test run.

### Medium Findings
1. **MEDIUM-01 — Scheduler Duplicate Task Race (`tasks-field.repository.ts:1423-1617`):** `generateDueRecurringAndAmcTasks()` lacks a transaction advisory lock (`pg_advisory_xact_lock`) and unique constraint on `tasks.amc_visit_id`, creating duplicate-task risk under concurrent manual + background runs.
2. **MEDIUM-02 — Concurrent Task Completion Race (`tasks-field.repository.ts:979-1031`):** Without `Idempotency-Key` or `expectedUpdatedAt`, simultaneous `completeWork` requests can pass `tasks.service.ts:513` before the transaction and insert duplicate progress/history/service-history rows because `UPDATE tasks` lacks a terminal-status `WHERE` guard.
3. **MEDIUM-03 — Login Rate Limiter Keying Gap for `identifier` Logins (`auth.routes.ts:47-50`):** `loginLimiter` checks only `body.email`; mobile logins passing `identifier` bucket by IP (`ip:...`), risking shared-NAT / CGNAT lockouts.
4. **MEDIUM-04 — Self-Service Expense Creation Blocked for Default `employee` Role (`finance.routes.ts:97-105`):** `GET /finance/expenses/my` works, but `employee` lacks `expenses.read` (`GET /finance/expense-categories`) and `finance.expense.submit` (`POST /finance/expenses`) if Phase 4 mobile screens plan expense creation.
5. **MEDIUM-05 — Missing Restore Drill, Unpruned `mobile_idempotency_keys`, & Concurrent Check-In `23505` Handling:** Pre-Phase-2B dump was TOC-verified (`pg_restore --list`) only; `cleanupExpiredAuthRecords()` does not prune expired `mobile_idempotency_keys`; concurrent un-keyed `checkIn` races map PG `23505` to `500` instead of `409`.

### Low Findings
1. **LOW-01 (`idempotency.ts:127-130`):** Attach `.catch(() => {})` before `.finally(...)` on async response persistence so DB errors cannot produce unhandled promise rejections.
2. **LOW-02 (`media.schema.ts`):** `MAX_IMAGE_UPLOAD_BYTES` remains `500 KB`; Phase 3 mobile client must compress/resize site photos (`expo-image-manipulator`) before upload unless threshold is later increased.

---

## 9. Items Requiring External Credentials

- **Push Notifications (Production / Staging Devices):** `EXPO_ACCESS_TOKEN` (optional recommended for Expo Push rate/auth) and/or `MOBILE_PUSH_WEBHOOK_URL` + `MOBILE_PUSH_API_KEY` (for custom FCM v1 / APNs relay), plus enabling `mobilePushEnabled = true` in Admin Notification Settings and real Android/iOS physical test builds (`EAS` / FCM / APNs keys).
- **Cloudinary Media Uploads:** Existing `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` remain required in `.env` for signed photo uploads.
- **SMTP Email OTP / Alerts:** Live SMTP credentials required for `/auth/forgot-password` and email dispatch.

---

## 10. Phase 3 Readiness Recommendation

**Recommendation:** **READY WITH CONDITIONS**

Phase 3 (`apps/employee-mobile`) can proceed **as soon as the following targeted pre-Phase-3 remediations (focused primarily on auth lifecycle & concurrency) are approved and executed**:
1. Fix **HIGH-01** (`cleanupExpiredAuthRecords()` + mobile idle session behavior) so active refreshable mobile sessions are not revoked at the 2-hour access TTL mark.
2. Fix **HIGH-02** (atomic `refresh_token_hash` compare-and-swap + previous-hash tracking for true rotated token reuse detection).
3. Add **MEDIUM-01/02/03** safeguards (`pg_advisory_xact_lock` on `generateDueRecurringAndAmcTasks`, terminal-status `WHERE` guard on `completeWork`, `identifier` support in `loginLimiter`, plus expired `mobile_idempotency_keys` pruning).
4. Execute a small live-DB smoke test script against local PostgreSQL verifying login -> refresh rotation -> check-in idempotency -> task/AMC sync -> `audit_logs.user_agent`/`module`.

**Audit complete. Stopping here and awaiting explicit user approval before making any fixes or starting Phase 3.**
