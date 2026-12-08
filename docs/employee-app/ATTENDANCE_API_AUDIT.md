# Attendance API Mobile Readiness Audit — Revotek Employee App

**Audit Scope:** Attendance database tables, check-in/out endpoints, shift/overtime/late/leave calculations, approval workflows, permissions, and mobile GPS/offline compatibility.  
**Verification Basis:** `apps/api/src/modules/attendance/*`, `apps/api/src/modules/hr/hr.scope.ts`, `apps/api/src/modules/payroll/payroll-attendance.ts`, `apps/api/src/db/schema/attendance.ts`, `apps/api/src/db/schema/hr.ts`, `packages/shared/src/attendance/attendance.schema.ts`, and live PostgreSQL inspection (`revotek_erp`).

---

## 1. Existing Database Mapping (`apps/api/src/db/schema/attendance.ts`)

| Table | Verified Live DB Rows | Purpose & Key Columns | Indexes / Constraints |
|---|---|---|---|
| `attendance_records` (L112–L150) | `0` (cleaned; `1` observed prior) | `id`, `employee_id -> employees.id` (cascade), `shift_id -> shifts.id` (`set null`), `attendance_date`, `check_in_at`, `check_out_at`, `work_minutes`, `late_minutes`, `early_departure_minutes`, `overtime_minutes`, `overtime_approved`, `is_missing_punch`, `is_field_visit`, `site_id` (bare UUID, no FK), `task_id` (bare UUID, no FK), `check_in_lat`, `check_in_lng`, `check_out_lat`, `check_out_lng`, `status`, `correction_reason`, `corrected_by_user_id`, `notes` | Unique index `uq_attendance_employee_date` (`employee_id`, `attendance_date`); `idx_attendance_date`, `idx_attendance_status` |
| `attendance_correction_requests` (L152–L183) | `0` (cleaned) | `attendance_record_id -> attendance_records.id` (`set null`), `employee_id -> employees.id` (cascade), `attendance_date`, `original_status`, `original_check_in_at`, `original_check_out_at`, `requested_status`, `requested_check_in_at`, `requested_check_out_at`, `reason`, `status`, `reviewed_by_user_id`, `reviewed_at`, `review_remarks` | `idx_att_correction_emp`, `idx_att_correction_status` |
| `shifts` (L47–L63) | `2` | `code` (unique), `name`, `start_time`, `end_time`, `grace_minutes` (default `15`), `break_minutes` (default `60`), `weekly_off_days` (jsonb default `[0]`), `overtime_enabled`, `overtime_rate_multiplier`, `is_active` | Unique `code` |
| `shift_change_requests` (L65–L91) | — | `employee_id`, `current_shift_id`, `requested_shift_id`, `effective_date`, `reason`, `status`, reviewer fields | `idx_shift_change_req_emp`, `idx_shift_change_req_status` |
| `holidays` (L93–L110) | — | `name`, `holiday_date`, `department_id`, `holiday_type` (`national\|regional\|company`), `is_optional` | `idx_holidays_date`, `idx_holidays_dept_date` |
| `leave_types` / `leave_balances` / `leave_balance_transactions` / `leave_requests` (L185–L285) | `0` balances/requests | Leave quotas, yearly per-employee balance ledger, half-day & supporting doc rules, 2-stage manager->HR approvals | `uq_leave_balance_emp_type_year`, `idx_leave_balance_tx_emp`, `idx_leave_requests_*` |

*Note:* A separate `employee_attendance_profiles` table does **not** exist; shift (`assigned_shift_id`), work location (`work_location`), and user link (`user_id`) reside on `employees` (`hr.ts:103-164`).

---

## 2. Existing Endpoints & Request/Response Contracts

Base route: `/api/v1/attendance` (`apps/api/src/modules/attendance/attendance.routes.ts` & `crud-ops.routes.ts`).

| Method & Endpoint | Auth / Permission | Request Format | Service / Behavior Notes |
|---|---|---|---|
| `GET /api/v1/attendance/records` | `attendance.read` | Query: `page`, `pageSize`, `search`, `status`, `fromDate`, `toDate`, `departmentId`, `shiftId`, `isFieldVisit` | Scoped via `getScopedEmployeeIds(scope)` (self + reporting team for managers, self-only for employees). |
| `GET /api/v1/attendance/records/:recordId` | `attendance.read` (`crud-ops`) | Path `recordId` | Calls `assertReadableEmployee(scope, row.employeeId)`. |
| `POST /api/v1/attendance/records/check-in` | `attendance.create` | `attendanceCheckInSchema`: `{ employeeId, attendanceDate, shiftId?, checkInTime?, isFieldVisit?, siteId?, taskId?, latitude?, longitude?, status?: 'present'\|'wfh', notes? }` | Enforces `isFullHrAdmin \|\| scope.ownEmployeeId === employeeId`. Rejects duplicate date with `409 ConflictError`. |
| `POST /api/v1/attendance/records/:recordId/check-out` | `attendance.create \| attendance.update` | `attendanceCheckOutSchema`: `{ checkOutTime?, latitude?, longitude?, notes? }` | Enforces self or HR admin. Rejects duplicate check-out (`409`) or `checkOut <= checkIn` (`400`). Clears `isMissingPunch = false`. |
| `PATCH /api/v1/attendance/records/:recordId/correct` | `attendance.update` | `{ status, checkInAt?, checkOutAt?, overtimeApproved?, correctionReason }` | Blocks self-approval (`assertNotSelfApproval`). Recalculates shift metrics. |
| `GET /api/v1/attendance/correction-requests` | `attendance.read` | Query filters | Scoped via `getScopedEmployeeIds(scope)`. |
| `POST /api/v1/attendance/correction-requests` | `attendance.create \| attendance.update` | `{ employeeId, attendanceDate, requestedStatus, requestedCheckInAt?, requestedCheckOutAt?, reason }` | Enforces `assertSelfOrHr`. |
| `POST /api/v1/attendance/correction-requests/:requestId/review` | `attendance.update` | `{ decision: 'approved'\|'rejected', reviewRemarks? }` | Blocks self-approval; updates/inserts `attendance_records` in transaction. |
| `GET/POST /api/v1/attendance/shifts`, `shift-change-requests` | `shifts.read` / `shifts.create` / `shifts.update` | Standard pagination / shift payload | Supports shift change requests (`assertSelfOrHr` + `assertNotSelfApproval`). |
| `GET/POST /api/v1/attendance/holidays` | `holidays.read` / `holidays.create` | Holiday fields | Company/department holiday listing. |
| `GET/POST /api/v1/attendance/leave-*` | `leave.read` / `leave.create` / `leave.approve` | Leave request / cancel / 2-stage review | Deducts/refunds `leave_balances` and syncs `attendance_records` (`on_leave` / `half_day`). |

---

## 3. Verified Business Logic & Edge Cases

1. **Duplicate Protection:**
   - Check-in: application check `findAttendanceByEmployeeAndDate` + unique constraint `uq_attendance_employee_date` (`attendance.ts:146`) prevents two punches on the same date (`409`).
   - Check-out: `if (existing.checkOutAt) throw ConflictError` (`attendance.service.ts:221-223`).
2. **Shift, Overnight, Late, Early & Overtime (`computeShiftMetrics`, `attendance.repository.ts:62-122`):**
   - Hardcodes `DEFAULT_SHIFT_TIMEZONE_OFFSET = '+05:30'`.
   - Overnight shifts (`endMins <= startMins`) add `86_400_000` ms (`24h`) to `scheduledEnd`.
   - Late mark: `diffStart > shift.graceMinutes && diffStart < 600` sets `lateMinutes` and initial `status = 'late'`.
   - Overtime: requires `shift.overtimeEnabled && diffOt > 15 && diffOt < 720`. `overtimeApproved` defaults to `false` until admin correction or payroll review.
   - Work minutes: deducts `shift.breakMinutes` when `rawWork > shift.breakMinutes + 60`.
3. **Half-Day & Leave Collision Bug (`attendance.repository.ts:1359-1387`, `attendance.service.ts:180-188`):**
   - Approved half-day leave pre-creates an `attendance_records` row with `status = 'half_day'` and `checkInAt = null`.
   - If the employee then clocks in on that half-day via `POST /attendance/records/check-in`, `findAttendanceByEmployeeAndDate` sees the row and throws **`409 ConflictError`**.
4. **Absent, Weekend & Holiday:**
   - No background job auto-marks `absent`; `hr_settings.autoMarkAbsentCutoffTime` is saved but never executed (`hr.service.ts:49,60`). Payroll treats unmarked days according to `treatMissingDaysAsAbsent` (`payroll-attendance.ts:182-186`).
   - `checkIn` does not flag or warn when punching on a `holiday` or `weeklyOffDay`.
5. **Correction Calculation Discrepancy (`attendance.repository.ts:782-843`):**
   - `reviewCorrectionRequest` calculates raw `(checkOutAt - checkInAt)` without calling `computeShiftMetrics` (misses break deduction, late/early/OT minutes, and leaves `shiftId` empty on newly inserted records).
6. **Manager Approval Scope Gap (`attendance.service.ts:264-267, 335-338`):**
   - `correctAttendance` and `reviewCorrectionRequest` verify `assertNotSelfApproval` (`attendance.update`) but omit `assertReadableEmployee(scope, empId)`, allowing a `department_manager` with `attendance.update` to approve corrections outside their reporting team.

---

## 4. Mobile Compatibility Assessment

| Requirement | Status | Gap Details |
|---|---|---|
| Mobile check-in / check-out | **PARTIALLY READY** | Requires `employeeId` & `attendanceDate` in body and `:recordId` in check-out path. Lacks `/attendance/me/today`, `/attendance/me/check-in`, `/attendance/me/check-out`. |
| GPS coordinates (`lat/lng`) | **READY (Basic)** | `check_in_lat/lng` and `check_out_lat/lng` (`numeric(10,7)`) exist in DB and Zod schemas (`optional().nullable()`). |
| Location accuracy & timestamp | **MISSING** | No `accuracyMeters`, `locationTimestamp`, `provider`, or `isMockLocation` stored or validated. |
| Device metadata | **MISSING** | No `deviceId`, `platform`, `osVersion`, or `appVersion` stored on punch events. |
| Site / task reference | **PARTIALLY READY** | `site_id` and `task_id` exist on `attendance_records` without FK constraints or server-side existence validation; cannot be supplied during check-out. |
| Offline submission handling | **MISSING** | `checkInTime` / `checkOutTime` are unvalidated strings; no server vs client timestamp separation, no clock-skew checks, and check-out fails offline if `recordId` hasn't been created yet. |
| Duplicate request protection | **PARTIALLY READY** | DB unique index blocks duplicate dates with `409 Conflict`, which breaks offline retry loops (`Idempotency-Key` is needed to return `200` on retries). |
| Non-HR employee RBAC | **PARTIALLY READY** | `employee` and `technician` have `attendance.read/create` and `leave.read/create`, but `sales_executive`, `sales_manager`, `service_manager`, `inventory_manager`, `purchase_*`, `accountant`, and `finance_manager` lack `attendance.create` / `leave.create` in `rbac-catalog.ts`. |

---

## 5. Architecture Recommendation: Extending `attendance_records` vs Separate Location Event Table

- **For Attendance Punches:** Extend `attendance_records` minimally (or store action-event metadata in a shared action-location event table) rather than creating redundant attendance tables:
  - Add `client_request_id` (unique nullable `varchar(64)` for idempotency), `check_in_accuracy_m`, `check_out_accuracy_m`, `check_in_captured_at`, `check_out_captured_at`, and `device_id` (or link to unified `location_events`).
- **Justification for a Separate `location_events` Table:**
  - Because **Tasks** (`TASK_START`, `TASK_COMPLETION`), **AMC Visits** (`VISIT_CHECK_IN`, `VISIT_CHECK_OUT`), and **Attendance** (`ATTENDANCE_CHECK_IN`, `ATTENDANCE_CHECK_OUT`) all share identical task/action-based GPS requirements (accuracy, timestamp, mock-location flag, offline capture time, audit trail, retention policy), storing **action-based location snapshots** in a single `mobile_location_events` (or `task_location_events`) table avoids duplicating accuracy/mock/device/geofence columns across `attendance_records`, `task_site_visits`, and `amc_visits`, while keeping `check_in_lat/lng` on existing tables as fast-read denormalized columns for the Admin Web UI.

---

## 6. Required Modifications (Backward-Compatible)

1. Add `/api/v1/attendance/me/today`, `POST /api/v1/attendance/me/check-in`, and `POST /api/v1/attendance/me/check-out` resolving `employeeId` and `shiftId` from `auth.user.id` automatically.
2. Support `Idempotency-Key` header / `clientRequestId` so offline check-in retries return the original record (`200`) instead of `409 Conflict`, and allow resolving check-out by `(employeeId, attendanceDate)` if `recordId` is absent.
3. Validate `checkInTime` / `checkOutTime` as strict ISO-8601 timestamps, record `serverReceivedAt` vs `clientCapturedAt`, and enforce reasonable max backdate window.
4. Fix half-day leave check-in collision (`attendance.service.ts:180-188`): allow check-in when existing row has `status === 'half_day' && checkInAt === null`.
5. Enforce `assertReadableEmployee` on manager corrections/approvals and call `computeShiftMetrics` inside `reviewCorrectionRequest`.
6. Enforce `hr_settings.fieldVisitGpsRequired` when `isFieldVisit === true` (`attendance.service.ts`).
7. Grant `attendance.create`, `leave.read`, `leave.create`, `holidays.read`, `shifts.read` to all employee-facing operational roles if they will use the Employee Mobile App.
