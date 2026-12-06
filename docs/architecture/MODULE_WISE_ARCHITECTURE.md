# Revotek ERP — Module-Wise Full-Stack Architecture

**Audit Phase:** Phase 1 (Read-Only Module Audit — No Source Files Modified)  
**Date:** 2026-12-06  
**Scope:** Mapping all **21 Requested ERP Domains** across Frontend (`apps/admin`), Backend (`apps/api`), Shared Schemas (`packages/shared`), and PostgreSQL Tables (`198`).

---

## 1. Domain Coverage Matrix (21 Requested ERP Domains)

| # | ERP Domain | Frontend Entry & Folder | Backend Module(s) | Primary DB Schema(s) | Architectural Status |
|---|---|---|---|---|---|
| 1 | **Dashboard** | `features/dashboard/` (`DashboardOverviewPage`, `BusinessAnalyticsPage`) + module dashboards (`admin`, `amc`, `crm`, `customers`, `documents`, `finance`, `hr`, `inventory`, `notifications`, `purchases`, `reports`, `tasks`) | `dashboard`, plus module analytics repos | Cross-domain read queries | **Existing** (dedicated executive hub + per-module dashboards) |
| 2 | **Authentication** | `features/auth/` (`LoginPage`, `ForgotPasswordPage`) + `PermissionProvider` | `auth` | `identity.ts` (`users`, `user_sessions`, `login_events`, `password_reset_tokens`) | **Existing** (cookie/Bearer auth + CSRF + SMTP OTP) |
| 3 | **HR Management** | `features/hr/` (`HrDashboardPage`, `DepartmentsPage`, `DesignationsPage`, `PerformanceManagementPage`, `RecruitmentPage`, `OnboardingPage`, `TrainingSkillsPage`, `EmployeeAssetsPage`, `EmployeeExitPage`, `HrSettingsPage`) | `hr` + `crud-ops` | `hr.ts`, `hr-lifecycle.ts` (17 tables) | **Existing** |
| 4 | **Employee Management** | Inside `features/hr/`: `EmployeesPage`, `EmployeeDocumentsPage` | `hr` | `employees`, `employee_documents` | **Existing (Shared Folder `hr/`)** — no standalone FE/BE folder |
| 5 | **Attendance Management** | `features/attendance/` (`AttendancePage`, `ShiftsPage`, `HolidaysPage`) under `/hr/*` | `attendance` + `crud-ops` | `attendance.ts` (`shifts`, `holidays`, `attendance_records`, `shift_change_requests`, `attendance_correction_requests`) | **Existing** (separate FE/BE module, routed under `/hr/*`) |
| 6 | **Leave Management** | Inside `features/attendance/`: `LeaveManagementPage` (`/hr/leave`) + `/reports/leave` (`ModuleReportsHubPage`) | `attendance` | `leave_types`, `leave_balances`, `leave_balance_transactions`, `leave_requests` | **Existing (Shared Folder `attendance/`)** — no standalone FE/BE module |
| 7 | **Task Management** | `features/tasks/` (`TasksPage` orchestrating 16 views + modals) | `tasks` | `tasks.ts`, `tasks-field.ts` (23 tables) | **Existing** |
| 8 | **CRM Management** | `features/crm/` (`CrmLeadsPage` switcher + 12 views/modals) | `crm` + `crud-ops` | `crm.ts`, `crm-ops.ts` (12 tables) | **Existing** |
| 9 | **Customer Management** | `features/customers/` (`CustomerDashboardPage`, `CustomersPage`, `CustomerContactsPage`, `CustomerDocumentsPage`, `CustomerActivityPage`, `CustomerReportsPage`, `CustomerSettingsPage`, `Customer360Modal`) | `customers` + `crud-ops` | `customers.ts`, `customers-ops.ts` (9 tables) | **Existing** |
| 10 | **Site, Building & Elevator** | Inside `features/customers/`: `SitesPage`, `ElevatorsPage`, tabs in `Customer360Modal` | `customers` | `sites`, `elevators` | **Existing (Shared Folder `customers/`)** *(no separate `buildings` entity; sites serve as building/site records)* |
| 11 | **Complaint & Service** | Split across `tasks/ServiceComplaintModal`, `customers/ServiceHistoryPage`, `customers/Customer360Modal` (Complaints tab), `amc/AmcContractDetailModal` (Breakdowns tab), `documents/CommercialDocumentsPage` (`/documents/service-reports`), `reports/ModuleReportsHubPage` (`/reports/service`) | `tasks` (`/tasks/complaints`), `customers` (`/customers/service-history`), `documents`, `amc` (`coverage-check`) | `service_complaints`, `elevator_service_history`, `commercial_documents` (`service_report`) | **Partially Implemented / Fragmented** — **Missing** dedicated Service Desk / Complaint Queue page & SLA workflow |
| 12 | **Document Management** | `features/documents/` (DMS Vault: `DmsDashboardPage`, `DocumentLibraryPage`, `DmsFoldersCategoriesPage`, `DmsReportsPage`, `DmsSettingsPage`, `DmsUploadModal`, `DmsDocumentDetailModal`; Commercial Docs: `CommercialDocumentsPage`) | `dms`, `documents`, `media` | `dms.ts`, `documents.ts`, `media.ts` (13 tables) | **Existing** (Enterprise DMS + Commercial Docs unified under `features/documents/` with separate BE modules) |
| 13 | **AMC Management** | `features/amc/` (10 files) + `crm/CrmAmcRenewalsPage` | `amc` + `crud-ops` | `amc.ts`, `amc-ops.ts` (9 tables) | **Existing** |
| 14 | **Inventory Management** | `features/inventory/` (17 files) | `inventory` + `crud-ops` | `inventory.ts`, `inventory-ops.ts` (19 tables) | **Existing** |
| 15 | **Purchase Management** | `features/purchases/` (17 files) | `purchases` + `crud-ops` | `purchases.ts`, `purchases-ops.ts` (22 tables) | **Existing** |
| 16 | **Payroll Management** | `features/payroll/` (`SalaryStructuresPage`, `MonthlyPayrollPage`, `AdvancesLoansPage`, `PayslipsPage`) | `payroll` + `crud-ops` | `payroll.ts` (6 tables) | **Existing** |
| 17 | **Finance Management** | `features/finance/` (17 files) | `finance` + `crud-ops` | `finance.ts`, `finance-ops.ts` (23 tables) | **Existing** |
| 18 | **Notification Management** | `features/notifications/` (11 files) + `Header.tsx` | `notifications` | `notifications.ts`, `notifications-ops.ts` (11 tables) | **Existing** (SSE + Multi-channel rules/templates/schedules) |
| 19 | **Report Management** | `features/reports/` (12 files) + module `*ReportsPage` pages | `reports`, `exports` | `reports.ts` (8 tables) + cross-domain queries | **Existing** (BI Builder, Scheduler, Shares, Exports + Operational hubs) |
| 20 | **Administration Management** | `features/admin/` (19 files) | `admin`, `users`, `roles`, `audit`, `crud-ops` | `identity.ts`, `admin.ts`, `audit.ts`, `system-settings.ts` | **Existing** |
| 21 | **Settings** | Distributed across 15 pages in 14 feature folders (`CompanySettingsPage`, `SystemSettingsPage`, `SecuritySettingsPage`, `AdministrationSettingsPage`, `FeatureManagementPage`, plus per-module `*SettingsPage`s) | `admin` + per-module `*/settings` endpoints | `system_settings`, `finance_settings`, `notification_settings`, `feature_flags` | **Distributed** — no unified Settings hub; Attendance & Payroll keep policy inside operational pages |

---

## 2. Actual Module Component Hierarchies (Representative Core Domains)

### 2.1 HR & Employee Management (`apps/admin/src/features/hr/`)

```text
HR & Employee Management (apps/admin/src/features/hr/)
├── HrDashboardPage            -> GET /hr/dashboard (KPI cards, probations, expiring docs, dept breakdown)
├── EmployeesPage (923 lines)  -> DataTable (syncUrlParams), FilterDrawer (department, designation, status, probation)
│   ├── Create/Edit Employee Dialog (RHF + createEmployeeSchema, Location dropdowns from lib/locations)
│   ├── Employee Profile Modal -> GET /hr/employees/:id/profile (masked PAN/Aadhaar/bank for non-HR)
│   └── ConfirmDeleteDialog / Archive
├── DepartmentsPage & DesignationsPage -> CRUD + archive + hierarchy linkage
├── EmployeeDocumentsPage      -> Signed Cloudinary upload + verify workflow + Download/Preview
├── PerformanceManagementPage  -> Performance Reviews + Goals (self/team scoped)
├── RecruitmentPage (721 lines)-> Jobs tab + Candidates Kanban/Table + Interviews + Convert-to-Employee
├── OnboardingPage             -> Checklist templates per employee + item completion
├── TrainingSkillsPage         -> Skills catalog, Employee Skills matrix, Training Programs & Enrollments
├── EmployeeAssetsPage         -> Asset allocations & returns synced with /inventory/items & /inventory/warehouses
├── EmployeeExitPage           -> Exit requests, clearance checks (blocks unreturned assets), approval
└── HrSettingsPage             -> GET/PATCH /hr/settings
```

### 2.2 Tasks, Field Service & Complaints (`apps/admin/src/features/tasks/`)

```text
Tasks & Field Service (apps/admin/src/features/tasks/)
├── TasksPage (637 lines, 16 modes: dashboard|all|my|team|field|calendar|create|assignments|approvals|recurring|checklists|in_progress|completed|overdue|reports|settings)
│   ├── TaskDashboardView            -> KPI stats + workload distribution
│   ├── DataTable (FilterDrawer, statusOptions, enableDateRange)
│   ├── TaskKanbanBoard              -> Drag/transition board (TaskBoardAndCalendarViews.tsx)
│   ├── TaskCalendarView             -> Monthly scheduled task grid
│   ├── TaskCreateEditModal          -> RHF + createTaskSchema (linked customer/site/elevator/AMC/assignee)
│   ├── ServiceComplaintModal        -> Log Breakdown Complaint + recent 6-item list (/tasks/complaints) [Fragmented Complaint UI]
│   ├── TaskDetailDrawerModal (1,174 lines, 20 mutations)
│   │   ├── Status, Assign, Respond (Accept/Reject), Review, Escalate, Dependencies
│   │   ├── Field Execution: Schedule, Dispatch, Site Check-In, Start Work, Progress, Complete Work, Check-Out
│   │   ├── Dynamic Checklists + Item completion
│   │   ├── Material Requests -> Inventory Issue / Return integration
│   │   └── Customer Confirmation (signature upload) + Comments + Attachments
│   └── TaskOperationsPages          -> RecurringTasksView, TaskChecklistsView, TaskReportsAndAnalyticsView, TaskSettingsAndTeamsView
```

### 2.3 Customers, Sites & Elevators (`apps/admin/src/features/customers/`)

```text
Customer Management (apps/admin/src/features/customers/)
├── CustomerDashboardPage            -> KPI metrics + recent CRM activity
├── CustomersPage (712 lines)        -> All/Active/Inactive modes, DataTable + FilterDrawer, Bulk actions, Export
│   ├── Create/Edit Customer Modal
│   └── Customer360Modal (816 lines) -> 10 Tabs: Overview, Contacts, Sites, Elevators, AMC, Complaints, Service History, Billing, Documents, Activity
├── CustomerContactsPage             -> Primary contact toggle + archive
├── SitesPage & ElevatorsPage        -> Site & Lift master CRUD + status badges
├── ServiceHistoryPage               -> Service logs & technician notes
├── CustomerDocumentsPage            -> Confidential KYC/agreements via Cloudinary + DocumentPreviewDialog
└── CustomerActivityPage / CustomerReportsPage / CustomerSettingsPage
```

### 2.4 Inventory, Purchases & Finance Cross-Domain Flow

```text
Supply & Finance Integration Flow
Purchases (purchases/)                 Inventory (inventory/)                 Finance (finance/)
PR -> Approval -> RFQ -> Quote -> PO --+-> GRN Verify -> Stock Balance + WAC  +-> Supplier Invoice + 3-Way Match
                                       |                                      |-> Supplier Payment & Ledger Posting
Tasks Material Request ----------------+-> Material Issue / Return            +-> Expense / Income Approval
AMC Billing Milestone -----------------+-> Commercial Invoice ----------------+-> Customer Payment & GST Journal
Payroll Run Approval ------------------+--------------------------------------+-> Payroll Summary Journal Entry
```

### 2.5 Notifications & Reports (`apps/admin/src/features/notifications/` & `reports/`)

- **Notifications:** `Header` + `useNotificationStream` (SSE `/notifications/stream`) + `BroadcastChannel` cross-tab sync, `NotificationsPage`, `NotificationDashboardPage`, `NotificationRulesPage`, `NotificationTemplatesPage`, `NotificationSchedulesPage`, `NotificationDeliveryLogsPage`, `NotificationReportsPage`, `NotificationSettingsPage`.
- **Reports:** `ReportDashboardPage`, `CeoReportsPage`, `ReportLibraryPage` (`SYSTEM_REPORT_CATALOG` + custom saved reports), `CustomReportBuilderPage` (`ALLOWED_BUILDER_SOURCES`), `ReportViewerPage` (1,112 lines; dynamic filtering, grouping, PDF/Excel/CSV export), `ScheduledReportsPage`, `SharedReportsPage`, `ExportHistoryPage`, `ReportHistoryPage`, `ModuleReportsHubPage`, `OperationalReportPage`.
- **Shared Cross-Module Exports:** `GET /api/v1/exports/records/:entityType/:id/(data|pdf)` + frontend `useRecordDownload()` supporting `46` ERP entities.
