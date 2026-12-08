# Revotek Employee App — Phase 2B Implementation Report

**Date:** 2026-12-08  
**Scope:** Phase 2B — Database & Core Mobile API Foundations (`apps/api`, `packages/shared`)  
**Boundary Respected:** No `apps/employee-mobile` package was created; Phase 3 remains gated on explicit approval.

---

## 1. Executive Summary

Phase 2B implemented all approved database, authentication, self-service, attendance, field-work/AMC synchronization, action-based GPS telemetry, offline idempotency, delta sync, push notification, and API documentation foundations on the shared Revotek ERP backend (`apps/api`) and shared contracts package (`packages/shared`), while preserving existing Admin Web HttpOnly cookie + CSRF authentication and all existing ERP workflows.

---

## 2. Pre-Migration Controls Executed (Authorized)

1. **PostgreSQL Pre-Migration Backup:**
   - Target verified: `localhost:5432`, database `revotek_erp`, `NODE_ENV=development`, PostgreSQL `19.0`, `pg_dump` `19.0`.
   - Backup file (outside git workspace): `C:\Users\Infinity\Revotek-ERP-Backups\revotek_erp_pre_phase2b_2026-12-08T07-19-38-518Z.dump`
   - Size: `980,944` bytes; SHA-256: `79cb906382cfc129c445ccf0507a3bf06d599f0cd7cc468cad97a8bc68fb9b20`.
   - Archive integrity verified via `pg_restore.exe --list` (`1,711` TOC entries readable; restore drill was not performed).
2. **Surgical RBAC Synchronization:**
   - Executed inside `BEGIN ... COMMIT` on local development `revotek_erp`.
   - Removed only stale `(employee, documents.read)` permission grant.
   - Verified `role_permissions` total `1241 -> 1240`, `employee` permissions `25 -> 24`, remaining `documents.read` on `employee`: `0`.

---

## 3. Delivered Capabilities by Stage

### Stage A — Mobile Authentication, Refresh Rotation & Device Sessions
- Updated `packages/shared/src/auth/auth.schema.ts`: added `authClientTypeSchema` (`web | mobile_android | mobile_ios`), `identifier` support (email / phone / employee code) alongside existing `email`, `deviceId`, `deviceLabel`, `refreshTokenInputSchema`, `AuthEmployeeSummary`, `MobileAuthSessionTokens`, and `UserDeviceSessionItem`.
- Preserved Web Admin login (`clientType` defaults to `'web'` server-side; sets HttpOnly cookies + CSRF token without issuing refresh tokens).
- Enabled opt-in mobile login (`clientType` or `x-client-type` = `mobile_android` / `mobile_ios`): issues Bearer `accessToken` (default `MOBILE_ACCESS_TOKEN_TTL_MINUTES=120`) + rotating opaque `refreshToken` (`MOBILE_REFRESH_TOKEN_TTL_DAYS=30`) stored hashed on `user_sessions` plus `employee` profile summary.
- Implemented `POST /api/v1/auth/refresh` with refresh-token rotation and **reuse detection** (reusing a previously rotated/revoked refresh token revokes all active sessions for that user, logs `refresh_token_reuse_detected`, and records `auth.refresh_reuse_detected` audit event).
- Implemented `GET /api/v1/auth/sessions`, `DELETE /api/v1/auth/sessions/:sessionId`, and `POST /api/v1/auth/logout-all`.
- Included `employee` summary in `GET /api/v1/auth/me` and updated `MUST_CHANGE_ALLOWED_PATHS` for password-change onboarding flow.

### Stage B — Additive Schema & Migration (`0034`)
- Applied `apps/api/src/db/migrations/0034_phase2b_mobile_foundations.sql` (zero destructive operations; see `PHASE_2B_DATABASE_MIGRATION_REPORT.md`).

### Stage C — Employee Self-Service & Home Dashboard APIs
- **`GET /api/v1/dashboard/my`:** Aggregates linked employee summary, today's attendance snapshot (`canCheckIn` / `canCheckOut`), open/overdue/due-today tasks & monthly completed count, upcoming/overdue AMC visits, and unread notification count (`requireAuth` only).
- **`PATCH /api/v1/hr/me`:** Strict `.strict()` allowlist updating only personal/contact/address/emergency contact/blood group/`profileMediaId` fields (with media ownership check) and recording `hr.employee_self_profile_update` audit logs.
- **`GET /api/v1/finance/expenses/my`:** Paginated self-service expenses strictly scoped to `createdBy = userId` OR `employeeId = ownEmployeeId` with empty `managedDepartmentIds`.
- **`GET /api/v1/payroll/my-structure`, `/payroll/my-advances`, `/payroll/my-loans`:** Self-service payroll read endpoints scoped strictly to the authenticated user's own `employeeId`, masking statutory & bank account numbers.

### Stage D — Attendance Self-Service & Shift Metrics Fixes
- Added `GET /api/v1/attendance/me/today`, `POST /api/v1/attendance/me/check-in`, and `POST /api/v1/attendance/me/check-out` (`requireAuth` + `withMobileIdempotency()`).
- Fixed half-day approved leave punch collision (`status === 'half_day' && !checkInAt` updates the pre-created half-day row rather than throwing `409 Conflict`).
- Enforced `hrSettings.fieldVisitGpsRequired` when `isFieldVisit === true` on check-in/check-out.
- Fixed `reviewCorrectionRequest` to recalculate full shift metrics (`lateMinutes`, `earlyDepartureMinutes`, `overtimeMinutes`, `workMinutes`) via `computeShiftMetrics`.
- Recorded foreground action GPS events (`ATTENDANCE_CHECK_IN`, `ATTENDANCE_CHECK_OUT`) via `location.service.ts` and optimistic `expectedUpdatedAt` checks on check-out.

### Stage E — Task Field Lifecycle, Comments, Site/Elevator Detail & AMC Synchronization
- Added `GET /api/v1/tasks/my` (`requireAuth`, forces `scope: 'my'`) and `GET/PATCH/DELETE /api/v1/tasks/:taskId/comments/:commentId` (enforces author ownership or task admin + soft delete).
- Wired foreground action GPS telemetry (`VISIT_CHECK_IN`, `TASK_START`, `TASK_COMPLETION`, `VISIT_CHECK_OUT`), `expectedUpdatedAt` optimistic lock (`409 Conflict`), and `withMobileIdempotency()` onto field execution routes.
- Added scoped customer endpoints: `GET /api/v1/customers/sites/:siteId` (returns geofence coordinates/radius + elevators) and `GET /api/v1/customers/elevators/:elevatorId` (returns specs + service history), protected by `customers.scope.ts` + technician assignment checks.
- Added AMC endpoints: `GET /api/v1/amc/visits/:visitId` and `GET /api/v1/amc/visits/:visitId/service-report/pdf` (`amc-visit-pdf.ts` via `pdfkit`), protected by `amc.scope.ts`.
- Upgraded bidirectional `tasks <-> amc_visits` sync (`completeWork` syncs `technicianSummary`, `elevatorConditionOnExit`, `checklistSummary`; `recordCustomerConfirmation` syncs `customerConfirmed`; `changeStatus(..., 'verified')` syncs `status = 'verified'`, `verifiedByUserId`, `verifiedAt`, `verificationRemarks`) and fixed `generateDueRecurringAndAmcTasks` to set `status = 'assigned'` (with `firstAssignedAt`), write `amcVisits.linkedTaskId`, filter already-linked visits, and run on a 15-minute scheduler tick inside `server.ts`.

### Stage F — Foreground Action Location, Offline Idempotency & Audit Context
- `apps/api/src/modules/mobile/location.service.ts`: Computes Haversine distance against site coordinates/radius (`within_geofence | outside_geofence | site_coords_missing | not_evaluated`), enforces `capturedAt` window (`<= 5 min` future, `<= 30 days` past), and records `mobile.mock_location_detected` audit events when `isMockLocation: true`.
- `apps/api/src/middleware/idempotency.ts`: Atomic `mobile_idempotency_keys` lock with deterministic payload SHA-256 hashing (`409` on payload mismatch or in-progress collision, replays `2xx` JSON with `X-Idempotent-Replay: true`, releases failed/aborted locks).
- `apps/api/src/shared/http/request-context.ts`, `middleware/request-id.ts`, `audit.service.ts`: Propagates `requestId`, `ipAddress`, `userAgent`, and `module` via `AsyncLocalStorage` so `audit_logs.user_agent` and `audit_logs.module` populate automatically.

### Stage G & H — Push Notifications, Delta Sync & OpenAPI
- Fixed `notification-dispatcher.service.ts` to query `inArray(platform, ['android', 'ios'])` and include structured deep-link `data` (`module`, `eventType`, `relatedEntityType`, `relatedEntityId`, `actionPath`).
- Updated `notifications-ops.repository.ts` to persist `deviceId`, `osVersion`, and `deviceModel`, deduplicating by `(userId, deviceId)`.
- Added native Expo Push service (`https://exp.host/--/api/v2/push/send`) dispatch for `ExponentPushToken[...]` / `ExpoPushToken[...]` alongside custom `MOBILE_PUSH_WEBHOOK_URL` relay in `notification-providers.ts`.
- Updated `tasks.scope.ts` (`notifyUsersForTaskEvent`) to route through `dispatchDomainEvent` with `['in_app', 'mobile_push']` (preserving safe fallback).
- Added `updatedAfter` delta filtering across `/tasks`, `/attendance/records`, `/amc/visits`, and `/notifications`.
- Updated `apps/api/src/docs/openapi.ts` with `bearerAuth`, `cookieAuth`, and all Phase 2B endpoints.

---

## 4. Remaining Deferred Scope (Phase 2C / Phase 3)
1. **Optional Phase 2C Product Tables:** Announcements, General HR Helpdesk Requests (NOC/Salary Certificate), and Self-Service Loan/Advance application mutations remain out of Phase 2B scope pending explicit product sign-off.
2. **Distributed Rate Limiter & Image Upload Limit:** `express-rate-limit` remains in-memory (`rate-limit.ts`), and `MAX_IMAGE_UPLOAD_BYTES` remains `500 KB` in `media.schema.ts` (Phase 3 Expo client will resize/compress photos with `expo-image-manipulator`; configurable Redis rate-limit store recommended before multi-instance production scaling).
3. **Production Push Credentials:** Real Expo/FCM/APNs push delivery in production/staging requires `EXPO_ACCESS_TOKEN` or `MOBILE_PUSH_WEBHOOK_URL` / `MOBILE_PUSH_API_KEY` and enabling `mobilePushEnabled` in Notification Settings.
4. **Site Coordinates Population:** Existing customer `sites` without `latitude`/`longitude` will report `geofenceStatus: 'site_coords_missing'` until Operations populates site coordinates.
5. **No `apps/employee-mobile` Created:** Mobile React Native + Expo development starts only after Phase 3 approval.
