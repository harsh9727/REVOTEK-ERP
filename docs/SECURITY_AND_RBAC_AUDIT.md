# Security and RBAC Audit

Audit date: 2026-12-12. Code audited: commit `015d58a`. Tests ran only against a scratch copy.

## 1. Result

Sign-in and session design is strong. The weakness is authorisation inside the modules: several endpoints check that a user may open the module, but not whether this record or this action is theirs. An ordinary `employee` login can read salary settlements and list confidential files, and a `technician` can create stock.

| Area | Assessment |
|---|---|
| Passwords, tokens, sessions | Good |
| CSRF, CORS, headers, input validation | Good |
| SQL injection | None found |
| Route permission guards | Present on almost every route |
| Record-level scope | Uneven: good in HR, weak in reports, media, CRM writes and AMC finance |
| Separation of duties | Weak in payroll, stock, tasks, DMS and purchase levels |
| Secrets | Not in git. Kept in git-ignored `.env` files |
| Backups | None made by the application |

## 2. Authentication

| Control | How it works | Evidence |
|---|---|---|
| Password storage | scrypt with random salt, constant-time compare | `apps/api/src/modules/auth/password.ts` |
| Tokens | Random opaque tokens; only SHA-256 hashes stored. No JWT | `apps/api/src/modules/auth/auth.service.ts` |
| Admin web | HttpOnly cookie plus `x-csrf-token` header on every write | `apps/api/src/middleware/auth.ts:65-70` |
| Mobile | Bearer access token 120 minutes; refresh token 30 days, rotated on each use | `apps/api/src/modules/auth/auth.service.ts:326-400` |
| Stolen refresh token | Reuse revokes that session family (verified on a real database) | `apps/api/src/__tests__/phase2b1-live-db.integration.test.ts` test 4 |
| Idle timeout | From the security policy | `apps/api/src/middleware/auth.ts:73-92` |
| Lockout and limits | Account lockout; login limits by IP and account; OTP limits | `apps/api/src/modules/auth/auth.routes.ts:60-130` |
| Password reset | OTP by e-mail, then a short-lived reset token | `apps/api/src/modules/auth/auth.service.ts:560-620` |
| Mobile storage | SecureStore; reset token kept in memory only | `apps/employee-mobile/src/services/auth/` |

**Weaknesses**

- Login and forgot-password reveal whether an account exists, and attempt counters can be raced (AD-08).
- The admin web cannot complete a forced password change (CL-02, reproduced).
- A lost refresh reply logs a field user out (CL-09).
- Sign-out with an expired mobile token does not end the server session (CL-08).
- The admin data cache is not cleared on logout (CL-06).

## 3. Authorisation model

- A user has one or more roles; each role has permissions such as `tasks.read`. 19 roles and 252 permissions come from `apps/api/src/db/seed/rbac-catalog.ts`.
- Routes use `requirePermission` (one code) or `requireAnyPermission` (any of several).
- `ceo_super_admin` passes every check (`apps/api/src/middleware/auth.ts:117`).
- Record scope (own, team, all) is applied in `*.scope.ts` files.
- The admin web hides routes and menus by the same codes. That is convenience only; the API is the real control.

**Weak patterns**

1. *Guards that accept too many codes.* A fallback such as `reports.read`, `inventory.material.issue` or `attendance.update` opens actions meant for a narrower permission (SF-01, HR-05, CD-20, RN-31).
2. *A lower permission treated as full control.* `tasks.assign` gives full task access (TA-05).
3. *Scope on lists, but not on writes or exports* (CD-04, CD-08, CD-09, TA-36).
4. *Scope that opens when a user has no linked employee* (CD-37, SF-47).

## 4. Role and permission matrix

Taken from the permissions seeded into the scratch database. **R** = read, view or export only. **W** = can create or change something. **A** = also approves, decides, verifies or rejects. Blank = none. A cell shows the widest right in that area, not every action. `ceo_super_admin` has full rights everywhere.

| Area | system admin | hr manager | hr executive | department manager | finance manager | accountant | sales manager | sales executive | customer care |
|---|---|---|---|---|---|---|---|---|---|
| Dashboard | R | R | R | R | R | R | R |  |  |
| HR records | R | WA | WA | W |  |  | R |  |  |
| Attendance, shifts, holidays |  | W | W | W |  |  |  |  |  |
| Leave |  | WA | W | WA |  |  |  |  |  |
| Payroll and payslips |  | R |  | R | RA | WA |  |  |  |
| Tasks |  | WA | W | WA |  | W | WA | W | W |
| Complaints |  |  |  |  |  |  |  |  | W |
| AMC |  |  |  |  | W | W | W | R | R |
| CRM and leads |  |  |  |  |  |  | W | W | W |
| Customers, sites, lifts | W |  |  |  | R | R | W | W | W |
| Commercial documents | W | R | R | R | WA | RA | WA | W | R |
| DMS | WA | WA | W | WA | WA | WA | WA | W | W |
| Media | W | W | W | W | W | W | W | W | W |
| Inventory |  |  |  |  | R | R |  |  |  |
| Purchases |  | W |  | WA | R | R |  |  |  |
| Finance |  |  |  |  | WA | WA |  |  |  |
| Reports | W | W | R | R | W | R | W |  |  |
| Notifications | W | W | R | R | W | R | R | R | R |
| Users, roles, sessions | W |  |  |  |  |  |  |  |  |
| Settings, security, audit, backup | WA |  |  |  |  |  |  |  |  |

| Area | service manager | service coordinator | technician | employee | inventory manager | store manager | purchase manager | purchase executive | readonly user |
|---|---|---|---|---|---|---|---|---|---|
| Dashboard | R |  |  |  | R | R | R | R | R |
| HR records | R | R | W | W |  | R | R | R | R |
| Attendance, shifts, holidays | R |  | W | W |  |  |  |  | R |
| Leave |  |  | W | W |  |  |  |  | R |
| Payroll and payslips |  |  | R | R |  |  |  |  |  |
| Tasks | WA | W | W | W | RA | RA | R |  | R |
| Complaints | W | W | R |  |  |  |  |  | R |
| AMC | WA | W | R |  |  |  | R |  | R |
| CRM and leads |  |  |  |  |  |  |  |  | R |
| Customers, sites, lifts | W | R | W |  |  |  | R |  | R |
| Commercial documents | R | R | R |  | R |  | R | R | R |
| DMS | WA | W | W | W | W |  | W | W | R |
| Media | W | W | W | W | W | W | W | W |  |
| Inventory | W | R | W |  | WA | W | R | R | R |
| Purchases | W |  | W |  | WA | R | WA | W | R |
| Finance |  |  |  |  |  |  |  |  | R |
| Reports | W |  |  |  | W |  | W |  | R |
| Notifications | W | R | R | R | R | R | R | R | R |
| Users, roles, sessions |  |  |  |  |  |  |  |  | R |
| Settings, security, audit, backup |  |  |  |  |  |  |  |  | R |

Full lists are in section 8. Roles edited in your own database can differ.

**Points to decide**

- `technician` holds `inventory.material.issue`, which is what makes SF-01 and SF-04 possible. It also holds `elevators.create`.
- `accountant` can create, approve and pay payroll alone (HR-25). Neither `hr_manager` nor `finance_manager` can create a payroll run.
- DMS approval also depends on role names in code, so `finance_manager` holds `dms.approve` but cannot use it (CD-33).
- `readonly_user` reads finance, users, sessions and login events (AD-14).
- `system_admin` has no payroll permission but can obtain it (AD-05, reproduced).

## 5. Vulnerabilities

### 5.1 Reproduced on the scratch system

| ID | Severity | Who | What was shown |
|---|---|---|---|
| CD-01 | Critical | Any `employee` | Listed a confidential file registered as `dms_upload` and received a signed link. Opening the file was not tested, because Cloudinary keys were dummies |
| SF-01 | Critical | `technician` | Posted a stock-in of 500; balance went from 10 to 510 |
| CD-02 | Critical | `accountant` | Marked a 590,000 invoice as paid with no payment recorded |
| RN-01 | High | `employee` | Read an exit settlement (185,000), the company employee list and attendance from `/reports/hr` and `/reports/attendance`. Payroll and finance reports correctly returned 403 |
| RN-02 | High | `system_admin` | `/payroll/runs` returned 403, yet a payroll export made by another user downloaded with net pay figures |
| AD-05 | High | `system_admin` | Reset the accountant's password, signed in as that user and opened payroll. Also gave an employee the finance_manager role |
| SF-04 | High | `technician` | Requested, approved and issued stock to themself (10 to 2) |
| HR-04 | High | `employee` | Checked in for a past and a future date |
| AD-06 | Medium | No login | 130 requests with changing fake tokens, none limited |

### 5.2 Traced in code, not run

| ID | Severity | Summary |
|---|---|---|
| HR-05 | High | `attendance.update` can approve payroll attendance, including one's own |
| RN-03 | High | CEO reports open with `dashboard.read` plus a report permission |
| TA-03 | High | AMC approval can be skipped |
| TA-05 | High | Department, HR and sales managers act on every task |
| TA-18 | High | AMC billing and margins visible to any `amc.read` user |
| CD-03 | High | An uploader can destroy a file that is in use or under legal hold |
| CD-04, CD-08, CD-09 | High | Exports, CRM writes and customer writes without record scope |
| CD-05 | High | Invoice approval can be skipped in Documents (Finance has a similar gap, SF-29, medium) |
| CD-10, CD-11, CD-12 | High | DMS approval survives a new version; self-approval; linking another person's file |
| SF-11, SF-12 | High | Purchase approval levels not enforced; the approval queue skips checks |
| HR-11, HR-12, HR-13, HR-23 | Medium | HR record scope, self-rating, salary visibility, linking another user |
| CL-24 | Low | Office preview sends the signed link to Microsoft |

Each is described in full in [BUGS_ISSUES_AND_TECHNICAL_DEBT.md](BUGS_ISSUES_AND_TECHNICAL_DEBT.md).

### 5.3 Looked for and not found

- SQL injection.
- Public share links that skip permissions.
- Secrets committed to git.
- Role editing that grants a permission the editor lacks.
- A missing check on access-request approval stages.
- A normal employee opening another employee's payslip.

## 6. API security

| Control | State |
|---|---|
| Input validation | Shared Zod schemas on the routes read |
| Security headers | helmet defaults |
| CORS | One configured origin, with credentials |
| Rate limit | 100 requests per 15 minutes per session by default. **Too low for normal work** (CL-23, reproduced) and **avoidable without login** (AD-06, reproduced) |
| Idempotency | Keys on mobile punches and field actions, stored in `mobile_idempotency_keys` |
| Error responses | Generic message and request ID in the errors seen during probes |
| File uploads | Signed direct upload to Cloudinary. Size and type are trusted from the client; no virus scan (CD-14) |
| Audit | Wide coverage; best effort (AD-09) |
| API docs | Public unless `NODE_ENV=production` (AD-15) |

## 7. Recommended fixes, in order

1. **Reports (RN-01, RN-02, RN-03).** Require the report's own permission on the old `/reports/:domain` routes and on export download.
2. **Media (CD-01, CD-12, CD-03).** Let the DMS record decide access to a `dms_upload` file; check access before linking; block deletion of files in use.
3. **Stock (SF-01, SF-04).** Limit manual movements to `inventory.write`; require a different person for approval. Remove `inventory.material.issue` from `technician` if it is not needed.
4. **Invoices (CD-02, CD-05).** Remove "Mark Paid"; allow `paid` only from a payment; gate `sent` like `issued`.
5. **Attendance and payroll (HR-04, HR-05, HR-25).** Use server time for self punches; require payroll permission for payroll attendance; add a second person.
6. **Administration (AD-05, AD-04, AD-01).** Limit role assignment and resets, fix expiry, stop claiming backups.
7. **Scope on writes and exports (CD-04, CD-08, CD-09, TA-05, TA-18).** Reuse the existing scope helpers.
8. **Rate limits (CL-23, AD-06).** Raise the signed-in limit; add an IP limit ahead of it.

None of this needs a new authorisation system. The helpers and permission codes already exist.

## 8. Full permission list by role

**ceo_super_admin** (252): every permission, and the guard also passes this role without a check.

**system_admin** (90): `access_requests.approve`, `admin.backup.manage`, `admin.health.view`, `admin.import_export.view`, `admin.read`, `audit_logs.read`, `customer_contacts.manage`, `customer_contacts.read`, `customer_documents.manage`, `customer_documents.read`, `customer_finance.read`, `customers.bulk`, `customers.create`, `customers.delete`, `customers.export`, `customers.read`, `customers.restore`, `customers.settings.manage`, `customers.update`, `dashboard.read`, `departments.read`, `designations.read`, `dms.approve`, `dms.archive`, `dms.categories.manage`, `dms.create`, `dms.delete`, `dms.export`, `dms.folders.manage`, `dms.read`, `dms.retention.manage`, `dms.settings.manage`, `dms.share`, `dms.update`, `documents.create`, `documents.export`, `documents.read`, `documents.update`, `elevators.create`, `elevators.delete`, `elevators.read`, `elevators.update`, `employees.read`, `login_events.read`, `media.delete`, `media.upload`, `notifications.manage`, `notifications.read`, `notifications.reports.view`, `notifications.rules.manage`, `notifications.send`, `notifications.settings.manage`, `notifications.sync`, `notifications.templates.manage`, `notifications.view_all`, `reports.custom.archive`, `reports.custom.create`, `reports.custom.edit`, `reports.dashboard.view`, `reports.detail.view`, `reports.export.csv`, `reports.export.excel`, `reports.export.pdf`, `reports.history.view`, `reports.list.view`, `reports.module.view`, `reports.read`, `reports.schedule.manage`, `reports.settings.manage`, `reports.share`, `roles.create`, `roles.delete`, `roles.read`, `roles.update`, `security.manage`, `sessions.read`, `sessions.revoke`, `settings.read`, `settings.update`, `sites.create`, `sites.delete`, `sites.read`, `sites.update`, `users.create`, `users.delete`, `users.export`, `users.read`, `users.update`, `workflows.read`, `workflows.update`

**hr_manager** (92): `attendance.create`, `attendance.read`, `attendance.update`, `dashboard.read`, `departments.create`, `departments.delete`, `departments.read`, `departments.update`, `designations.create`, `designations.delete`, `designations.read`, `designations.update`, `dms.approve`, `dms.archive`, `dms.create`, `dms.export`, `dms.folders.manage`, `dms.read`, `dms.share`, `dms.update`, `documents.read`, `employee_documents.create`, `employee_documents.read`, `employee_documents.update`, `employee_documents.verify`, `employees.create`, `employees.delete`, `employees.export`, `employees.read`, `employees.update`, `exit.approve`, `exit.create`, `exit.read`, `exit.update`, `holidays.create`, `holidays.read`, `hr.read`, `hr.settings.read`, `hr.settings.update`, `hr_assets.allocate`, `hr_assets.read`, `leave.approve`, `leave.create`, `leave.read`, `leave.types.manage`, `media.upload`, `notifications.read`, `notifications.reports.view`, `notifications.sync`, `notifications.view_all`, `onboarding.read`, `onboarding.update`, `payroll.read`, `payslips.read`, `performance.create`, `performance.read`, `performance.update`, `purchase.request.create`, `purchase.request.submit`, `purchase.request.update`, `purchase.view`, `purchases.read`, `recruitment.create`, `recruitment.read`, `recruitment.update`, `reports.custom.archive`, `reports.custom.create`, `reports.custom.edit`, `reports.dashboard.view`, `reports.detail.view`, `reports.export.csv`, `reports.export.excel`, `reports.export.pdf`, `reports.history.view`, `reports.list.view`, `reports.module.view`, `reports.read`, `reports.schedule.manage`, `reports.share`, `shifts.create`, `shifts.read`, `shifts.update`, `tasks.approve`, `tasks.assign`, `tasks.create`, `tasks.export`, `tasks.field_execute`, `tasks.read`, `tasks.update`, `training.create`, `training.read`, `training.update`

**hr_executive** (54): `attendance.create`, `attendance.read`, `attendance.update`, `dashboard.read`, `departments.read`, `designations.read`, `dms.create`, `dms.read`, `dms.share`, `dms.update`, `documents.read`, `employee_documents.create`, `employee_documents.read`, `employee_documents.update`, `employee_documents.verify`, `employees.create`, `employees.read`, `employees.update`, `exit.create`, `exit.read`, `exit.update`, `holidays.read`, `hr.read`, `hr.settings.read`, `hr_assets.allocate`, `hr_assets.read`, `leave.create`, `leave.read`, `media.upload`, `notifications.read`, `onboarding.read`, `onboarding.update`, `performance.create`, `performance.read`, `recruitment.create`, `recruitment.read`, `recruitment.update`, `reports.dashboard.view`, `reports.detail.view`, `reports.export.csv`, `reports.export.excel`, `reports.export.pdf`, `reports.list.view`, `reports.module.view`, `reports.read`, `shifts.read`, `shifts.update`, `tasks.create`, `tasks.field_execute`, `tasks.read`, `tasks.update`, `training.create`, `training.read`, `training.update`

**department_manager** (53): `attendance.read`, `attendance.update`, `dashboard.read`, `departments.read`, `designations.read`, `dms.approve`, `dms.create`, `dms.read`, `dms.share`, `dms.update`, `documents.read`, `employees.read`, `exit.read`, `holidays.read`, `hr.read`, `hr_assets.read`, `leave.approve`, `leave.create`, `leave.read`, `media.upload`, `notifications.read`, `payslips.read`, `performance.create`, `performance.read`, `performance.update`, `purchase.budget.view`, `purchase.request.approve`, `purchase.request.create`, `purchase.request.reject`, `purchase.request.submit`, `purchase.request.update`, `purchase.view`, `purchases.read`, `recruitment.read`, `recruitment.update`, `reports.dashboard.view`, `reports.detail.view`, `reports.export.csv`, `reports.export.excel`, `reports.export.pdf`, `reports.list.view`, `reports.module.view`, `reports.read`, `shifts.read`, `tasks.approve`, `tasks.assign`, `tasks.create`, `tasks.export`, `tasks.field_execute`, `tasks.materials.request`, `tasks.read`, `tasks.update`, `training.read`

**finance_manager** (80): `amc.billing.manage`, `amc.export`, `amc.read`, `contracts.read`, `customer_contacts.read`, `customer_documents.read`, `customer_finance.read`, `customers.export`, `customers.read`, `dashboard.read`, `dms.approve`, `dms.create`, `dms.export`, `dms.read`, `dms.update`, `documents.create`, `documents.export`, `documents.read`, `documents.update`, `estimates.read`, `expenses.approve`, `expenses.read`, `finance.account.bank_details`, `finance.account.manage`, `finance.account.read`, `finance.approval.decide`, `finance.budget.manage`, `finance.dashboard.view`, `finance.expense.submit`, `finance.export`, `finance.gst.manage`, `finance.income.manage`, `finance.income.read`, `finance.invoice.manage`, `finance.journal.manage`, `finance.ledger.read`, `finance.notes.manage`, `finance.payment.manage`, `finance.read`, `finance.recurring.manage`, `finance.settings.manage`, `inventory.read`, `inventory.reports.export`, `inventory.reports.view`, `inventory.valuation.view`, `invoices.approve`, `invoices.read`, `media.upload`, `notifications.read`, `notifications.reports.view`, `notifications.sync`, `notifications.view_all`, `payments.read`, `payroll.approve`, `payroll.export`, `payroll.read`, `payslips.read`, `purchase.budget.view`, `purchase.dashboard.view`, `purchase.receipt.view`, `purchase.reports.export`, `purchase.reports.view`, `purchase.view`, `purchases.read`, `receipts.read`, `reports.custom.archive`, `reports.custom.create`, `reports.custom.edit`, `reports.dashboard.view`, `reports.detail.view`, `reports.export.csv`, `reports.export.excel`, `reports.export.pdf`, `reports.history.view`, `reports.list.view`, `reports.module.view`, `reports.read`, `reports.schedule.manage`, `reports.share`, `suppliers.read`

**accountant** (76): `amc.billing.manage`, `amc.export`, `amc.read`, `contracts.read`, `customer_contacts.read`, `customer_documents.read`, `customer_finance.read`, `customers.export`, `customers.read`, `dashboard.read`, `dms.approve`, `dms.create`, `dms.export`, `dms.read`, `dms.update`, `documents.export`, `documents.read`, `estimates.read`, `expenses.approve`, `expenses.read`, `finance.account.bank_details`, `finance.account.manage`, `finance.account.read`, `finance.approval.decide`, `finance.budget.manage`, `finance.dashboard.view`, `finance.expense.submit`, `finance.export`, `finance.gst.manage`, `finance.income.manage`, `finance.income.read`, `finance.invoice.manage`, `finance.journal.manage`, `finance.ledger.read`, `finance.notes.manage`, `finance.payment.manage`, `finance.read`, `finance.recurring.manage`, `finance.settings.manage`, `inventory.read`, `inventory.reports.export`, `inventory.reports.view`, `inventory.valuation.view`, `invoices.approve`, `invoices.read`, `media.upload`, `notifications.read`, `notifications.view_all`, `payments.read`, `payroll.approve`, `payroll.create`, `payroll.export`, `payroll.read`, `payslips.read`, `purchase.budget.view`, `purchase.dashboard.view`, `purchase.receipt.view`, `purchase.reports.export`, `purchase.reports.view`, `purchase.view`, `purchases.read`, `receipts.read`, `reports.dashboard.view`, `reports.detail.view`, `reports.export.csv`, `reports.export.excel`, `reports.export.pdf`, `reports.history.view`, `reports.list.view`, `reports.module.view`, `reports.read`, `suppliers.read`, `tasks.create`, `tasks.field_execute`, `tasks.read`, `tasks.update`

**sales_manager** (73): `amc.create`, `amc.export`, `amc.read`, `amc.update`, `contracts.read`, `crm.export`, `crm.read`, `crm.settings.manage`, `customer_contacts.manage`, `customer_contacts.read`, `customer_documents.manage`, `customer_documents.read`, `customer_finance.read`, `customers.bulk`, `customers.create`, `customers.delete`, `customers.export`, `customers.read`, `customers.restore`, `customers.settings.manage`, `customers.update`, `dashboard.read`, `departments.read`, `dms.approve`, `dms.create`, `dms.export`, `dms.folders.manage`, `dms.read`, `dms.share`, `dms.update`, `documents.create`, `documents.export`, `documents.read`, `documents.update`, `elevators.create`, `elevators.read`, `elevators.update`, `employees.read`, `estimates.approve`, `estimates.read`, `leads.assign`, `leads.create`, `leads.delete`, `leads.read`, `leads.update`, `media.upload`, `notifications.read`, `notifications.view_all`, `reports.custom.archive`, `reports.custom.create`, `reports.custom.edit`, `reports.dashboard.view`, `reports.detail.view`, `reports.export.csv`, `reports.export.excel`, `reports.export.pdf`, `reports.history.view`, `reports.list.view`, `reports.module.view`, `reports.read`, `reports.schedule.manage`, `reports.share`, `sites.create`, `sites.delete`, `sites.read`, `sites.update`, `tasks.approve`, `tasks.assign`, `tasks.create`, `tasks.export`, `tasks.field_execute`, `tasks.read`, `tasks.update`

**sales_executive** (30): `amc.read`, `contracts.read`, `crm.read`, `customer_contacts.manage`, `customer_contacts.read`, `customer_documents.manage`, `customer_documents.read`, `customers.create`, `customers.read`, `customers.update`, `dms.create`, `dms.read`, `dms.share`, `dms.update`, `documents.create`, `documents.read`, `documents.update`, `elevators.read`, `estimates.read`, `leads.create`, `leads.read`, `leads.update`, `media.upload`, `notifications.read`, `sites.create`, `sites.read`, `tasks.create`, `tasks.field_execute`, `tasks.read`, `tasks.update`

**customer_care** (26): `amc.read`, `complaints.create`, `complaints.read`, `complaints.update`, `crm.read`, `customer_contacts.manage`, `customer_contacts.read`, `customer_documents.read`, `customers.create`, `customers.read`, `customers.update`, `dms.create`, `dms.read`, `documents.read`, `elevators.read`, `estimates.read`, `leads.create`, `leads.read`, `leads.update`, `media.upload`, `notifications.read`, `service_reports.read`, `sites.read`, `tasks.create`, `tasks.read`, `tasks.update`

**service_manager** (74): `amc.approve`, `amc.billing.manage`, `amc.create`, `amc.delete`, `amc.export`, `amc.read`, `amc.settings.manage`, `amc.update`, `amc.visits.assign`, `attendance.read`, `complaints.create`, `complaints.read`, `complaints.update`, `customer_contacts.read`, `customer_documents.read`, `customers.read`, `dashboard.read`, `departments.read`, `dms.approve`, `dms.create`, `dms.export`, `dms.read`, `dms.share`, `dms.update`, `documents.read`, `elevators.create`, `elevators.read`, `elevators.update`, `employees.read`, `inventory.material.issue`, `inventory.material.return`, `inventory.read`, `inventory.reservation.manage`, `inventory.tools.manage`, `media.upload`, `notifications.read`, `notifications.reports.view`, `notifications.sync`, `notifications.view_all`, `purchase.request.create`, `purchase.request.submit`, `purchase.view`, `purchases.read`, `reports.custom.archive`, `reports.custom.create`, `reports.custom.edit`, `reports.dashboard.view`, `reports.detail.view`, `reports.export.csv`, `reports.export.excel`, `reports.export.pdf`, `reports.history.view`, `reports.list.view`, `reports.module.view`, `reports.read`, `reports.schedule.manage`, `reports.share`, `service_reports.read`, `sites.read`, `sites.update`, `tasks.approve`, `tasks.assign`, `tasks.checklists.manage`, `tasks.create`, `tasks.delete`, `tasks.dispatch`, `tasks.export`, `tasks.field_execute`, `tasks.materials.approve`, `tasks.materials.request`, `tasks.read`, `tasks.recurring.manage`, `tasks.update`, `work_orders.read`

**service_coordinator** (27): `amc.read`, `amc.update`, `amc.visits.assign`, `complaints.create`, `complaints.read`, `complaints.update`, `customers.read`, `departments.read`, `dms.create`, `dms.read`, `documents.read`, `elevators.read`, `employees.read`, `inventory.read`, `media.upload`, `notifications.read`, `service_reports.read`, `sites.read`, `tasks.assign`, `tasks.create`, `tasks.dispatch`, `tasks.export`, `tasks.materials.request`, `tasks.read`, `tasks.recurring.manage`, `tasks.update`, `work_orders.read`

**technician** (40): `amc.read`, `attendance.create`, `attendance.read`, `complaints.read`, `customers.read`, `dms.create`, `dms.read`, `documents.read`, `elevators.create`, `elevators.read`, `employee_documents.create`, `employee_documents.read`, `employees.read`, `exit.create`, `exit.read`, `holidays.read`, `hr.read`, `hr_assets.read`, `inventory.material.issue`, `inventory.material.return`, `inventory.read`, `leave.create`, `leave.read`, `media.upload`, `notifications.read`, `payslips.read`, `performance.read`, `purchase.request.create`, `purchase.request.submit`, `purchase.view`, `purchases.read`, `service_reports.read`, `shifts.read`, `sites.read`, `tasks.field_execute`, `tasks.materials.request`, `tasks.read`, `tasks.update`, `training.read`, `work_orders.read`

**employee** (23): `attendance.create`, `attendance.read`, `dms.create`, `dms.read`, `employee_documents.create`, `employee_documents.read`, `employees.read`, `exit.create`, `exit.read`, `holidays.read`, `hr.read`, `hr_assets.read`, `leave.create`, `leave.read`, `media.upload`, `notifications.read`, `payslips.read`, `performance.read`, `shifts.read`, `tasks.field_execute`, `tasks.read`, `tasks.update`, `training.read`

**inventory_manager** (55): `dashboard.read`, `dms.create`, `dms.read`, `dms.update`, `documents.read`, `inventory.adjustment.manage`, `inventory.approve`, `inventory.archive`, `inventory.categories.manage`, `inventory.create`, `inventory.grn.manage`, `inventory.items.manage`, `inventory.material.issue`, `inventory.material.return`, `inventory.read`, `inventory.reports.export`, `inventory.reports.view`, `inventory.reservation.manage`, `inventory.settings.manage`, `inventory.stock.inward`, `inventory.stock.view`, `inventory.tools.manage`, `inventory.transfer.manage`, `inventory.update`, `inventory.valuation.view`, `inventory.view`, `inventory.warehouses.manage`, `inventory.write`, `media.upload`, `notifications.read`, `notifications.view_all`, `purchase.receipt.view`, `purchase.request.create`, `purchase.request.submit`, `purchase.return.manage`, `purchase.view`, `purchases.approve`, `purchases.read`, `reports.custom.archive`, `reports.custom.create`, `reports.custom.edit`, `reports.dashboard.view`, `reports.detail.view`, `reports.export.csv`, `reports.export.excel`, `reports.export.pdf`, `reports.history.view`, `reports.list.view`, `reports.module.view`, `reports.read`, `reports.schedule.manage`, `reports.share`, `suppliers.read`, `tasks.materials.approve`, `tasks.read`

**store_manager** (20): `dashboard.read`, `employees.read`, `inventory.grn.manage`, `inventory.material.issue`, `inventory.material.return`, `inventory.read`, `inventory.reports.view`, `inventory.reservation.manage`, `inventory.stock.inward`, `inventory.stock.view`, `inventory.tools.manage`, `inventory.transfer.manage`, `inventory.view`, `inventory.write`, `media.upload`, `notifications.read`, `purchases.read`, `suppliers.read`, `tasks.materials.approve`, `tasks.read`

**purchase_manager** (55): `amc.read`, `customers.read`, `dashboard.read`, `departments.read`, `dms.create`, `dms.read`, `dms.update`, `documents.read`, `elevators.read`, `inventory.read`, `inventory.stock.view`, `media.upload`, `notifications.read`, `notifications.view_all`, `purchase.budget.manage`, `purchase.budget.view`, `purchase.dashboard.view`, `purchase.order.approve`, `purchase.order.cancel`, `purchase.order.create`, `purchase.order.update`, `purchase.quotation.compare`, `purchase.quotation.manage`, `purchase.receipt.view`, `purchase.reports.export`, `purchase.reports.view`, `purchase.request.approve`, `purchase.request.create`, `purchase.request.reject`, `purchase.request.submit`, `purchase.request.update`, `purchase.return.manage`, `purchase.rfq.manage`, `purchase.settings.manage`, `purchase.supplier.select`, `purchase.view`, `purchases.approve`, `purchases.read`, `reports.custom.archive`, `reports.custom.create`, `reports.custom.edit`, `reports.dashboard.view`, `reports.detail.view`, `reports.export.csv`, `reports.export.excel`, `reports.export.pdf`, `reports.history.view`, `reports.list.view`, `reports.module.view`, `reports.read`, `reports.schedule.manage`, `reports.share`, `sites.read`, `suppliers.read`, `tasks.read`

**purchase_executive** (24): `dashboard.read`, `departments.read`, `dms.create`, `dms.read`, `documents.read`, `inventory.read`, `media.upload`, `notifications.read`, `purchase.budget.view`, `purchase.dashboard.view`, `purchase.order.create`, `purchase.order.update`, `purchase.quotation.compare`, `purchase.quotation.manage`, `purchase.receipt.view`, `purchase.reports.view`, `purchase.request.create`, `purchase.request.submit`, `purchase.request.update`, `purchase.return.manage`, `purchase.rfq.manage`, `purchase.view`, `purchases.read`, `suppliers.read`

**readonly_user** (70): `admin.health.view`, `admin.import_export.view`, `admin.read`, `amc.read`, `attendance.read`, `complaints.read`, `contracts.read`, `crm.read`, `customer_contacts.read`, `customer_documents.read`, `customer_finance.read`, `customers.read`, `dashboard.read`, `departments.read`, `designations.read`, `dms.read`, `documents.read`, `elevators.read`, `employees.read`, `estimates.read`, `exit.read`, `expenses.read`, `finance.account.read`, `finance.dashboard.view`, `finance.income.read`, `finance.ledger.read`, `finance.read`, `holidays.read`, `hr.read`, `hr.settings.read`, `hr_assets.read`, `inventory.read`, `inventory.reports.view`, `inventory.stock.view`, `inventory.valuation.view`, `inventory.view`, `invoices.read`, `leads.read`, `leave.read`, `login_events.read`, `notifications.read`, `onboarding.read`, `payments.read`, `performance.read`, `purchase.budget.view`, `purchase.dashboard.view`, `purchase.quotation.compare`, `purchase.receipt.view`, `purchase.reports.view`, `purchase.view`, `purchases.read`, `receipts.read`, `recruitment.read`, `reports.dashboard.view`, `reports.detail.view`, `reports.list.view`, `reports.module.view`, `reports.read`, `roles.read`, `service_reports.read`, `sessions.read`, `settings.read`, `shifts.read`, `sites.read`, `suppliers.read`, `tasks.read`, `training.read`, `users.read`, `work_orders.read`, `workflows.read`
