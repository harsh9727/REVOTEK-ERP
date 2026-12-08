# RBAC Mobile Permission Matrix — Revotek Employee App

**Audit Scope:** HR employee master linkage, department/reporting manager hierarchy, record-level scope guards, and role-wise mobile permission matrix.  
**Verification Basis:** `apps/api/src/db/seed/rbac-catalog.ts`, `apps/api/src/middleware/auth.ts`, `apps/api/src/modules/hr/hr.scope.ts`, `tasks.scope.ts`, `amc.scope.ts`, `customers.scope.ts`, `dms.scope.ts`, `finance.scope.ts`, `payroll.service.ts`, and live PostgreSQL `roles` & `permissions` (`19` active roles, `257` permissions verified in `revotek_erp`).

---

## 1. Verified Role Codes in Repository & PostgreSQL (`rbac-catalog.ts` & `roles` table)

All `19` seeded role codes (`roles.code`):
`ceo_super_admin`, `system_admin`, `hr_manager`, `hr_executive`, `department_manager`, `finance_manager`, `accountant`, `service_manager`, `service_coordinator`, `sales_manager`, `sales_executive`, `inventory_manager`, `purchase_manager`, `purchase_executive`, `store_manager`, `customer_care`, `technician`, `employee`, `readonly_user`.

*(Note: Role codes like `super_admin`, `admin`, and `accounts_manager` do **not** exist in the RBAC catalog or database, though `hr.scope.ts:7-8` and `payroll.service.ts:26-27` mistakenly reference those legacy strings.)*

---

## 2. Employee-User Linkage, Hierarchy & Record-Level Authorization

| Dimension | Actual Implementation | Verified Findings & Gaps |
|---|---|---|
| User <-> Employee Link | `employees.user_id` (`hr.ts:108-110`, unique FK -> `users.id` `set null`); self-lookup via `GET /api/v1/hr/me` | `auth/login` and `auth/me` do **not** return `employeeId`. Archiving/deactivating an employee auto-deactivates `users.status` and revokes `user_sessions` (`hr.repository.ts:1112-1128`). |
| Department & Reporting Manager | `departments.head_employee_id`, `employees.department_id`, `employees.reporting_manager_id` (`hr.ts:125`, no DB FK) | `findUserEmployeeScope(userId)` (`hr.scope.ts:32-67`) collects `managedDepartmentIds` and `teamEmployeeIds` (`reportingManagerId === own.id OR departmentId IN managedDepartmentIds`). **Bug:** misses `isNull(employees.deletedAt)` on `own` lookup (`L35`). |
| HR / Attendance / Leave Scope | `hr.scope.ts:7-172` | `isFullHrAdmin` / `isPayrollAdmin` unrestricted; managers see self + team (`getScopedEmployeeIds`); employees see self only (`ownEmployeeId`). **Gap:** `correctAttendance`, `reviewCorrectionRequest`, `reviewLeaveRequest` only check `assertNotSelfApproval`, missing `assertReadableEmployee` team boundary check for non-HR managers. |
| Task Scope | `tasks.scope.ts:42-134` | `isFullTaskAdmin` (roles or `tasks.assign`/`dispatch`/`delete`) or `tasks.materials.approve` unrestricted; `isDepartmentManager` sees managed dept/team; `technician`/`employee` see `createdBy` or assigned/led/supervised tasks. **Gaps:** `updateChecklistItem`, `consumeReturnMaterial`, `listSchedules`, `listComplaints` lack scope filtering. |
| AMC Scope | `amc.scope.ts:27-108` | `technician` (`isTechnicianOnly`) restricted to `amcVisits.assignedEmployeeId === own` OR contract `technicianEmployeeId`/`backupTechnicianEmployeeId`. **Mismatch:** `customers.scope.ts:125-152` omits contract-level primary/backup technicians. |
| Payroll / Payslip Scope | `payroll.service.ts:23-34, 206-229` | Non-admins with `payslips.read` are restricted strictly to `employees.userId = auth.user.id` AND `payrollRuns.status != 'draft'`. |
| Expense Scope | `finance.routes.ts`, `finance.scope.ts` | **Critical Gap:** `GET /finance/expenses` requires `expenses.read` and **ignores `resolveFinanceScope`** — granting `expenses.read` exposes all company expenses! |
| Commercial Documents Scope | `documents.routes.ts`, `documents.service.ts` | **Critical Gap:** `employee` and `technician` hold `documents.read` (`rbac-catalog.ts:622,635`), and `GET /documents` + `/pdf` have zero customer/task scoping. |

---

## 3. Role-Wise Mobile Permission Matrix (Using Exact Repository Role & Permission Codes)

Legend: **Full** = Organization/All scope, **Team** = Reporting subordinates / managed department, **Self / Assigned** = Own records or assigned work only, **Read-Only** = View only, **None / Blocked** = Lacks permission (`403`) or missing mobile endpoint.

| Mobile Capability (Target Roles ->) | CEO (`ceo_super_admin`) | System Admin (`system_admin`) | HR (`hr_manager` / `hr_executive`) | Finance (`finance_manager` / `accountant`) | Manager (`department_manager` / `service_manager` / `sales_manager`) | Field Technician (`technician`) | Office Employee (`employee`) |
|---|---|---|---|---|---|---|---|
| **Authentication & Session** (`POST /auth/login`, `/logout`, `/me`) | Full (`*`) | Full | Full | Full | Full | Full | Full |
| **Profile View** (`GET /hr/me`) | Full | Full *(requires linked employee)* | Full | Full | Full | Self | Self |
| **Dashboard Overview** (`GET /dashboard/overview`) | Full | Full (`dashboard.read`, KPIs masked) | HR + partial (`dashboard.read`) | Finance + partial (`dashboard.read`) | Dept-relevant (`dashboard.read`) | **None** (no `dashboard.read`) | **None** (no `dashboard.read`) |
| **Attendance Check-In/Out** (`attendance.read`, `attendance.create`) | Full | **None** (no `attendance.*`) | Full (`hr_manager` / `hr_executive`) | **None** *(Gap: no `attendance.*`)* | `department_manager`: `read/update` (no `create`!); `service_manager`: `read` only; `sales_manager`: **None** | Self (`attendance.read`, `attendance.create`) | Self (`attendance.read`, `attendance.create`) |
| **Attendance & Correction Approvals** (`attendance.update`) | Full | **None** | Full (`hr_manager` / `hr_executive`) | **None** | `department_manager`: Yes *(missing team-scope check!)*; others: **None** | **None** | **None** |
| **Leave Apply & Balance** (`leave.read`, `leave.create`) | Full | **None** | Full | **None** *(Gap)* | `department_manager`: Self+Team; `service_manager`/`sales_manager`: **None** | Self (`leave.read`, `leave.create`) | Self (`leave.read`, `leave.create`) |
| **Leave Approvals** (`leave.approve`) | Full | **None** | `hr_manager`: Full; `hr_executive`: **None** | **None** | `department_manager`: Yes; others: **None** | **None** | **None** |
| **Tasks List & Execution** (`tasks.read`, `tasks.update`, `tasks.field_execute`) | Full | **None** | `hr_manager` / `hr_executive`: Assigned + execute | `accountant`: Assigned + execute; `finance_manager`: **None** | `department_manager`: Team + assign/approve; `service_manager`/`sales_manager`: Full + dispatch/approve | Assigned (`tasks.read`, `tasks.update`, `tasks.field_execute`) | Assigned (`tasks.read`, `tasks.update`, `tasks.field_execute`) |
| **Task Material Requests** (`tasks.materials.request` / `approve`) | Full | **None** | **None** | **None** | `department_manager`: Request; `service_manager`: Request + Approve | Request (`tasks.materials.request`) | **None** |
| **AMC Visits View / Assign / Verify** (`amc.*`) | Full | **None** | **None** | Read + billing (`amc.read`, `amc.billing.manage`) | `service_manager`: Full (`amc.*`, `amc.visits.assign`, `amc.approve`); `sales_manager`: `read/create/update` | Assigned/Contract (`amc.read` only; no `amc.update`) | **None** |
| **Complaints** (`complaints.*`) | Full | **None** | **None** | **None** | `service_manager`: `read/create/update`; others: **None** | Read-Only (`complaints.read` — *unscoped IDOR*) | **None** |
| **Customers / Sites / Elevators** (`customers.read`, `sites.read`, `elevators.read`) | Full | Full | **None** | Customers Read (`accountant` / `finance_manager`) | `service_manager` / `sales_manager`: Full/Scoped | Assigned Customers/Sites/Elevators (`elevators.create` too) | **None** |
| **Own Payslips & PDF** (`payslips.read`, `payroll.read`) | Full | **None** | `hr_manager`: All (`payroll.read`); `hr_executive`: **None** | `finance_manager` / `accountant`: All (`payroll.read`) | `department_manager`: Self (`payslips.read`); `service_manager`/`sales_manager`: **None** | Self (`payslips.read`) | Self (`payslips.read`) |
| **HR Documents & DMS Vault** (`employee_documents.*`, `dms.*`) | Full | Full DMS | Full HR Docs + DMS | Finance DMS (`dms.read/create/update`) | `department_manager`: DMS (`read/create/update`); others: DMS | Self HR Docs + DMS (`employee_documents.read/create`, `dms.read/create`) | Self HR Docs + DMS (`employee_documents.read/create`, `dms.read/create`) |
| **Expense Submit / Approve** (`finance.expense.submit`, `expenses.read/approve`) | Full | **None** | **None** | Full (`finance.expense.submit`, `expenses.read`, `expenses.approve`) | **None** | **None** | **None** |
| **Notifications & Push Devices** (`notifications.read`, `/devices`) | Full | Full | `hr_manager`: View All + Sync; `hr_executive`: Self | `finance_manager`: View All + Sync; `accountant`: View All | `service_manager`/`sales_manager`: View All; `department_manager`: Self | Self (`notifications.read`) | Self (`notifications.read`) |
| **Access Requests & Guidance Book** (`/admin/access-requests`, `/guidance/*`) | Full | Full | Full (Self requests + Guidance) | Full (Self requests + Guidance) | Full (Self/Team requests + Guidance) | Self requests + Guidance | Self requests + Guidance |

---

## 4. Key RBAC Gaps Identified for Employee Mobile Rollout

1. **Missing Self-Service Attendance & Leave on Manager/Finance/Sales Roles:** `finance_manager`, `accountant`, `sales_manager`, `sales_executive`, `inventory_manager`, `purchase_manager`, `purchase_executive`, `store_manager`, and `service_coordinator` cannot mark attendance (`attendance.create`) or apply for leave (`leave.create`), and `department_manager` / `service_manager` lack `attendance.create`!
2. **Service / Manager Payslip Gap:** `service_manager`, `service_coordinator`, `sales_manager`, `sales_executive`, `inventory_manager`, `purchase_manager`, `purchase_executive`, `store_manager`, `customer_care`, and `hr_executive` lack `payslips.read` in `rbac-catalog.ts` — meaning they could not view their own payslip in the Employee App.
3. **Expense Submission Role Gap + Read Leak:** Neither `employee`, `technician`, nor managers hold `finance.expense.submit`, and adding `expenses.read` today leaks all company expenses due to missing self-scoping.
4. **`documents.read` Over-Exposure:** Both `employee` and `technician` have `documents.read`, granting access to all commercial estimates/invoices/contracts (`/api/v1/documents`) without ownership filtering.
5. **Legacy Role-Code Checks:** Update `hr.scope.ts:7-8` and `payroll.service.ts:26-27` from `super_admin`/`admin`/`accounts_manager` to `ceo_super_admin`/`system_admin`/`finance_manager`/`accountant`.
