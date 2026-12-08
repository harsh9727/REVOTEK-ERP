# Revotek ERP — Phase 4 Database & Business Logic Gap Analysis

**Inspection Scope:** All `31` files in `apps/api/src/db/schema/`, `37` Drizzle migrations (`0000`–`0036`), `apps/api/src/db/index.ts`, `middleware/idempotency.ts`, and domain repositories (`tasks*`, `amc*`, `customers*`, `inventory*`, `notifications*`).  
**Compliance Note:** Zero database modifications or migrations were created in this audit. All changes below are **proposed additions** pending Phase 4 authorization.

---

## 1. Existing Schema Summary Across Phase 4 Domains

- **Tasks & Field Work ([tasks.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/api/src/db/schema/tasks.ts), [tasks-field.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/api/src/db/schema/tasks-field.ts)):**
  `tasks` (with partial unique index `uq_tasks_active_amc_visit` from `0035`), `task_custom_types`, `field_teams`, `field_team_members`, `task_assignments`, `task_assignment_history`, `task_status_history`, `task_approvals`, `task_audit_logs`, `task_dependencies`, `task_comments`, `task_attachments`, `task_schedules`, `task_site_visits`, `task_progress_updates`, `task_checklist_templates`, `task_checklist_template_items`, `task_checklists`, `task_checklist_items`, `task_material_requests`, `task_customer_confirmations`, `task_recurring_rules`, `service_complaints`.
- **Customers, Sites & Elevators ([customers.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/api/src/db/schema/customers.ts), [customers-ops.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/api/src/db/schema/customers-ops.ts)):**
  `customers`, `customer_contacts`, `sites` (has `latitude`, `longitude`, `geofence_radius_meters`), `elevators`, `elevator_service_history`, `customer_addresses`, `customer_status_history`, `customer_documents`, `customer_activity_logs`.
- **AMC ([amc.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/api/src/db/schema/amc.ts), [amc-ops.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/api/src/db/schema/amc-ops.ts)):**
  `amc_contracts`, `amc_contract_elevators`, `amc_visits` (`uq_amc_visit_contract_elevator_date_type`), `amc_packages`, `amc_contract_status_history`, `amc_contract_amendments`, `amc_renewal_followups`, `amc_billing_schedules`, `amc_reminder_logs`.
- **Inventory & Media & Mobile Infra ([inventory.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/api/src/db/schema/inventory.ts), [inventory-ops.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/api/src/db/schema/inventory-ops.ts), [media.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/api/src/db/schema/media.ts), [mobile.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/api/src/db/schema/mobile.ts)):**
  `items`, `warehouses`, `stock_balances` (`FOR UPDATE`), `stock_movements` (`idempotency_key` unique), `inventory_material_issues`, `inventory_material_returns`, `inventory_reservations`, `inventory_tools`, `media_assets`, `action_location_events`, `mobile_idempotency_keys`, `notification_user_devices`, `audit_logs`.

---

## 2. Duplicate Data Model Risks & Consolidation Policy

| Overlapping Area | Existing Tables | Risk Found | Phase 4 Decision / Rule |
| --- | --- | --- | --- |
| **Material Requests vs. Material Issues** | `task_material_requests` (`tasks-field.ts`) vs. `inventory_material_issues` & `inventory_material_returns` (`inventory-ops.ts`) | Two independent tables mutate `stock_balances` without cross-linking; `task_material_requests` lacks `inventory_material_issue_id` and skips reservation/store verification. | Link `task_material_requests` via nullable `material_issue_id -> inventory_material_issues.id` and `reservation_id -> inventory_reservations.id` (or route stock deduction through unified Inventory issue ledger). **Do not** build a 3rd material system. |
| **Site Execution Visits vs. AMC Visits** | `task_site_visits` vs. `amc_visits` vs. `crm_site_visits` | Mobile creating separate execution tables would break Admin Web & reporting. | Execute ALL field visits on `tasks` + `task_site_visits`, and deterministically bi-directionally sync status/history to `amc_visits` & `service_complaints`. |
| **Service History Dual Insertion** | `elevator_service_history` written by both `tasks-field.repository.ts:1051` and `amc.repository.ts:1186` | If technician completes linked `task` AND supervisor calls `PATCH /amc/visits/:id`, two duplicate service history rows are inserted! | Add `task_id` & `amc_visit_id` nullable FKs + partial unique indexes (`uq_elevator_history_task`, `uq_elevator_history_amc_visit`) on `elevator_service_history` with `.onConflictDoNothing()`. |
| **Tools Allocation** | `inventory_tools` + `inventory_tool_assignments` vs. `employee_asset_allocations` | Minor overlap between IT/HR assets and field tools. | Keep field tools on `inventory_tools` / `inventory_tool_assignments` only. |

---

## 3. Proposed Missing Columns, Foreign Keys, Unique Indexes & Constraints

### 3.1 Proposed New Foreign Keys (Currently Bare UUIDs)
- `tasks`: add FKs (where non-null or safe) on `complaint_id -> service_complaints.id (SET NULL)`, `recurring_rule_id -> task_recurring_rules.id (SET NULL)`, `parent_task_id -> tasks.id (SET NULL)`.
- `amc_visits`: add FK `linked_task_id -> tasks.id (SET NULL)` + index `idx_amc_visits_linked_task`.
- `service_complaints`: add FK `amc_contract_id -> amc_contracts.id (SET NULL)` + `amc_visit_id -> amc_visits.id (SET NULL)`.
- `attendance_records`: add FKs `site_id -> sites.id (SET NULL)`, `task_id -> tasks.id (SET NULL)`.
- `media_assets` links: add optional FKs for `customers.profile_photo_media_id`, `customers.company_logo_media_id`, `amc_contracts.signed_document_media_id`.

### 3.2 Proposed New Partial Unique Indexes & Race Guards
1. **Single Open Site Visit Guard (`task_site_visits`):** `CREATE UNIQUE INDEX uq_task_site_visits_open_emp ON task_site_visits(task_id, employee_id) WHERE check_out_at IS NULL;` — eliminates double check-in race.
2. **Single Active Schedule Guard (`task_schedules`):** `CREATE UNIQUE INDEX uq_task_schedules_active_task ON task_schedules(task_id) WHERE is_active = true;`.
3. **Deduplicated Attachments & Dependencies:** `uq_task_attachments_task_media ON task_attachments(task_id, media_asset_id)` and `uq_task_dependencies_pair ON task_dependencies(task_id, depends_on_task_id)`.
4. **Grouped AMC Site Visits Deduplication:** Update `amc_visits` uniqueness to add a partial unique index for `grouped_site` visits (`CREATE UNIQUE INDEX uq_amc_visit_grouped_contract_date_type ON amc_visits(amc_contract_id, scheduled_date, visit_type) WHERE elevator_id IS NULL;`), fixing PostgreSQL `NULL != NULL` collision bypass.
5. **Mobile Push Device Deduplication (`notification_user_devices`):** Add partial unique index `uq_notif_devices_user_platform_device ON notification_user_devices(user_id, platform, device_id) WHERE device_id IS NOT NULL AND is_active = true;` and `uq_notif_devices_active_token ON notification_user_devices(push_token) WHERE push_token IS NOT NULL AND is_active = true;`.
6. **Number Generator Advisory Locks (Code fix, no DDL):** Add `SELECT pg_advisory_xact_lock(...)` in `generateNextTaskNumber(tx)` (`tasks.repository.ts:89`) and `createComplaint(tx)` (`tasks-field.repository.ts:1795`) to prevent concurrent `TASK-XXXX` / `CMP-XXXX` collisions.

### 3.3 Proposed Module A–D Missing Columns / Tables

| Target Table / New Table | Proposed Additions | Purpose |
| --- | --- | --- |
| **`service_complaints`** | Add `complaint_source` (enum/varchar), `complaint_category` (varchar), `amc_visit_id`, `sla_response_minutes`, `sla_resolution_minutes`, `first_responded_at`, `response_breached`, `resolution_breached`, `escalation_level`, `escalated_at`, `reopened_count`, `reopen_reason`, `verified_by_user_id`, `verified_at`, `closed_by_user_id`, `closed_at`, `deleted_at`; extend `complaint_status` enum via `pre-migrate-enums.ts` to add `'reopened'` (and optionally `'assigned'`). | Enables full complaint SLA tracking, source/category classification, AMC breakdown callout accounting, escalation, reopen, supervisor verification, and audit closure without building a duplicate module. |
| **`task_site_visits`** | Add `visit_status` (`checked_in \| in_progress \| paused \| completed \| checked_out`), `paused_at`, `total_paused_minutes`, `active_work_minutes`, `updated_at`, `deleted_at`; also wire atomic check-out `WHERE check_out_at IS NULL`. | Supports pause/resume tracking (excluding hold/travel delays from active wrench time) and optimistic safety. |
| **`task_material_requests`** | Add `material_issue_id`, `billing_disposition` (`covered_by_amc \| chargeable \| warranty \| internal`). | Unifies task material consumption with `inventory_material_issues` and AMC contract profitability/chargeability. |
| **`amc_defects` (Proposed New Table)** *(or `elevator_defects`)* | `id`, `elevator_id`, `site_id`, `amc_contract_id`, `amc_visit_id`, `task_id`, `checklist_item_id`, `severity`, `title`, `description`, `recommended_action`, `status` (`open \| quoted \| repair_scheduled \| resolved \| deferred`), `follow_up_task_id`, `photo_media_id`, `reported_by_employee_id`, audit timestamps. | Structured defect register surfaced directly from failed checklist items during PM/breakdown visits, allowing supervisors to schedule repairs without losing findings inside free-text notes. |
| **Optimistic Version & SQL `WHERE` Enforcement** | Add integer `version` (default `1`) OR enforce `AND updated_at = expectedUpdatedAt` directly inside SQL `UPDATE ... WHERE` on `tasks`, `amc_visits`, `service_complaints` (plus `updated_at` on `task_schedules`, `task_progress_updates`, `task_checklist_items`). | Eliminates JS read-then-write TOCTOU window between `assertTaskNotStale` and `UPDATE`. |

---

## 4. Concurrency, Idempotency & Business Logic Bugs to Fix in Code

1. **`mobile_idempotency_keys` Middleware Post-Commit Bug (`idempotency.ts`):**
   - Currently `res.json` fires `void persistResponse(...)` asynchronously after responding, and `res.on('close')` deletes `in_progress` keys if the client disconnects even after a DB transaction committed. Must await idempotency persistence synchronously before sending HTTP response (or store idempotency completion inside domain TX) and avoid deleting committed keys on disconnect.
2. **Stock Ledger Concurrency (`tasks-field.repository.ts:1258-1410`, `inventory-ops.repository.ts:868`):**
   - Add `SELECT ... FOR UPDATE` on `task_material_requests`, `inventory_material_issues`, `inventory_material_returns`, and `inventory_reservations`, pass deterministic `idempotencyKey` into `applyStockMovementInTx`, handle `damagedQty` stock accounting, and block material consumption on `verified`/`cancelled` tasks.
3. **AMC Auto-Dispatch & Sync Fixes:**
   - Update `generateDueRecurringAndAmcTasks` to include `'assigned'` visits alongside `'scheduled'`/`'rescheduled'`, honor `amcSettings.autoDispatchTaskDaysBefore` instead of hardcoded 7 days, copy `amcContracts.checklistTemplateId` (and fallback `amcPackages.defaultChecklistItems`) onto auto-dispatched tasks, and fix `/dashboard/my` `activeVisitStatuses` to include `'assigned'`.
   - Enforce bidirectional sync: Task (`approved`/`verified`/`reopened`/`cancelled`) <-> `amcVisits` <-> `serviceComplaints`; `assignAndDispatchVisit` re-assignment updates `task_assignments` & `task_schedules`.
4. **Notification Scheduler Multi-Instance Lock:**
   - Wrap `notificationSchedulerService.runTick()` schedule claims and retry delivery sweeps in `pg_advisory_xact_lock` / `FOR UPDATE SKIP LOCKED`.
