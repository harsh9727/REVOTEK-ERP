# Revotek Elevators ERP — HR Security Architecture & Threat Mitigations

Last updated: 2026-11-29  
Scope: Employee Data Protection, IDOR Prevention, Approval Integrity, Confidential Media & Payroll Hardening

---

## 1. Access Scope & IDOR Prevention (`apps/api/src/modules/hr/hr.scope.ts`)

Every HR read/write endpoint resolves `HrAccessScope` from the authenticated user's session:
- **Full HR Admins** (`super_admin`, `admin`, `hr_manager`, `hr_executive`, or `employees.create`/`update`/`delete`, `hr.settings.update`, `employee_documents.verify`): company-wide visibility across employees, onboarding, documents, attendance, leaves, training, and exits.
- **Department / Reporting Managers** (`department_manager`, `sales_manager`, `service_manager`, `store_manager`, or employees listed as `reportingManagerId` / `departments.headEmployeeId`): scoped strictly to themselves + direct reports + departments they head (`getScopedEmployeeIds`).
- **Standard Employees / Field Technicians**: scoped strictly to their own employee record (`ownEmployeeId`). Requests for another employee's ID (e.g. `/hr/employees/:id/profile`, `/hr/documents/:id/download-url`, `/attendance/leave-requests`, `/hr/exits`) trigger `ForbiddenError` (`403`).

---

## 2. Anti-Self-Approval Controls (`assertNotSelfApproval`)

To eliminate privilege abuse by managers or HR staff reviewing their own requests:
- **Leave Approvals** (`POST /attendance/leave-requests/:id/review`)
- **Attendance Corrections** (`POST /attendance/correction-requests/:id/review`)
- **Shift Change Approvals** (`POST /attendance/shift-change-requests/:id/review`)
- **Employee Document Verification** (`PATCH /hr/documents/:id`)
- **Exit Approval / Completion** (`PATCH /hr/exits/:id`)

In all cases, the backend compares `auth.user.id` against the target employee's `users.id` and rejects self-approval with `403 Forbidden`.

---

## 3. Sensitive PII Masking (`hr.scope.ts`)

Unprivileged roles never receive unmasked government IDs or banking credentials:
- `maskDocumentNumber`: reveals only the last 4 characters (e.g. `******234F`) unless `canViewSensitiveIdentity` is true.
- `maskBankAccount`: reveals only the last 4 digits (`***********5678`) unless `canViewMaskedSalaryBank` holds.
- `maskStatutoryId` (UAN / ESIC): masked to last 4 digits (`********0700`) for unauthorized callers.
- Audit log entries (`audit_logs`) store masked values for sensitive document numbers and omit raw secret payloads.

---

## 4. Document & Media Security (`apps/api/src/modules/media/media.service.ts`)

- **Extension & MIME Allowlist**: Executable and script extensions (`.exe`, `.bat`, `.cmd`, `.sh`, `.ps1`, `.msi`, `.dll`, `.vbs`, `.js`, `.php`, `.py`, `.html`, `.svg`, `.jar`, `.com`, `.scr`) are explicitly blocked even when MIME headers are spoofed.
- **Confidential Storage Mode**: `employee_document`, `candidate_resume`, `training_certificate`, and `leave_supporting_doc` categories force `deliveryType = 'authenticated'` in Cloudinary.
- **Short-Lived Signed Downloads**: Files are retrieved via `GET /api/v1/hr/documents/:id/download-url` or `GET /api/v1/media/:mediaId/signed-url`, which re-checks employee scope/ownership, logs `media.signed_url_issue` to `audit_logs`, and issues time-limited signed URLs.

---

## 5. Payroll & Offboarding Integrity Controls

- **Draft Payslip Isolation**: Employees with `payslips.read` cannot list or download PDF payslips belonging to `draft` payroll runs (`403 Forbidden`), preventing premature exposure before Finance/CEO approval.
- **Run State Machine & Concurrency Locking**: `payroll_runs` uses `FOR UPDATE` row locking inside PostgreSQL transactions, blocks `draft -> paid` skips (`409 Conflict`), enforces month uniqueness, and atomically updates advance/loan settled balances plus Finance `expenses` entries when marked `paid`.
- **Offboarding Clearance & Account Revocation**: Completing an employee exit checks pending company assets, active advances/loans, and incomplete exit tasks (`409 Conflict` on outstanding items), deactivates the linked `users` login account (`status = 'inactive'`), revokes active `user_sessions`, and updates employee status cleanly without destructive deletion.
- **Report Export RBAC & Notification Category Isolation**: `/reports/hr` requires `employees.read`, `/reports/attendance` requires `attendance.read` or `leave.read`, `/notifications` filters out `hr`/`finance`/`amc`/`inventory` categories unless the user holds corresponding module permissions.
