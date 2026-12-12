# Module and Feature Audit

Audit date: 2026-12-12. Code audited: commit `015d58a` on `main`.

This report lists every module found, its features, screens, API routes, tables and gaps. Finding IDs such as `HR-01` are explained in [BUGS_ISSUES_AND_TECHNICAL_DEBT.md](BUGS_ISSUES_AND_TECHNICAL_DEBT.md).

## How to read the status column

| Status | Meaning in this report |
|---|---|
| COMPLETE & VERIFIED | The flow ran during this audit against a real PostgreSQL database and gave the right result |
| IMPLEMENTED BUT NOT FULLY VERIFIED | Screen, endpoint and table are connected in code, but the flow was not run against a real database |
| PARTIALLY IMPLEMENTED | Works in part; the evidence column names what is missing or wrong |
| UI ONLY / PLACEHOLDER | Visible or saved, with no working behaviour behind it |
| NOT IMPLEMENTED | Expected or referenced, but absent |
| BROKEN | A normal use gives an error or a wrong result, or a control it claims does not hold |
| BLOCKED | Written, but cannot be reached because of another defect |

The existing test suites pass, but most API tests replace the database with mocks. A passing mocked test was **not** counted as verification. "BROKEN" does not mean the whole screen fails: read the evidence.

No admin screen was opened in a browser and the mobile app was not run on a device. Screen behaviour is therefore read from code.

## Status by module

Counts of feature rows in this report. They show where work is concentrated; they are not a percentage complete.

| Module | Verified | Implemented, not verified | Partial | UI only | Not implemented | Broken | Blocked |
|---|---|---|---|---|---|---|---|
| Authentication and sessions | 3 | 3 | 1 | 0 | 0 | 1 | 0 |
| Users, roles and administration | 0 | 7 | 3 | 3 | 0 | 1 | 0 |
| Audit log | 1 | 1 | 0 | 0 | 1 | 0 | 0 |
| HR core | 0 | 5 | 2 | 0 | 1 | 1 | 0 |
| HR lifecycle | 0 | 4 | 1 | 1 | 0 | 1 | 1 |
| Attendance, shifts, holidays, leave | 0 | 2 | 5 | 0 | 2 | 1 | 0 |
| Payroll | 0 | 3 | 4 | 0 | 2 | 2 | 0 |
| ESS | 0 | 2 | 2 | 0 | 0 | 0 | 0 |
| Tasks and field service | 0 | 2 | 14 | 1 | 0 | 4 | 0 |
| Service complaints / breakdown | 0 | 0 | 2 | 0 | 4 | 0 | 0 |
| AMC | 0 | 2 | 8 | 0 | 1 | 6 | 0 |
| CRM | 0 | 6 | 6 | 0 | 0 | 3 | 0 |
| Customers | 0 | 4 | 5 | 0 | 0 | 2 | 0 |
| Commercial documents | 0 | 2 | 2 | 0 | 4 | 1 | 0 |
| DMS | 0 | 5 | 5 | 1 | 1 | 2 | 0 |
| Media | 0 | 2 | 1 | 0 | 1 | 1 | 0 |
| Inventory | 0 | 1 | 4 | 0 | 0 | 10 | 0 |
| Purchases | 0 | 3 | 5 | 0 | 0 | 6 | 0 |
| Finance | 0 | 3 | 10 | 0 | 0 | 6 | 0 |
| Dashboard | 0 | 2 | 1 | 0 | 1 | 1 | 0 |
| Reports | 0 | 2 | 6 | 0 | 2 | 3 | 0 |
| Notifications | 0 | 3 | 10 | 3 | 2 | 1 | 0 |
| Record exports | 0 | 2 | 0 | 0 | 3 | 1 | 0 |
| Guidance | 0 | 1 | 0 | 0 | 0 | 1 | 0 |
| Health and API docs | 0 | 2 | 1 | 0 | 0 | 0 | 0 |
| Employee Mobile Application | 0 | 10 | 11 | 1 | 4 | 0 | 0 |
| Admin shell | 0 | 9 | 3 | 0 | 3 | 0 | 0 |
| Shared package | 0 | 1 | 1 | 0 | 0 | 1 | 0 |
| **Total** | **4** | **89** | **113** | **10** | **32** | **56** | **1** |

## Features that are COMPLETE & VERIFIED

These ran against a throwaway PostgreSQL 19 database built from the repository's own migrations.

| Feature | Evidence |
|---|---|
| All 37 migrations and the role seed on an empty database | 220 tables, 252 permissions, 19 roles, 1 admin user created |
| Mobile login, refresh token rotation, one winner under concurrent refresh, reuse detection | `apps/api/src/__tests__/phase2b1-live-db.integration.test.ts` tests 1-4 |
| Session cleanup job | same file, test 5 |
| Logout, session revocation and password change end refresh tokens | same file, tests 6 and 7 |
| Only one task per AMC visit when the generator runs twice at once (for visits in `scheduled` status; see TA-02 for the gap) | same file, test 8 |
| Completing a task: one success and one conflict under concurrency; visit status follows the task | same file, tests 9 and 13 |
| One check-in per day under concurrency; idempotent replay (the date and time are not validated, see HR-04) | same file, tests 10 and 11 |
| Audit rows record user agent and module | same file, test 12 |
| ESS requests, comments, review and announcements at API level (no admin screen exists, see HR-18) | `apps/api/src/__tests__/phase3c-live-db.integration.test.ts` |
| Login, role permission checks (403 on payroll, finance and CRM for roles without them) | audit probes over HTTP |

## Module index

1. Authentication and sessions 2. Users, roles and administration 3. Audit log 4. HR core 5. HR lifecycle 6. Attendance and leave 7. Payroll 8. Employee self-service 9. Tasks and field service 10. Complaints 11. AMC 12. CRM 13. Customers 14. Commercial documents 15. DMS 16. Media 17. Inventory 18. Purchases 19. Finance 20. Dashboard 21. Reports 22. Notifications 23. Record exports 24. Guidance 25. Health and API docs 26. Employee mobile app 27. Admin shell 28. Shared package

---

## Module: Authentication and sessions

**Purpose.** Sign-in, session control and password recovery for both clients.

**Screens.** Admin: `apps/admin/src/features/auth/` (login, forgot password). Mobile: `apps/employee-mobile/app/(auth)/`.

| Feature | Status | Evidence |
|---|---|---|
| Login by e-mail, phone or employee code | COMPLETE & VERIFIED | `apps/api/src/modules/auth/auth.service.ts:130-260`; live tests and audit probes |
| Mobile access token (120 min) and rotating refresh token (30 days) with reuse detection | COMPLETE & VERIFIED | `auth.service.ts:326-400`; live tests 1-4. A lost reply signs the user out (CL-09) |
| Web HttpOnly cookie session with CSRF header | IMPLEMENTED BUT NOT FULLY VERIFIED | `apps/api/src/middleware/auth.ts`; covered by mocked tests |
| Logout, logout all, list and revoke own sessions | COMPLETE & VERIFIED | live test 6. With an expired mobile token the server session is not revoked (CL-08) |
| Account lockout | IMPLEMENTED BUT NOT FULLY VERIFIED | `auth.service.ts:170-215`; counter race AD-08 |
| Forgot password: OTP, verify, reset | IMPLEMENTED BUT NOT FULLY VERIFIED | Needs SMTP, which was not tested; AD-08 |
| Change password | PARTIALLY IMPLEMENTED | API verified (live test 7) and mobile has a screen; **the admin web has none** (CL-02) |
| Forced password change at first login | BROKEN on the admin web | Reproduced: login succeeds, then every request returns 403 (CL-02) |

**API** (`/api/v1/auth`): POST `/login`, `/refresh`, `/forgot-password`, `/resend-reset-otp`, `/verify-reset-otp`, `/reset-password`, `/logout`, `/logout-all`, `/change-password`; GET `/me`, `/sessions`; DELETE `/sessions/:sessionId`.

**Tables.** `users`, `user_sessions`, `user_refresh_tokens`, `password_reset_tokens`, `login_events`, `security_events`.

## Module: Users, roles and administration

**Purpose.** Accounts, roles and permissions, company settings, security policy, access requests, backups, features and system health.

**Screens** (`apps/admin/src/features/admin/`): `/admin/dashboard`, `/users`, `/roles`, `/permissions`, `/departments`, `/hierarchy`, `/workflows`, `/audit-logs`, `/login-history`, `/sessions`, `/security-settings`, `/access-requests`, `/backups`, `/features`, `/import-export`, `/system-health`, `/company-settings`, `/system-settings`, `/settings` (all under `/admin`).

| Feature | Status | Evidence |
|---|---|---|
| Create, edit, suspend, reactivate, archive, restore, unlock users | IMPLEMENTED BUT NOT FULLY VERIFIED | Create, edit and role assignment ran in probes; the other actions were read only. `apps/api/src/modules/users/` |
| Admin password reset | IMPLEMENTED BUT NOT FULLY VERIFIED | Runs; allows escalation (AD-05) |
| Invite user | BROKEN | Reproduced: an invited user cannot sign in (AD-02) |
| Link a user to an employee | IMPLEMENTED BUT NOT FULLY VERIFIED | `apps/api/src/modules/users/users.repository.ts:471-570` |
| Roles: create, duplicate, edit, delete | IMPLEMENTED BUT NOT FULLY VERIFIED | An actor cannot grant a permission they do not hold; `apps/api/src/modules/roles/` |
| Access requests with manager, admin and CEO stages | PARTIALLY IMPLEMENTED | Stage permission and self-approval checks are present (`admin.routes.ts:469-478`). Extra-permission grants have no effect (AD-03); expiry can delete a permanent role (AD-04) |
| Security policy | PARTIALLY IMPLEMENTED | Lockout and password rules are used; password expiry and OTP lifetime are not (AD-07) |
| Approval workflows | UI ONLY / PLACEHOLDER | Saved, read by no module (AD-07) |
| Feature flags and maintenance mode | UI ONLY / PLACEHOLDER | Saved, read by no module (AD-07) |
| Backups: run, verify, restore approval | UI ONLY / PLACEHOLDER | Reproduced: marked completed and recoverable with no backup made (AD-01) |
| Sessions, login history, security events | IMPLEMENTED BUT NOT FULLY VERIFIED | `apps/api/src/modules/admin/admin-security.service.ts` |
| Company and system settings | IMPLEMENTED BUT NOT FULLY VERIFIED | Consumers of each setting were not all traced |
| User export | PARTIALLY IMPLEMENTED | Stops at 200 rows (AD-13) |
| System health, import and export monitor | IMPLEMENTED BUT NOT FULLY VERIFIED | Read only |

**API.** `/api/v1/admin` (41 routes, `admin.routes.ts`), `/api/v1/users` (18 routes), `/api/v1/roles` (7 routes). Each has `requireAuth`; every route has a permission guard except `/admin/public-config` and the `/admin/access-requests` routes, which any signed-in user may call and which check the stage in the handler.

**Tables.** `users`, `roles`, `permissions`, `user_roles`, `role_permissions`, `approval_workflows`, `user_invitations`, `access_requests`, `access_request_grants`, `backup_history`, `security_events`, `feature_flags`, `system_settings`.

**Missing functionality.** Accept-invitation flow, real backups, any effect for workflows and feature flags.

## Module: Audit log

| Feature | Status | Evidence |
|---|---|---|
| Write audit events | COMPLETE & VERIFIED | live test 12; writes are best effort (AD-09) |
| Search, filter, detail and export | IMPLEMENTED BUT NOT FULLY VERIFIED | `GET /admin/audit-logs`, `/export`, `/:id`; exports redact secrets |
| Retention | NOT IMPLEMENTED | `auditRetentionDays` is read by no job (AD-07) |

**Table.** `audit_logs`. **Screen.** `/admin/audit-logs`.

---

## Module: HR core (employees, departments, designations, documents, performance, settings, dashboard)
**Purpose:** employee master, org structure, document vault, reviews/goals.

**Screens:** `/hr/dashboard` HrDashboardPage; `/hr/employees` EmployeesPage; `/hr/departments` DepartmentsPage; `/hr/designations` DesignationsPage; `/hr/documents` EmployeeDocumentsPage; `/hr/performance` PerformanceManagementPage; `/hr/settings` HrSettingsPage (all `apps/admin/src/features/hr/*.tsx`). Mobile: own profile, own HR documents (`apps/employee-mobile/src/services/ess/ess.service.ts`).

| Feature | Status | Evidence |
|---|---|---|
| Employee list, filters, paging, create, edit, archive | IMPLEMENTED BUT NOT FULLY VERIFIED | server-side paging `apps/admin/src/features/hr/EmployeesPage.tsx`, `apps/api/src/modules/hr/hr.repository.ts:547-760`; hr-media/hr-phase16 (mocked) |
| Re-use of an archived employee's email / department code / designation code | BROKEN (500, HR-15) | `apps/api/src/modules/hr/hr.repository.ts:532-545`; `apps/api/src/db/migrations/0002_right_ender_wiggin.sql:39-40,56,109` |
| Create a login user with the employee | NOT IMPLEMENTED | `apps/api/src/modules/hr/hr.service.ts:289-312`; link only from Admin > Users (`apps/api/src/modules/users/users.repository.ts:471-570`) |
| 360 profile bundle | IMPLEMENTED BUT NOT FULLY VERIFIED | `apps/api/src/modules/hr/hr.repository.ts:1588-1770`; salary visibility issue HR-13 |
| Departments / designations CRUD + archive guard | IMPLEMENTED BUT NOT FULLY VERIFIED | hr-media.test.ts (mocked) |
| Documents: upload, verify, reject, signed download | IMPLEMENTED BUT NOT FULLY VERIFIED | scope checked on both the document and the media asset: `apps/api/src/modules/hr/hr.service.ts:446-458`, `apps/api/src/modules/media/media.service.ts:895-923` |
| Performance reviews and goals | PARTIALLY IMPLEMENTED | reads scoped; writes have no scope or self check (HR-12) |
| HR settings | PARTIALLY IMPLEMENTED | `autoMarkAbsentCutoffTime`, `probationDefaultDays`, `noticePeriodDefaultDays` are saved but read by no code (HR-24) |
| HR dashboard | IMPLEMENTED BUT NOT FULLY VERIFIED | UTC "today" `apps/api/src/modules/hr/hr.repository.ts:72-74` (HR-10) |

**Forms / key fields:** employee: names, official/personal email, phones, department, designation, manager, shift, employment type, status, joining/probation/confirmation dates, DOB, address, emergency contact, photo. `userId` is accepted by the API but is not on the form.
**Tables:** employees server-side search/filter/sort/paging; every other HR table loads the full list and filters in the browser.
**Operations:** add/edit/view/archive/download (PDF/XLSX via `/exports/records`). "Export all" is capped at 100 rows (HR-20).

| Method and path (/hr) | Guard |
|---|---|
| GET /dashboard, /employees, /employees/:id, /employees/:id/profile, /employees/work-locations | employees.read (detail/list also scoped) |
| POST /employees; PATCH /employees/:id; POST /employees/:id/archive | employees.create; .update; .delete |
| DELETE /employees/:id (crud-ops) | employees.delete |
| GET, PATCH /me | login only, allow-listed fields |
| GET, PATCH /settings | hr.settings.read / .update |
| departments, designations: GET / POST / PATCH / POST archive | *.read / create / update / delete |
| documents: GET / POST / PATCH / GET download-url / DELETE | employee_documents.read / create / verify / read / (verify or employees.delete) |
| performance-reviews (alias /performance), goals: GET / POST / PATCH / DELETE | performance.read / create / update / update |

**DB tables:** employees, departments, designations, employee_documents, performance_reviews, performance_goals, system_settings, media_assets, users, user_sessions.
**Roles:** write: hr_manager (all), hr_executive (create/update, verify documents, create reviews), department_manager (performance only), CEO. Read: nearly all roles have employees.read, narrowed by `hr.scope.ts` to self + team.
**Dependencies:** media/Cloudinary, users/auth, attendance, payroll, inventory (assets), audit, exports.
**Missing:** login creation step, transfer/promotion history, salary-revision history, probation-confirmation action, org chart.

## Module: HR lifecycle (recruitment, onboarding, training and skills, assets, exit)
**Purpose:** hire to exit. **Screens:** `/hr/recruitment`, `/hr/onboarding`, `/hr/training`, `/hr/assets`, `/hr/exit` -> RecruitmentPage, OnboardingPage, TrainingSkillsPage, EmployeeAssetsPage, EmployeeExitPage.

| Feature | Status | Evidence |
|---|---|---|
| Jobs, candidates, interviews, stages | IMPLEMENTED BUT NOT FULLY VERIFIED | `apps/api/src/modules/hr/hr-lifecycle.repository.ts:100-409`; no test |
| Candidate -> employee + onboarding checklist | IMPLEMENTED BUT NOT FULLY VERIFIED | one transaction `hr-lifecycle.repository.ts:411-511`; no test |
| Onboarding checklist | PARTIALLY IMPLEMENTED | 6 tick-boxes; "ERP activation" does nothing to users |
| Skills, training, enrolment, certificates | IMPLEMENTED BUT NOT FULLY VERIFIED | no test |
| Asset issue / return / acknowledge with stock movement | IMPLEMENTED BUT NOT FULLY VERIFIED | `hr-lifecycle.repository.ts:1320-1430`; return race HR-19 |
| **Submit exit / resignation** | **BROKEN (column `balance_amount` does not exist, HR-01)** | `hr-lifecycle.repository.ts:747` |
| Exit clearance and completion | BLOCKED (by HR-01) | guards present `hr-lifecycle.repository.ts:800-845`; `hr-phase16.test.ts:357` mocks both calls |
| Final settlement | UI ONLY / PLACEHOLDER | a typed amount and status; no calculation, payment or finance posting |

**Forms:** job, candidate (+resume), interview, feedback, convert, onboarding, skill, programme, enrolment, allocate/return asset, exit, clearance.
**Tables:** all client-side over unbounded lists. **Operations:** add/edit/delete guarded by dependency counts (`apps/api/src/modules/crud-ops/crud-ops.service.ts:189-440`); download via exports.

| Method and path (/hr) | Guard |
|---|---|
| recruitment/jobs, /candidates, /interviews: GET / POST / PATCH / DELETE | recruitment.read / create (interviews: update) / update / update (no delete for interviews) |
| POST recruitment/candidates/:id/convert | employees.create |
| onboarding GET / POST / PATCH items/:id | onboarding.read / update / update |
| exits GET / POST / PATCH / DELETE | exit.read / create / (update or approve) / (employees.delete or exit.create) + self-or-HR |
| skills, employee-skills, training/programs, training/enrollments | training.read / create / update |
| assets GET / POST / return / acknowledge | hr_assets.read / allocate / allocate / login |

**DB tables:** recruitment_jobs, recruitment_candidates, candidate_interviews, employee_onboardings, onboarding_checklist_items, employee_exits, skills, employee_skills, training_programs, training_enrollments, employee_asset_allocations, stock tables.
**Roles:** hr_manager full; hr_executive all but exit.approve; department_manager recruitment read/update, exit.read; technician/employee exit.read/create, training.read, hr_assets.read.
**Dependencies:** inventory, payroll (outstanding amounts), tasks, users.
**Missing:** offer letter, manager approval of resignations (no manager holds exit.update), settlement maths, relieving/experience letter workflow (numbers are generated).

## Module: Attendance, shifts, holidays, leave
**Purpose:** daily time record and leave, feeding payroll.
**Screens:** `/hr/attendance` AttendancePage; `/hr/leave` LeaveManagementPage; `/hr/holidays` HolidaysPage; `/hr/shifts` ShiftsPage (`apps/admin/src/features/attendance/`). Mobile: today, history, corrections, schedule, leave.

| Feature | Status | Evidence |
|---|---|---|
| Check-in / check-out (self and HR) | PARTIALLY IMPLEMENTED | works, but times are client-supplied (HR-04); duplicate protected by unique index; phase2b1 live test covers concurrent check-in |
| Late / OT / early-departure maths (IST shifts, overnight) | IMPLEMENTED BUT NOT FULLY VERIFIED | `apps/api/src/modules/attendance/attendance.repository.ts:75-140`; shift-ot-rules.test.ts (pure functions) |
| Time display in admin register | BROKEN (shows UTC, HR-09) | `apps/admin/src/features/attendance/AttendancePage.tsx:253,255,563,564` |
| Correction request -> approval | PARTIALLY IMPLEMENTED | admin form cannot enter times (`AttendancePage.tsx:489-517`); target record not validated (HR-11) |
| Geofence / location event | PARTIALLY IMPLEMENTED | recorded, never enforced: `attendance.service.ts:370-386`, `apps/api/src/modules/mobile/location.service.ts`; phase2b-mobile (pure maths) |
| Auto-mark absent | NOT IMPLEMENTED | setting exists, no job (`apps/api/src/server.ts:29-53`) |
| Shifts, shift change request | PARTIALLY IMPLEMENTED | `effectiveDate` ignored (HR-21) |
| Holidays | IMPLEMENTED BUT NOT FULLY VERIFIED | department-specific holidays leak into payroll (HR-16) |
| Leave types, balances, ledger, requests, two-stage approval, cancel | PARTIALLY IMPLEMENTED | HR-03, HR-06, HR-14 |
| Attendance delete | NOT IMPLEMENTED (deliberately refused with 409) | `crud-ops.service.ts:625-629` |

**Forms:** check-in (employee, date, mode, shift, field visit, GPS, notes), correction, leave request (type, dates, half day, reason, document), leave type, balance adjustment, holiday, shift, shift change.
**Tables:** attendance register server-side (search, department, shift, field visit, dates, status). Corrections, leave requests, balances, ledger, shifts, holidays: full list, browser filtering. Leave ledger silently capped at 100 rows (`attendance.repository.ts:1094`).

| Method and path (/attendance) | Guard |
|---|---|
| GET me/today, me/records, me/schedule, me/correction-requests; POST me/correction-requests, me/check-in, me/check-out | login only, server-derived employee |
| GET records; GET records/:id (crud-ops) | attendance.read + scope |
| POST records/check-in; records/:id/check-out | attendance.create; create or update (self or HR) |
| PATCH records/:id/correct; POST correction-requests/:id/review | attendance.update + scope + no self-approval |
| shifts GET/POST/PATCH/DELETE; shift-change-requests GET/POST/review | shifts.read/create/update/update; review shifts.update |
| holidays GET/POST/PATCH/DELETE | holidays.read / create / create / create |
| leave-types GET/POST/PATCH/DELETE; leave-balances/adjust | leave.read; leave.types.manage |
| leave-requests GET/POST/review/cancel/DELETE | leave.read / create / approve / create or approve |

**DB tables:** attendance_records, attendance_correction_requests, shifts, shift_change_requests, holidays, leave_types, leave_balances, leave_balance_transactions, leave_requests, location events, mobile_idempotency_keys.
**Roles:** hr_manager all; hr_executive no leave.approve; department_manager attendance.update, leave.approve (team, first stage); employees create/read own.
**Dependencies:** HR core, media, notifications, payroll (consumer).
**Missing:** weekly-off/holiday-aware leave days, carry-forward and year rollover, comp-off, leave calendar, OT approval queue, absence job.

## Module: Payroll
**Purpose:** monthly salary from structure + attendance, statutory deductions, recoveries, payslips, finance posting.
**Screens:** `/payroll/salary-structures`, `/payroll/monthly` and `/payroll/reports` (MonthlyPayrollPage), `/payroll/advances` and `/payroll/loans` (AdvancesLoansPage), `/payroll/payslips`. Mobile: own structure, advances, loans, payslips.

| Feature | Status | Evidence |
|---|---|---|
| Salary structure | PARTIALLY IMPLEMENTED | one row per employee, overwritten; `effectiveFrom` unused in pay: `apps/api/src/modules/payroll/payroll.repository.ts:107-174` |
| Policy (proration, statutory, OT) | IMPLEMENTED BUT NOT FULLY VERIFIED | payroll/hr-phase16 tests (pure functions) |
| Attendance review / approve all | PARTIALLY IMPLEMENTED | HR-05, HR-16 |
| Monthly run | **BROKEN (leavers and joiners HR-02; half-day paid leave HR-03)** | `payroll.repository.ts:645-866` |
| Recalculate draft | IMPLEMENTED BUT NOT FULLY VERIFIED | `payroll.repository.ts:905-952` |
| Approve -> settle advances/loans | PARTIALLY IMPLEMENTED | atomic, but HR-07 |
| Mark paid -> finance expense | PARTIALLY IMPLEMENTED | net pay only, HR-08 |
| Delete draft run | **BROKEN (button always errors, HR-17)** | `apps/admin/src/features/payroll/MonthlyPayrollPage.tsx` deleteRunState; `crud-ops.service.ts:1988-1994` |
| Payslip list and PDF | IMPLEMENTED BUT NOT FULLY VERIFIED | ownership + draft hidden; payroll.test.ts:189,226 (mocked) |
| TDS | NOT IMPLEMENTED | hard-coded '0.00' `payroll.repository.ts:839` |
| Employer PF/ESI, statutory files, bank file | NOT IMPLEMENTED | no code found |

**Forms:** structure (earnings, PF/ESI/PT, bank, UAN, ESIC, effective date), policy, run month, attendance adjustment, advance, loan.
**Tables:** all client-side over full lists (`listPayslips` is unbounded). **Operations:** structures upsert; advances/loans create and view only (no edit, cancel, write-off or approval).

| Method and path (/payroll) | Guard |
|---|---|
| GET policy, structures, advances, loans, attendance-preview, runs, runs/:id, reports/statutory | payroll.read |
| PUT policy | payroll.approve or settings.update |
| POST structures, advances, loans, runs, runs/:id/recalculate | payroll.create |
| POST attendance-review | payroll.create or **attendance.update** |
| POST attendance-approve-all | payroll.approve or **attendance.update** |
| PATCH runs/:id/status | payroll.approve |
| GET my-structure, my-advances, my-loans | login only, own rows |
| GET payslips, payslips/:id/pdf | payslips.read or payroll.read + ownership |
| DELETE runs/:id (crud-ops) | payroll.approve, always throws |

**DB tables:** salary_structures, payroll_attendance_reviews, payroll_runs, payroll_items, salary_advances, employee_loans, expenses, expense_categories, finance_journal_entries/lines.
**Roles:** accountant create+approve; finance_manager approve; hr_manager read; CEO all.
**Dependencies:** attendance, leave, shifts, holidays, finance.
**Missing:** maker-checker, arrears/correction run, reversal, bonus/one-off earnings, full-and-final, bank advice.

## Module: ESS (employee requests, announcements)
**Purpose:** employee queries to HR and company notices. **Screens:** mobile only. **No admin screen calls `/hr/requests` or `/announcements`** (repo-wide grep finds only `apps/employee-mobile`).

| Feature | Status | Evidence |
|---|---|---|
| Create / list / comment / cancel own request | IMPLEMENTED BUT NOT FULLY VERIFIED | `apps/api/src/modules/ess/ess.service.ts:88-258`; phase3c-ess (mocked) and phase3c-live-db (real DB) |
| HR review of requests | PARTIALLY IMPLEMENTED (API only, no UI, HR-18) | `ess.routes.ts:28-32` |
| Announcements create/publish/archive | PARTIALLY IMPLEMENTED (API only, no UI) | `ess.routes.ts:41-63` |
| Announcement feed and read receipts | IMPLEMENTED BUT NOT FULLY VERIFIED | same tests |

**Forms:** request (category, subject, details, attachment), comment.
**Endpoints:** /hr/requests GET, POST, GET :id, POST comment, POST cancel (login + ownership); POST :id/review (employees.update or hr.settings.update). /announcements GET, GET :id, POST read (login + audience); POST, PATCH, publish, archive (employees.update, hr.settings.update or notifications.manage).
**DB tables:** employee_requests, employee_request_comments, company_announcements, read receipts.
**Roles:** any linked employee creates; hr_manager/hr_executive review.
**Paging:** server-side, but the `search` query value is accepted and ignored.
**Dependencies:** HR core, media.
**Missing:** notifications on any event; applying an approved profile correction to the employee record.

**Mobile self-service check:** every path the app calls (`/attendance/me/*`, `/attendance/leave-*`, `/hr/me`, `/hr/documents`, `/hr/requests*`, `/payroll/my-*`, `/payroll/payslips`, `/announcements*`) exists, and for the `/me` and `/my-` paths the employee is resolved on the server from the session. The weakness is what the body may contain (HR-04), not whose record is touched.

---

## Module: Tasks and field service

**Purpose**: office and field task management, dispatch, on-site execution, materials, sign-off and review.

**Screens** (all render `apps/admin/src/features/tasks/TasksPage.tsx` with a `mode`; routes in `apps/admin/src/App.tsx:912-1032`): `/tasks/dashboard` (TaskDashboardView), `/tasks`, `/tasks/my`, `/tasks/team`, `/tasks/field-work`, `/tasks/calendar` (TaskBoardAndCalendarViews), `/tasks/new`, `/tasks/assignments`, `/tasks/approvals`, `/tasks/recurring`, `/tasks/checklists`, `/tasks/reports`, `/tasks/settings` (TaskOperationsPages), `/tasks/in-progress`, `/tasks/completed`, `/tasks/overdue`. Detail: `TaskDetailDrawerModal.tsx`. Create/edit: `TaskCreateEditModal.tsx`.
Mobile: `apps/employee-mobile/app/(tabs)/tasks.tsx` is static text only; it calls no task endpoint.

| Feature | Status | Evidence |
|---|---|---|
| Create / edit / archive | PARTIALLY IMPLEMENTED | Edit has no state guard (TA-19). Archive leaves the AMC visit linked (TA-09). Archive button shows for `tasks.update` but the API wants delete/approve/dispatch (`TasksPage.tsx:600`) |
| List, search, filters, server pagination | IMPLEMENTED BUT NOT FULLY VERIFIED | `TasksPage.tsx:246-306`; toolbar date range is ignored (TA-31) |
| My tasks | BROKEN for anyone with tasks.assign or dispatch (TA-06) | `apps/api/src/modules/tasks/tasks.scope.ts:47-54`, `apps/api/src/modules/tasks/tasks.repository.ts:207-218` |
| Team / department scoping | BROKEN for department managers (TA-05) | `apps/api/src/modules/tasks/tasks.scope.ts:47-51` |
| Assign / reassign | PARTIALLY IMPLEMENTED | No closed-state guard, stale team leader and schedule (TA-20) |
| Accept / reject / clarify | PARTIALLY IMPLEMENTED | Records the response and notifies; a rejected task stays `assigned` |
| Status machine | BROKEN (TA-07, TA-08) | `ALLOWED_TASK_TRANSITIONS` in `packages/shared/src/tasks/tasks.enums.ts:127` is applied only on `/status` and `/review` |
| Schedule / dispatch / clash check | PARTIALLY IMPLEMENTED | Clash is by whole day, not time (`apps/api/src/modules/tasks/tasks-field.repository.ts:548-568`); bypasses the status machine |
| Task calendar | PARTIALLY IMPLEMENTED | Client filters the first 300 schedules, oldest first (TA-31) |
| Site check-in / out, GPS | PARTIALLY IMPLEMENTED | GPS optional, geofence recorded not enforced, no unique open visit (TA-22) |
| Start work, progress, complete work | PARTIALLY IMPLEMENTED | complete-work is transactional and race-safe (live DB test 9); check-in/start not required (TA-07) |
| Checklists: templates, attach, tick | PARTIALLY IMPLEMENTED | Create only; no edit/delete of templates. Admin UI cannot attach the per-item photo or remarks |
| Materials: request, approve, issue, consume/return | BROKEN under concurrency (TA-04) | `apps/api/src/modules/tasks/tasks-field.repository.ts:1258-1425` |
| Customer confirmation and rating | PARTIALLY IMPLEMENTED | API accepts a signature id; no screen captures a signature |
| Review / approve / reopen | PARTIALLY IMPLEMENTED | Self-approval allowed (TA-21) |
| Recurring rules | PARTIALLY IMPLEMENTED | Create/list/run only. No pause, edit or delete endpoint. UI cannot set assignee, end date or interval (`TaskOperationsPages.tsx:52-63`) |
| Field teams, custom types | PARTIALLY IMPLEMENTED | Create/list only. UI can add only the leader as a member (`TaskOperationsPages.tsx:404-410`) |
| Dependencies, subtasks, comments, audit log | IMPLEMENTED BUT NOT FULLY VERIFIED | Dependency target is not scope-checked; UI needs a raw task UUID |
| SLA | PARTIALLY IMPLEMENTED | Minutes stored and shown; nothing detects a breach |
| Reports and analytics | PARTIALLY IMPLEMENTED | TA-24 |
| Mobile tasks | UI ONLY / PLACEHOLDER | `apps/employee-mobile/app/(tabs)/tasks.tsx` |

**Forms and key fields**: task (title, category, type, priority, source, department, customer, site, elevator, team, leader, supervisor, due date, visit date, arrival time, contact, estimate, remarks, emergency, checklist template; assignees on create only).

**Tables**: the task list is server-paged, sorted and filtered. Employee and customer dropdowns load only the first 100 records. Kanban shows only the loaded page.

**API** (`tasks/tasks.routes.ts`, all under `/tasks`, all `requireAuth`):

| Method and path | Guard |
|---|---|
| GET `/`, `/dashboard`, `/schedules`, `/teams`, `/custom-types`, `/checklist-templates`, `/recurring-rules`, `/reports/summary`, `/analytics/performance`, `/:id`, `/:id/comments`, `/:id/audit-logs` | tasks.read |
| GET `/my` | login only |
| POST `/` | tasks.create |
| PATCH `/:id`; POST `/:id/status`, `/respond`, `/dependencies`, `/site-check-in`, `/start-work`, `/progress`, `/complete-work`, `/customer-confirmation`, `/site-check-out`, `/checklists`, `/materials/request`, `/comments`, `/attachments`; PATCH `/checklist-items/:id`; POST `/materials/:id/consume-return`; PATCH/DELETE `/:id/comments/:cid`; DELETE `/:id/dependencies/:did` | tasks.update plus object scope in service |
| POST `/:id/assign`, `/teams` | tasks.assign |
| POST `/:id/review` | tasks.approve |
| POST `/:id/schedule`, `/dispatch`, `/escalate` | tasks.dispatch |
| POST `/:id/archive` | any of tasks.delete, approve, dispatch |
| POST `/materials/:id/review`, `/issue` | tasks.materials.approve |
| POST `/recurring-rules`, `/recurring-rules/run` | tasks.recurring.manage |
| POST `/custom-types`, `/checklist-templates` | tasks.checklists.manage |

**DB tables**: tasks, task_assignments, task_assignment_history, task_status_history, task_comments, task_attachments, task_dependencies, task_custom_types, field_teams, field_team_members, task_schedules, task_site_visits, task_progress_updates, task_checklist_templates(+items), task_checklists(+items), task_material_requests, task_customer_confirmations, task_recurring_rules, task_approvals, task_audit_logs. Also writes stock_movements, stock_balances, amc_visits, service_complaints, elevator_service_history.

**Roles**: full control: ceo_super_admin, service_manager; service_coordinator (no approve). Through `tasks.assign`, also hr_manager, sales_manager and department_manager for **all** tasks. Own or assigned tasks: technician, employee, hr_executive, accountant, sales_executive, customer_care. inventory_manager, store_manager: read all, approve and issue materials.

**Dependencies**: HR employees, customers/sites/elevators, inventory stock, AMC visits, media, notifications, mobile idempotency.

**Missing**: mobile execution screens, signature capture, SLA breach alerts, rule/template/team editing, pause time tracking, an all-visits monitor, and a link between `task_material_requests` and `inventory_material_issues` (two separate material flows change the same stock). Permissions `tasks.field_execute`, `tasks.materials.request` and `tasks.export` are seeded and used by the UI but never enforced by the API.

## Module: Service complaints / breakdown

**Purpose**: log a customer breakdown, check AMC coverage, create an emergency task.

**Screens**: no route. `ServiceComplaintModal` (`apps/admin/src/features/tasks/TaskBoardAndCalendarViews.tsx:218-371`) opens from the Tasks page header and shows the latest 6 complaints. Customer 360 has a read-only Complaints tab. No mobile screen.

| Feature | Status | Evidence |
|---|---|---|
| Log complaint, auto-create task | PARTIALLY IMPLEMENTED | `apps/api/src/modules/tasks/tasks-field.repository.ts:1784-1895`; customer/site/elevator consistency not checked on the server (TA-17) |
| AMC coverage check | PARTIALLY IMPLEMENTED | `apps/api/src/modules/amc/amc-ops.repository.ts:1535-1608`; quota never consumed (TA-14) |
| Complaint register (list, filter, open) | NOT IMPLEMENTED in UI; API capped at 200 rows | `apps/api/src/modules/tasks/tasks-field.repository.ts:1757` |
| Update / resolve / close | NOT IMPLEMENTED in UI; API present, unaudited, no transitions | `apps/api/src/modules/tasks/tasks-field.repository.ts:1897-1917`; no caller of PATCH `/tasks/complaints/:id` in either app |
| Create a task later for an `open` complaint | NOT IMPLEMENTED | Unticking auto-create leaves a complaint with no path to a task |
| SLA, reopen, escalation on complaint | NOT IMPLEMENTED | Only the linked task can escalate |

**Forms and key fields**: customer, site, elevator, severity, reporter name and phone, title, description, auto-create task, technician.
**Tables**: latest 6 shown in the modal; API returns at most 200 with no search, filter or paging.
**Operations**: create and list only from the UI.
**API**: GET `/tasks/complaints` complaints.read (scoped), POST complaints.create, PATCH `/:id` complaints.update.
**DB**: service_complaints, tasks, task_assignments, task_status_history, task_checklists.
**Roles**: write: customer_care, service_manager, service_coordinator. Read: technician (own).
**Dependencies**: customers, AMC, tasks, HR.
**Missing**: register, closing workflow, contract SLA hours applied to the task, chargeable callout billing.

## Module: AMC

**Purpose**: elevator maintenance contracts, visit schedule, billing milestones, renewals, reports.

**Screens** (`App.tsx:1392-1480`): `/amc/dashboard`, `/amc/contracts`, `/amc/active`, `/amc/expiring`, `/amc/expired` (all AmcContractsPage), `/amc/renewals`, `/amc/visits`, `/amc/calendar`, `/amc/billing`, `/amc/packages`, `/amc/reports`, `/amc/settings`. Contract detail is `AmcContractDetailModal.tsx`. Mobile: none.

| Feature | Status | Evidence |
|---|---|---|
| Create contract with visits and milestones | PARTIALLY IMPLEMENTED | Transactional, ownership validated; default dates give 13 visits and 5 quarters (TA-12) |
| Edit contract | BROKEN API (TA-01), NOT IMPLEMENTED in UI | The "Edit" row action opens Renew (`AmcContractsPage.tsx:549-561`); no UI caller of PATCH |
| Approval / status lifecycle | BROKEN (TA-03 bypass) | `apps/api/src/modules/amc/amc-ops.repository.ts:693-800` is correct on the approved path |
| Amendment | BROKEN (TA-10 duplicate visits) | `apps/api/src/modules/amc/amc-ops.repository.ts:1060-1206` |
| Renewal | PARTIALLY IMPLEMENTED | TA-11 |
| Renewal pipeline / follow-ups | IMPLEMENTED BUT NOT FULLY VERIFIED | `AmcRenewalsPage.tsx`, `apps/api/src/modules/amc/amc.service.ts:415-436` |
| Auto-expiry, auto-renewal, grace days | NOT IMPLEMENTED | Fields saved only (TA-25) |
| Visit schedule generation | PARTIALLY IMPLEMENTED | Skips Sundays and holidays; month-end drift (TA-12); `grouped_site` mode ignored |
| Auto task creation | BROKEN for contracts with a technician (TA-02) | `apps/api/src/modules/tasks/tasks-field.repository.ts:1607-1627` |
| Assign and dispatch visit | PARTIALLY IMPLEMENTED | Reassign leaves the old technician on the task (TA-13) |
| Log / verify visit | PARTIALLY IMPLEMENTED | No transition rules, skips the checklist (TA-08) |
| Visit to task sync | BROKEN (TA-08, TA-09) | `apps/api/src/modules/tasks/tasks.repository.ts:1208-1227`, `apps/api/src/modules/amc/amc.repository.ts:1156-1173` |
| Service report PDF | IMPLEMENTED BUT NOT FULLY VERIFIED | `amc-visit-pdf.ts`; scoped; covered in `phase2b-mobile.test.ts` (mocked) |
| Billing milestones, invoice | BROKEN (TA-15, TA-16) | `apps/api/src/modules/amc/amc-ops.repository.ts:1451-1533` |
| Calendar | PARTIALLY IMPLEMENTED | Silently capped at 100 visits a month (TA-24); cells are not clickable |
| Reports (20 types) | PARTIALLY IMPLEMENTED | Caps, ignored filters, unscoped (TA-18, TA-24) |
| Packages, settings | PARTIALLY IMPLEMENTED | Several settings have no effect (TA-25) |

**Forms and key fields**: contract (customer, site, elevators, package, plan, billing and visit frequency, dates, status, base, discount, GST, interstate, technicians, sales owner, callouts, SLA hours, schedule mode, coverage text); renew (dates, value, escalation); amend (summary, end date, add/remove elevators; the API also takes value, frequency and technician but the UI does not send them); package; settings; follow-up.

**Tables**: contracts, visits and milestones are server-paged. Milestone search text is never sent to the API (`AmcBillingPage.tsx:53-67`). Dropdowns load the first 100 customers and employees.

**API** (`amc/amc.routes.ts`, under `/amc`):

| Method and path | Guard |
|---|---|
| GET `/dashboard`, `/calendar`, `/coverage-check`, `/reports`, `/settings`, `/packages`, `/renewals/queue`, `/contracts`, `/contracts/:id`, `/visits`, `/billing/milestones` | amc.read |
| GET `/visits/:id`, `/visits/:id/service-report/pdf` | amc.read or tasks.read, plus object scope |
| GET `/reports/export` | amc.export |
| POST `/contracts` | amc.create |
| PATCH `/contracts/:id`; POST `/contracts/:id/amend`, `/renew`; PUT `/contracts/:id/renewal-followup`; PATCH `/visits/:id` | amc.update |
| POST `/contracts/:id/status` | amc.approve |
| DELETE `/contracts/:id` | amc.delete (draft only) |
| POST `/contracts/:id/visits/generate`, `/visits/:id/assign` | amc.visits.assign |
| POST `/contracts/:id/billing/milestones`, `/billing/milestones/:id/generate-invoice` | amc.billing.manage |
| PUT `/settings`, POST/PATCH `/packages` | amc.settings.manage |

`crud-ops` PATCH/DELETE `/amc/contracts/:id` are shadowed, dead duplicates (`crud-ops.routes.ts:434-457`).

**DB tables**: amc_contracts, amc_contract_elevators, amc_visits, amc_packages, amc_contract_status_history, amc_contract_amendments, amc_renewal_followups, amc_billing_schedules, amc_reminder_logs, system_settings, commercial_documents(+items).

**Roles**: all rights: ceo_super_admin, service_manager. Create/update: sales_manager. Update and visits.assign: service_coordinator. Billing: accountant, finance_manager. Read: sales_executive, customer_care, purchase_manager, technician.

**Dependencies**: customers, HR (technicians, holidays), tasks, finance documents, media/DMS, notifications, CRM AMC opportunities.

**Missing**: a real edit screen, expiry job, missed-visit job, defect register, chargeable breakdown billing, mobile visits, overlap check (one lift can sit in several active contracts), XLSX export.

## Done well
- Task list and detail enforce object-level scope for ordinary employees and technicians.
- `complete-work` and `/status` use conditional updates inside a transaction, with history rows.
- Optional `expectedUpdatedAt` stale check and `Idempotency-Key` support on field actions.
- AMC contract, visit, amendment and invoice numbers take advisory locks. The generator holds lock 74001, and a unique partial index prevents two active tasks per visit.
- Customer, site and elevator ownership is validated on AMC create, edit and amend.
- `transitionContractStatus` checks the matrix, records the approver, cancels future visits and pending milestones.
- Finance payments sync milestone status (`finance.repository.ts:515`, `finance-ops.repository.ts:544`).
- Expiry and visit reminders are de-duplicated and do include `assigned` visits.
- Visit detail and the service report PDF are scoped.

---

## Module: CRM

**Purpose.** Lead capture, enquiry specification, sales pipeline, follow-ups, sales site visits, communications log, AMC renewal pitches, sources and settings.

**Screens** (routes `apps/admin/src/App.tsx:1040-1140`, sidebar `apps/admin/src/config/navigation.ts:106-123`)

| Route | Component |
|---|---|
| /crm/dashboard | `apps/admin/src/features/crm/CrmDashboardView.tsx` |
| /crm/leads, /crm/lost | `apps/admin/src/features/crm/CrmLeadsPage.tsx` (+ `LeadDetailModal.tsx`, 11 tabs) |
| /crm/enquiries | `apps/admin/src/features/crm/CrmEnquiriesPage.tsx` |
| /crm/pipeline, /crm/opportunities | `apps/admin/src/features/crm/CrmPipelineBoard.tsx` |
| /crm/follow-ups | `apps/admin/src/features/crm/CrmFollowUpsPage.tsx` |
| /crm/site-visits | `apps/admin/src/features/crm/CrmSiteVisitsPage.tsx` |
| /crm/amc-renewals | `apps/admin/src/features/crm/CrmAmcRenewalsPage.tsx` |
| /crm/communications | `apps/admin/src/features/crm/CrmCommunicationsPage.tsx` |
| /crm/sources | `apps/admin/src/features/crm/CrmSourcesPage.tsx` |
| /crm/reports | `apps/admin/src/features/crm/CrmReportsPage.tsx` |
| /crm/settings | `apps/admin/src/features/crm/CrmSettingsPage.tsx` |

**Features**

| Feature | Status | Evidence |
|---|---|---|
| Lead list, create, edit, stage, lost reason, duplicate check | IMPLEMENTED BUT NOT FULLY VERIFIED | `apps/api/src/modules/crm/crm.service.ts:113-218`, `apps/admin/src/features/crm/CrmLeadsPage.tsx:135-254` |
| Lead assignment with notification | IMPLEMENTED BUT NOT FULLY VERIFIED | `apps/api/src/modules/crm/crm.service.ts:149-173`; generic PATCH bypasses it (CD-20) |
| Lead workspace (detail, log call, follow-up, task, convert) | IMPLEMENTED BUT NOT FULLY VERIFIED | `apps/admin/src/features/crm/LeadDetailModal.tsx:100-221` |
| Lead to customer conversion | PARTIALLY IMPLEMENTED | `apps/api/src/modules/customers/customers.repository.ts:431-645`; CD-09, CD-19 |
| Enquiries create, edit, list | PARTIALLY IMPLEMENTED (no delete, no scope on edit) | `apps/api/src/modules/crm/crm.service.ts:225-259`, CD-08 |
| Enquiry to opportunity | IMPLEMENTED BUT NOT FULLY VERIFIED | `apps/admin/src/features/crm/CrmEnquiriesPage.tsx:127-145` |
| Opportunity pipeline, won/lost with reason or order ref | PARTIALLY IMPLEMENTED (no edit or delete in UI) | `apps/api/src/modules/crm/crm.repository.ts:723-869`; CD-19 |
| Follow-ups schedule, complete, edit, delete | BROKEN (entered time shifts by 5h30, CD-21) | `apps/admin/src/features/crm/CrmFollowUpsPage.tsx:62,148`, `apps/api/src/modules/crm/crm.repository.ts:966,1025` |
| Site visits | PARTIALLY IMPLEMENTED (engineer and purpose edits are dropped, CD-30) | `apps/api/src/modules/crm/crm-ops.repository.ts:223-248` |
| Communications log | IMPLEMENTED BUT NOT FULLY VERIFIED | `apps/api/src/modules/crm/crm.service.ts:413-430` |
| AMC renewal opportunities and sync | PARTIALLY IMPLEMENTED (manual button; no scheduler call) | `apps/api/src/modules/crm/crm.service.ts:473`, `apps/api/src/server.ts:28-48` |
| Sources and service catalogue | IMPLEMENTED BUT NOT FULLY VERIFIED | `apps/api/src/modules/crm/crm.routes.ts:50-53`, `apps/api/src/modules/crud-ops/crud-ops.routes.ts:260-275` |
| CRM dashboard | BROKEN (default "month" preset applies no date filter; mostly unscoped, CD-22) | `apps/api/src/modules/crm/crm-analytics.repository.ts:54,82-130` |
| CRM reports | BROKEN (dates ignored; several types return the plain lead list, CD-22) | `apps/api/src/modules/crm/crm-analytics.repository.ts:238-449` |
| Settings | PARTIALLY IMPLEMENTED (`checkDuplicatePhone` is never read) | `apps/api/src/modules/crm/crm.service.ts:114-126` |

**Tests.** `apps/api/src/__tests__/crm.test.ts` (repository mocked), `crm-lifecycle.test.ts` (schemas, enums, pure scope function). No real DB.

**Forms and key fields.** Lead: date, title, contact, company, phones, email, segment, address, requirement type, elevator count, estimated value, expected closing, source, owner, priority, stage, next follow-up, notes. Enquiry: type, building, floors, lifts, capacity, speed, budget, priority, stage. Opportunity: name, lead or customer, category, value, closing date, owner, stage. Follow-up: lead, channel, time, status, outcome. Site visit: lead/customer/site, date/time, engineer, purpose, findings.

**Tables, search, pagination.** Leads are server side. Enquiries, opportunities, follow-ups, site visits, communications, AMC opportunities and reports return a capped array (200 to 500 rows) which `DataTable` searches and pages in the browser (`apps/admin/src/components/shared/DataTable.tsx:344-377`). Rows past the cap cannot be found (CD-23).

**Operations.** Leads and follow-ups: add, edit, view, delete, download. Sources: add, edit, delete. Enquiries and site visits: add, edit, view. Opportunities: add and stage change (PATCH exists, no UI). Communications: add. AMC opportunities: add, status.

**API endpoints** (`/api/v1/crm`)

| Method and path | Guard |
|---|---|
| GET dashboard, reports, settings, sources, services, leads, leads/:id/detail, enquiries, opportunities, follow-ups, site-visits, communications | leads.read |
| PUT settings; POST services | crm.settings.manage |
| POST sources, leads, enquiries, opportunities, amc-opportunities | leads.create |
| POST leads/:id/assign | leads.assign |
| POST leads/:id/stage; PATCH enquiries/:id, opportunities/:id; POST opportunities/:id/stage; POST follow-ups; PATCH follow-ups/:id/complete; POST, PATCH site-visits; POST communications; PATCH amc-opportunities/:id; POST amc-opportunities/sync | leads.update |
| POST tasks | tasks.create |
| GET amc-opportunities | amc.read |
| crud-ops: GET, PATCH leads/:id; PATCH, DELETE follow-ups/:id | leads.read; leads.update |
| crud-ops: DELETE leads/:id | leads.delete OR leads.update |
| crud-ops: PATCH, DELETE sources/:id | crm.settings.manage OR leads.create |

**DB tables.** lead_sources, leads, lead_follow_ups, crm_service_catalogue, crm_lost_reasons, crm_enquiries, crm_opportunities, crm_opportunity_history, crm_site_visits, crm_communications, crm_amc_opportunities, crm_activity_logs.

**Roles.** Read and write: ceo_super_admin, sales_manager, sales_executive, customer_care. Assign, delete, settings, export: sales_manager (and CEO). system_admin has no `leads.*`.

**Dependencies.** Customers (conversion), documents (won check reads `commercial_documents.opportunity_id`), AMC, tasks, HR employees (owner pickers, CD-26), notifications.

**Missing.** Delete for enquiry, opportunity, site visit, communication; opportunity edit screen; won opportunity to contract or project; quotation creation from a lead or opportunity; automated AMC sync.

**Done well.** Read lists and lead detail apply `crm.scope.ts`; crud-ops lead and follow-up mutations are scoped; lost reason is mandatory on the stage endpoint; won needs an order ref or approved quote there; converted leads cannot be deleted.

---

## Module: Customers

**Purpose.** Customer master, contacts, addresses, sites, elevators, service history, customer documents, 360 profile.

**Screens** (`App.tsx:1144-1236`, `navigation.ts:127-143`), all in `apps/admin/src/features/customers/`: /customers/dashboard `CustomerDashboardPage`; /customers, /active, /inactive `CustomersPage` (+ `Customer360Modal`); /contacts `CustomerContactsPage`; /sites `SitesPage`; /elevators `ElevatorsPage`; /service-history `ServiceHistoryPage`; /documents `CustomerDocumentsPage`; /activity `CustomerActivityPage`; /reports `CustomerReportsPage`; /settings `CustomerSettingsPage`.

**Features**

| Feature | Status | Evidence |
|---|---|---|
| Customer list with filters and scope | IMPLEMENTED BUT NOT FULLY VERIFIED | `apps/api/src/modules/customers/customers.repository.ts:56-275` |
| Create with duplicate phone, GSTIN, name check | IMPLEMENTED BUT NOT FULLY VERIFIED | `apps/api/src/modules/customers/customers.service.ts:114-143` |
| Edit | BROKEN for customer_care: overwrites GSTIN/PAN with the mask (CD-07) | `apps/admin/src/features/customers/CustomersPage.tsx:261-306`, `apps/api/src/modules/crud-ops/crud-ops.service.ts:947-949` |
| Status change with history and blacklist gate | PARTIALLY IMPLEMENTED (edit form bypasses both, CD-27) | `apps/api/src/modules/customers/customers-ops.repository.ts:102-164` vs `apps/api/src/modules/crud-ops/crud-ops.service.ts:943` |
| Archive, restore, bulk actions | IMPLEMENTED BUT NOT FULLY VERIFIED | `apps/api/src/modules/customers/customers-ops.repository.ts:166-243,595-707` |
| Customer 360 | IMPLEMENTED BUT NOT FULLY VERIFIED | `apps/api/src/modules/customers/customers.repository.ts:1192-1767` |
| Addresses | PARTIALLY IMPLEMENTED (add only) | `apps/api/src/modules/customers/customers.routes.ts:94-95` |
| Contacts, sites, elevators, service history | PARTIALLY IMPLEMENTED (scope gaps, CD-09) | `apps/api/src/modules/customers/customers.service.ts:274-479` |
| Customer documents | PARTIALLY IMPLEMENTED (no versions or approval; separate from DMS) | `apps/api/src/modules/customers/customers-ops.repository.ts:372-531` |
| Reports | BROKEN: "Customers Without AMC" returns all AMC contracts (CD-28) | `apps/api/src/modules/customers/customers-analytics.repository.ts:441-472` |
| Settings | PARTIALLY IMPLEMENTED (phone toggle ignored; custom categories not offered in the form) | `apps/api/src/modules/customers/customers.service.ts:115`, `apps/admin/src/features/customers/CustomersPage.tsx:555` |

**Tests.** `customers.test.ts` (repository mocked), `customers-360.test.ts` (schemas, pure scope and masking functions, RBAC catalogue). No real DB.

**Forms.** Customer: name, type, category, status, registration date, contact, GSTIN, PAN, registration details, tax category, phones, emails, billing and communication address, account manager, source, notes. Site: customer, name, building, address, floors. Elevator: site, name, serial, brand, model, type, drive, capacity, stops, speed, warranty, condition.

**Tables, pagination.** All main lists are server-side paged and searched. Customer, site and elevator pickers load only the first 100 rows (CD-23).

**API endpoints** (`/api/v1/customers`)

| Method and path | Guard (any of) |
|---|---|
| GET /, dashboard, reports, settings, activity, contacts, :id/addresses, :id/profile, :id | customers.read |
| PUT settings | customers.settings.manage |
| POST /; POST convert-lead/:leadId | customers.create |
| POST bulk | customers.bulk, update, delete |
| POST :id/status | customers.update, settings.manage |
| POST :id/archive; POST :id/restore | customers.delete, update; customers.restore, update |
| POST addresses | customers.update, create |
| POST contacts | customer_contacts.manage, customers.create |
| POST contacts/:id/set-primary, archive; PATCH, DELETE contacts/:id | customer_contacts.manage, customers.update (DELETE also customers.delete) |
| GET sites; POST sites; archive, restore, PATCH, DELETE sites/:id | sites.read; sites.create; sites.update (or sites.delete) |
| GET elevators, service-history; POST both; PATCH, DELETE elevators/:id | elevators.read; elevators.create; elevators.update (or delete) |
| GET documents, documents/:id/download-url | customer_documents.read, manage, customers.read |
| POST documents; POST documents/:id/archive | customer_documents.manage, customers.update (create also accepts media.upload) |
| PATCH :id; DELETE :id | customers.update; customers.delete |

**DB tables.** customers, customer_contacts, customer_addresses, customer_status_history, customer_documents, customer_activity_logs, sites, elevators, elevator_service_history.

**Roles.** Read: system_admin, sales_manager, sales_executive (own accounts intended), customer_care, accountant, finance_manager, service_manager, service_coordinator, purchase_manager, technician (assigned customers). Create and update: system_admin, sales_manager, sales_executive, customer_care. Delete: system_admin, sales_manager. Technician also holds `elevators.create`.

**Dependencies.** CRM, AMC, finance (customer_payments), tasks, documents, media, HR.

**Missing.** Duplicate merge, address edit and delete, credit limit and terms, portfolio transfer, any effect of blacklisted or on-hold status on new invoices, AMC contracts or tasks (a search of documents, finance, amc and tasks found no check of customer status).

**Done well.** Creation, conversion and status change are transactional with history and activity logs; the 360 view blanks amounts when the caller lacks finance permission; confidential downloads check scope; crud-ops child updates are scoped.

---

## Module: Commercial documents (`documents`)

**Purpose.** Estimates, contracts, invoices, receipts, work orders and service reports with line items and PDF.

**Screens.** /documents/estimates, contracts, invoices, receipts, work-orders, service-reports (`App.tsx:1240-1280`), all `apps/admin/src/features/documents/CommercialDocumentsPage.tsx`.

**Features**

| Feature | Status | Evidence |
|---|---|---|
| Create and edit draft, server totals in paise | IMPLEMENTED BUT NOT FULLY VERIFIED | `apps/api/src/modules/documents/documents.repository.ts:283-383` |
| GST split, HSN, place of supply, FY on invoices | NOT IMPLEMENTED here (finance module only), CD-06 | `apps/api/src/modules/documents/documents.repository.ts:308-332` |
| Approval and issue | PARTIALLY IMPLEMENTED (bypass through `sent`, CD-05) | `apps/api/src/modules/documents/documents.service.ts:226-250` |
| Mark Paid | BROKEN (no payment is recorded, CD-02) | `apps/admin/src/features/documents/CommercialDocumentsPage.tsx:293-298` |
| Send, accept, revise estimate; issue contract or receipt | NOT IMPLEMENTED in UI (API only) | `apps/admin/src/features/documents/CommercialDocumentsPage.tsx:264-301` |
| Estimate to contract to invoice conversion | NOT IMPLEMENTED | no conversion endpoint in `apps/api/src/modules/documents/documents.routes.ts:16-29` |
| Receipt tied to a payment | NOT IMPLEMENTED (receipt is a free document) | `apps/api/src/modules/documents/documents.repository.ts:308` |
| PDF | IMPLEMENTED BUT NOT FULLY VERIFIED; prints no GSTIN, HSN or place of supply | `apps/api/src/modules/documents/pdf-generator.ts` |
| Delete draft | PARTIALLY IMPLEMENTED (strands AMC milestones, CD-17) | `apps/api/src/modules/crud-ops/crud-ops.service.ts:1997-2031` |

**Tests.** `documents.test.ts` (pure totals; issue guard and PDF with the repository mocked), `phase2a-security.test.ts` (scope, mocked). No real DB. No test asserts that `paid` implies a payment.

**Forms.** Customer, issue date, "Due / Validity Date" (always stored as due date), subject, notes, line items (description, qty, rate, tax %). No site, lead, opportunity or AMC picker although the API accepts them.

**Pagination.** Server side; customer dropdown limited to 100.

**API** (`/api/v1/documents`)

| Method and path | Guard (any of) |
|---|---|
| GET /, GET /:id, GET /:id/pdf | documents.read |
| POST / | documents.create |
| PATCH /:id | documents.update, documents.create |
| POST /:id/status | documents.create, estimates.approve, invoices.approve |
| DELETE /:id (crud-ops, drafts only) | see `apps/api/src/modules/crud-ops/crud-ops.routes.ts` |
| GET /exports/records/commercial_document/:id/data | login; documents.read checked in service, no scope (CD-04) |

**DB tables.** commercial_documents, commercial_document_items. Document number is unique. Enquiry, opportunity and AMC opportunity ids have no foreign key.

**Roles.** Read: most roles except employee and store_manager. Create: sales_manager, sales_executive, finance_manager, system_admin. Approve invoices: accountant, finance_manager. Approve estimates: sales_manager.

**Dependencies.** customers, finance, AMC billing, CRM won check.

**Done well.** Totals never come from the client; only drafts can be edited or deleted; object scope is asserted on read, edit, status, delete and PDF; a transition table exists; numbering inside this module uses an advisory lock.

### Are commercial invoices and finance sales invoices two sources of truth?

Balances: no. There is one table. Rules: yes. Four writers put rows with `document_type = 'invoice'` into `commercial_documents`:

| Writer | Number | Lock | GST split | Approval | How it becomes paid |
|---|---|---|---|---|---|
| `apps/api/src/modules/documents/documents.repository.ts:283` | `INV-0001` style | 72849101 | no | `invoices.approve`, for approved and issued only | status flag only |
| `apps/api/src/modules/finance/finance-invoices.repository.ts:262` | `INV-2026-27-0001` | finance lock | yes | settings-driven, self-approval rule | customer_payments |
| `apps/api/src/modules/amc/amc-ops.repository.ts:94,1484` | `INV-0001` style | 71004 | no | optional immediate issue | customer_payments |
| `apps/api/src/modules/finance/finance-planning.repository.ts:645` (recurring) | finance style | finance lock | yes | per plan | customer_payments |

The documents screen can move a finance invoice through states finance would refuse, and can create tax invoices that GST reports read as having no CGST, SGST or IGST. Recommended direction: make finance the only writer of invoices and receipts and have the documents screen list them read-only. Receipts are truly duplicated: `customer_payments.receipt_number` and `commercial_documents` of type `receipt` are unrelated.

---

## Module: DMS

**Purpose.** Central document vault with versions, approvals, sharing, ACLs, retention and expiry.

**Screens** (`App.tsx:1288-1390`), in `apps/admin/src/features/documents/`: /documents/dashboard `DmsDashboardPage`; /documents/library, my, recent, shared, favorites, approvals, expiring, expired, archived `DocumentLibraryPage` (+ `DmsUploadModal`, `DmsDocumentDetailModal`); /documents/folders `DmsFoldersCategoriesPage`; /documents/reports `DmsReportsPage`; /documents/settings `DmsSettingsPage`. The menu group and library route need `documents.read`, so role `employee` (only `dms.read`) has no admin DMS screen.

**Features**

| Feature | Status | Evidence |
|---|---|---|
| Upload, metadata, duplicate hash check, numbering | IMPLEMENTED BUT NOT FULLY VERIFIED | `apps/api/src/modules/dms/dms.repository.ts:577-700` |
| Upload with module "Finance" | BROKEN for non-admin roles (403, CD-24) | `apps/admin/src/features/documents/DmsUploadModal.tsx:59,199`, `apps/api/src/modules/media/media.service.ts:303-308,352` |
| Versions and restore | PARTIALLY IMPLEMENTED (approval survives, CD-10) | `apps/api/src/modules/dms/dms-ops.repository.ts:230-362` |
| Approval | PARTIALLY IMPLEMENTED (no separation of duties, CD-11) | `apps/api/src/modules/dms/dms-ops.repository.ts:364-445` |
| Per-document ACL, role grant | IMPLEMENTED BUT NOT FULLY VERIFIED | `apps/api/src/modules/dms/dms.service.ts:518-547` |
| Per-document ACL, non-role grant | BROKEN (validation error, CD-13) | `apps/admin/src/features/documents/DmsDocumentDetailModal.tsx:279-287`, `packages/shared/src/dms/dms.validators.ts:149` |
| Internal share and revoke | IMPLEMENTED BUT NOT FULLY VERIFIED | `apps/api/src/modules/dms/dms-ops.repository.ts:596-655` |
| External share link | NOT IMPLEMENTED end to end (service method has no route, UI has no option) | `apps/api/src/modules/dms/dms.service.ts:602` |
| Expiry flag and reminders | IMPLEMENTED BUT NOT FULLY VERIFIED (run by the scheduler through the notification sync) | `apps/api/src/modules/notifications/notifications.repository.ts:2195-2199` |
| Retention and legal hold on delete | PARTIALLY IMPLEMENTED (bypassed by media delete, CD-03) | `apps/api/src/modules/dms/dms.service.ts:466-495` |
| Bulk ZIP | IMPLEMENTED BUT NOT FULLY VERIFIED | `apps/api/src/modules/dms/dms.service.ts:270`, `apps/api/src/modules/dms/zip-builder.ts` |
| Size, format, upload-notify, folder role settings | UI ONLY / PLACEHOLDER (stored, never read, CD-29) | `apps/admin/src/features/documents/DmsSettingsPage.tsx:59-78` |
| Orphan cleanup | PARTIALLY IMPLEMENTED (soft delete only, yet reports freed bytes) | `apps/api/src/modules/dms/dms-analytics.repository.ts` cleanupOrphanMediaAssets |
| Reports and PDF | PARTIALLY IMPLEMENTED (500 rows, 120 in PDF, silent) | `apps/api/src/modules/dms/dms-analytics.repository.ts:218-221,464` |

**Tests.** `dms-enterprise.test.ts` (schemas, pure scope evaluation, RBAC, ZIP builder), `phase2a-security.test.ts` (share revocation, mocked). No test covers the media route against DMS confidentiality.

**Forms.** Title, description, category, subcategory, folder, type, module, linked customer, employee, site, elevator, AMC, commercial document, department, dates, tags, confidential, submit for approval.

**Pagination.** The response is paged, but the server loads every document before filtering (CD-31).

**API** (`/api/v1/dms`)

| Method and path | Guard (any of) |
|---|---|
| GET dashboard, activity, reports, categories, folders, documents, documents/:id, download URLs | dms.read, documents.read |
| GET reports/pdf; POST bulk-zip | dms.export, dms.read (PDF also documents.export) |
| GET settings; PUT settings; GET storage/orphans | dms.read or dms.settings.manage; dms.settings.manage; dms.settings.manage |
| POST expiry/sync; POST storage/cleanup | notifications.sync, dms.settings.manage; media.delete, dms.settings.manage |
| Category writes | dms.categories.manage |
| POST folders; PATCH folders/:id; archive folder | dms.folders.manage, dms.create; dms.folders.manage, dms.update; dms.folders.manage |
| POST documents | dms.create, media.upload |
| PATCH document; POST versions; submit-approval | dms.update, dms.create |
| Version restore | dms.update, dms.approve |
| approve, reject, request-changes | dms.approve |
| archive; restore; legal-hold; DELETE | dms.archive; dms.archive, dms.retention.manage; dms.retention.manage; dms.delete |
| permissions, shares | dms.share |

Document routes then evaluate per-document capabilities (`apps/api/src/modules/dms/dms.scope.ts:218-324`).

**DB tables.** dms_categories, dms_folders, dms_documents, dms_document_versions, dms_document_approvals, dms_document_permissions, dms_document_shares, dms_document_favorites, dms_document_expiry_logs, dms_activity_logs.

**Roles.** `dms.read` and `dms.create`: nearly every seeded business role including employee and technician. `dms.approve`: system_admin, hr_manager, department_manager, accountant, finance_manager, sales_manager, service_manager.

**Dependencies.** media, customers, HR, AMC, documents (by id only), notifications.

**Missing.** Choosing and notifying an approver in the UI, approval reminders, content search, e-signature, external link page.

**Done well.** Advisory-lock numbering, unique (document, version number), version history kept, capability evaluation on document endpoints, hashed share tokens, legal hold and retention on DMS delete, idempotent expiry logs.

---

## Module: Media (Cloudinary)

**Purpose.** Signed direct upload, asset registration, short-lived download links and deletion for all other modules.

**Screens.** None. Client library: `apps/admin/src/lib/media/cloudinary-upload.ts`.

**Features**

| Feature | Status | Evidence |
|---|---|---|
| Signature for a category and entity | IMPLEMENTED BUT NOT FULLY VERIFIED | `apps/api/src/modules/media/media.service.ts:647-696` |
| Registration | PARTIALLY IMPLEMENTED (client metadata trusted, CD-14) | `apps/api/src/modules/media/media.service.ts:698-780` |
| Authorised signed download (5 minutes) | IMPLEMENTED BUT NOT FULLY VERIFIED; DMS branch is wrong (CD-01) | `apps/api/src/modules/media/media.service.ts:619-623,895-960` |
| Deletion | BROKEN as a control: ignores references and legal hold (CD-03) | `apps/api/src/modules/media/media.service.ts:979-1057` |
| Virus scan or content sniffing | NOT IMPLEMENTED | no scanner or magic-byte check in `apps/api/src/modules/media` |

**Who can do what**

| Action | Route guard | Object rule |
|---|---|---|
| Signature, register | media.upload | write access to the entity; category must fit the entity type |
| List | any of several, including media.upload and dms.read | newest 100 rows, then a per-row check |
| Signed URL | login only | per-asset check; uploader always allowed |
| Delete | login only | uploader always; admins; HR deleters for HR assets; media.delete plus entity write |

**API** (`/api/v1/media`): POST /signature, POST / (media.upload); GET /; GET /:id/signed-url; DELETE /:id. **DB table:** media_assets (unique public_id).

**Tests.** `hr-media.test.ts` (signature and file types), `phase2a-security.test.ts` (folder binding, HR asset access). All with the DB mocked.

**URL model.** Confidential categories use Cloudinary `authenticated` delivery and 5-minute links. Other categories (employee_profile, task_photo, service_photo, site_photo, company_logo) are permanent public URLs.

**Size and type enforcement.** Allowed formats are inside the signature, so Cloudinary enforces them. Size is checked only against a number the client sends.

**Done well.** The provider secret never leaves the server; `public_id` must sit in the signed entity folder; traversal is rejected; a unique public_id stops re-registering another user's file; customer, task, HR and finance assets get real object checks; URL issue and deletion are audited.

---

## Overlap between the document systems

| System | Table | Approval | Versions | Retention / hold | Access rule |
|---|---|---|---|---|---|
| Commercial documents | commercial_documents | status machine | none | none | per-document scope |
| DMS | dms_documents + versions | levels | yes | yes | `apps/api/src/modules/dms/dms.scope.ts` |
| Customer documents | customer_documents | none | none | none | customer_documents.* |
| Employee documents | employee_documents (HR) | HR verify | none | none | HR scope |
| Task attachments and others | references to media_assets | none | none | none | module scope |

The last four point to `media_assets`, and none synchronises with another. A signed AMC agreement uploaded under Customers > Documents is not visible in the DMS vault and has no approval or legal hold. DMS can link to a customer, employee or commercial document, but only as an id. Recommendation: DMS as the only file store, with other modules showing a filtered DMS view (CD-32).

---

## Module: Inventory

**Purpose.** Item master, warehouses, stock balances, an append-only movement ledger, GRN verification, material issue/return, transfers, adjustments, reservations, serial/batch and tool tracking.

**Screens** (admin only; `apps/admin/src/App.tsx`, from line 1488; files in apps/admin/src/features/inventory/)

| Admin route | Component |
|---|---|
| /inventory/dashboard | InventoryDashboardPage.tsx |
| /inventory/items, /low-stock | InventoryItemsPage.tsx |
| /inventory/categories, /units, /warehouses | InventorySetupPage.tsx |
| /inventory/stock | InventoryStockOverviewPage.tsx |
| /inventory/stock-in, /stock-out, /allocations, /ledger | InventoryMovementsPage.tsx |
| /inventory/grn | InventoryGrnPage.tsx |
| /inventory/material-issues, /material-returns | InventoryMaterialIssuesPage.tsx, InventoryMaterialReturnsPage.tsx |
| /inventory/transfers, /adjustments, /reservations | InventoryTransfersPage.tsx, InventoryAdjustmentsPage.tsx, InventoryReservationsPage.tsx |
| /inventory/tools, /serials | InventoryToolsPage.tsx, InventorySerialBatchPage.tsx |
| /inventory/reports, /settings | reports and settings pages |

**Features**

| Feature | Status | Evidence |
|---|---|---|
| Items, categories, units, warehouses | PARTIALLY IMPLEMENTED | Server side complete (apps/api/src/modules/inventory/inventory.repository.ts); admin item list stops at 25 rows (SF-09) |
| Stock in / out / allocation | BROKEN | Endpoint open to technicians for every type (SF-01); UI posts zero cost (SF-39) |
| Stock ledger | PARTIALLY IMPLEMENTED | API pages (apps/api/src/modules/inventory/inventory.repository.ts:1163); UI filters only the latest 25 (SF-09) |
| Balance to ledger reconciliation | BROKEN | apps/api/src/modules/inventory/inventory.repository.ts:1254; repeats the SF-03 sign error, so cannot detect it |
| GRN create and verify | BROKEN | apps/api/src/modules/inventory/inventory-ops.repository.ts:205, 436; SF-06, SF-10 |
| Material issue | BROKEN | apps/api/src/modules/inventory/inventory-ops.repository.ts:642-917; form has no items (SF-08); self-approval (SF-04) |
| Material return | BROKEN | apps/api/src/modules/inventory/inventory-ops.repository.ts:1034-1305; double return (SF-05) |
| Warehouse transfer | BROKEN | apps/api/src/modules/inventory/inventory-ops.repository.ts:1374-1592; form has no items (SF-08); no approval step (SF-28) |
| Stock adjustment | BROKEN | apps/api/src/modules/inventory/inventory-ops.repository.ts:1630-1800; SF-08, SF-03 |
| Reservations | BROKEN | apps/api/src/modules/inventory/inventory-ops.repository.ts:1866-2107; SF-08, SF-30, SF-46 |
| Serial / batch register | BROKEN | apps/api/src/modules/inventory/inventory-ops.repository.ts:2112-2266; SF-08, SF-41 |
| Tools assign / return | BROKEN | apps/api/src/modules/inventory/inventory-ops.repository.ts:2269-2432; employee picker calls a missing route (SF-08) |
| Valuation | PARTIALLY IMPLEMENTED | Weighted average only (SF-39) |
| Dashboard, reports, exports | IMPLEMENTED BUT NOT FULLY VERIFIED | Not traced report by report |
| Settings | PARTIALLY IMPLEMENTED | Saved, but several flags are never read (SF-31) |

**Forms and key fields.** Item (SKU, name, category, unit, reorder level, cost, tracking type); movement (type, item, warehouse, target, task, qty, cost, reason); GRN (PO, warehouse, dates, challan, line quantities, "Verify immediately", "Allow Over-Receipt Exception"); issue (warehouse, employee, task, customer, lines); return (issue, quantity, condition); transfer (source, destination, lines); adjustment (item, warehouse, quantity, reason); reservation; serial; tool.

**Tables / search / filter / pagination.** The API pages items, ledger, GRN, issues, returns and transfers. The item list loads every row and pages in memory. No inventory screen sends a page number, so UI paging, search and export work on the first 25 rows. Fixed server caps without notice: adjustments 100, reservations 100, serials 150.

**Operations.** Add/edit/delete for items, categories, units, warehouses. Issues, returns, GRN, transfers and adjustments: create plus state actions, no edit or delete (reasonable for a ledger). Download: table export, issue slip, report export.

**API endpoints** (base `/api/v1/inventory`, apps/api/src/modules/inventory/inventory.routes.ts:62-153; READ = any inventory read permission; W = inventory.write)

| Method path | Guard (any of) |
|---|---|
| GET /dashboard /stock /items /items/:id /ledger /stock-transactions /categories /units /warehouses | READ |
| GET /reconcile | inventory.approve, W |
| GET /reports, /reports/export | inventory.read, inventory.reports.export |
| GET, PUT /settings | READ; settings.manage, W |
| POST, PATCH, DELETE /categories, /units, /warehouses | W, categories.manage or warehouses.manage |
| POST, PATCH /items; DELETE /items/:id | item write set; archive, W |
| **POST /movements** | W, stock.inward, **material.issue**, transfer.manage |
| GET, POST /grn; POST /grn/:id/verify | READ, purchases.read; grn.manage, W, purchases.approve; grn.manage, approve, W |
| GET, POST /material-issues; /:id/decision; /:id/acknowledge; /:id/slip | create: material.issue, W, tasks.materials.request; decision: approve, **material.issue**, W; acknowledge: READ, material.issue |
| GET, POST /material-returns; /:id/verify | create: material.return, W, tasks.materials.request; verify: approve, **material.return**, W |
| GET, POST /transfers; /:id/dispatch; /:id/receive | transfer.manage, W (dispatch also approve) |
| GET, POST /adjustments; /:id/decision | adjustment.manage, W; approve, W |
| GET, POST /reservations; /:id/release; /:id/convert-to-issue | reservation.manage, W (convert also material.issue) |
| GET, POST /serial-numbers; PATCH /:id/status | items.manage, stock.inward, W; items.manage, material.issue, W |
| GET, POST /tools; /:id/assign; /:id/return | tools.manage, W |

`apps/api/src/modules/crud-ops/crud-ops.routes.ts:466-533` repeats the inventory PATCH/DELETE routes. `app.ts:95-108` mounts the main router first, so those copies never run.

**DB tables.** item_categories, units, warehouses, items, stock_balances, stock_movements; inventory settings, material issues and returns (with items), stock transfers (with items), adjustments, reservations (with items), serial_batches, tools, tool assignments, reminder logs (`apps/api/src/db/schema/inventory.ts`, `inventory-ops.ts`).

**Roles** (`apps/api/src/db/seed/rbac-catalog.ts`). Full write: ceo_super_admin, inventory_manager. store_manager (605-609): inventory.write and the operational permissions, not inventory.approve, but W passes the same guards. service_manager (524-531): issue, return, reservation, tools. **technician (618-624): inventory.read, material.issue, material.return.**

**Dependencies.** Purchases (PO lines), tasks (`apps/api/src/modules/tasks/tasks-field.repository.ts` writes stock), HR asset allocation (`hr-lifecycle.repository.ts:1340, 1400`), AMC/customers/sites as references, notifications. Nothing posts to finance.

**Missing functionality.** Disposal of damaged stock, FIFO, reservation expiry, transfer approval, GL posting of stock value, serial checks on issue.

**Done well.** `applyStockMovementInTx` (apps/api/src/modules/inventory/inventory.repository.ts:156) is the single stock writer for every module. It locks the balance row `FOR UPDATE`, orders locks by warehouse, refuses negative available stock by default, and supports a unique idempotency key.

## Module: Purchases

**Purpose.** Suppliers, purchase requests (PR), RFQs, quotations, comparison, purchase orders (PO), approvals, receipts, supplier bills with 3-way match, returns, budgets, performance.

**Screens** (App.tsx, files in apps/admin/src/features/purchases/): /purchases/dashboard; /suppliers; /requests PurchaseRequestsPage; /approvals PurchaseApprovalsPage; /rfqs PurchaseRfqsPage; /quotations SupplierQuotationsPage; /comparisons QuotationComparisonPage; /orders PurchaseOrdersPage + PurchaseOrderDetailDialog; /receipts GoodsReceiptsPage; /invoices and /returns SupplierInvoicesReturnsPage; /budgets; /performance; /reports; /settings.

**Features**

| Feature | Status | Evidence |
|---|---|---|
| Suppliers | IMPLEMENTED BUT NOT FULLY VERIFIED | apps/api/src/modules/purchases/purchases.repository.ts:155-235; crud-ops PATCH/DELETE |
| PR create / submit / decide | PARTIALLY IMPLEMENTED | apps/api/src/modules/purchases/purchases.repository.ts:447-640; levels not enforced (SF-11) |
| PR edit / delete | BROKEN | SF-22 |
| PR to PO conversion | BROKEN | UI never sends the line link (SF-23) |
| RFQ create / send / close | IMPLEMENTED BUT NOT FULLY VERIFIED | apps/api/src/modules/purchases/purchases-ops.repository.ts:46-244 |
| Quotations and comparison | PARTIALLY IMPLEMENTED | apps/api/src/modules/purchases/purchases-ops.repository.ts:246-492 (SF-24) |
| PO create / approve / send / cancel | PARTIALLY IMPLEMENTED | apps/api/src/modules/purchases/purchases.repository.ts:1052-1495 (SF-11) |
| PO amendment | BROKEN | SF-25 |
| Approvals queue | BROKEN | apps/api/src/modules/purchases/purchases.repository.ts:683-718 (SF-12) |
| Goods receipt, purchase side | PARTIALLY IMPLEMENTED | apps/api/src/modules/purchases/purchases.repository.ts:1550 (SF-26) |
| Supplier bill and 3-way match | BROKEN | apps/api/src/modules/purchases/purchases.repository.ts:1688-1820 (SF-13) |
| Purchase returns | BROKEN | apps/api/src/modules/purchases/purchases.repository.ts:1864-1997 (SF-15) |
| Budgets | PARTIALLY IMPLEMENTED | SF-38 |
| Performance, dashboard, reports, PDFs | IMPLEMENTED BUT NOT FULLY VERIFIED | Skimmed only |

**Forms and key fields.** PR (type, priority, dates, department, project, budget, justification, lines); RFQ (deadline, suppliers, lines); quotation (supplier, lines); PO (supplier, PR, warehouse, department, budget, lines with discount and GST, freight, override reason); supplier bill (supplier, PO, GRN, bill no., subtotal, tax; no discount field in the UI); return (supplier, item, warehouse, qty, cost, reason).

**Tables / pagination.** PR, PO and receipt-type lists are paged by the API but the UI never sends a page (SF-09). Approvals are capped at 200. Search in the UI is client-side on what was loaded.

**Operations.** Suppliers: add/edit/view/delete. PR and PO: add/view/limited edit/soft-delete before approval. Others: add, view, state action. Download: PR, PO and comparison PDFs, report export, table export.

**API endpoints** (apps/api/src/modules/purchases/purchases.routes.ts:51-125; also mounted at `/purchase` without the crud-ops routes; READ = purchases.read or purchase.view; PA = purchases.approve)

| Method path | Guard (any of) |
|---|---|
| GET /dashboard /reports /reports/export /settings; PUT /settings | READ; settings.manage, PA |
| GET, POST /suppliers; GET /supplier-performance; POST evaluations | suppliers.read, READ; PA; PA, supplier.select |
| GET /requests, /:id, /:id/pdf; POST /requests; /:id/submit; PATCH /:id/decision | READ; request.create, PA; approve/reject permissions |
| GET /approvals; POST /approvals/:id/decision | READ; PA, request.approve, order.approve |
| GET, POST /rfqs; /:id/send; /:id/close | READ; rfq.manage |
| GET, POST /quotations, /quotation-comparisons | READ; quotation.manage; supplier.select |
| GET /orders, /:id, /:id/pdf; POST /orders | READ; order.create |
| PATCH /orders/:id/approve; POST /send /acknowledge /amend /cancel | order.approve; order.update; order.cancel |
| GET, POST /receipts | READ; PA only |
| GET, POST /invoices; /:id/verify | READ, payments.read; PA, expenses.approve |
| GET, POST /returns; /:id/transition | READ; return.manage, PA |
| GET, POST /budgets; /:id/decision | READ; budget.manage |
| PATCH, DELETE /suppliers/:id, /requests/:id, /orders/:id (crud-ops) | PA |

**DB tables.** suppliers, purchase_requests, purchase_request_items, purchase_approvals, purchase_rfqs (+items, +suppliers), supplier_quotations (+items), quotation_comparisons (+items), purchase_orders, purchase_order_items, purchase_order_revisions, goods_receipts, goods_receipt_items, supplier_invoices, purchase_returns, purchase_budgets (+revisions), supplier_evaluations, purchase_reminder_logs.

**Roles.** Write and approve: ceo_super_admin, purchase_manager, inventory_manager. purchase_executive: operational create/update, no approve. department_manager: PR create/approve/reject. PR create: technician, service_manager, hr_manager. Bill create/verify also reaches accountant and finance_manager through expenses.approve.

**Dependencies.** Inventory (stock posting), finance (pays supplier_invoices), departments, projects, SMTP, notifications.

**Missing functionality.** PO from chosen quote; enforced approval levels; debit note from return; release of PR quantity on PO cancel. The PR requester is not a recipient of the decision notification (recipients are purchase roles only).

**Done well.** PO totals computed on the server; PR lines locked during conversion; creator self-approval blocked by default for PR and PO; duplicate supplier bill numbers refused; bank details masked.

## Module: Finance

**Purpose.** Expenses, income, GST sales invoices (on `commercial_documents`), receipts, supplier payments, ageing, cash/bank, chart of accounts and journals, GST summary, notes, budgets, recurring entries, reports.

**Screens** (App.tsx, files in apps/admin/src/features/finance/): /finance/dashboard; /income FinanceIncomePage; /expenses and /expense-categories ExpensesPage; /sales-invoices SalesInvoicesPage; /customer-payments and /supplier-payments PaymentsPage; /receivables AccountsReceivablePage; /payables; /outstanding; /cash-bank; /accounting AccountingLedgersPage; /gst; /credit-notes and /debit-notes CreditDebitNotesPage; /budgets; /recurring; /reports; /settings.

**Features**

| Feature | Status | Evidence |
|---|---|---|
| Expense create / submit / decide / cancel | PARTIALLY IMPLEMENTED | apps/api/src/modules/finance/finance.repository.ts:204-444; tiers not enforced (SF-11); no pay step |
| Expense edit | BROKEN | apps/api/src/modules/crud-ops/crud-ops.service.ts:1939 (SF-17) |
| Income | PARTIALLY IMPLEMENTED | apps/api/src/modules/finance/finance-ops.repository.ts:60-421 (SF-32) |
| Sales invoices | PARTIALLY IMPLEMENTED | apps/api/src/modules/finance/finance-invoices.repository.ts; approval bypass (SF-29) |
| Customer receipts | IMPLEMENTED BUT NOT FULLY VERIFIED | apps/api/src/modules/finance/finance.repository.ts:471; locks invoice, caps at balance |
| Receipt reversal | PARTIALLY IMPLEMENTED | apps/api/src/modules/finance/finance-ops.repository.ts:566 (SF-33) |
| Supplier payments | BROKEN | apps/api/src/modules/finance/finance.repository.ts:578 (SF-14) |
| Multi-allocation receipts/payments, payroll journal, finance approvals queue, my expenses | PARTIALLY IMPLEMENTED | API exists, no admin caller found (SF-49) |
| AR / AP ageing | IMPLEMENTED BUT NOT FULLY VERIFIED | apps/api/src/modules/finance/finance-ops.repository.ts:740-823 |
| Party statement | BROKEN | apps/api/src/modules/finance/finance-ops.repository.ts:883 (SF-18) |
| Accounts, manual journals, contra | IMPLEMENTED BUT NOT FULLY VERIFIED | apps/api/src/modules/finance/finance-accounting.repository.ts:42-372 |
| Journal reversal | BROKEN | SF-02 |
| Trial balance, ledger, balance sheet | PARTIALLY IMPLEMENTED | No automatic postings (SF-16) |
| Bank reconciliation | PARTIALLY IMPLEMENTED | SF-37 |
| GST summary | BROKEN | apps/api/src/modules/finance/finance-analytics.repository.ts:394 (SF-21) |
| Credit / debit notes | BROKEN | SF-19, SF-20 |
| Budgets | PARTIALLY IMPLEMENTED | SF-38 |
| Recurring transactions | PARTIALLY IMPLEMENTED | Manual button only (SF-35) |
| Reports | PARTIALLY IMPLEMENTED | Many types share one generic output, apps/api/src/modules/finance/finance-analytics.repository.ts:783-795; amc_profitability wrong (SF-40) |

**Forms and key fields.** Expense (category, type, date, vendor, amount, discount, bill no., mode, AMC); sales invoice (customer, type, dates, inter-state flag, HSN lines, discount, GST); receipt/payment (invoice, date, amount, mode, reference; no account selector); journal, contra, reconciliation, note (party, taxable, GST, reason), budget, recurring template.

**Tables / pagination.** Server paging wired end to end only for income and sales invoices. Expenses are capped at 200 rows, journals at 200; search is client-side there.

**Operations.** Edit: draft income, draft/pending expense, invoice by revision. Delete: draft/pending expense, categories. Cancel with reason: expense, income, invoice. Reverse: journal, customer receipt; not supplier payment. Download: invoice PDF, record exports, reports.

**API endpoints** (apps/api/src/modules/finance/finance.routes.ts:76-224, base `/finance`; FR = finance.read, EA = expenses.approve)

| Method path | Guard (any of) |
|---|---|
| GET /dashboard; GET, PATCH /settings | FR; settings.manage, EA |
| GET, POST /expense-categories; GET /expenses, /paginated; GET /expenses/my | expenses.read; EA; any signed-in user |
| POST /expenses; submit; decision; cancel | finance.expense.submit, EA; finance.approval.decide, EA |
| PATCH, DELETE /expenses/:id, /expense-categories/:id (crud-ops) | EA |
| /income list, create, update, submit, decision, cancel | income permissions, EA |
| GET /approvals | finance.approval.decide, EA |
| /invoices GET, :id, pdf; POST, revise, transition, cancel, email | invoices.read, FR; finance.invoice.manage, invoices.approve |
| GET, POST /customer-payments; /multi; /:id/reverse | payments.read; invoices.approve, EA; payment.manage, EA |
| GET, POST /supplier-payments; /multi | payments.read; EA |
| GET /outstanding /receivables /payables /party-statement; /follow-ups | payments.read, FR |
| /account-groups /accounts /transfers /journals (+post, reverse) /trial-balance /reconciliations | finance reads; journal.manage or account manage, EA |
| /gst/rates /gst/summary /credit-debit-notes /budgets /recurring | finance reads; matching manage permission, EA |
| GET /payroll-summary; POST /:runId/post-journal | FR; journal.manage, EA |
| GET /reports | finance.export, FR, **reports.read** |

**DB tables.** expense_categories, expenses, customer_payments, supplier_payments (`finance.ts`); settings, account groups, accounts, incomes, payment allocations, follow-ups, journal entries and lines, bank reconciliations and lines, tax rates, credit/debit notes, budgets and revisions, recurring templates and logs, approval requests, reminder logs (`finance-ops.ts`); shared: commercial_documents, commercial_document_items, supplier_invoices, amc_billing_schedules.

**Roles.** Write: ceo_super_admin, finance_manager (448-463), accountant (423-438), with nearly the same rights. `finance.expense.submit` is granted only to those two finance roles, so no field employee can file an expense claim here.

**Dependencies.** Documents module (same table), AMC billing, purchases, payroll (inserts an expense row on payout), customers.

**Missing functionality.** Automatic ledger posting, expense settlement, supplier payment reversal, allocation of advances, scheduled recurring run.

**Done well.** Invoice and bill rows are locked while paying and overpayment is refused; totals use integer paise; journals must balance; numbers are generated under advisory locks; creator self-approval is blocked by default for expenses, income and notes.

---

## Module: Dashboard

**Purpose** KPI overview and charts for managers, plus a personal mobile summary.

**Screens** `/` -> `apps/admin/src/features/dashboard/DashboardOverviewPage.tsx`; `/analytics` -> `apps/admin/src/features/dashboard/BusinessAnalyticsPage.tsx`. `/dashboard/my` feeds the employee mobile home tab.

| Feature | Status | Evidence |
|---|---|---|
| KPI cards from live DB queries | PARTIALLY IMPLEMENTED | `apps/api/src/modules/dashboard/dashboard.repository.ts`. Real queries, no dummy data; several definitions are wrong (RN-07, RN-21) |
| KPI gating by permission | IMPLEMENTED BUT NOT FULLY VERIFIED | `apps/api/src/modules/dashboard/dashboard.service.ts`; `__tests__/dashboard.test.ts` mocks the repository |
| Date range filter on `/analytics` | BROKEN | chart series ignore from/to (`apps/api/src/modules/dashboard/dashboard.repository.ts:302-316, 475-483`) RN-20 |
| Personal summary `/dashboard/my` | IMPLEMENTED BUT NOT FULLY VERIFIED | scoped to own user (`apps/api/src/modules/dashboard/dashboard.repository.ts:504-590`); uses the UTC date |
| Object scope on KPIs | NOT IMPLEMENTED | `dashboard.read` holders see company-wide totals for the modules they hold |

**Forms** date range filter bar only. **Tables** none. **Operations** view only.

| Method | Path | Guard |
|---|---|---|
| GET | /dashboard/my | login only |
| GET | /dashboard/overview | dashboard.read |

**DB tables (read)** employees, departments, attendance_records, tasks, commercial_documents, expenses, amc_contracts, leads, customers, items, stock_balances.
**Roles** `dashboard.read`: CEO, system_admin, hr_manager, hr_executive, department_manager, accountant, finance_manager, sales/service/inventory/purchase managers, purchase_executive, store_manager, readonly_user. Read only.
**Dependencies** finance, HR, tasks, AMC, CRM, inventory.
**Missing** IST day boundary, drill-through with the same filter, an error state distinct from zero.
**Tests** `apps/api/src/__tests__/dashboard.test.ts` (2 tests, repositories mocked with `vi.spyOn`). No real-DB test.

## Module: Reports

**Purpose** System report catalogue, CEO analytics, custom builder, sharing, schedules, exports, history, settings, plus an older "domain report" path that is still live.

**Screens** (all in `apps/admin/src/features/reports/`)
`/reports/dashboard` ReportDashboardPage; `/reports/ceo` CeoReportsPage; `/reports/library`, `/reports/my`, `/reports/favorites` ReportLibraryPage; `/reports/builder` CustomReportBuilderPage; `/reports/schedules` ScheduledReportsPage; `/reports/shared` SharedReportsPage; `/reports/exports` ExportHistoryPage; `/reports/history` ReportHistoryPage; `/reports/settings` ReportSettingsPage; `/reports/view/:reportId` ReportViewerPage; `/reports/{leave,customers,service,documents,notifications,admin}` ModuleReportsHubPage; `/reports/{hr,attendance,payroll,tasks,crm,sales,amc,inventory,purchases,finance}` OperationalReportPage (legacy API). No mobile screen.

| Feature | Status | Evidence |
|---|---|---|
| Catalogue and live execution | PARTIALLY IMPLEMENTED | `apps/api/src/modules/reports/report-catalog.ts`, `apps/api/src/modules/reports/report-executor.service.ts`, `apps/api/src/modules/reports/adapters/*`. Date filters ignored on aggregates (RN-04) |
| HR/attendance/leave/payroll row scope | IMPLEMENTED BUT NOT FULLY VERIFIED | `apps/api/src/modules/reports/adapters/hr-workforce.adapter.ts` applies hr.scope |
| Tasks/CRM/customers/DMS row scope | NOT IMPLEMENTED | `_scope` unused: `apps/api/src/modules/reports/adapters/operations-crm.adapter.ts:27`, `supply-finance-gov.adapter.ts:54` |
| CEO analytics (15 reports) | BROKEN | access too wide (RN-03), revised invoices double counted (RN-05), hard-coded zeros (RN-22) |
| Legacy domain reports and PDF | BROKEN | no object scope, weak guard (RN-01) |
| Custom builder | PARTIALLY IMPLEMENTED | allow-listed compiler is safe; 3 sources broken (RN-23) |
| Sharing | IMPLEMENTED BUT NOT FULLY VERIFIED | `apps/api/src/modules/reports/report-share.service.ts`. No public share links exist. Underlying permission is always rechecked |
| Scheduling and email | PARTIALLY IMPLEMENTED | `apps/api/src/modules/reports/report-scheduler.service.ts`; RN-09, RN-10, RN-11 |
| PDF export | BROKEN | extra pages and wrong rupee glyph (RN-12, RN-13) |
| Excel / CSV export | PARTIALLY IMPLEMENTED | `apps/api/src/modules/reports/exporters/`; silent cap (RN-14) |
| Background export | PARTIALLY IMPLEMENTED | in-process `setImmediate`; lost on restart |
| Export retention / expiry | NOT IMPLEMENTED | `expiresAt` stored, never enforced (RN-15) |
| Report settings | PARTIALLY IMPLEMENTED | dateFormat, financialYearStartMonth, defaultExportFormat, defaultScheduleTimezone are saved but have no use in the API or the viewer |

**Forms** Builder: name, category, source, columns, filters, grouping, aggregates, visibility, confidential flag. Schedule: report, name, frequency, time, day, format, one user, one external email. Settings: row cap, retention, external email, page size, footer, branding.
**Tables** Viewer: search, sort, page and filters go to the server, but the server loads whole tables and filters in JS. Export history: server page parameters. Legacy pages, schedules and shares: client side.
**Operations** run, save filter, favourite, create/edit/duplicate/archive custom report, share/unshare, create/pause/run/delete schedule, export, download. The API can edit a schedule; the UI cannot.

| Method | Path (`/reports` prefix) | Guard (any of) |
|---|---|---|
| GET | /dashboard | reports.dashboard.view, reports.read, dashboard.read |
| GET | /categories, /library, /library/:idOrCode, /filter-options, /saved-filters | reports.list.view, reports.read, reports.module.view |
| POST | /library/:id/favorite, /saved-filters, /:reportId/execute | same |
| DELETE | /saved-filters/:filterId | same |
| GET, POST | /builder/sources, /builder/preview | reports.custom.create, reports.read (+ list.view on sources) |
| POST, PATCH | /library, /library/:id, /library/:id/duplicate, /library/:id/archive | reports.custom.*, reports.read |
| GET | /exports, /exports/:id/status, /exports/:id/download | reports.history.view, reports.export.*, reports.read |
| GET | /executions | reports.history.view, reports.list.view, reports.read |
| POST | /:reportId/export | reports.export.*, reports.read |
| GET, POST, PATCH, DELETE | /schedules and /:id, /pause, /resume, /run-now | reports.schedule.manage, reports.read |
| GET, POST, DELETE | /shared-with-me, /:reportId/shares, /:reportId/shares/:shareId | reports.share, reports.read (+ list.view on reads) |
| GET / PUT | /settings | read: reports.settings.manage or reports.read; write: reports.settings.manage |
| GET | /:domain, /:domain/pdf | **login plus an in-handler check only** (RN-01) |

**DB tables** report_definitions, report_shares, report_favorites, report_saved_filters, report_executions, report_exports, report_schedules, report_schedule_recipients and report settings; reads most business tables.
**Roles** `reports.read`: CEO, system_admin, hr_manager, hr_executive, department_manager, accountant, finance_manager, sales/service/inventory/purchase managers, readonly_user. Manager bundle (create, schedule, share, organisation history): `apps/api/src/db/seed/rbac-catalog.ts:306-314`. The accountant also has `reports.history.view` (`apps/api/src/db/seed/rbac-catalog.ts:438`).
**Dependencies** every business module, mailer, Cloudinary or local disk.
**Missing** per-recipient permission check on schedules, export purge, persisted job queue, SQL-level filtering and paging, truncation notice, IST date presets.
**Tests** `reports-phase1` to `phase6` and `phase8.test.ts` mock auth, audit and the report service or repository under test. `reports-phase7.test.ts` checks catalogue metadata only. `notifications-reports.test.ts` mocks the repository. **No test checks a report figure against a real database.**

## Module: Notifications

**Purpose** In-app feed, live stream, rules, templates, schedules, multi-channel delivery, logs, preferences.

**Screens** (`apps/admin/src/features/notifications/`) `/notifications`, `/notifications/my`, `/notifications/history` NotificationsPage; `/notifications/dashboard`; `/notifications/scheduled`; `/notifications/templates`; `/notifications/rules`; `/notifications/delivery-logs` and `/notifications/failed`; `/notifications/reports`; `/notifications/settings`. Mobile: Alerts tab `apps/employee-mobile/app/(tabs)/alerts.tsx` (reads the feed).

**Which channels are really wired**

| Channel | Status | Evidence |
|---|---|---|
| In-app and SSE | IMPLEMENTED BUT NOT FULLY VERIFIED | `apps/api/src/modules/notifications/notification-dispatcher.service.ts:219-251`; the stream hub is per-process memory (`apps/api/src/modules/notifications/notification-stream.hub.ts:15-16`) |
| Email | IMPLEMENTED BUT NOT FULLY VERIFIED | real nodemailer SMTP (`apps/api/src/modules/notifications/notification-providers.ts:34-87`), needs env config. Only events sent through `dispatchDomainEvent` can use this path |
| SMS | PARTIALLY IMPLEMENTED | real Twilio or generic HTTP call (`apps/api/src/modules/notifications/notification-providers.ts:166-282`); off by default; the only shipped rule that requests it never fires (RN-06) |
| WhatsApp | PARTIALLY IMPLEMENTED | real Cloud API call (`apps/api/src/modules/notifications/notification-providers.ts:89-164`) but sends free-form text; `templateName` is accepted and ignored. WhatsApp normally requires approved templates for business-initiated messages, so alerts are likely to be rejected (not tested) |
| Browser push | UI ONLY / PLACEHOLDER | server always returns failed (`apps/api/src/modules/notifications/notification-providers.ts:310-328`); the UI calls `getSubscription`, never `subscribe`, and stores a made-up `browser://` endpoint (`apps/admin/src/features/notifications/NotificationSettingsPage.tsx:184-192`) |
| Mobile push | PARTIALLY IMPLEMENTED | Expo send code exists (`apps/api/src/modules/notifications/notification-providers.ts:330-396`), but the mobile app has no `expo-notifications` dependency and never registers a token, so no device can receive it |

No channel fakes success: missing credentials give `failed` with a reason. The one exception is push retry (RN-18).

| Feature | Status | Evidence |
|---|---|---|
| Feed, read/unread, archive, delete, bulk | IMPLEMENTED BUT NOT FULLY VERIFIED | `apps/api/src/modules/notifications/notifications.repository.ts:163-560`; owner checks present |
| Organisation-wide feed (`notifications.view_all`) | NOT IMPLEMENTED | both branches of the `canViewAll` ternary are identical (`apps/api/src/modules/notifications/notifications.repository.ts:206-211`) |
| Templates | PARTIALLY IMPLEMENTED | used only by `dispatchDomainEvent`; only English is selected (`apps/api/src/modules/notifications/notification-dispatcher.service.ts:141-143`), so the Gujarati template is never used |
| Rules | PARTIALLY IMPLEMENTED | only `leave.submitted` and `security.account_locked`, of 5 shipped rules, ever match a dispatched event |
| Escalation | BROKEN | RN-06, RN-17 |
| Schedules | PARTIALLY IMPLEMENTED | the UI cannot set recipients, start time, channel or event (RN-16) |
| Delivery logs and retry | PARTIALLY IMPLEMENTED | list capped at 500 then paged in memory (`apps/api/src/modules/notifications/notification-dispatcher.service.ts:541-588`); RN-18 |
| Preferences, quiet hours, DND | PARTIALLY IMPLEMENTED | mostly ignored by every `emitForUsers` sender (RN-19) |
| Daily reminder sync | PARTIALLY IMPLEMENTED | in-app only; capped batches (RN-08) |
| Provider webhook | PARTIALLY IMPLEMENTED | secure (shared secret, constant-time compare, closed when unset: `apps/api/src/modules/notifications/notifications.routes.ts:63-89`), but expects a custom header and body rather than the native Twilio or WhatsApp callback format, so a relay is needed and none exists here |
| Retention cleanup | NOT IMPLEMENTED | `cleanupExpiredByRetentionPolicy` has no caller (`apps/api/src/modules/notifications/notification-scheduler.service.ts:406`) |
| Global reminder days, quiet-hours policy, escalation default | UI ONLY / PLACEHOLDER | read only in `apps/api/src/modules/notifications/notification-seed.helper.ts` |
| Rule `cooldownMinutes`, weekly summary, reminder toggle | UI ONLY / PLACEHOLDER | stored, never read by logic |

**Forms** rule (name, module, event, priority, channels, recipient types, roles, escalation), template (key, module, event, channel, language, subject, body), schedule (name, module, type, priority, interval, title, message), preferences, admin policy.
**Tables** Feed: server query with `limit(500)`, then in-memory paging. Rules, templates, schedules, job runs: client side.
**Operations** No delete for templates, rules or schedules; schedules cannot be edited in the UI.

| Method | Path (`/notifications` prefix) | Guard |
|---|---|---|
| POST | /webhooks/delivery | shared secret header |
| GET | /stream, /, /unread-count, /preferences, /devices, /:id | login (own data) |
| PUT, POST, DELETE | /preferences, /devices, /devices/:id | login (own; notifications.manage may revoke others) |
| POST, PATCH | /read-all, /bulk-action, /:id/read, /:id/unread, /:id/archive | login (own) |
| DELETE | /:id | own, or notifications.manage |
| GET | /dashboard | reports.view, view_all, notifications.read, reports.read |
| GET | /reports, /reports/pdf | notifications.reports.view, view_all, reports.read |
| GET / PUT | /settings | read: settings.manage, view_all, settings.read; write: settings.manage, settings.update |
| GET, POST, PATCH | /templates, /rules, /schedules (+ preview, test-send, pause, run-now) | matching notifications.* permission |
| GET | /job-runs, /delivery-logs | manage, view_all (+ sync / reports.view) |
| POST | /delivery-logs/:id/retry, /:id/retry | manage, send |
| POST | /sync-reminders | notifications.sync |

**DB tables** notifications, notification_recipients, notification_preferences, notification_reminder_logs, notification_settings, notification_templates, notification_rules, notification_delivery_logs, notification_schedules, notification_job_runs, notification_user_devices.
**Roles** every role holds `notifications.read`. `view_all`: hr_manager, accountant, finance_manager, sales, service, inventory and purchase managers, system_admin. Manage, send, templates, rules and settings: system_admin and CEO.
**Dependencies** mailer, HR scope data, every module that emits events.
**Missing** working push, deferred delivery after quiet hours, real provider callbacks, alerts when an event reaches nobody.
**Tests** `notifications-phase1.test.ts` (6) and `notifications-enterprise.test.ts` (5) test pure helpers, schemas and missing-credential paths, with no database. Dispatcher, scheduler, retry and escalation have no test.

**Can the scheduler double-send with more than one API instance?**

| Job | Safe? | Why |
|---|---|---|
| Notification schedules | Yes | key includes `nextRunAt` and is unique (`apps/api/src/modules/notifications/notification-scheduler.service.ts:68`, `uq_notifications_idempotency`) |
| Escalations, daily sync, daily digest | Yes | insert-first reminder log with a unique key |
| Retry of email/SMS/WhatsApp | **No** | rows are selected and sent with no claim (`apps/api/src/modules/notifications/notification-scheduler.service.ts:132-152`) RN-18 |
| Report schedules | **No** | minute-bucket key and no claim (RN-10) |
| Live SSE toast | Not doubled, but missed | users connected to another instance get nothing until the next refetch |

## Module: Record exports (`/exports`)

**Purpose** One-record PDF and Excel download, used from row actions across the admin.
**Screens** no page; `apps/admin/src/lib/export/record-download.ts`. Excel is built in the browser from `/data`.

| Feature | Status | Evidence |
|---|---|---|
| Permission check per entity | IMPLEMENTED BUT NOT FULLY VERIFIED | `assertPerm` or equivalent on every branch, `apps/api/src/modules/exports/record-export.service.ts:141` |
| Object scope: HR, payroll, leave, attendance, task, lead, customer | IMPLEMENTED BUT NOT FULLY VERIFIED | `assertReadableEmployee`, `tasksService.getTaskDetail`, CRM and customer scope |
| Object scope: site, elevator, service history, commercial document, AMC contract, AMC visit, purchase request | NOT IMPLEMENTED | RN-24 |
| `purchase_rfq`, `quotation_comparison` | NOT IMPLEMENTED | listed in `packages/shared/src/exports`, no branch in the service, always 404 |
| Bulk export API | NOT IMPLEMENTED | no bulk route; "bulk" is client table export or a report |
| PDF layout | BROKEN | extra trailing pages (RN-12) |

**Forms and tables** none. **Operations** download only.

| Method | Path | Guard |
|---|---|---|
| GET | /exports/records/:entityType/:id/data | login + in-service permission; 60 per 15 minutes per user |
| GET | /exports/records/:entityType/:id/pdf | same |

**DB tables** reads the tables behind 43 working entity types; writes audit_logs. **Roles** follow each module's read permission. **Dependencies** all modules' tables, company settings, logo media.
**Missing** RFQ and comparison export, scope on seven entities, bulk export.
**Tests** `crud-actions.test.ts` covers filename cleaning, secret redaction, parameter schema and PDF rendering with no database. `buildRecordExport` (permissions, scope) is untested.

## Module: Guidance

**Purpose** Built-in user manual from static content in `packages/shared/src/guidance/guidance-book.ts`.
**Screens** `/guidance` -> `apps/admin/src/features/guidance/GuidanceBookPage.tsx`.

| Feature | Status | Evidence |
|---|---|---|
| Chapters, search, module filter | IMPLEMENTED BUT NOT FULLY VERIFIED | all 56 screen paths in the book exist in `apps/admin/src/App.tsx` |
| PDF download | BROKEN | same footer pattern adds extra pages (RN-12) |

**API** GET /guidance/chapters, GET /guidance/download/pdf (login only; content is not sensitive). **DB tables** none. **Roles** any logged-in user, read only. **Tests** `guidance-book.test.ts` (auth mocked).

## Module: Health and API docs

| Feature | Status | Evidence |
|---|---|---|
| GET /health | IMPLEMENTED BUT NOT FULLY VERIFIED | public; returns 503 only with `?strict=true`; `health.test.ts` mocks the DB module |
| OpenAPI spec | PARTIALLY IMPLEMENTED | `apps/api/src/docs/openapi.ts`: 116 operations, a small part of the real API; no request bodies and no per-operation security. One wrong method: `PATCH /payroll/policy`; the real route is PUT (`apps/api/src/modules/payroll/payroll.routes.ts:33`) |
| Docs exposure | IMPLEMENTED BUT NOT FULLY VERIFIED | login required in production, open otherwise (`apps/api/src/app.ts:114-126`) |

## Leftover routes

- Every path in `apps/admin/src/config/navigation.ts` has a route in `App.tsx`. The placeholder `ModuleRoutePage` fallback catches no report or notification page.
- Announcements (`apps/api/src/modules/ess/ess.routes.ts`): create, edit, publish and archive APIs exist and mobile can read them, but **no admin page calls them**. Admin authoring screen: NOT IMPLEMENTED (RN-25).

---

## Module: Employee Mobile Application

**Purpose.** Expo SDK 58 / expo-router employee self-service app. Bearer access token plus rotating refresh token against the same `/api/v1` API as the admin panel.

**Screens and status**

| Screen (file under apps/employee-mobile/app) | Status | Evidence |
|---|---|---|
| Root layout, providers, splash, error boundary (`_layout.tsx`, `index.tsx`) | IMPLEMENTED BUT NOT FULLY VERIFIED | Session bootstrap, then redirect by `navigation-guard.ts` |
| Login (`(auth)/login.tsx`) | IMPLEMENTED BUT NOT FULLY VERIFIED | `POST /auth/login`; tokens to SecureStore |
| Forgot password / verify OTP / reset (`(auth)/*`) | IMPLEMENTED BUT NOT FULLY VERIFIED | Reset token held only in memory (`password-reset-session.ts`) |
| Home (`(tabs)/index.tsx`) | PARTIALLY IMPLEMENTED | Server returns `tasksSummary` and `amcSummary` (`dashboard.repository.ts:496+`); no mobile file reads them |
| Attendance (`(tabs)/attendance.tsx`) | PARTIALLY IMPLEMENTED | Punch, calendar, corrections wired; see CL-01, CL-10, CL-11, CL-17 |
| Tasks tab (`(tabs)/tasks.tsx`, 59 lines) | UI ONLY / PLACEHOLDER | Static text, no task API call |
| AMC visits | NOT IMPLEMENTED | No screen |
| Alerts (`(tabs)/alerts.tsx`) | PARTIALLY IMPLEMENTED | First 40 only; tapping only marks read, no navigation; CL-13 |
| Profile (`(tabs)/profile.tsx`) | IMPLEMENTED BUT NOT FULLY VERIFIED | `PATCH /hr/me` allowlist, photo upload |
| ESS Leave (`ess/leave.tsx`) | PARTIALLY IMPLEMENTED | Apply, cancel, balances; CL-11, CL-18 |
| ESS Payslips (`ess/payslips.tsx`) | PARTIALLY IMPLEMENTED | List and PDF; CL-11, CL-16 |
| ESS Documents (`ess/documents.tsx`) | PARTIALLY IMPLEMENTED | HR documents and DMS; wrong file type CL-14 |
| ESS Requests (`ess/requests.tsx`) | PARTIALLY IMPLEMENTED | Employee side complete; nobody can action them (CL-04) |
| ESS Announcements (`ess/announcements.tsx`) | PARTIALLY IMPLEMENTED | Reader only; no client can author them (CL-05) |
| ESS Schedule (`ess/schedule.tsx`) | IMPLEMENTED BUT NOT FULLY VERIFIED | `GET /attendance/me/schedule` |
| Settings, Change password (`settings/*`) | IMPLEMENTED BUT NOT FULLY VERIFIED | Dark mode toggle is in-memory only, lost on restart |

**Cross-cutting features**

| Feature | Status | Evidence |
|---|---|---|
| Token storage | IMPLEMENTED BUT NOT FULLY VERIFIED | `secure-storage.ts`: SecureStore, device-only accessibility; memory map on web. `auth.test.ts` (native modules mocked) |
| Refresh single-flight and one retry | IMPLEMENTED BUT NOT FULLY VERIFIED | `api-client.ts`; tested with 5 concurrent 401s, HTTP mocked |
| Logout / logout-all / session list | PARTIALLY IMPLEMENTED | CL-08 |
| Permission gating | IMPLEMENTED BUT NOT FULLY VERIFIED | Leave: `leave.read/create`. Payslips: `payslips.read` or `payroll.read`. Documents: `employee_documents.read`, `dms.read`. Alerts, requests, schedule and announcements are ungated, matching the API (`requireAuth`) |
| Forced password change | IMPLEMENTED BUT NOT FULLY VERIFIED | Redirect in `navigation-guard.ts`; server enforces too (`middleware/auth.ts:94`) |
| Idempotent punches | PARTIALLY IMPLEMENTED | CL-10 |
| Offline | NOT IMPLEMENTED | No NetInfo, AppState, onlineManager, focusManager, persisted cache or queue in `src/` or `app/`. Network errors are shown with a retry |
| Push notifications | NOT IMPLEMENTED | `expo-notifications` is not a dependency. The API has `/notifications/devices` |
| Expense, training, assets, exit, shift-change self service | NOT IMPLEMENTED | API has `/finance/expenses/my` with no client |
| Store build | PARTIALLY IMPLEMENTED | CL-19 |

**Tests.** `src/__tests__/auth.test.ts`, `ess.test.ts`, `foundation.test.ts`. All mock native modules and HTTP. There is no device end-to-end test. API side: `phase2b-mobile.test.ts`, `phase3c-ess.test.ts`, and the live-DB suites `phase2b1-live-db.integration.test.ts` and `phase3c-live-db.integration.test.ts`.

**API calls made by the app.** All 50 endpoints exist. Request and response field names match the shared schema or controller, except where noted.

| Screen | Method | Path | Exists (guard) | Payload ok |
|---|---|---|---|---|
| Login | POST | /auth/login | yes (public, rate limited) | yes |
| (interceptor) | POST | /auth/refresh | yes (public) | yes |
| Bootstrap | GET | /auth/me | yes (auth) | yes |
| Bootstrap, Profile | GET | /hr/me | yes (auth) | yes; failure swallowed to null |
| Profile | PATCH | /hr/me | yes (auth) | yes |
| Settings | GET | /auth/sessions | yes (auth) | yes |
| Settings | DELETE | /auth/sessions/:id | yes (auth) | yes |
| Settings | POST | /auth/logout | yes (auth) | yes |
| Settings | POST | /auth/logout-all | yes (auth) | yes |
| Change password | POST | /auth/change-password | yes (auth) | yes |
| Forgot password | POST | /auth/forgot-password | yes (public) | yes |
| Verify OTP | POST | /auth/resend-reset-otp | yes (public) | yes |
| Verify OTP | POST | /auth/verify-reset-otp | yes (public) | yes |
| Reset password | POST | /auth/reset-password | yes (public) | yes |
| Home | GET | /dashboard/my | yes (auth) | yes; tasks and AMC parts unused |
| Home, Alerts | GET | /notifications | yes (auth) | yes |
| Alerts | POST | /notifications/:id/read | yes (auth) | yes |
| Alerts | POST | /notifications/read-all | yes (auth) | yes |
| Attendance | GET | /attendance/me/today | yes (auth) | yes |
| Attendance | GET | /attendance/me/records | yes (auth) | yes (pageSize 60, max 100) |
| Attendance, Schedule | GET | /attendance/me/schedule | yes (auth) | yes |
| Attendance | POST | /attendance/me/check-in | yes (auth, idempotency) | yes |
| Attendance | POST | /attendance/me/check-out | yes (auth, idempotency) | yes |
| Attendance | GET | /attendance/me/correction-requests | yes (auth) | yes |
| Attendance | POST | /attendance/me/correction-requests | yes (auth) | partial: in/out times never sent (CL-17) |
| Leave | GET | /attendance/leave-types | yes (leave.read) | yes |
| Leave | GET | /attendance/leave-balances | yes (leave.read) | yes; scope issue CL-11 |
| (unused helper) | GET | /attendance/leave-balances/transactions | yes (leave.read) | no screen calls it |
| Leave, Attendance | GET | /attendance/leave-requests | yes (leave.read) | yes; scope issue CL-11 |
| Leave | POST | /attendance/leave-requests | yes (leave.create) | yes |
| Leave | POST | /attendance/leave-requests/:id/cancel | yes (leave.create or leave.approve) | yes |
| Payslips | GET | /payroll/my-structure | yes (auth) | yes |
| Payslips | GET | /payroll/my-advances | yes (auth) | yes |
| Payslips | GET | /payroll/my-loans | yes (auth) | yes |
| Payslips | GET | /payroll/payslips | yes (payslips.read or payroll.read) | yes; scope issue CL-11 |
| Payslips | GET | /payroll/payslips/:id/pdf | yes (same) | yes; no refresh (CL-16) |
| Documents | GET | /hr/documents | yes (employee_documents.read) | yes; scope issue CL-11 |
| Documents | GET | /hr/documents/:id/download-url | yes (same) | URL ok; app invents name and type (CL-14) |
| Documents | GET | /dms/documents | yes (dms.read or documents.read) | yes |
| (unused helper) | GET | /dms/documents/:id | yes (same) | no screen calls it |
| Documents | GET | /dms/documents/:id/download-url | yes (same) | yes (`fileName`, `mimeType`) |
| Profile, Leave, Requests | POST | /media/signature | yes (media.upload) | yes |
| Profile, Leave, Requests | POST | /media | yes (media.upload) | yes |
| Requests | GET | /hr/requests | yes (auth, own-scoped) | yes |
| Requests | POST | /hr/requests | yes (auth) | yes |
| Requests | GET | /hr/requests/:id | yes (auth, own-scoped) | yes |
| Requests | POST | /hr/requests/:id/comment | yes (auth, own-scoped) | yes |
| Requests | POST | /hr/requests/:id/cancel | yes (auth, own-scoped) | yes |
| Announcements, Alerts | GET | /announcements | yes (auth) | yes |
| Announcements | POST | /announcements/:id/read | yes (auth) | yes |

**Pagination.** No "load more" anywhere. Fixed first page: notifications 40, announcements 30, requests 50, DMS 50. Older rows are unreachable.

**Platform differences.** The web build keeps tokens in memory only (sign in again after reload), reports itself as `mobile_android`, and cannot download payslip PDFs. Android and iOS share all code.

**Roles.** `employee` and `technician` hold leave.read/create, payslips.read, employee_documents.read, dms.read, media.upload and notifications.read. Many sales, customer care, service, inventory, store and purchase roles lack leave.* and payslips.read (`rbac-catalog.ts`, INITIAL_ROLES), so Leave and Payslips are locked for those staff unless they also hold the `employee` role.

**Done well.** Single-flight refresh; tokens never in plain storage; HTTPS enforced outside development (`src/config/env.ts`); 5xx messages sanitised; `/me` endpoints resolve the employee on the server; signed private media; foreground-only location; query cache cleared on logout; mock-location flag audited on the server.

## Module: Admin shell (apps/admin)

**Purpose.** React 19 + Vite SPA shell: routing, menu, auth context, API client, shared table and form components.

| Feature | Status | Evidence |
|---|---|---|
| Every sidebar item has a route | IMPLEMENTED BUT NOT FULLY VERIFIED | 199 of 199 nav paths have an explicit route; no duplicate routes |
| Nav permission equals route permission | IMPLEMENTED BUT NOT FULLY VERIFIED | One difference: `/admin/access-requests` (CL-27) |
| Route permission equals API guard | PARTIALLY IMPLEMENTED | CL-12, CL-28 |
| Login, session cookie, CSRF header | IMPLEMENTED BUT NOT FULLY VERIFIED | `lib/api/client.ts:39-45`, `lib/auth/permissions.tsx` |
| 401 / session-expiry handling | NOT IMPLEMENTED | CL-07. There is no token refresh; the cookie session has none by design |
| Change own password, forced change, own sessions | NOT IMPLEMENTED | CL-02 |
| Cache isolation between users | NOT IMPLEMENTED | CL-06 |
| React Query defaults | IMPLEMENTED BUT NOT FULLY VERIFIED | Retry 1, stale 30 s, no focus refetch (`AppProviders.tsx:8-16`) |
| Code splitting | IMPLEMENTED BUT NOT FULLY VERIFIED | Pages lazy; vendor chunks in `vite.config.ts`; exceljs loaded on demand |
| Error boundary | PARTIALLY IMPLEMENTED | CL-21 |
| DataTable (search, filter, sort, page) | IMPLEMENTED BUT NOT FULLY VERIFIED | Server mode when `onQueryChange` is passed; otherwise client side over the rows already loaded |
| CSV / Excel export | IMPLEMENTED BUT NOT FULLY VERIFIED | CSV formula injection neutralised. Server-mode tables without `onExportAll` export only the current page |
| Header notifications and SSE stream | IMPLEMENTED BUT NOT FULLY VERIFIED | `useNotificationStream.ts` |
| "Global ERP Search" | PARTIALLY IMPLEMENTED | Searches menu labels only, not records (`GlobalSearchModal.tsx`) |
| Responsive | IMPLEMENTED BUT NOT FULLY VERIFIED | Drawer sidebar below `lg`, tables scroll horizontally; code read only, not viewed |

No placeholder page is reachable: `ModuleRoutePage.tsx` is still imported, but the list it renders is always empty.

**Tests.** One file, `apps/admin/src/__tests__/App.test.tsx`, 58 `it` blocks, with `apiGet` and the other helpers stubbed. Nothing checks that a called path or parameter is accepted by the API, so CL-03 and CL-15 are invisible to it.

**Calls from admin with no matching endpoint (complete list)**

| Call | Site | Effect |
|---|---|---|
| GET /employees | `InventoryMaterialIssuesPage.tsx:96`, `InventorySetupPage.tsx:86`, `InventoryToolsPage.tsx:73` | 404, empty employee pickers (CL-03) |
| DELETE /tasks/:id/archive | `TasksPage.tsx:191-196` | 404, archive never works (CL-15) |
| DELETE /customers/service-history/:id | `ServiceHistoryPage.tsx:89-90` | 404, delete never works (CL-15) |

Three call sites build the URL in a helper the script could not resolve and were not traced: `NotificationDeliveryLogsPage.tsx:59`, `NotificationsPage.tsx:109`, `purchase-helpers.ts:80`.

**Endpoints no client calls** (70 found by script, excluding the `/purchase` alias; a few may be reached through the three unresolved helpers above)

- admin: PUT workflows/:id, GET audit-logs/:id, PATCH security-policy, POST sessions/:id/revoke, PATCH settings
- amc: GET coverage-check, PATCH contracts/:id, GET visits/:id, GET visits/:id/service-report/pdf, POST contracts/:id/billing/milestones
- announcements: POST, GET :id, PATCH :id, publish, archive
- attendance: GET and DELETE records/:id
- crm: PATCH opportunities/:id, GET leads/:id
- customers: GET :id/addresses, GET sites/:id, GET elevators/:id, DELETE :id
- dms: GET activity. documents: GET :id. guidance: GET chapters. health: GET (for monitoring)
- finance: expenses/my, expenses/paginated, approvals, invoices/:id, customer-payments/multi, supplier-payments/multi, follow-ups, account-groups, payroll-summary, payroll-summary/:runId/post-journal
- hr: GET and DELETE employees/:id, performance (GET, POST, PATCH), PATCH and DELETE skills/:id, and the `/hr/requests` review route
- inventory: reports/export, stock-transactions. media: GET list, DELETE :id
- notifications: webhooks/delivery (external by design), unread-count, PATCH schedules/:id, delivery-logs, :id/retry
- purchases: reports/export, requests/:id/pdf, quotation-comparisons/:id/pdf, orders/:id/pdf
- reports: categories, library/:id/duplicate, library/:id/archive, exports/:id/status, PATCH schedules/:id
- tasks: PATCH complaints/:id, GET my, GET/PATCH/DELETE comments, POST :id/archive (admin sends the wrong verb)
- users: GET :id, POST :id/revoke-invite

Gaps that matter to the business: payroll journal posting, AMC contract edit, AMC milestone creation, multi-invoice payments, purchase order PDF, announcement authoring, employee request review.

**Duplicate API handlers.** 11 routes in `crud-ops.routes.ts` can never run because the main router registers the same method and path first: DELETE admin/workflows/:id (688); PATCH and DELETE amc/contracts/:id (438, 448); PATCH and DELETE for inventory categories (464, 474), units (483, 493), warehouses (502, 512) and items (521, 531). The inventory pairs also have different guards. `/purchase` is a second mount of the whole purchases router in `app.ts` that no client uses.

## Module: Shared package (packages/shared)

**Purpose.** Zod schemas, enums, types and constants used by API, admin and mobile.

| Feature | Status | Evidence |
|---|---|---|
| Request schemas shared by API and forms | IMPLEMENTED BUT NOT FULLY VERIFIED | API controllers and admin `zodResolver` import the same objects |
| Response types | PARTIALLY IMPLEMENTED | TypeScript only; admin does not validate responses at run time |
| Pagination contract | BROKEN | Max is 100 (`constants/brand.ts`, `api/response.ts:6-11`) but admin sends 200 to it (CL-03) |

**Dead code (each checked by name search across all tracked source)**

- No source file is unreachable from an entry point in any of the three workspaces.
- Dead at run time: `apps/admin/src/features/modules/ModuleRoutePage.tsx` plus `IMPLEMENTED_PATHS` and `placeholderRoutes` in `App.tsx`.
- Admin exports never referenced: `useUnsavedChangesWarning` and `FormSection` (`components/shared/FormFields.tsx`), `formatDate` and `formatDateTime` (`lib/formatters.ts`), `DialogTrigger`, `DialogClose`, `DropdownMenuGroup`, `DropdownMenuSub`, `SelectGroup`, `SheetTrigger`, `SheetClose`.
- `useConfirmDeleteState` option `method` is declared but never read (`useCrudHelpers.ts`), which causes CL-15. `postMutate` has no caller.
- Mobile, never referenced outside tests: `truncateText`, `PlaceholderModuleMetadata`, `AuthSessionMetadata`, `MAIN_TABS`, `setAccessTokenProvider`, `isProtectedRouteSegment`, `essQueryKeys.hrProfile`, `essQueryKeys.leaveTransactions`, `essService.getLeaveBalanceTransactions`, `essService.getDmsDocumentDetail`, `essService.getMyHrProfile` (the auth service copy is used).
- Shared: 20 exported types with no reference, for example `RequestRestoreInput`, `CustomerReportType`, `FinanceApprovalDecision`. Ten `*.schema.ts` files are pure re-exports used only by `index.ts`.
- Dependencies: no runtime dependency in admin, shared or api is unused. In mobile, `expo-font`, `expo-linking`, `expo-system-ui`, `react-native-gesture-handler`, `react-native-reanimated`, `react-native-screens`, `react-native-svg`, `react-native-web`, `react-native-worklets` and `react-dom` are never imported by app code, but they are typically peers of expo-router, the icon package and Expo web. Do not remove them without a build.
- Duplicated helpers: `getInitials` (mobile `index.tsx:43`, `profile.tsx:55`); status label formatter five times (`inventory-helpers.ts:54`, `purchase-helpers.ts:53`, `CrmBadges.tsx:80`, `TaskBadges.tsx:8`, `lib/formatters.ts:45`); file-size formatter four times (`DmsDashboardPage.tsx:25`, `DmsDocumentDetailModal.tsx:47`, `DocumentLibraryPage.tsx:58`, `ExportHistoryPage.tsx:14`); signed media upload written separately in admin (`cloudinary-upload.ts`) and mobile (`ess.service.ts`).
