# API Integration Inventory — Revotek Employee Mobile App

**Audit Scope:** Complete `/api/v1` API inventory across all 16 planned mobile app modules, verified directly from `apps/api/src/app.ts` and module route/controller/service/repository files.  
**Classification Legend:**
- **READY:** Existing endpoint can be consumed by Expo mobile as-is (or with minor header usage).
- **PARTIALLY READY:** Endpoint exists and works for web, but needs mobile adjustments (token delivery, self-scoping, IDOR guard, GPS metadata, sync/idempotency, or role permissions).
- **MISSING:** No endpoint exists today.
- **BLOCKED:** Depends on unresolved architectural/business decision or missing external service config.

---

## 1. Master Module Readiness Summary

| Module | Status | Summary |
|---|---|---|
| 1. Authentication | **PARTIALLY READY** | `requireAuth` supports Bearer; `/auth/login` must return `accessToken` + refresh token in JSON for mobile. |
| 2. Dashboard | **MISSING (Mobile Home)** | `/dashboard/overview` is executive-only (`dashboard.read`); no `/dashboard/my` employee home endpoint exists. |
| 3. Employee Profile | **PARTIALLY READY** | `GET /hr/me` is READY; self-service profile update (`PATCH /hr/me`) is MISSING. |
| 4. Attendance | **PARTIALLY READY** | Check-in/out & corrections exist; lacks `/attendance/me/*`, accuracy/mock/device fields, offline idempotency, and half-day leave check-in fix. |
| 5. Tasks | **PARTIALLY READY** | Rich execution workflow exists; needs checklist/consume-return IDOR fixes, mobile push dispatch, offline idempotency, and client timestamps. |
| 6. Field Work | **PARTIALLY READY** | `site-check-in`, `start-work`, `progress`, `complete-work`, `customer-confirmation`, `site-check-out` exist; lacks `sites` GPS, `<500KB` image fix/compression, offline timestamps. |
| 7. AMC Visits | **PARTIALLY READY** | `/amc/visits` & `/calendar` exist; lacks `GET /amc/visits/:visitId`, broken `tasks <-> amc_visits` sync, and unscheduled PM auto-dispatch. |
| 8. Complaint / Service | **PARTIALLY READY** | `/tasks/complaints` exists but lacks scoping, pagination, detail route, and visit-derived Service Report PDF generation. |
| 9. Leave | **READY (For HR/Emp/Tech)** | `/attendance/leave-types`, `/leave-balances`, `/leave-requests` are well-scoped; non-HR/sales/finance roles need `leave.*` permissions. |
| 10. Payroll | **PARTIALLY READY** | `/payroll/payslips` & `/:id/pdf` are READY; self-service salary structure, advances, and loan views/requests are MISSING. |
| 11. Documents | **PARTIALLY READY** | `/hr/documents` & `/dms/documents` work well; `/documents` (commercial) leaks unscoped data and `/media/:id/signed-url` needs entity scoping. |
| 12. Notifications | **PARTIALLY READY** | Feed, SSE, preferences & `/devices` exist; **iOS push is broken (`android` hardcoded)**, and `mobile_push` relies on external webhook (`BLOCKED` until FCM/APNs/Expo setup). |
| 13. Expenses | **PARTIALLY READY / BLOCKED** | `POST /finance/expenses` exists, but `GET /finance/expenses` leaks all company expenses (no `employeeId`/`createdBy` scope) and lacks `/expenses/my`. |
| 14. Employee Requests | **PARTIALLY READY** | Access Requests + Shift Change + Correction Requests exist; general HR Requests (letters, NOC, travel, reimbursement claims) are MISSING. |
| 15. Announcements | **MISSING** | Zero database tables, routes, or services exist (`public-config.maintenanceBanner` is a single string only). |
| 16. Guidance Center | **PARTIALLY READY** | `/guidance/chapters` & `/guidance/download/pdf` exist (`requireAuth`), but content covers Admin Web ERP rather than mobile workflows. |

---

## 2. Endpoint-by-Endpoint Inventory

### 2.1 Authentication (`/api/v1/auth`)
- **Source:** `apps/api/src/modules/auth/auth.routes.ts`, `auth.controller.ts`, `auth.service.ts`, `auth.repository.ts`

| Feature | Method & Endpoint | Auth / Permission | Request Payload | Response Structure | Classification & Mobile Changes |
|---|---|---|---|---|---|
| Login | `POST /api/v1/auth/login` | Public (`15/15m` IP) | `{ email, password }` | `AuthenticatedUserSummary` (`id, email, fullName, phone, status, mustChangePassword, roles, permissions, csrfToken`) + `Set-Cookie` | **PARTIALLY READY:** Add opt-in mobile mode to return `accessToken`, `refreshToken`, `employee` metadata, and set `device_type`/`device_label`. Support `phone`/`employeeCode` login. |
| Token Refresh | `POST /api/v1/auth/refresh` | Refresh Token | `{ refreshToken }` | `{ accessToken, refreshToken, expiresAt }` | **MISSING:** Add refresh token + rotation to avoid 24h forced re-login. |
| Current Session | `GET /api/v1/auth/me` | `requireAuth` | — | `AuthenticatedUserSummary` | **READY** (optionally include `linkedEmployeeId` & `employeeCode`). |
| Logout | `POST /api/v1/auth/logout` | `requireAuth` | `{}` | `{ loggedOut: true }` | **READY** (Bearer auth skips CSRF). |
| Change Password | `POST /api/v1/auth/change-password` | `requireAuth` | `{ currentPassword, newPassword, confirmPassword }` | `{ changed: true }` | **READY** (revokes all sessions). |
| Forgot Password OTP | `POST /api/v1/auth/forgot-password` & `/resend-reset-otp` | Public (`15/15m` IP + `5/15m` email) | `{ email }` | `{ message, expiresInMinutes }` | **READY** (fix 503 vs 200 enumeration leak). |
| Verify OTP & Reset | `POST /api/v1/auth/verify-reset-otp` & `/reset-password` | Public (`15/15m` IP) | `{ email, otp }` -> `{ resetToken, newPassword, confirmPassword }` | `{ resetToken }` -> `{ message }` | **READY** (apply dynamic password policy on reset). |

### 2.2 Dashboard & Profile
- **Source:** `apps/api/src/modules/dashboard/*`, `apps/api/src/modules/hr/hr.routes.ts`, `apps/api/src/modules/admin/admin.routes.ts`

| Feature | Method & Endpoint | Auth / Permission | Request / Query | Response Structure | Classification & Changes |
|---|---|---|---|---|---|
| Org Executive Dashboard | `GET /api/v1/dashboard/overview` | `dashboard.read` | `{ preset?, fromDate?, toDate? }` | `DashboardOverviewData` (`range, platformSummary, kpis, charts`) | **READY (Managers/CEO)**; **NOT SUITABLE** for basic employees. |
| Employee Home Summary | `GET /api/v1/dashboard/my` | `requireAuth` | — | Today attendance, pending tasks/visits, leave balance, unread notifications, latest payslip | **MISSING:** Create aggregated mobile home summary endpoint. |
| Employee Self Profile | `GET /api/v1/hr/me` | `requireAuth` | — | `{ linked, employee, profile }` | **READY** |
| Update Self Profile | `PATCH /api/v1/hr/me` | `requireAuth` | `{ phone?, alternatePhone?, emergencyContactName?, emergencyContactPhone?, address?, profileMediaId? }` | Updated employee item | **MISSING:** Currently `PATCH /hr/employees/:id` requires `employees.update`. |
| Branding & Config | `GET /api/v1/admin/public-config` | `requireAuth` | — | `{ companyName, legalName, logoUrl, currencyCode, timezone, dateFormat, timeFormat, maintenanceBanner, maintenanceMode }` | **READY** |

### 2.3 Attendance (`/api/v1/attendance`)
- **Source:** `apps/api/src/modules/attendance/attendance.routes.ts`, `attendance.controller.ts`, `attendance.service.ts`, `attendance.repository.ts`, `crud-ops.routes.ts`

| Feature | Method & Endpoint | Auth / Permission | Request Payload | Response Structure | Classification & Changes |
|---|---|---|---|---|---|
| Attendance Register | `GET /api/v1/attendance/records` | `attendance.read` | `{ page, pageSize, search, status, fromDate, toDate, departmentId, shiftId, isFieldVisit }` | `AttendanceRecordItem[]` + pagination | **READY** (scoped by `hr.scope.ts`). |
| Check-In | `POST /api/v1/attendance/records/check-in` | `attendance.create` | `{ employeeId, attendanceDate, shiftId?, checkInTime?, isFieldVisit?, siteId?, taskId?, latitude?, longitude?, status?, notes? }` | Created `AttendanceRecordItem` | **PARTIALLY READY:** Add `/me/check-in`, idempotency key, ISO timestamp validation, accuracy/mock/device fields, half-day leave fix. |
| Check-Out | `POST /api/v1/attendance/records/:recordId/check-out` | `attendance.create \| update` | `{ checkOutTime?, latitude?, longitude?, notes? }` | Updated `AttendanceRecordItem` | **PARTIALLY READY:** Add `/me/check-out` (resolve by date if offline `recordId` unknown) + accuracy/mock/idempotency. |
| Today Punch Status | `GET /api/v1/attendance/me/today` | `attendance.read` | — | Today's attendance row + assigned shift + holiday/off status | **MISSING** |
| Corrections | `GET/POST /api/v1/attendance/correction-requests`, `POST /:id/review` | `attendance.read` / `create\|update` / `update` | `{ employeeId, attendanceDate, requestedStatus, requestedCheckInAt?, requestedCheckOutAt?, reason }` | `AttendanceCorrectionRequestItem` | **PARTIALLY READY:** Run `computeShiftMetrics` on approval; enforce manager team boundary. |
| Shifts & Holidays | `GET /api/v1/attendance/shifts`, `/holidays` | `shifts.read`, `holidays.read` | Pagination / date filters | `ShiftItem[]`, `HolidayItem[]` | **READY** |

### 2.4 Tasks & Field Work (`/api/v1/tasks` & `/api/v1/media`)
- **Source:** `apps/api/src/modules/tasks/tasks.routes.ts`, `tasks.controller.ts`, `tasks.service.ts`, `tasks.repository.ts`, `tasks-field.repository.ts`, `apps/api/src/modules/media/media.routes.ts`

| Feature | Method & Endpoint | Auth / Permission | Request Payload | Response Structure | Classification & Changes |
|---|---|---|---|---|---|
| Assigned Tasks | `GET /api/v1/tasks` | `tasks.read` | `{ scope?: 'my'\|'team'\|'field'\|'amc'\|..., status?, priority?, overdueOnly?, page, pageSize }` | `TaskItem[]` + pagination | **PARTIALLY READY:** Add `updatedAt` + `updatedSince` for delta sync; optional `/tasks/my` alias. |
| Task Detail | `GET /api/v1/tasks/:taskId` | `tasks.read` | Path `taskId` | `TaskDetailItem` (all nested collections) | **PARTIALLY READY:** Hide `isInternal` comments if needed; include `checkInPhotoMediaId` in `siteVisits`. |
| Accept / Reject / Reassign Req | `POST /api/v1/tasks/:taskId/respond` | `tasks.update` | `{ decision, remarks? }` | Updated assignment / task | **READY** |
| Site Check-In | `POST /api/v1/tasks/:taskId/site-check-in` | `tasks.update` | `{ latitude?, longitude?, remarks?, photoMediaId? }` | Created `TaskSiteVisit` | **PARTIALLY READY:** Add `accuracyMeters`, `capturedAt`, `isMockLocation`, `Idempotency-Key`, push notifications. |
| Start Work | `POST /api/v1/tasks/:taskId/start-work` | `tasks.update` | `{ workDescription?, initialElevatorCondition?, safetyInspectionPassed?, exceptionOverrideReason? }` | Updated task + visit | **PARTIALLY READY:** Enforce state machine + offline timestamp/idempotency. |
| Checklist Update | `PATCH /api/v1/tasks/checklist-items/:itemId` | `tasks.update` | `{ status, remarks?, photoMediaId? }` | Updated item | **PARTIALLY READY (IDOR):** Enforce `assertAssigneeOrSupervisor` on parent task! |
| Progress Update | `POST /api/v1/tasks/:taskId/progress` | `tasks.update` | `{ workDescription, progressPercent?, photoMediaIds?, ... }` | Created progress item | **PARTIALLY READY:** Enforce `assertAssigneeOrSupervisor` + idempotency. |
| Comments | `POST /api/v1/tasks/:taskId/comments` | `tasks.update` | `{ comment, parentCommentId?, isInternal? }` | Created comment | **PARTIALLY READY:** Add `GET/PATCH/DELETE` comments + idempotency. |
| Media Upload (3-step) | `POST /api/v1/media/signature` -> Cloudinary -> `POST /api/v1/media` -> `POST /tasks/:id/attachments` | `media.upload` + `tasks.update` | `{ category, originalFilename, mimeType, bytes, ... }` | `MediaAsset` + signed URL | **PARTIALLY READY:** `< 500 KB` limit requires mobile compression (or limit increase); fix authz on `POST /media` & `GET /media/:id/signed-url`. |
| Materials Request & Return | `POST /api/v1/tasks/:taskId/materials/request`, `POST /materials/:requestId/consume-return` | `tasks.update` | `{ itemId, warehouseId?, requestedQty }` / `{ consumedQty, returnedQty, damagedQty }` | `TaskMaterialRequest` | **PARTIALLY READY (IDOR):** Add task scope check on `consume-return`. |
| Complete Work | `POST /api/v1/tasks/:taskId/complete-work` | `tasks.update` | `{ workPerformed, testingResults?, elevatorFinalCondition?, submitForReview?, photoMediaIds? }` | Updated task | **PARTIALLY READY:** Sync `amc_visits` summary/exit condition; enforce transition & idempotency. |
| Customer Confirmation | `POST /api/v1/tasks/:taskId/customer-confirmation` | `tasks.update` | `{ customerName?, confirmed, rating?, feedback?, signatureMediaId?, submitForSupervisorReview? }` | Confirmation record | **PARTIALLY READY:** Sync `amc_visits.customer_confirmed`. |
| Site Check-Out | `POST /api/v1/tasks/:taskId/site-check-out` | `tasks.update` | `{ latitude?, longitude?, workSummary?, pendingWork? }` | Updated visit with duration | **PARTIALLY READY:** Add accuracy, capturedAt, mock check, idempotency. |
| Manager Review / Assign | `POST /api/v1/tasks/:taskId/review`, `/assign` | `tasks.approve`, `tasks.assign` | `{ decision, remarks? }` / `{ assigneeIds, reason? }` | Updated task | **PARTIALLY READY:** Sync `verified` status to `amc_visits`. |
| Schedules | `GET /api/v1/tasks/schedules` | `tasks.read` | `{ fromDate?, toDate?, employeeId? }` | Schedule list | **PARTIALLY READY (IDOR):** Scope to `ownEmployeeId` / team for non-admins. |

### 2.5 AMC Visits & Complaint / Service (`/api/v1/amc`, `/customers`, `/tasks/complaints`)
- **Source:** `apps/api/src/modules/amc/amc.routes.ts`, `customers/customers.routes.ts`, `tasks/tasks.routes.ts`, `documents/documents.routes.ts`

| Feature | Method & Endpoint | Auth / Permission | Request / Query | Response Structure | Classification & Changes |
|---|---|---|---|---|---|
| Visit List & Calendar | `GET /api/v1/amc/visits`, `GET /api/v1/amc/calendar` | `amc.read` | `{ contractId?, status?, fromDate?, toDate?, technicianEmployeeId? }` | `AmcVisitItem[]` | **READY** (scoped by `amc.scope.ts`). |
| Visit Detail | `GET /api/v1/amc/visits/:visitId` | `amc.read` | Path `visitId` | Visit + contract + elevator + linked task | **MISSING:** Must be added for direct visit open. |
| Verify / Update Visit | `PATCH /api/v1/amc/visits/:visitId` | `amc.update` (`amc.approve`) | `{ status?, technicianSummary?, ... }` | Updated visit | **READY (Managers)**; Technicians execute via linked Task. |
| Sites & Elevators | `GET /api/v1/customers/sites`, `/elevators`, `/service-history` | `sites.read`, `elevators.read` | Filter params | Lists | **PARTIALLY READY:** Align `customers.scope` with `amc.scope`; add `GET /sites/:id`, `GET /elevators/:id`, `sites.latitude`/`longitude`. |
| Complaints List & Update | `GET /api/v1/tasks/complaints`, `POST`, `PATCH /:complaintId` | `complaints.read/create/update` | `{ customerId, siteId, elevatorId, severity, complaintTitle, ... }` | `ServiceComplaintItem[]` | **PARTIALLY READY:** Add technician scoping, pagination, and `GET /:complaintId`. |
| Visit Service Report PDF | `GET /api/v1/tasks/:taskId/service-report/pdf` (or `/documents`) | `tasks.read` / `service_reports.read` | Path `taskId` | `application/pdf` | **MISSING:** Auto-generate field service report PDF from completed visit/checklist/signature/photos. |

### 2.6 Leave, Payroll, Documents, Notifications, Expenses, Requests, Announcements & Guidance
- **Source:** `attendance.routes.ts`, `payroll.routes.ts`, `hr.routes.ts`, `dms.routes.ts`, `documents.routes.ts`, `notifications.routes.ts`, `finance.routes.ts`, `admin.routes.ts`, `guidance.routes.ts`

| Module / Feature | Method & Endpoint | Auth / Permission | Classification & Required Changes |
|---|---|---|---|
| **Leave** Types / Balances / Requests / Cancel / Approve | `GET /attendance/leave-types`, `/leave-balances`, `/leave-requests`, `POST /leave-requests`, `POST /:id/cancel`, `POST /:id/review` | `leave.read`, `leave.create`, `leave.approve` | **READY** for `employee`/`technician`/`hr_*`; grant `leave.read/create` to other staff roles + enforce manager team boundary on `/review`. |
| **Payroll** Payslips & PDF | `GET /api/v1/payroll/payslips`, `GET /api/v1/payroll/payslips/:id/pdf` | `payslips.read` | **READY** (strictly self-scoped & blocks draft payroll runs). |
| **Payroll** Own Salary / Advances / Loans | `GET /payroll/my-structure`, `/payroll/my-advances`, `/payroll/my-loans`, `POST /payroll/advance-requests` | `payslips.read` | **MISSING:** Current `/structures`, `/advances`, `/loans` require `payroll.read` and expose all employees. |
| **Documents (HR Docs)** | `GET/POST /api/v1/hr/documents`, `GET /hr/documents/:id/download-url` | `employee_documents.read/create` | **READY** (self-scoped via `hr.scope.ts`). |
| **Documents (DMS Vault)** | `GET/POST /api/v1/dms/documents`, `GET /:id/download-url`, `POST /:id/favorite` | `dms.read`, `dms.create` | **READY** (fix IDOR on `permissions/:id` & `shares/:id/revoke`). |
| **Documents (Commercial)** | `GET /api/v1/documents`, `GET /:id/pdf` | `documents.read` | **PARTIALLY READY (Security):** Restrict `documents.read` scoping or remove from `employee`/`technician`. |
| **Notifications** Feed, Read, Archive, Prefs, SSE | `GET /notifications`, `/unread-count`, `/stream`, `PATCH /:id/read`, `GET/PUT /preferences` | `requireAuth` (`notifications.read`) | **READY** (default `pushEnabled` is `false`; mobile maps `actionPath` to screens). |
| **Notifications** Push Devices | `GET/POST /api/v1/notifications/devices`, `DELETE /devices/:id` | `requireAuth` | **PARTIALLY READY / BLOCKED:** Fix `notification-dispatcher.service.ts:330` bug dropping `'ios'`; replace generic webhook with FCM/APNs or Expo Push SDK; enable `mobilePushEnabled`. |
| **Expenses** Submit & My List | `POST /api/v1/finance/expenses`, `PATCH /expenses/:id/submit`, `GET /expenses/my` | `finance.expense.submit` | **PARTIALLY READY (Security):** Add `/finance/expenses/my`, `/expense-categories/public` (or allow submitters), `GET /expenses/:id`, ownership check on `/submit`, and scope `GET /expenses`. |
| **Employee Requests** Access / Corrections / HR Helpdesk | `GET/POST /api/v1/admin/access-requests`, `/attendance/correction-requests`, `/shift-change-requests` | `requireAuth` | **PARTIALLY READY:** Existing request endpoints work; **General HR Requests (Salary Certificate, NOC, Travel, Asset Request)** are **MISSING**. |
| **Announcements** | `/api/v1/announcements` | `requireAuth` / `admin` | **MISSING:** Entirely absent; needs new schema + endpoints if required. |
| **Guidance Center** | `GET /api/v1/guidance/chapters`, `GET /api/v1/guidance/download/pdf` | `requireAuth` | **PARTIALLY READY:** Endpoints work cleanly; add mobile-app chapter/guide content alongside ERP web guide. |

---

## Phase 2B Implementation Status Update (2026-12-08)

All Phase 2B mobile API gaps listed above are now implemented (details in `PHASE_2B_IMPLEMENTATION_REPORT.md` and `PHASE_2B_API_DOCUMENTATION.md`):
- **Ready Now:** Mobile login (`/auth/login` with identifier + Bearer/refresh rotation), `/auth/refresh`, `/auth/logout-all`, `/auth/sessions`, `/dashboard/my`, `PATCH /hr/me`, `/finance/expenses/my`, `/payroll/my-structure|my-advances|my-loans`, `/attendance/me/today|check-in|check-out` (with half-day leave fix + field GPS policy), `/tasks/my`, task comment `GET/PATCH/DELETE`, `/customers/sites/:siteId`, `/customers/elevators/:elevatorId`, `/amc/visits/:visitId` & `/service-report/pdf`, bidirectional `tasks <-> amc_visits` sync, foreground action GPS (`action_location_events`), `Idempotency-Key` offline lock, `updatedAfter` delta sync, and Android+iOS Expo Push delivery.
- **Deferred to Phase 2C (Optional):** Announcements and General HR Helpdesk Requests.
