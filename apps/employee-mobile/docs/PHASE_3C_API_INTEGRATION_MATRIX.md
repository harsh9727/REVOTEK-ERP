# Revotek ERP — Phase 3C API Integration Matrix

**Base Path:** `/api/v1`  
**Envelope:** `{ success: true, data: T, meta: { requestId, pagination? } }`  
**Audit Date:** 2026-12-08  
**Legend:**
- **READY:** Endpoint exists today and matches mobile ESS requirements directly.
- **PARTIAL:** Endpoint exists today, with minor self-scoping, RBAC role-coverage, or payload gaps noted.
- **MISSING:** No endpoint or backing DB table exists today.

---

## Module 1 — Employee Dashboard (`app/(tabs)/index.tsx`)

| Screen Feature | Target Endpoint & Method | Permission / Scope | Current Status | Notes / Action |
| --- | --- | --- | --- | --- |
| Employee Header & Attendance Today | `GET /api/v1/dashboard/my` | `requireAuth` (self-scoped by `user.id`) | **READY** | Returns `employee`, `attendanceToday` (`canCheckIn`/`canCheckOut`), `tasksSummary`, `amcSummary`, `notifications.unreadCount`. |
| Monthly Attendance & Leave Summary | `GET /api/v1/hr/me` | `requireAuth` | **READY** | `profile.attendanceSummary` (`presentDays, lateDays, halfDays, absentDays, overtimeMinutes`) and `profile.leaveBalances`. *(Optional: surface directly inside `/dashboard/my`)* |
| Upcoming Holidays | `GET /api/v1/dashboard/my` + `GET /api/v1/attendance/me/schedule` | `requireAuth` (department/global holiday scoped) | **READY** | Returned directly in enriched `/dashboard/my` (`upcomingHolidays`) AND `/attendance/me/schedule` without requiring global `holidays.read`. |
| Recent Notifications | `GET /api/v1/notifications?page=1&pageSize=5&scope=my` | `requireAuth` | **READY** | Per-user `isRead` overlay supported. |
| Company Announcements Summary | `GET /api/v1/dashboard/my` + `GET /api/v1/announcements` | `requireAuth` | **READY** | Added via Migration `0036`: returns unread count + active published notices scoped by user department/role. |
| Pending Requests Count | `GET /api/v1/dashboard/my` + `GET /api/v1/hr/requests` | `requireAuth` | **READY** | Aggregates pending `employee_requests`, attendance corrections, leave requests, and shift change requests. |

---

## Module 2 — Employee Profile (`app/(tabs)/profile.tsx` & profile edit/correction modal)

| Screen Feature | Target Endpoint & Method | Permission / Scope | Current Status | Notes / Action |
| --- | --- | --- | --- | --- |
| View Own HR Profile | `GET /api/v1/hr/me` | `requireAuth` (returns `{ linked, employee, profile }`) | **READY** | Masks `documentNumber` & returns `profilePhotoUrl`. Excludes `auditHistory` unless HR admin. |
| Update Permitted Personal Fields | `PATCH /api/v1/hr/me` | `requireAuth` (`updateMyHrProfileSchema` strict allowlist) | **READY** | Only 14 personal fields + `profileMediaId`; rejects salary/dept/designation/status updates with `422`. |
| Upload Profile Photo | `POST /api/v1/media/signature` -> Cloudinary -> `POST /api/v1/media` -> `PATCH /api/v1/hr/me` | `media.upload` + self `employee` check (`bytes < 500KB`) | **READY** | `category: 'employee_profile'`, `relatedEntityType: 'employee'`, `relatedEntityId: ownEmployeeId`. Needs `expo-image-picker` + image compression on mobile. |
| Submit Restricted Profile Correction | `POST /api/v1/hr/requests` (`category: 'profile_correction'`) | `requireAuth` (self-owned) | **READY** | Added via Migration `0036` & `/api/v1/hr/requests` (`profile_correction`). |

---

## Module 3 — Attendance Management (`app/(tabs)/attendance.tsx`, `/attendance/history`)

| Screen Feature | Target Endpoint & Method | Permission / Scope | Current Status | Notes / Action |
| --- | --- | --- | --- | --- |
| Today's Punch & Check-In/Out Flags | `GET /api/v1/attendance/me/today` | `requireAuth` | **READY** | Returns `linked, attendanceDate, employee, shift, record, canCheckIn, canCheckOut`. |
| Check-In (Office / Field + Foreground GPS) | `POST /api/v1/attendance/me/check-in` | `requireAuth` + `Idempotency-Key` | **READY** | Supports server timestamping, `half_day` punch-in, duplicate prevention, geofence event & `fieldVisitGpsRequired` check. Needs `expo-location` (foreground only). |
| Check-Out (With Optimistic Lock) | `POST /api/v1/attendance/me/check-out` | `requireAuth` + `Idempotency-Key` | **READY** | Uses `expectedUpdatedAt` (`409` on conflict), computes `workMinutes`/`overtimeMinutes` on server. |
| Attendance History & Monthly Filter | `GET /api/v1/attendance/me/records` (plus `/attendance/records`) | `requireAuth` (forced to `ownEmployeeId`) | **READY** | Works across all roles without exposing team/other employee records; ignores spoofed `employeeId` query params. |
| Monthly Summary & Calendar View | `GET /api/v1/dashboard/my` + `GET /api/v1/attendance/me/records` + `/me/schedule` | `requireAuth` | **READY** | Calendar grid combines `/me/records` + `/me/schedule` (shift `weeklyOffDays` & holidays) + `/leave-requests`. |
| Submit Attendance Correction Request | `POST /api/v1/attendance/me/correction-requests` | `requireAuth` (`ownEmployeeId` derived server-side) | **READY** | Prevents employee spoofing (`createMyAttendanceCorrectionRequestSchema`) and preserves manager review via `attendance.update`. |
| Attendance Correction History | `GET /api/v1/attendance/me/correction-requests` | `requireAuth` (forced to `ownEmployeeId`) | **READY** | Strictly returns authenticated employee's own correction requests. |

---

## Module 4 — Shift & Work Schedule (`/schedule`)

| Screen Feature | Target Endpoint & Method | Permission / Scope | Current Status | Notes / Action |
| --- | --- | --- | --- | --- |
| Assigned Shift & Weekly Off Days | `GET /api/v1/attendance/me/schedule` + `GET /api/v1/attendance/me/today` | `requireAuth` | **READY** | Returns `shift`, `weeklyOffDays`, department-scoped `holidays`, and own `shiftChangeRequests` without global `shifts.read`. Read-only for employees. |
| Company Holidays List | `GET /api/v1/attendance/me/schedule` (or `/attendance/holidays`) | `requireAuth` (self dept + global) | **READY** | Filters national/regional/company holidays to global + employee department. |
| Shift Definitions List | `GET /api/v1/attendance/shifts` | `shifts.read` | **READY** | Read-only list of configured shifts (no rotating roster table exists in DB). |
| Shift Change Request (Track / Submit) | `GET` & `POST /api/v1/attendance/shift-change-requests` | `shifts.read` / `attendance.create` | **READY** | Existing workflow; employees cannot directly self-approve or modify `employees.assignedShiftId`. |

---

## Module 5 — Leave Management (`/leave`, `/leave/apply`, `/leave/[id]`)

| Screen Feature | Target Endpoint & Method | Permission / Scope | Current Status | Notes / Action |
| --- | --- | --- | --- | --- |
| Leave Types & Rules | `GET /api/v1/attendance/leave-types` | `leave.read` | **PARTIAL** | Works for `employee`, `technician`, `hr_*`, `department_manager`. |
| Leave Balances & Ledger Transactions | `GET /api/v1/attendance/leave-balances`, `/leave-balances/transactions` | `leave.read` (self-scoped) | **READY** | Authoritative remaining balances from backend (`allocatedDays`, `usedDays`, `remainingDays`). |
| Apply Leave | `POST /api/v1/attendance/leave-requests` | `leave.create` (`assertSelfOrHr`) | **READY** | Validates date range, half-day allowance, overlap, paid balance, required supporting document; two-stage approval stays HR/manager-controlled. |
| Upload Leave Supporting Document | `POST /api/v1/media/signature` -> `POST /api/v1/media` (`category: 'leave_supporting_doc'`) | `media.upload` + ownership check | **READY** | Fixed `canAccessMediaEntity` in `media.service.ts` to authorize own `leave_request` uploads and reject cross-employee IDs (`403`). Needs `expo-document-picker`. |
| Leave Request History & Rejection Remarks | `GET /api/v1/attendance/leave-requests` | `leave.read` (self-scoped) | **READY** | Includes `status`, `approvalStage`, `managerRemarks`, `reviewRemarks`, `reviewedAt`. No `GET /:requestId` route (use list item). |
| Cancel Pending Leave | `POST /api/v1/attendance/leave-requests/:requestId/cancel` | `leave.create` \| `leave.approve` (`assertSelfOrHr`) | **READY** | Supports cancelling pending or approved future leave cleanly. |

---

## Module 6 — Salary & Payslip (`/payslips`, `/payslips/[id]`)

| Screen Feature | Target Endpoint & Method | Permission / Scope | Current Status | Notes / Action |
| --- | --- | --- | --- | --- |
| Payslips List & Breakdown Details | `GET /api/v1/payroll/payslips` | `payslips.read` \| `payroll.read` (`userId === auth.user.id`, excludes `draft`) | **READY** | Includes earnings/deductions, `calculationBreakdown`, `payableDays`, `netPay`, `runStatus`. Missing single-item `GET /payslips/:id` route (select from list). |
| Download Payslip PDF | `GET /api/v1/payroll/payslips/:id/pdf` | `payslips.read` \| `payroll.read` (ownership verified) | **READY** | Binary `application/pdf` stream (`pdfkit`). Mobile must pass `Authorization: Bearer` header via `expo-file-system` / `expo-sharing`. |
| Active Salary Structure Summary | `GET /api/v1/payroll/my-structure` | `requireAuth` (masked bank/UAN/ESIC) | **READY** | Strictly self-scoped, read-only. |
| Advances & Loans View | `GET /api/v1/payroll/my-advances`, `/my-loans` | `requireAuth` | **READY** | Strictly self-scoped, read-only. |
| Submit Salary Query | `POST /api/v1/hr/requests` (`category: 'salary_query'`) | `requireAuth` | **READY** | Added via Migration `0036` (`employee_requests`) with strict ownership & HR review separation. |

---

## Module 7 — Employee Documents (`/documents`)

| Screen Feature | Target Endpoint & Method | Permission / Scope | Current Status | Notes / Action |
| --- | --- | --- | --- | --- |
| Personal HR Documents List | `GET /api/v1/hr/documents` | `employee_documents.read` (self-scoped) | **READY** | Lists `EmployeeDocumentItem[]` with masked `documentNumber`, `verificationStatus`, `expiryDate`. |
| Download HR Document | `GET /api/v1/hr/documents/:documentId/download-url` | `employee_documents.read` + `assertReadableEmployee` | **READY** | Returns temporary 300s Cloudinary `signedUrl` JSON (use authenticated download to temp file + share/view; never log URL). |
| Company Policies & Shared DMS Docs | `GET /api/v1/dms/documents`, `GET /api/v1/dms/documents/:docId` | `dms.read` (self/shared/company non-confidential) | **PARTIAL** | `dms.scope.ts` grants `dms.read` employees visibility to non-confidential `relatedModule: 'company' | 'other'` documents and explicitly shared files. No policy acknowledgement tracking or HR handbook chapters table exists. |
| Download DMS Document | `GET /api/v1/dms/documents/:docId/download-url` | `dms.read` + `dms.scope` check | **READY** | Returns `{ mediaId, signedUrl, expiresAt, fileName, mimeType, canPrint }`. |
| Commercial Invoices / Contracts | `GET /api/v1/documents` | **PROHIBITED for ESS** | **BLOCKED (By Design)** | Commercial client documents must NOT be exposed in ESS. |

---

## Module 8 — Employee Requests (`/requests`, `/requests/new`, `/requests/[id]`)

| Request Category | Target Endpoint & Method | Current Status | Notes / Action |
| --- | --- | --- | --- |
| Attendance Correction | `GET` & `POST /api/v1/attendance/correction-requests` | **READY** *(PARTIAL for non-emp roles)* | Exists and integrates with attendance approval & shift metric recomputation. |
| Shift Change Request | `GET` & `POST /api/v1/attendance/shift-change-requests` | **READY** | Exists and integrates with shift approval & employee assignment. |
| Resignation / Exit Request | `GET` & `POST /api/v1/hr/exits` | **READY** | Exists (`exit.read`, `exit.create`). |
| ERP Role / Module Access Request | `GET` & `POST /api/v1/admin/access-requests`, `POST /:id/cancel` | **READY** | Exists (`requireAuth`, 3-stage manager/admin/CEO workflow). |
| Profile Correction Request | `GET/POST /api/v1/hr/requests` (`category: 'profile_correction'`) | **READY** | Added in Migration `0036` with comment thread, cancel, and HR review workflow (`employees.update` / `hr.settings.update`). |
| Salary / Payroll Query | `GET/POST /api/v1/hr/requests` (`category: 'salary_query'`) | **READY** | Added in Migration `0036`. |
| Document Request (NOC / Letter) | `GET/POST /api/v1/hr/requests` (`category: 'document_request'`) | **READY** | Added in Migration `0036`. |
| Leave Query & General HR Request | `GET/POST /api/v1/hr/requests` (`category: 'leave_query' \| 'general_hr'`) | **READY** | Added in Migration `0036`. |

---

## Module 9 — Company Announcements & Holidays (`/announcements`, `/announcements/[id]`, `/alerts`)

| Screen Feature | Target Endpoint & Method | Current Status | Notes / Action |
| --- | --- | --- | --- |
| Personal Notifications Feed & Read State | `GET /api/v1/notifications`, `GET /:id`, `POST /:id/read`, `PATCH /:id/unread`, `POST /read-all` | **READY** | Supports per-user `notificationRecipients` read/unread & archive state. |
| Company Announcements / HR / Safety / Policy Notices | `GET /api/v1/announcements`, `GET /:id`, `POST /:id/read`, Admin `POST/PATCH/:id/publish/archive` | **READY** | Added in Migration `0036` (`company_announcements` + `announcement_reads`), published feed dept/role scoped, per-user read tracking, HR/Admin gated management. |
| Holiday Schedule & Announcements | `GET /api/v1/attendance/me/schedule` + `GET /api/v1/announcements?category=holiday_notice` | **READY** | Combines structured holiday calendar + HR holiday notices. |
