# Revotek Elevators ERP — HR Management Module Architecture

Last updated: 2026-11-29  
Status: Implemented & Verified (Admin Web Panel Stage 1 + Future Employee Mobile App Ready)

---

## 1. Architectural Overview

The Revotek Elevators HR Management Module follows the monorepo contract-first architecture:

- `packages/shared/src/{hr,attendance,payroll,notifications,reports}/` — Zod validation schemas, domain enums, request/response TypeScript types shared between Admin Web and Backend API.
- `apps/api/src/db/schema/{hr,attendance,hr-lifecycle,payroll,notifications}.ts` — Normalized PostgreSQL schema via Drizzle ORM + migration `0019_right_mongu.sql`.
- `apps/api/src/modules/hr/` — Core Employee, Department, Designation, Document, Performance, Goal, HR Dashboard, HR Settings, Recruitment, Onboarding, Exit, Training & Skills, and Asset Allocation services + centralized RBAC scope engine (`hr.scope.ts`).
- `apps/api/src/modules/attendance/` — Office & field visit attendance logging (GPS coordinates, overnight shift math, late/OT calculation, correction requests), Leave requests (half-day support, overlap detection, atomic balance ledger & refunds), Shifts & Shift Change Requests, and Department-scoped Holidays.
- `apps/api/src/modules/payroll/` — Salary structures (bank/UAN/ESIC masked storage), salary advances/loans with installment caps, attendance review/proration engine (`payroll-attendance.ts`), run state machine (`draft -> approved -> paid` with Finance expense posting), statutory summary reports, and PDFKit payslips (`payslip-pdf.ts`).
- `apps/api/src/modules/media/` — Hardened Cloudinary signed upload flow with extension/MIME filtering, authenticated delivery enforcement, signed download URLs, and deletion audit trail.
- `apps/api/src/modules/notifications/` & `apps/api/src/modules/reports/` — Role-scoped HR reminders & 7 specialized HR operational report sub-types with ExcelJS / PDFKit exports.
- `apps/admin/src/features/{hr,attendance,payroll,notifications,reports}/` — React 19 + Tailwind CSS + shadcn/ui + React Hook Form + TanStack Query frontend screens.

---

## 2. Backend Module & API Route Map

### Core HR (`/api/v1/hr`)
- `GET /dashboard` — Live PostgreSQL HR dashboard summary (headcount, attendance today, birthdays, anniversaries, expiring docs/certs, interviews, onboarding queues) scoped by `hr.scope.ts`.
- `GET /me` — Mobile-ready self-service employee profile, leave balances, attendance summary, and latest approved/paid payslips.
- `GET/PATCH /settings` — Configurable probation default days, notice period defaults, expiry reminder windows, birthday/anniversary alerts, field GPS requirement.
- `GET/POST/PATCH /departments`, `POST /departments/:id/archive`
- `GET/POST/PATCH /designations`, `POST /designations/:id/archive`
- `GET/POST/PATCH /employees`, `GET /employees/:id/profile` (12-tab 360 profile bundle), `POST /employees/:id/archive`
- `GET/POST/PATCH /documents`, `GET /documents/:id/download-url`
- `GET/POST/PATCH /performance-reviews` (and alias `/performance`), `GET/POST/PATCH /goals`

### Employee Lifecycle, Skills & Assets (`/api/v1/hr`)
- **Recruitment**: `GET/POST/PATCH /recruitment/jobs`, `GET/POST /recruitment/candidates`, `PATCH /recruitment/candidates/:id/stage`, `GET/POST/PATCH /recruitment/interviews`, `POST /recruitment/candidates/:id/convert`
- **Onboarding**: `GET/POST /onboarding`, `PATCH /onboarding/items/:itemId`
- **Exit / Offboarding**: `GET/POST/PATCH /exits` (validates open assets/advances/loans/tasks before `completed`, disables ERP login + sessions, generates `REL-` / `EXP-` reference numbers)
- **Skills & Training**: `GET/POST /skills`, `GET/POST /employee-skills`, `GET/POST /training/programs`, `GET/POST/PATCH /training/enrollments`
- **Employee Asset Allocation**: `GET/POST /assets`, `POST /assets/:id/acknowledge`, `POST /assets/:id/return` (integrates directly with Inventory `applyStockMovementInTx` and stock movement ledger)

### Attendance, Leave, Shifts & Holidays (`/api/v1/attendance`)
- **Shifts**: `GET/POST/PATCH /shifts`, `GET/POST /shift-change-requests`, `POST /shift-change-requests/:id/review`
- **Holidays**: `GET/POST /holidays`
- **Attendance**: `GET /records`, `POST /records/check-in` (office/field visit/WFH/GPS), `POST /records/:id/check-out`, `PATCH /records/:id/correct`, `GET/POST /correction-requests`, `POST /correction-requests/:id/review`
- **Leave**: `GET/POST /leave-types`, `GET /leave-balances`, `GET /leave-balances/transactions`, `POST /leave-balances/adjust`, `GET/POST /leave-requests`, `POST /leave-requests/:id/review`, `POST /leave-requests/:id/cancel`

### Payroll & Payslips (`/api/v1/payroll`)
- `GET/PUT /policy`, `GET/POST /structures`, `GET/POST /advances`, `GET/POST /loans`
- `GET /attendance-preview`, `POST /attendance-review`, `POST /attendance-approve-all`
- `GET/POST /runs`, `GET /runs/:id`, `POST /runs/:id/recalculate`, `PATCH /runs/:id/status`
- `GET /reports/statutory`, `GET /payslips`, `GET /payslips/:id/pdf`

---

## 3. Frontend Admin Screen Map (`/hr/*`, `/payroll/*`)

- `/hr/dashboard` (`HrDashboardPage`)
- `/hr/employees` (`EmployeesPage` — full directory + 12-tab 360 profile + photo upload)
- `/hr/departments` (`DepartmentsPage`)
- `/hr/designations` (`DesignationsPage`)
- `/hr/attendance` (`AttendancePage` — register + GPS/field mode + correction workflow)
- `/hr/leave` (`LeaveManagementPage` — half-day requests + balance ledger + supporting docs + cancel)
- `/hr/shifts` (`ShiftsPage` — shift rules + shift change requests)
- `/hr/holidays` (`HolidaysPage`)
- `/hr/documents` (`EmployeeDocumentsPage` — masked IDs + signed URL viewer + verify/reject reason)
- `/hr/performance` (`PerformanceManagementPage` — reviews + live ERP telemetry inspection + KPI goals)
- `/hr/recruitment` (`RecruitmentPage`)
- `/hr/onboarding` (`OnboardingPage`)
- `/hr/training` (`TrainingSkillsPage`)
- `/hr/assets` (`EmployeeAssetsPage`)
- `/hr/exit` (`EmployeeExitPage`)
- `/hr/settings` (`HrSettingsPage`)
- `/payroll/salary-structures`, `/payroll/monthly`, `/payroll/advances`, `/payroll/loans`, `/payroll/payslips`, `/payroll/reports`

---

## 4. Future Employee Mobile App Readiness

- `/api/v1/hr/me` consolidates mobile home card data in a single round-trip.
- Check-in/check-out accepts optional `checkInLat`, `checkInLng`, `checkInAddress`, `isFieldVisit`, and `deviceInfo`.
- Asset acknowledgements (`POST /hr/assets/:id/acknowledge`) and shift/correction/leave/document uploads enforce `assertSelfOrHr`, safely authorizing employees to act on their own records while blocking cross-employee IDOR.
