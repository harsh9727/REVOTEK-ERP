# Revotek ERP — Phase 3C Requirements & Gap Analysis

**Phase:** Phase 3C — Employee Self-Service (ESS)  
**Target Package:** `@revotek/employee-mobile` (`apps/employee-mobile`)  
**Audit Date:** 2026-12-08  
**Milestone:** Milestone 0 — Repository & API Audit (Pre-Implementation Gate)

---

## 1. Repository & Phase 3B Baseline Summary

- **Database Layer (`apps/api/src/db/schema/*`):** Uses PostgreSQL + Drizzle ORM (`30` schema files). There is no `packages/db` package; schema & RBAC seeds (`apps/api/src/db/seed/rbac-catalog.ts`) live in `apps/api`.
- **Shared Validation & Types (`packages/shared/src/*`):** Already provides `mobile.schema.ts`, `hr.schema.ts`, `attendance.schema.ts`, `payroll.schema.ts`, `dms.schema.ts`, `media.schema.ts`, `notifications.validators.ts`, `dashboard.schema.ts`, and `admin.schema.ts`.
- **Mobile Baseline (`apps/employee-mobile`):**
  - Expo SDK `58.0.0`, React Native `0.88.1`, Expo Router, TypeScript `~6.0.3`, TanStack Query `^5.80.6`, Axios `^1.9.0`, `expo-secure-store`.
  - Phase 3B auth lifecycle, single-flight 401 refresh mutex, `AuthProvider`, protected `RootNavigator`, and 5-tab bar (`Home`, `Tasks`, `Attendance`, `Alerts`, `Profile`) are complete.
  - **Missing Native Mobile Packages Needed for Phase 3C:**
    - `expo-location` (Module 3 foreground attendance location verification)
    - `expo-image-picker` / `expo-document-picker` (Modules 2, 5, 7, 8 profile photo, leave doc, employee document, request attachment uploads)
    - `expo-file-system` + `expo-sharing` (Modules 6 & 7 authenticated PDF payslip & signed document downloads)
    - *Note:* Package additions require explicit owner approval per Phase 3C rules before running `expo install` / `pnpm add`.

---

## 2. Module-by-Module Requirements vs Current Backend Reality

### Module 1 — Employee Dashboard (`Home`)
- **Available Backend:**
  - `GET /api/v1/dashboard/my` (`requireAuth`) returns `employee`, `attendanceToday` (`canCheckIn`, `canCheckOut`, `checkInAt`, `checkOutAt`, `workMinutes`, `isFieldVisit`), `tasksSummary`, `amcSummary`, `notifications.unreadCount`.
  - `GET /api/v1/hr/me` returns `profile.attendanceSummary` (monthly counts), `profile.leaveBalances`, `profile.leaveRequests`.
  - `GET /api/v1/attendance/holidays` (`holidays.read`) returns holidays.
  - `GET /api/v1/notifications?pageSize=5` (`requireAuth`) returns recent notifications.
- **Gaps Identified:**
  1. `GET /api/v1/dashboard/my` does not directly include monthly attendance summary, leave balance summary, upcoming holidays, pending requests count, or company announcements.
  2. Non-`employee` roles missing `holidays.read` (e.g., `finance_manager`, `sales_manager`) would get `403` on `/attendance/holidays` unless resolved safely via `/dashboard/my` or RBAC sync.
- **Handling Options:** Hydrate via `GET /dashboard/my` + `GET /hr/me` + `GET /holidays` + `GET /notifications` (zero DB change), **OR** add non-breaking summary fields (`attendanceMonthSummary`, `leaveBalancesSummary`, `upcomingHolidays`, `pendingRequestsCount`) to `/dashboard/my` + `announcementsSummary` if approved.

### Module 2 — Employee Profile
- **Available Backend:**
  - `GET /api/v1/hr/me` (`requireAuth`) returns full `EmployeeItem` (ID, name, email, phone, alternatePhone, personalEmail, department, designation, employmentType, joiningDate, reportingManagerName, workLocation, assignedShiftName, address, permanentAddress, emergencyContact*, bloodGroup, `profileMediaId`, `profilePhotoUrl`).
  - `PATCH /api/v1/hr/me` (`requireAuth`, strict allowlist `updateMyHrProfileSchema`) allows updating `phone`, `alternatePhone`, `personalEmail`, `address`, `permanentAddress`, `city`, `state`, `postalCode`, `country`, `emergencyContactName`, `emergencyContactPhone`, `emergencyContactRelationship`, `bloodGroup`, `profileMediaId`. Any restricted field (`departmentId`, `designationId`, `joiningDate`, `status`, etc.) returns `422`.
  - Profile photo upload: `POST /api/v1/media/signature` (`category: 'employee_profile'`, `relatedEntityType: 'employee'`, `relatedEntityId: ownEmployeeId`) -> Cloudinary upload -> `POST /api/v1/media` -> `PATCH /hr/me` (`profileMediaId`). Note `< 500 KB` image limit enforced by backend.
- **Gaps Identified:**
  1. **ABSENT:** Profile Correction Request workflow (`/hr/me/correction-requests` or generic `/hr/requests`) for HR-controlled fields (legal name, department, designation, joining date, work location, bank details). Employees currently have no way to request corrections to restricted fields with tracking status.

### Module 3 — Attendance Management
- **Available Backend:**
  - `GET /api/v1/attendance/me/today` (`requireAuth`) returns `employee`, assigned `shift` (`weeklyOffDays`, `startTime`, `endTime`), today's `record`, `canCheckIn`, `canCheckOut`.
  - `POST /api/v1/attendance/me/check-in` & `POST /api/v1/attendance/me/check-out` (`requireAuth`, `withMobileIdempotency`) enforce duplicate check-in prevention, `half_day` leave punch-in support, server timestamps, `hr_settings.fieldVisitGpsRequired`, optional foreground GPS telemetry (`latitude`, `longitude`, `accuracyMeters`, `altitudeMeters`, `isMockLocation`, `capturedAt`, `deviceId`, `appVersion`), and optimistic locking (`expectedUpdatedAt`).
  - `GET /api/v1/attendance/records` (`attendance.read`, self-scoped) supports paginated history & date filters (`fromDate`, `toDate`, `status`).
  - `GET /api/v1/attendance/correction-requests` (`attendance.read`) & `POST /api/v1/attendance/correction-requests` (`attendance.create` | `attendance.update`, self-scoped).
- **Gaps Identified:**
  1. **ABSENT:** Dedicated `/attendance/calendar` or `/attendance/summary` endpoint (can be computed cleanly on mobile from paginated `GET /attendance/records` + `GET /hr/me` `attendanceSummary` + `GET /attendance/holidays` + `shift.weeklyOffDays` + `GET /attendance/leave-requests`).
  2. **RBAC Note:** `service_manager`, `sales_manager`, `sales_executive`, `finance_manager`, `accountant`, `inventory_manager`, `purchase_*`, `store_manager`, `service_coordinator`, and `customer_care` lack `attendance.read` / `attendance.create` in `rbac-catalog.ts`. `GET /attendance/me/today` and `POST /attendance/me/check-in|check-out` work for all via `requireAuth`, but `GET /attendance/records` and `POST /attendance/correction-requests` currently reject non-`employee`/`technician`/`hr` roles with `403` unless `/attendance/me/records` and `/attendance/me/correction-requests` (or RBAC grants) are enabled.

### Module 4 — Shift & Work Schedule
- **Available Backend:**
  - `GET /api/v1/attendance/me/today` returns full assigned `shift` (`name`, `code`, `startTime`, `endTime`, `graceMinutes`, `breakMinutes`, `weeklyOffDays: number[]`, `overtimeEnabled`).
  - `GET /api/v1/attendance/shifts` (`shifts.read`) returns active shift definitions.
  - `GET /api/v1/attendance/holidays` (`holidays.read`) returns national, regional, and company holidays.
  - `GET /api/v1/attendance/shift-change-requests` & `POST /attendance/shift-change-requests` exist (requesting shift changes for HR review).
- **Gaps Identified:**
  1. **ABSENT:** Dedicated `/attendance/weekly-off` endpoint (`weeklyOffDays` array `[0..6]` lives on `shifts.weekly_off_days`).
  2. **Scope Reality:** Revotek ERP uses static assigned shift definitions (`employees.assignedShiftId`) rather than a per-day rotating shift roster table. Monthly shift schedule view derives working days vs weekly offs from assigned `shift.weeklyOffDays` + `/attendance/holidays` + approved shift changes. Employees cannot edit their own shift (`shifts.update` blocked).

### Module 5 — Leave Management
- **Available Backend:**
  - `GET /api/v1/attendance/leave-types` (`leave.read`)
  - `GET /api/v1/attendance/leave-balances` & `/leave-balances/transactions` (`leave.read`, self-scoped)
  - `GET /api/v1/attendance/leave-requests` (`leave.read`, self-scoped; returns `status`, `approvalStage`, `managerRemarks`, `reviewRemarks`)
  - `POST /api/v1/attendance/leave-requests` (`leave.create`, self-scoped; validates dates, half-day rules, overlap, required document, paid quota; cannot self-approve)
  - `POST /api/v1/attendance/leave-requests/:requestId/cancel` (`leave.create` | `leave.approve`, self-scoped; supports pending & approved refunds)
- **Bugs & Gaps Identified:**
  1. **Media Access Bug (`apps/api/src/modules/media/media.service.ts:358-393`):** When `relatedEntityType` is `'leave_request'`, `canAccessMediaEntity()` returns `false` for non-HR-admin users even though `isCategoryCompatibleWithEntity('leave_supporting_doc', 'leave_request')` allows it. **Mitigation:** Upload leave supporting doc with `relatedEntityType: 'employee'` and `relatedEntityId: ownEmployeeId` (verified allowed) OR apply a small fix in `media.service.ts`.
  2. **ABSENT:** Single leave request detail route `GET /attendance/leave-requests/:requestId` (can display detail directly from cached/fetched list item).
  3. **RBAC Note:** Non-HR/Dept-Manager/Employee/Tech roles (`finance_manager`, `sales_*`, `service_manager`, `accountant`, etc.) lack `leave.read` & `leave.create` in `rbac-catalog.ts`.

### Module 6 — Salary & Payslip
- **Available Backend:**
  - `GET /api/v1/payroll/my-structure` (`requireAuth`) returns active salary structure (masked bank account, UAN, ESIC) or `null`.
  - `GET /api/v1/payroll/my-advances` & `GET /api/v1/payroll/my-loans` (`requireAuth`).
  - `GET /api/v1/payroll/payslips` (`payslips.read` | `payroll.read`; strictly filters `employees.userId = auth.user.id` and `runStatus !== 'draft'` for employees; includes earnings/deductions `calculationBreakdown`, attendance days, net pay, run status).
  - `GET /api/v1/payroll/payslips/:id/pdf` (`payslips.read` | `payroll.read`; ownership verified; streams binary `application/pdf`).
- **Gaps Identified:**
  1. **ABSENT:** Dedicated **Salary Query / Payroll Dispute** workflow (`Module 8`).
  2. **ABSENT:** Single payslip JSON route `GET /api/v1/payroll/payslips/:id` (detail screen reads full `PayslipItem` already returned by `GET /payroll/payslips`).
  3. **PDF Auth Note:** Downloading `GET /payroll/payslips/:id/pdf` requires `Authorization: Bearer <token>`, so mobile must fetch with the authenticated HTTP client / `FileSystem.downloadAsync` with Bearer header (NOT unauthenticated `Linking.openURL`).
  4. **RBAC Note:** `service_manager`, `sales_manager`, `sales_executive`, `hr_executive`, `inventory_manager`, `purchase_*`, `store_manager`, `service_coordinator`, `customer_care` lack `payslips.read` in `rbac-catalog.ts` (`payroll/my-structure` works for all authenticated linked employees, while `/payroll/payslips` checks `payslips.read`).

### Module 7 — Employee Documents
- **Available Backend:**
  - `GET /api/v1/hr/documents` (`employee_documents.read`, self-scoped; masks `documentNumber`), `POST /api/v1/hr/documents` (`employee_documents.create`), `GET /api/v1/hr/documents/:documentId/download-url` (`employee_documents.read` -> `{ mediaId, signedUrl, expiresAt }`).
  - `GET /api/v1/dms/documents` (`dms.read`, scoped in `dms.scope.ts`: returns own docs, explicitly shared/permitted docs, and non-confidential `relatedModule: 'company'` / `'other'` docs!), `GET /api/v1/dms/documents/:docId`, `GET /api/v1/dms/documents/:docId/download-url` (`{ mediaId, signedUrl, expiresAt, fileName, mimeType, canPrint }`).
- **Gaps Identified:**
  1. **ABSENT:** Dedicated **Company Policy** / **Employee Handbook** module with read-acknowledgement tracking (`/guidance/*` is the Admin Web ERP user manual, NOT an HR employee handbook). Today, company policies can only be surfaced via DMS documents published with `relatedModule: 'company'` and `isConfidential: false` (or `HR` / `COMP` categories explicitly shared to employees).
  2. **Signed URL vs Binary Proxy:** Single document downloads return short-lived (`300s`) Cloudinary signed URLs JSON rather than an API binary stream. Mobile must NEVER log `signedUrl` or store Cloudinary URLs in AsyncStorage/React Query beyond ephemeral download use.

### Module 8 — Employee Requests
- **Available Backend Today:**
  1. **Attendance Correction Requests:** `GET/POST /api/v1/attendance/correction-requests`
  2. **Shift Change Requests:** `GET/POST /api/v1/attendance/shift-change-requests`
  3. **Exit / Resignation Requests:** `GET/POST /api/v1/hr/exits` (`exit.read`, `exit.create`)
  4. **System/RBAC Access Requests:** `GET/POST /api/v1/admin/access-requests` & `POST /:id/cancel` (`requireAuth`)
- **MISSING Backend Categories Explicitly Requested in Phase 3C:**
  - Profile correction request (for HR-locked profile fields)
  - Document request (NOC, Bonafide, Salary Certificate, Experience Letter)
  - Salary / payroll query
  - Leave-related query
  - General HR request
  *(Plus attachment / employee-HR remark exchange / cancellation for those categories.)*

### Module 9 — Company Announcements & Holidays
- **Available Backend Today:**
  - **Notifications:** `GET /api/v1/notifications`, `GET /notifications/:id`, `POST /notifications/:id/read`, `PATCH /notifications/:id/unread`, `POST /notifications/read-all`, `GET /notifications/unread-count` (`requireAuth`, per-user `notificationRecipients` read state).
  - **System Maintenance Banner:** `GET /api/v1/admin/public-config` (`maintenanceBanner`, `maintenanceMode`).
  - **Holidays:** `GET /api/v1/attendance/holidays` (`holidays.read`).
- **MISSING Backend Features Explicitly Requested in Phase 3C:**
  - **ABSENT:** `company_announcements` / `hr_notices` DB table, CRUD, publish/expiry dates, audience targeting (all employees / department / role), categories (`announcement`, `hr_notice`, `holiday_notice`, `policy_update`, `safety_notice`), attachments, and per-employee read/acknowledgement tracking.

---

## 3. Minimum Proposed Backend Changes (Awaiting Owner Decision)

Before any backend code or PostgreSQL migration is written, we present two explicit execution options for **Owner Approval**:

### Option A — Strictly Zero Backend Migrations (Reuse 100% Existing APIs Today)
- Build Phase 3C strictly against verified existing endpoints without modifying DB schema:
  - Modules 1–7 work largely end-to-end (Dashboard via `/dashboard/my` + `/hr/me` + `/holidays` + `/notifications`; Profile view/edit + photo upload via `/hr/me` + `/media/*`; Attendance check-in/out + history + corrections via `/attendance/*`; Shift & Holidays via `/attendance/me/today` + `/shifts` + `/holidays`; Leave via `/attendance/leave-*`; Salary & Payslip PDF via `/payroll/*`; Documents & Company DMS Policies via `/hr/documents` + `/dms/documents`).
  - **Limitations under Option A:**
    - Profile Correction, Salary Query, Document Request, Leave Query, and General HR Request cannot create server-backed records (only Attendance Correction, Shift Change, Resignation/Exit, and RBAC Access Requests work server-side).
    - Company Announcements show maintenance banner + HR/system notifications + holidays cleanly, without an HR-published multi-post Announcements feed.
    - Non-`employee`/`technician` roles missing RBAC grants on `/attendance/records`, `/leave-*`, `/payslips`, `/holidays`, `/shifts` would see role-restricted states unless handled.

### Option B — Minimum Additive Backend Extension (1 Small Migration + Clean Admin Web & Mobile Readiness) *(Recommended)*
Introduce minimal, backward-compatible Phase 3C additive backend support with zero breaking changes to existing ERP workflows:
1. **Migration `0035_phase3c_ess_requests_announcements.sql`:**
   - `employee_requests` table (`id, request_number, employee_id, user_id, category ['profile_correction'|'document_request'|'salary_query'|'leave_query'|'general_hr'], subject, description, payload_json, attachment_media_id, status ['pending'|'in_review'|'approved'|'rejected'|'resolved'|'cancelled'], reviewed_by_user_id, reviewed_at, hr_remarks, created_at, updated_at`) + `employee_request_comments` (optional add-info thread) — scoped strictly to `ownEmployeeId` for employees and readable/reviewable by HR (`employees.update` / `hr.read`).
   - `company_announcements` (`id, title, body, category ['announcement'|'hr_notice'|'holiday_notice'|'policy_update'|'safety_notice'], priority ['normal'|'important'|'urgent'], is_pinned, target_department_id, target_role_code, attachment_media_id, status ['draft'|'published'|'archived'], published_at, expires_at, created_by, updated_at`) + `announcement_reads` (`announcement_id, user_id, read_at`, PK/unique on both).
2. **Additive Endpoints:**
   - `/api/v1/hr/requests` (`GET`, `POST`, `GET /:id`, `POST /:id/comment`, `POST /:id/cancel`, `POST /:id/review` for HR)
   - `/api/v1/announcements` (`GET` published active list for current user's dept/role with `isRead` flag, `GET /:id`, `POST /:id/read`, plus HR Admin CRUD `POST`, `PATCH /:id`, `POST /:id/publish` gated cleanly behind `hr.settings.update` / `employees.update` / `notifications.manage`)
   - Enrich `GET /api/v1/dashboard/my` non-breakingly with `monthlyAttendance`, `leaveBalanceSummary`, `upcomingHolidays`, `pendingRequestsCount`, and `announcements` (`unreadCount` + latest pinned/recent notices).
   - Add `/attendance/me/records` and `/attendance/me/correction-requests` (or verify self-service RBAC grants for manager/sales/finance employees so *all* staff can view their own attendance/leave/payslips/holidays!).
   - Fix `canAccessMediaEntity` in `apps/api/src/modules/media/media.service.ts` so `relatedEntityType: 'leave_request'` and `'employee_request'` honor employee ownership cleanly.
3. **Admin Web Impact (`apps/admin`):**
   - Optional minimal HR sub-tabs/cards (or verified API parity without redesigning Admin Web) so HR can review `employee_requests` and publish `company_announcements` directly in Admin Web without touching DB manually. *(Can also verify all 58 Admin Web tests stay green.)*

### Option B Checklist Impact Summary
- **Database Impact:** Strictly 2 new additive tables (`employee_requests`, `company_announcements`, plus `announcement_reads`), zero modifications to existing tables/constraints, pre-migration PostgreSQL `.dump` backup required.
- **Mobile Dependencies Needed (Option A or B):** `expo-location`, `expo-image-picker`, `expo-document-picker`, `expo-file-system`, `expo-sharing` (`expo install` under SDK 58).
- **Existing ERP Impact:** Zero breaking changes to auth, tasks, AMC, inventory, purchases, CRM, finance, or payroll calculation logic.
