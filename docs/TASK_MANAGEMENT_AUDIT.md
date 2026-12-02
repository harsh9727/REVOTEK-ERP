# Revotek Elevators ERP — Task Management & Field Service Audit Report

**Audit Date:** 2026-12-02  
**Auditor:** Revotek ERP Architecture & Security Audit  
**Scope:** Existing `tasks` module (`packages/shared/src/tasks`, `apps/api/src/modules/tasks`, `apps/api/src/db/schema/tasks.ts`, `apps/admin/src/features/tasks/TasksPage.tsx`), HR/Employees (`hr.ts`, `hr.scope.ts`), Customers/Sites/Elevators (`customers.ts`), AMC (`amc.ts`), Inventory (`inventory.ts`, `inventory.repository.ts`), Attendance (`attendance.ts`), Documents & Exports (`documents.ts`, `record-export.service.ts`, `reports.repository.ts`), Notifications (`notifications.ts`), Media (`media.ts`, `media.service.ts`), Audit (`audit.ts`), and RBAC (`rbac-catalog.ts`).

---

## 1. Executive Summary & Feature Classification

| Area / Feature | Classification | Current Reality & Key Gaps |
|---|---|---|
| Basic Task List, Create, Status Change, Comments, Attachments | `Partially Implemented` | `tasks`, `task_assignments`, `task_status_history`, `task_comments`, `task_attachments` tables exist with `/api/v1/tasks` CRUD. However, edit form (`PATCH`), assign dialog (`POST /assign`), attachment viewer, and transition remarks UI are missing or incomplete. |
| Task Dashboard (KPIs, Employee/Dept/Field Stats, Filters) | `Partially Implemented` | `dashboardRepository.getTaskMetrics()` only returns 3 coarse counts (`activeTasks`, `pendingTasks`, `overdueTasks`) + status pie chart without date/dept/employee/field-work breakdowns. `TasksPage` report cards count only the current paginated page. |
| Task Categories, Configurable Types & Custom Types | `Partially Implemented` | Flat 7-value `taskTypeEnum` exists (`installation`, `amc_service`, `breakdown_repair`, `modernization`, `inspection`, `site_survey`, `general`). No `office` / `field_service` / `project_installation` grouping, no `source` tracking, and no admin-configurable custom task types. |
| Task Assignments, Teams, Leaders & Acceptance Workflow | `Partially Implemented` | Supports flat multi-employee `assigneeIds` (index `0` becomes `'lead'`, others `'assistant'`). Missing departments/teams/supervisors, conflict/shift/workload validation, reassignment reasons, and technician Accept / Reject / Clarification / Reassignment workflow. |
| Full Lifecycle Workflow (Draft → Closed) & Transition Guard | `Partially Implemented` | 7 statuses (`pending` → `assigned` → `in_progress` → `on_hold` → `completed` → `verified` → `cancelled`). Missing `draft`, `new`, `accepted`, `scheduled`, `dispatched`, `pending_material`, `pending_customer`, `submitted_for_review`, `approved`, `reopened`, mandatory remarks enforcement, atomic status lock, and role guard on verification/approval. |
| Customer / Site / Elevator / AMC / Complaint Linkage | `Database Missing` | `tasks` only stores free-text `siteName` (`varchar(180)`). No FKs to `customers`, `sites`, `elevators`, `amc_contracts`, `amc_visits`, or complaints. `service_complaints` table does not exist. `elevator_service_history` and `commercial_documents` (`service_report`) do not link to tasks. |
| Field Dispatch, Site Check-In, Work Start & Check-Out | `Database Missing` | `attendance_records` has unconstrained `taskId` and `siteId` columns, but `uq_attendance_employee_date` restricts attendance to 1 row per day (cannot track multi-site field visits). No `task_schedules` or `task_site_visits` tables or dispatch/check-in/work-start/check-out endpoints. |
| Work Progress Updates & Field Service Checklists | `Not Implemented` | No multi-entry progress log (`progressPercent`, problems found, parts needed) and no configurable checklist templates/items per task type. |
| Inventory Material Request, Approval, Issue & Return | `Backend Missing` | `stock_movements` has `taskId` FK and `applyStockMovementInTx` supports `'allocation'`, but there is no material request/approval workflow, no consumed vs returned vs damaged tracking, `'stock_in'` does not persist `taskId`, per-warehouse stock query is missing, and technicians lack inventory permissions. |
| Customer Confirmation & Digital Signature | `Not Implemented` | No customer confirmation entity, feedback, unavailable/refusal reason handling, or private signature storage. |
| Recurring Tasks & AMC Auto-Visit Generation | `Partially Implemented` | `amc_contracts` creates `amc_visits` dates at contract creation (linking only `elevatorIds[0]`), but does not create/sync operational field tasks, handle missed visits, or support recurring office/maintenance schedules. |
| Emergency Breakdown & Escalation Tracking | `Not Implemented` | No `emergency` priority, SLA response/resolution timestamps (`firstAssignedAt`, `dispatchedAt`, `firstCheckedInAt`, `resolvedAt`), escalation levels, or complaint-to-task conversion. |
| Office Subtasks & Task Dependencies | `Not Implemented` | No `parentTaskId` subtasks progress roll-up and no blocking/related task dependency graph. |
| Calendar, Kanban, My Tasks, Team Tasks & Field Schedule Views | `UI Only` / `Not Implemented` | Only `TasksPage` list table views exist (`all`, `create`, `assignments`, `in_progress`, `completed`, `overdue`, `reports`). No Kanban board, Calendar (Daily/Weekly/Monthly), My Tasks, Team Tasks, Field Schedule, or 12-tab Task Detail workspace. |
| Reports & Individual Field Task PDF/Excel Export | `Partially Implemented` | `record-export.service.ts` exports basic Task Overview + Assignees + Status History (omits `completedAt`, `changedByName`, comments, checklists, materials, confirmations, photos, supervisor sign-off). `reports.repository.ts` only has 1 generic task list report. |
| Notifications & Email Alerts | `Partially Implemented` | `notifications` table + `mailer.ts` exist, but there is no event-driven trigger on task assignment/status/emergency/SLA. Existing `notificationsRepository.syncSystemReminders()` checks hardcoded role codes (`super_admin`, `service_manager` vs `ceo_super_admin`) and does not exclude `'verified'` tasks from overdue reminders. |
| Security, Record-Level Scoping (IDOR) & Audit Trail | `Security Missing` | `GET /api/v1/tasks` and `GET /api/v1/tasks/:taskId` allow any `tasks.read` holder (including `technician`/`employee`) to view every company task. Any `tasks.update` holder can set `status = 'verified'`, archive tasks, or attach arbitrary `mediaAssetId`. Comments/attachments lack audit logs. |
| Future Employee Mobile App Readiness | `Partially Implemented` | Monorepo `@revotek/shared` contracts and bearer/cookie auth exist, but mobile-oriented endpoints (My Tasks, Accept/Reject, Site Check-In/Out, Progress, Checklist, Material Request, Sync/Idempotency metadata) are missing. |

---

## 2. Existing Database Tables & Integration Points Audited

- **Task Tables (`apps/api/src/db/schema/tasks.ts`):**
  - `tasks`: `id`, `task_number`, `title`, `description`, `task_type`, `priority`, `status`, `due_date`, `completed_at`, `site_name`, `estimated_minutes`, actor/audit/soft-delete columns.
  - `task_assignments`: composite PK (`task_id`, `employee_id`), `role`, `assigned_by`, `assigned_at`.
  - `task_status_history`: `id`, `task_id`, `from_status`, `to_status`, `remarks`, `changed_by_user_id`, `created_at`.
  - `task_comments`: `id`, `task_id`, `author_user_id`, `comment`, `created_at`.
  - `task_attachments`: `id`, `task_id`, `media_asset_id`, `caption`, `uploaded_by_user_id`, `created_at`.
- **Customers / Sites / Elevators (`apps/api/src/db/schema/customers.ts`):**
  - `customers`, `customer_contacts`, `sites`, `elevators`, `elevator_service_history`. No `service_complaints` table exists.
- **AMC (`apps/api/src/db/schema/amc.ts`):**
  - `amc_contracts`, `amc_contract_elevators`, `amc_visits` (`status`: `'scheduled' | 'completed' | 'missed' | 'rescheduled'`). No link to `tasks`.
- **Inventory (`apps/api/src/db/schema/inventory.ts`):**
  - `items`, `warehouses`, `stock_balances`, `stock_movements` (has `task_id` FK and `reversal_of_movement_id`). Helper `applyStockMovementInTx` in `inventory.repository.ts` handles `stock_in`, `stock_out`, `transfer`, `allocation`.
- **Attendance (`apps/api/src/db/schema/attendance.ts`):**
  - `attendance_records` has `is_field_visit`, unconstrained `site_id`, unconstrained `task_id`, GPS lat/lng, and unique index `(employee_id, attendance_date)`.
- **HR & Scope (`apps/api/src/db/schema/hr.ts`, `apps/api/src/modules/hr/hr.scope.ts`):**
  - `employees`, `departments`, `designations`; `hrScopeRepository.findUserEmployeeScope(userId)` already resolves `ownEmployeeId`, `managedDepartmentIds`, and `teamEmployeeIds`.
- **Media (`apps/api/src/db/schema/media.ts`, `apps/api/src/modules/media/media.service.ts`):**
  - `media_assets` via signed Cloudinary uploads (`task_photo`, `service_photo` currently public `'upload'` image-only `< 500 KB`; confidential categories use `'authenticated'` + signed URLs up to `10 MB`).
- **Notifications & Audit (`apps/api/src/db/schema/notifications.ts`, `apps/api/src/db/schema/audit.ts`):**
  - `notifications`, `notification_preferences`, `audit_logs`, `recordAuditEvent()`.

---

## 3. Critical Bugs & Security Findings Identified

1. **IDOR on Task Read / Update / Export:** Any user with `tasks.read` (including `technician` and `employee`) can fetch or export every task across all departments and customers; any `tasks.update` user can self-verify/approve tasks (`status = 'verified'`).
2. **Concurrent `TASK-XXXX` Number Collision:** `createTaskWithAssignments` computes `count(*) + 1` instead of using a collision-safe sequence / `MAX` + retry or DB sequence.
3. **Transition State Bugs:** `changeStatusTransaction` does not lock/guard `WHERE status = fromStatus` and never clears `completedAt` when reopening a task from `completed` back to `in_progress`.
4. **Notification Role Mismatch:** `notifications.repository.ts` checks `'super_admin'`/`'admin'` instead of seeded `'ceo_super_admin'`/`'system_admin'`, and overdue task sync does not exclude `'verified'`/`'approved'` statuses.
5. **Broken UI Flows in `TasksPage.tsx`:** Edit button does not open an edit form (`PATCH /tasks/:id`), `POST /tasks/:id/assign` is unreachable from the UI, `detail.attachments` are never displayed, and `task-photo` upload cannot handle PDF inspection reports.

---

## 4. Phased Remediation & Implementation Roadmap

1. **Phase 2–5 (Architecture, DB Schema, Shared Contracts, Office Core & Workflow):** Add normalized tables/columns (`tasks` extensions, `task_custom_types`, `field_teams`, `service_complaints`, `task_assignment_history`, `task_schedules`, `task_site_visits`, `task_progress_updates`, `task_checklists`, `task_material_requests`, `task_customer_confirmations`, `task_dependencies`, `task_recurring_rules`, `task_approvals`, `task_audit_logs`), atomic numbering, 15+ state machine, subtasks & dependencies, team & acceptance lifecycle.
2. **Phase 6–12 (Field Operations, Inventory, Confirmations, AMC & Emergency):** Build dispatch/schedule conflict detection, site check-in/start/progress/check-out, configurable checklists, warehouse material issue/consume/return integrated with `applyStockMovementInTx`, customer sign-off, AMC/recurring task generator, and emergency escalation/SLA tracking.
3. **Phase 13–17 (UI Workspace, Reports, Notifications, RBAC & Verification):** Build 12-route Task sidebar & 12-tab Task Detail workspace (Dashboard, List, Kanban, Calendar, My/Team Tasks, Field Work, Checklists, Reports, Settings), PDF/Excel individual & analytical reports, real-time notifications, RBAC record-level enforcement, mobile-ready APIs, documentation suite, and automated tests.
