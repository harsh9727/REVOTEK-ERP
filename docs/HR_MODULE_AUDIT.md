# Revotek Elevators ERP — HR Module Audit & Security Gap Analysis

**Audit Date:** 2026-11-29  
**Auditor:** Senior Full-Stack & HRMS Security Audit (Phase 1)  
**Scope:** `apps/api`, `apps/admin`, `packages/shared`, Drizzle schemas (`0000`–`0018`), RBAC seed catalog, Media, Notifications, Reports, Dashboard, and Payroll.

---

## 1. Executive Summary & Feature Classification

| Module / Feature | Classification | Notes |
|---|---|---|
| **Department Management** | `Partially Implemented` | CRUD + archive exists; missing `headEmployeeId`, safe deletion/reassignment tx guard, department-wise report drilldown. |
| **Designation Management** | `Partially Implemented` | Create/edit exists; missing hierarchy/reporting designation, archive/deactivation with dependency check, and clearable optional department filter in UI. |
| **Employee Management** | `Partially Implemented` | Core CRUD + server pagination + archive exists; missing `firstName`/`middleName`/`lastName`, `bloodGroup`, `personalEmail`, `permanentAddress`, `emergencyContactRelationship`, probation/confirmation dates, `workLocation`, `assignedShiftId`, `profileMediaId` wiring in schemas, 12-tab Profile View, safe user-account deactivation on exit/archive, and self-service `/hr/me` scoping. |
| **HR Dashboard** | `Partially Implemented` | Basic `totalEmployees`, `presentToday`, `absentToday`, and `departmentEmployees` exist in `/dashboard/overview`, but dedicated HR Dashboard (probation, joinings/exits, late arrivals, half-day, on-leave, attendance %, birthdays, anniversaries, expiring docs/certs, interviews, onboarding, role-scoped filters) is `Not Implemented`. |
| **Attendance Management** | `Partially Implemented` / `Requires Bug Fix` | Basic check-in/check-out/correction exists, but `AttendancePage` search/sort/date filtering is broken, `checkIn` never detects `late` against shift grace minutes, overnight shift math is incomplete, field site/GPS check-in is missing, separate employee correction-request workflow is missing, and self-service ownership scoping is missing (`IDOR`). |
| **Leave Management** | `Partially Implemented` / `Security Missing` | Basic leave types, requests, and single-step approval exist, but missing half-day leave, supporting document attachment, leave balance visibility & transaction history, overlapping-leave/balance checks, cancellation workflow, Manager -> HR multi-stage approval, attendance sync on approval, and self-service ownership scoping (`IDOR` + self-approval allowed). |
| **Shift & Holiday Management** | `Partially Implemented` / `Requires Bug Fix` | Shifts & holidays CRUD exist; `PATCH /attendance/shifts/:id` uses wrong permission (`shifts.create`) and misses audit log; missing break duration, weekly-off config, overtime settings, shift assignment/change requests, department-wise holidays, and overnight shift calculation. |
| **Employee Document Management** | `Partially Implemented` / `Security Missing` | Upload metadata + verification exists; **critical gaps**: no signed-URL retrieval for `authenticated` Cloudinary assets (`mediaUrl` always `null`), plaintext `documentNumber` (Aadhaar/PAN) returned & CSV-exported without masking, missing `verifiedBy`/`verifiedAt`/expiry alerts, missing file-content/magic-byte & Cloudinary upload verification, and missing `employeeId` UUID query validation. |
| **Recruitment Management** | `Not Implemented` | No tables, APIs, or UI for job vacancies, candidates, interview schedules, 8-stage pipeline, or convert-to-employee workflow. |
| **Onboarding & Exit Management** | `Not Implemented` | No joining checklist, resignation submission, clearance workflow, asset/advance reconciliation, or F&F settlement. |
| **Performance Management** | `Partially Implemented` | Basic review CRUD exists (`reviewerName` hardcoded `null`); missing view/edit UI, goals/targets, appreciation/warnings, promotion recommendations, and verified Revotek technician/sales KPI metrics. |
| **Training & Skill Management** | `Not Implemented` | No skills catalog, employee skill levels, training schedules, attendance, assessments, or expiring certification tracking. |
| **Employee Asset & Tools Allocation** | `Not Implemented` | Inventory module (`items`, `warehouses`, `stockBalances`, `stockMovements`) exists, but no HR asset/tool/uniform/device allocation or return workflow links to it. |
| **Payroll & HR Integration** | `Partially Implemented` / `Requires Bug Fix` | Attendance preview, policy, salary structures, advances, loans, runs, and PDF payslips exist; **critical bugs**: `draft -> paid` skips advance/loan recovery, `fixed_30` penalizes 28-day months, static statutory deductions, review overrides still deduct late penalties, draft payslips exposed to employees, `readonly_user` has `payroll.read`, no Finance expense sync on payment, and no recalculation/installment controls. |
| **Notifications & Reminders** | `Security Missing` / `Partially Implemented` | `notifications` and `notification_preferences` exist, but **zero RBAC** on `/notifications/*`, `recipientUserId IS NULL` leaks cross-department data and shares read-state across users, and zero HR/leave/expiry/payroll notifications exist. |
| **HR Reports & Exports** | `Partially Implemented` / `Security Missing` | `reports` module has `hr`, `attendance`, `payroll` summaries, but `/reports/hr` and `/reports/attendance` only check generic `reports.read`, PDF export slices to 5 cols / 35 rows, `DataTable` exports only current server page, and several required HR reports are missing. |

---

## 2. Existing Database Tables Audited

- **HR (`apps/api/src/db/schema/hr.ts`)**: `departments`, `designations`, `employees`, `employee_documents`, `performance_reviews`
- **Attendance (`apps/api/src/db/schema/attendance.ts`)**: `shifts`, `holidays`, `attendance_records`, `leave_types`, `leave_balances`, `leave_requests`
- **Payroll (`apps/api/src/db/schema/payroll.ts`)**: `salary_structures`, `salary_advances`, `employee_loans`, `payroll_runs`, `payroll_attendance_reviews`, `payroll_items`
- **Media (`apps/api/src/db/schema/media.ts`)**: `media_assets`
- **Notifications (`apps/api/src/db/schema/notifications.ts`)**: `notifications`, `notification_preferences`
- **Supporting**: `users`, `roles`, `permissions`, `audit_logs`, `system_settings`, `approval_workflows`, `items`, `warehouses`, `stock_balances`, `stock_movements`, `expenses`, `tasks`, `amc_contracts`, `amc_visits`, `leads`, `commercial_documents`, `sites`

---

## 3. Critical Security Weaknesses Found

1. **IDOR & Unscoped Employee / Attendance / Leave Endpoints**:
   - `GET /attendance/records`, `POST /attendance/records/check-in`, `POST /attendance/records/:recordId/check-out`, `GET /attendance/leave-requests`, and `POST /attendance/leave-requests` do not restrict self-service users (`employee`, `technician`) to their own `employeeId`.
   - `reviewLeaveRequest` does not prevent self-approval (`emp.userId === actorUserId`).
   - `DELETE /media/:mediaId` lacks ownership verification and does not destroy the asset on Cloudinary.
2. **Unmasked Sensitive Data**:
   - `documentNumber` (Aadhaar, PAN, Passport, Driving Licence) is returned unmasked in `GET /hr/documents` and exported unmasked in `EmployeeDocumentsPage`.
   - `readonly_user` inherits `payroll.read`, `payslips.read`, `employee_documents.read`, and `reports.read` via `READ_ONLY_CODES`.
   - Employees with `payslips.read` can fetch `draft` payroll payslips before approval.
3. **Document Storage & Upload Validation Gaps**:
   - `employee_document` assets are uploaded as `authenticated` (`secureUrl: null`), leaving HR unable to preview/download via signed short-lived URLs.
   - Cloudinary upload signature omits `max_file_size` / `allowed_formats` enforcement, and `POST /media/` trusts client-supplied `secureUrl`, `bytes`, and `deliveryType` without domain/type verification.
4. **Notification Data Leakage & Shared State Corruption**:
   - `/notifications/*` lacks permission checks; `recipientUserId IS NULL` system reminders expose AMC/finance/inventory alerts to all authenticated users and share a single `isRead` flag globally.
5. **Report Export Permission & Audit Gaps**:
   - `DataTable` enables CSV/Excel export on all pages without gating by `*.export` permissions.
   - `GET /reports/:domain` and `/pdf` do not enforce domain-specific permissions on `hr`, `attendance`, `tasks`, `crm`, `sales`, `amc`, `inventory`, `purchases` and do not record sensitive export audit events.
6. **Input Validation & Concurrency Bugs**:
   - `GET /hr/documents?employeeId=...` lacks UUID validation; date strings lack strict `YYYY-MM-DD` validation; sequential code generators (`EMP-`, `ADV-`, `LOAN-`) use `count(*) + 1` race-prone patterns; leave approval lacks atomic `WHERE status = 'pending'` locking.

---

## 4. Prioritized Development Execution Plan

1. **Phase 1 (Complete)**: Codebase & security audit + baseline documentation.
2. **Phase 2–3**: Core HR Schema Migration, RBAC hardening (`hr_executive`, `department_manager`, scoped self/team/all access, masked PII/government IDs), Employee 12-tab Profile, Departments (head + safe deactivation), Designations (hierarchy + archive guard), and HR Dashboard.
3. **Phase 4–6**: Attendance (field site/GPS check-in, late/early/overtime/overnight math, correction requests, search/sort fix), Leave (half-day, overlap/balance checks, balance ledger, Manager -> HR workflow, attendance sync, cancellation), and Shifts & Holidays (breaks, weekly offs, shift change requests, department holidays).
4. **Phase 7**: Secure Document Management (signed short-lived Cloudinary URLs, magic-byte/MIME validation, upload hardening, verification metadata, expiry reminders, masked ID display).
5. **Phase 8–12**: Recruitment Pipeline & Candidate-to-Employee conversion, Onboarding Checklists & Exit/F&F Settlement, Performance Goals & Verified Metrics, Training & Skills/Certifications, and Inventory-backed Employee Asset Allocation.
6. **Phase 13–15**: Payroll fixes (`draft -> approved -> paid`, `fixed_30` fix, configurable Indian statutory rules, overtime/installments, Finance expense sync, payslip breakdown), Role-scoped HR Notifications, and Full HR Reports & Excel/PDF Exports with export audit logging.
7. **Phase 16**: Final security audit, automated unit/integration/RBAC/IDOR tests, `typecheck`, `lint`, `build`, migrations, and completion report.
