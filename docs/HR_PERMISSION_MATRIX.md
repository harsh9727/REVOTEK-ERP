# Revotek Elevators ERP — HR Permission Matrix

Last updated: 2026-11-29  
Source of Truth: `apps/api/src/db/seed/rbac-catalog.ts`

---

## 1. HR & Payroll Permission Catalog

| Domain | Permission Codes |
|---|---|
| Core HR & Settings | `employees.read`, `employees.create`, `employees.update`, `employees.delete`, `hr.settings.read`, `hr.settings.update` |
| Org & Docs & Performance | `departments.{read,create,update,delete}`, `designations.{read,create,update,delete}`, `employee_documents.{read,create,update,verify,delete}`, `performance.{read,create,update}` |
| Recruitment & Lifecycle | `recruitment.{read,create,update}`, `onboarding.{read,create,update}`, `training.{read,create,update}`, `hr_assets.{read,create,update}`, `exit.{read,create,update,approve}` |
| Attendance, Leave & Shifts | `attendance.{read,create,update}`, `leave.{read,create,approve,types.manage}`, `shifts.{read,create,update}`, `holidays.{read,create,update,delete}` |
| Payroll & Payslips | `payroll.{read,create,approve,run,export}`, `payslips.read` |

---

## 2. Role Access Summary

| Role | Employees & Org | Attendance & Leave | Lifecycle (Recruit / Onboard / Training / Assets / Exit) | Payroll & Reports |
|---|---|---|---|---|
| `super_admin` / `admin` | Full CRUD + archive + HR Settings | Full CRUD + approvals | Full CRUD + convert + asset issue + exit approve | Full CRUD + run + approve + statutory export |
| `hr_manager` | Full CRUD + verify docs + perf reviews + HR Settings | Full CRUD + approvals + leave types | Full CRUD + convert + asset issue + exit approve | Create/run/read payroll + `payroll.export` |
| `hr_executive` *(added)* | Create/update employees, verify/upload docs, view perf & goals | Create/approve attendance, view leave & shifts & holidays | Recruit (`read`/`create`/`update`), Onboard (`read`/`create`/`update`), Training (`read`/`create`/`update`), Assets (`read`/`create`) | No payroll write/approve; self payslips |
| `department_manager` *(added)* | Scoped read (own + managed team/dept), create/update performance reviews | Scoped read, self check-in/leave, approve/review team requests (anti-self guard) | Scoped read for team onboarding/training/assets; recommend exit | Own payslips (`payslips.read`) |
| `accounts_manager` | Read employees + HR dashboard | Read attendance & leave | Read assets & exits (settlement verification) | Full payroll read/create/approve/export + Finance sync |
| `accountant` | Scoped self read | Own check-in & leave request | View own | `payroll.read`, `payslips.read`, Finance posting |
| `sales_manager` / `service_manager` / `store_manager` | Scoped team read + perf reviews | Scoped team attendance + team leave review (anti-self guard) | View team onboarding/training/assets | Own `payslips.read` |
| `sales_executive` / `field_technician` / `office_staff` | Self profile (`/hr/me`, own `/employees/:id/profile`), own document upload | Own attendance check-in/correction req, shift change req, leave req & cancel | View own onboarding, training, skills, acknowledge assigned assets, submit own exit | Own approved/paid `payslips.read` & PDF |
| `readonly_user` | Excluded from sensitive HR salary/documents/settings/exit | Read-only attendance summary (if granted) | Excluded from sensitive candidate/exit approvals | Excluded from payroll disbursements |
