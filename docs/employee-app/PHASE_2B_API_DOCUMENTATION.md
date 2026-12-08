# Revotek Employee App — Phase 2B Mobile API Documentation

**Base URL:** `/api/v1`  
**OpenAPI Specification:** `apps/api/src/docs/openapi.ts` (served at `/api/v1/docs`)  
**Shared Zod Contracts:** `packages/shared/src/mobile/mobile.schema.ts`, `auth/auth.schema.ts`, `attendance/attendance.schema.ts`, `tasks/tasks.validators.ts`, `notifications/notifications.validators.ts`

---

## 1. Authentication & Headers

| Client Mode | Auth Mechanism | Notes |
|---|---|---|
| **Admin Web** | `HttpOnly` cookie (`revotek_access`) + `X-CSRF-Token` | Preserved unchanged |
| **Employee Mobile (`mobile_android` / `mobile_ios`)** | `Authorization: Bearer <accessToken>` | Returned when `clientType` (`mobile_android` \| `mobile_ios`) or header `x-client-type` is sent on `/auth/login` |

### Common Mobile Headers
- `Authorization: Bearer <accessToken>` — Required on protected mobile endpoints.
- `x-client-type: mobile_android | mobile_ios` — Optional header alternative to body `clientType` on `/auth/login`.
- `Idempotency-Key: <1..128 char client UUID>` — Supported on offline-retriable write endpoints (`/attendance/me/check-in`, `/attendance/me/check-out`, `/attendance/records/check-in`, `/attendance/records/:recordId/check-out`, `/tasks/:taskId/site-check-in`, `/tasks/:taskId/start-work`, `/tasks/:taskId/progress`, `/tasks/:taskId/complete-work`, `/tasks/:taskId/customer-confirmation`, `/tasks/:taskId/site-check-out`, `/tasks/:taskId/materials/request`, `/tasks/:taskId/comments`). Replays return cached `2xx` JSON with `X-Idempotent-Replay: true`; payload mismatch returns `409 CONFLICT`.

---

## 2. Mobile Auth & Session Endpoints

| Method & Path | Auth | Request Body / Params | Response Summary |
|---|---|---|---|
| `POST /auth/login` | Public | `{ email? \| identifier?, password, clientType?, deviceId?, deviceLabel? }` | Returns user + `roles` + `permissions` + `employee`; includes `session: { accessToken, expiresAt, refreshToken, refreshExpiresAt, deviceId, deviceType }` for mobile clients |
| `POST /auth/refresh` | Public (rate-limited) | `{ refreshToken, deviceId?, deviceLabel? }` | Rotates access & refresh tokens; reuse of prior token triggers `401` and revokes all user sessions |
| `POST /auth/logout` | Authenticated | — | Revokes current session |
| `POST /auth/logout-all` | Authenticated | — | Revokes all active sessions for current user |
| `GET /auth/sessions` | Authenticated | — | Lists active sessions (`id`, `deviceType`, `deviceId`, `deviceLabel`, `ipAddress`, `expiresAt`, `lastRefreshedAt`, `isCurrent`) |
| `DELETE /auth/sessions/:sessionId` | Authenticated | Path `sessionId` | Revokes specific session owned by authenticated user |
| `GET /auth/me` | Authenticated | — | Current user, roles, permissions, `employee` summary |

---

## 3. Employee Self-Service & Home Endpoints

| Method & Path | Permission | Query / Body | Response Summary |
|---|---|---|---|
| `GET /dashboard/my` | Authenticated | — | `MobileHomeDashboardResponse`: `employee`, `attendanceToday` (`canCheckIn`/`canCheckOut`), `tasksSummary`, `amcSummary`, `notifications.unreadCount` |
| `GET /hr/me` | Authenticated | — | Linked employee record + self-service profile bundle |
| `PATCH /hr/me` | Authenticated | Allowlist (`phone`, `alternatePhone`, `personalEmail`, `address`, `permanentAddress`, `city`, `state`, `postalCode`, `country`, `emergencyContactName`, `emergencyContactPhone`, `emergencyContactRelationship`, `bloodGroup`, `profileMediaId`) | Strictly rejects disallowed fields (`422`); validates `profileMediaId` ownership |
| `GET /finance/expenses/my` | Authenticated | `FinanceListQuery` (`page`, `pageSize`, `status`, dates, search) | Paginated expenses strictly created by user or linked to user's `employeeId` |
| `GET /payroll/my-structure` | Authenticated | — | Own active salary structure (masked bank/UAN/ESIC) or `null` |
| `GET /payroll/my-advances` | Authenticated | — | Own salary advances list |
| `GET /payroll/my-loans` | Authenticated | — | Own employee loans & EMI balances |

---

## 4. Attendance & Action GPS Endpoints

| Method & Path | Permission | Query / Body | Notes |
|---|---|---|---|
| `GET /attendance/me/today` | Authenticated | — | Linked employee summary, shift details, active record, `canCheckIn`, `canCheckOut` |
| `POST /attendance/me/check-in` | Authenticated | `{ attendanceDate?, shiftId?, checkInTime?, isFieldVisit?, siteId?, taskId?, status?, notes?, latitude?, longitude?, accuracyMeters?, altitudeMeters?, isMockLocation?, capturedAt?, deviceId?, appVersion? }` | Supports `Idempotency-Key`, pre-created `'half_day'` leave punch-in, enforces `hrSettings.fieldVisitGpsRequired`, records `ATTENDANCE_CHECK_IN` telemetry |
| `POST /attendance/me/check-out` | Authenticated | `{ checkOutTime?, notes?, expectedUpdatedAt?, latitude?, longitude?, accuracyMeters?, altitudeMeters?, isMockLocation?, capturedAt?, deviceId?, appVersion? }` | Supports `Idempotency-Key`, optimistic lock `expectedUpdatedAt` (`409`), records `ATTENDANCE_CHECK_OUT` telemetry |
| `GET /attendance/records` | `attendance.read` | Existing filters + `updatedAfter` (ISO-8601 datetime) | Delta sync support |

---

## 5. Field Work, Comments, Sites, Elevators & AMC Visit Endpoints

| Method & Path | Permission / Scope | Parameters / Body | Notes |
|---|---|---|---|
| `GET /tasks/my` | Authenticated | `ListTasksQuery` + `updatedAfter` | Forces `scope: 'my'`; returns `updatedAt` per task |
| `POST /tasks/:taskId/site-check-in` | `tasks.update` + Task scope | `SiteCheckInInput` + telemetry + `expectedUpdatedAt` | Records `VISIT_CHECK_IN`, supports `Idempotency-Key` |
| `POST /tasks/:taskId/start-work` | `tasks.update` + Task scope | `StartWorkInput` + telemetry + `expectedUpdatedAt` | Records `TASK_START`, supports `Idempotency-Key` |
| `POST /tasks/:taskId/progress` | `tasks.update` + Task scope | `ProgressUpdateInput` | Supports `Idempotency-Key` |
| `POST /tasks/:taskId/complete-work` | `tasks.update` + Task scope | `CompleteWorkInput` + telemetry + `expectedUpdatedAt` | Records `TASK_COMPLETION`, syncs linked `amc_visits` (`technicianSummary`, `elevatorConditionOnExit`, `checklistSummary`) |
| `POST /tasks/:taskId/customer-confirmation` | `tasks.update` + Task scope | `CustomerConfirmationInput` | Syncs `amc_visits.customerConfirmed`; supports `Idempotency-Key` |
| `POST /tasks/:taskId/site-check-out` | `tasks.update` + Task scope | `SiteCheckOutInput` + telemetry + `expectedUpdatedAt` | Records `VISIT_CHECK_OUT`, supports `Idempotency-Key` |
| `GET /tasks/:taskId/comments` | `tasks.read` + Task scope | Path `taskId` | Non-deleted comments ordered chronologically |
| `PATCH /tasks/:taskId/comments/:commentId` | `tasks.update` + Author/Admin | `{ comment, isInternal? }` | Rejects non-author non-admin edits (`403`) |
| `DELETE /tasks/:taskId/comments/:commentId` | `tasks.update` + Author/Admin | Path `taskId`, `commentId` | Soft-deletes comment & audits deletion |
| `GET /customers/sites/:siteId` | Any (`sites.read`, `tasks.read`, `amc.read`) + `customers.scope` | Path `siteId` | Site coordinates (`latitude`, `longitude`, `geofenceRadiusMeters`) + site elevators |
| `GET /customers/elevators/:elevatorId` | Any (`elevators.read`, `tasks.read`, `amc.read`) + `customers.scope` | Path `elevatorId` | Elevator specs + recent `serviceHistory` |
| `GET /amc/visits` | `amc.read` + `amc.scope` | Existing filters + `updatedAfter` | Delta sync support |
| `GET /amc/visits/:visitId` | Any (`amc.read`, `tasks.read`) + `amc.scope` | Path `visitId` | Visit details + linked task + checklist/confirmation status |
| `GET /amc/visits/:visitId/service-report/pdf` | Any (`amc.read`, `tasks.read`) + `amc.scope` | Path `visitId` | `application/pdf` service report |

---

## 6. Notifications & Push Device Endpoints

| Method & Path | Permission | Body / Query | Notes |
|---|---|---|---|
| `GET /notifications` | Authenticated | Existing filters + `updatedAfter` | Delta sync over `notifications.createdAt` or `notification_recipients.updatedAt` |
| `POST /notifications/devices` | Authenticated | `{ platform: 'android' \| 'ios' \| 'web_push', deviceId?, deviceLabel?, osVersion?, deviceModel?, pushToken?, appVersion? }` | Deduplicates on `(userId, deviceId)` before `endpoint`/`pushToken` |
