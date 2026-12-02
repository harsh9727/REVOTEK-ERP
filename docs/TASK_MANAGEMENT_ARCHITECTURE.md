# Revotek Elevators ERP — Task Management & Field Service Architecture

**Last Updated:** 2026-12-02  
**Status:** Design & Active Implementation  
**Scope:** Unified Office Task Management + Elevator Field Service Operations (Admin Web + Future Employee Mobile App APIs)

---

## 1. Architectural Principles

1. **Reuse First (Zero Duplication):** Integrates directly with existing PostgreSQL tables (`employees`, `departments`, `customers`, `sites`, `elevators`, `elevator_service_history`, `amc_contracts`, `amc_visits`, `items`, `warehouses`, `stock_balances`, `stock_movements`, `media_assets`, `notifications`, `audit_logs`, `commercial_documents`).
2. **Contract-First Monorepo:**
   - `packages/shared/src/tasks/` — Zod schemas, lifecycle state machine, category/type constants, TypeScript DTOs shared across Web, API, and future Mobile App.
   - `apps/api/src/db/schema/tasks.ts` — Normalized PostgreSQL schema + additive non-destructive Drizzle migration.
   - `apps/api/src/modules/tasks/` — Modular repository, scope engine (`tasks.scope.ts`), analytics/reports, field execution, material workflow, PDF export, and notification emitter.
   - `apps/admin/src/features/tasks/` — Dashboard, All/My/Team/Field/Calendar/Kanban/Assignments/Approvals/Recurring/Checklists/Reports/Settings screens + 12-tab Task Detail workspace.
3. **IST (`+05:30`) Operational Consistency:** Date/time scheduling, site check-in/out duration, and overdue calculations preserve timezone integrity.

---

## 2. Database Schema & Entity Relationships

### Core & Configuration Tables
- `tasks` (extended): Adds `task_category`, `custom_task_type_id`, `source`, `department_id`, `customer_id`, `site_id`, `elevator_id`, `amc_contract_id`, `amc_visit_id`, `complaint_id`, `parent_task_id`, `team_id`, `team_leader_employee_id`, `supervisor_employee_id`, `expected_start_date`, `expected_end_date`, `scheduled_visit_date`, `expected_arrival_time`, `site_address`, `contact_person`, `contact_phone`, `internal_remarks`, `is_emergency`, `escalation_level`, `escalated_at`, `sla_response_minutes`, `sla_resolution_minutes`, `first_assigned_at`, `dispatched_at`, `first_checked_in_at`, `work_started_at`, `submitted_for_review_at`, `approved_at`, `approved_by_user_id`, `closed_at`, `cancelled_at`.
- `task_custom_types`: Admin-configurable custom task types with category, SLA defaults, and active status.
- `field_teams` & `field_team_members`: Named technician teams with `department_id` and `team_leader_employee_id`.
- `service_complaints`: Customer breakdown/service complaints (`complaint_number`, `customer_id`, `site_id`, `elevator_id`, `severity`, `status`, `linked_task_id`) so complaints escalate cleanly into emergency/breakdown tasks without duplication.

### Assignment, Scheduling & Field Operations
- `task_assignments` (extended): Preserves composite PK (`task_id`, `employee_id`), adds `acceptance_status`, `acceptance_remarks`, `responded_at`, `instructions`, `is_primary`.
- `task_assignment_history`: Immutable log of assigns, reassignments, acceptance/rejection, clarification requests, and manager overrides.
- `task_schedules`: Scheduled visit dates/windows, dispatch state, dispatch timestamps, and reschedule lineage.
- `task_site_visits`: Real per-visit technician site check-in (`check_in_at`, GPS coordinates, photo, remarks), work start (`initial_elevator_condition`, `problem_observed`, `safety_inspection_passed`, `exception_override_reason`), work completion (`work_performed`, `testing_results`, `elevator_final_condition`, `follow_up_required`), and check-out (`check_out_at`, GPS, `site_duration_minutes`).
- `task_progress_updates`: Multiple timestamped progress entries per task (`progress_percent`, completed/pending activities, problems found, parts needed, customer communication, photos).

### Checklists, Materials, Customer Confirmation & Collaboration
- `task_checklist_templates` & `task_checklist_template_items`: Configurable checklist templates by `task_type` (pre-seeded Preventive Maintenance & Breakdown Service templates).
- `task_checklists` & `task_checklist_items`: Task-specific checklist tracking (`pending`, `completed`, `not_applicable`, `failed`, `remarks`, `photo_media_id`).
- `task_material_requests`: Spare part requests linked to `items` & `warehouses`, supporting `requested -> approved -> issued` (via `inventory.repository.applyStockMovementInTx`), `consumed_qty`, `returned_qty` (stock return movement), and `damaged_qty`.
- `task_customer_confirmations`: Customer confirmation (`confirmed`, `feedback`, `remarks`, `rating`, private `signature_media_id`, or `unavailable_or_refused_reason` for supervisor review).
- `task_comments` (extended): Threaded replies (`parent_comment_id`), visibility control (`is_internal`), edit/soft-delete timestamps.
- `task_attachments` (extended): Categorized media (`before_work`, `during_work`, `after_work`, `inspection_report`, `customer_document`, `technical_report`, `video`, `other`).

### Office Hierarchy, Recurrence, Approvals & Audit
- `task_dependencies`: Parent/subtask and blocking/related task dependencies (`blocks`, `related`) with server-side cycle detection.
- `task_recurring_rules`: Office recurring schedules + AMC contract recurring visit rules (`daily` to `yearly` / `custom`) with duplicate prevention and expired-contract guard.
- `task_approvals`: Review submissions, manager approvals, rejections, and reopenings.
- `task_status_history` & `task_audit_logs`: Immutable lifecycle history and security audit trail.

---

## 3. API Module Layout (`/api/v1/tasks`)

- **Core & Dashboard**: `GET /dashboard`, `GET /`, `POST /`, `GET /:taskId`, `PATCH /:taskId`, `POST /:taskId/archive`, `POST /:taskId/status`
- **Mobile & Self-Service**: `GET /my`, `GET /team`, `GET /field-schedule`
- **Assignments & Teams**: `GET/POST/PATCH /teams`, `POST /:taskId/assign`, `POST /:taskId/respond` (accept/reject/clarification/reassign-request)
- **Subtasks & Dependencies**: `GET /:taskId/subtasks`, `POST /:taskId/dependencies`, `DELETE /:taskId/dependencies/:depId`
- **Scheduling & Dispatch**: `GET/POST /schedules`, `POST /:taskId/dispatch`, `POST /:taskId/reschedule`
- **Field Execution**: `POST /:taskId/site-check-in`, `POST /:taskId/start-work`, `POST /:taskId/progress`, `POST /:taskId/complete-work`, `POST /:taskId/customer-confirmation`, `POST /:taskId/site-check-out`
- **Checklists & Types**: `GET/POST/PATCH /checklist-templates`, `POST /:taskId/checklists`, `PATCH /checklist-items/:itemId`, `GET/POST/PATCH /custom-types`
- **Materials (Inventory Link)**: `GET /:taskId/materials`, `POST /:taskId/materials/request`, `POST /materials/:requestId/review`, `POST /materials/:requestId/issue`, `POST /materials/:requestId/consume-return`
- **Approvals, Comments & Attachments**: `POST /:taskId/submit-review`, `POST /:taskId/approve`, `POST /:taskId/reopen`, `POST /:taskId/comments`, `PATCH/DELETE /comments/:commentId`, `POST /:taskId/attachments`
- **Recurring, AMC & Complaints**: `GET/POST/PATCH /recurring-rules`, `POST /recurring-rules/run`, `GET/POST/PATCH /complaints`, `POST /complaints/:id/convert-to-task`
- **Reports, Analytics & Export**: `GET /reports/summary`, `GET /analytics/performance`, `GET /:taskId/audit-logs`, and enhanced `/api/v1/exports/records/task/:id/{data,pdf}`
