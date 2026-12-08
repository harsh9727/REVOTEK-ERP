# Database & Migration Mobile Readiness Audit — Revotek Employee App

**Audit Scope:** Drizzle ORM schema, PostgreSQL migrations, existing relationships, indexes, unique constraints, cascades, and evaluation of proposed mobile tables.  
**Verification Basis:** `apps/api/src/db/schema/*.ts`, `apps/api/src/db/migrations/meta/_journal.json`, and live PostgreSQL inspection (`revotek_erp`: `34` migrations applied in `drizzle.__drizzle_migrations`, `213` public tables).

---

## 1. Existing Database & Migration State

- **Migrations Verified:** `34` Drizzle migrations (`0000_greedy_cyclops.sql` through `0033_harsh_nomad.sql`) confirmed applied in `drizzle.__drizzle_migrations`.
- **Legacy Note:** `guidance_*` tables (`15` tables created by migration `0033_harsh_nomad.sql`) remain physically in PostgreSQL (`213` tables total), while the current Guidance Book (`packages/shared/src/guidance/guidance-book.ts`) is code-backed without runtime dependency on those tables.

---

## 2. Core Existing Tables Supporting Mobile App

| Domain | Tables | Key FKs, Ownership & Cascades | Indexes & Unique Constraints |
|---|---|---|---|
| **Identity & Sessions** (`identity.ts`) | `users`, `user_sessions`, `password_reset_tokens`, `roles`, `user_roles`, `role_permissions`, `permissions`, `login_events` | `user_sessions.user_id -> users.id` (`cascade`), `revoked_by_user_id -> users.id` (`set null`). Supports `device_type`, `device_label`, `token_hash`, `csrf_token`, `expires_at`, `last_seen_at`, `revoked_at`. | `user_sessions.token_hash` (unique); `users.email` (unique). |
| **Employee Ownership** (`hr.ts`) | `employees`, `departments`, `designations`, `employee_documents`, `performance_reviews`, `hr-lifecycle` tables | `employees.user_id -> users.id` (`set null`, unique). `employees.department_id -> departments.id` (`restrict`). `reporting_manager_id` & `assigned_shift_id` are UUIDs **without FK constraints**. | `employees.employee_code` (unique), `employees.user_id` (unique), `idx_employees_*`. |
| **Attendance & Leave** (`attendance.ts`) | `attendance_records`, `attendance_correction_requests`, `shifts`, `shift_change_requests`, `holidays`, `leave_types`, `leave_balances`, `leave_balance_transactions`, `leave_requests` | All child records FK to `employees.id` (`cascade`). `attendance_records.site_id` & `task_id` are bare UUIDs **without FK constraints**. | `uq_attendance_employee_date` (`employee_id, attendance_date`); `uq_leave_balance_emp_type_year`. |
| **Tasks & Field Service** (`tasks.ts`, `tasks-field.ts`) | `tasks`, `task_assignments`, `task_assignment_history`, `task_status_history`, `task_comments`, `task_attachments`, `task_site_visits`, `task_progress_updates`, `task_checklists`, `task_checklist_items`, `task_material_requests`, `task_customer_confirmations`, `task_audit_logs`, `service_complaints` | `task_assignments` PK `(task_id, employee_id)` (`cascade`). `task_site_visits` FKs to `tasks`, `employees`, `task_schedules`, `attendance_records`, `media_assets` (`checkInLat/Lng`, `checkOutLat/Lng`). `task_audit_logs` stores `location_lat/lng`. | `tasks.task_number` (unique), `service_complaints.complaint_number` (unique), `idx_task_assignments_employee_id`. |
| **AMC & Customers** (`amc.ts`, `amc-ops.ts`, `customers.ts`) | `amc_contracts`, `amc_contract_elevators`, `amc_visits`, `amc_packages`, `customers`, `customer_contacts`, `sites`, `elevators`, `elevator_service_history` | `amc_contract_elevators` PK `(amc_contract_id, elevator_id)` (`cascade`). `amc_visits.amc_contract_id -> amc_contracts.id` (`cascade`); `linked_task_id` has **no FK**. `sites` lacks `latitude`/`longitude`. | `amc_visits.visit_number` (unique), `uq_amc_visit_contract_elevator_date_type`. |
| **Payroll** (`payroll.ts`) | `salary_structures`, `salary_advances`, `employee_loans`, `payroll_runs`, `payroll_attendance_reviews`, `payroll_items` | `payroll_items.employee_id -> employees.id` (`restrict`). Other tables cascade. | `uq_payroll_item_emp_month` (`employee_id, payroll_month`). |
| **Documents & Media** (`media.ts`, `dms.ts`, `documents.ts`) | `media_assets`, `dms_documents`, `dms_document_versions`, `dms_document_permissions`, `dms_document_shares`, `commercial_documents` | `media_assets` tracks `owner_user_id`, `category`, `delivery_type`, `related_entity_type`, `related_entity_id`. | `dms_*` indexed by owner, category, folder, status. |
| **Notifications & Devices** (`notifications.ts`, `notifications-ops.ts`) | `notifications`, `notification_recipients`, `notification_preferences`, `notification_user_devices`, `notification_delivery_logs`, `notification_rules`, `notification_schedules`, `notification_settings` | `notification_user_devices.user_id -> users.id` (`cascade`); `platform` enum `'web_push' \| 'android' \| 'ios'`, `push_token`, `app_version`, `is_active`, `last_seen_at`, `revoked_at`. | `idx_notif_devices_user_active` (`user_id, is_active`). |

---

## 3. Evaluation of Proposed Mobile Tables (Do Not Duplicate Existing Tables!)

| Proposed Table | Verdict | Evidence & Justification |
|---|---|---|
| `mobile_sessions` | **DO NOT CREATE — REUSE `user_sessions`** | `user_sessions` (`identity.ts:131-155`) already has `device_type`, `device_label`, `token_hash`, `expires_at`, `last_seen_at`, `revoked_at`, `ip_address`, `user_agent`. Add nullable `refresh_token_hash`, `refresh_expires_at`, and `device_id` directly to `user_sessions` instead of duplicating auth sessions. |
| `mobile_devices` | **EVALUATE / MERGE INTO `notification_user_devices` OR LIGHTWEIGHT TABLE** | `notification_user_devices` (`notifications-ops.ts:222-244`) already stores `user_id`, `platform ('android'\|'ios'\|'web_push')`, `device_label`, `push_token`, `app_version`, `is_active`, `last_seen_at`. Adding `device_identifier` (`varchar(128)`), `os_version`, and `device_model` to `notification_user_devices` (or creating `user_devices` linked from both `user_sessions` and `notification_user_devices`) avoids maintaining two device registries. |
| `task_location_events` (or `action_location_events`) | **JUSTIFIED (CREATE ONE UNIFIED EVENT TABLE)** | `attendance_records` and `task_site_visits` only hold bare `lat/lng`. A dedicated `action_location_events` / `task_location_events` table cleanly stores `ATTENDANCE_CHECK_IN`, `ATTENDANCE_CHECK_OUT`, `TASK_START`, `VISIT_CHECK_IN`, `VISIT_CHECK_OUT`, `TASK_COMPLETION` with `accuracy_meters`, `captured_at`, `server_received_at`, `is_mock_location`, `provider`, `distance_from_site_meters`, `device_id`, and `client_event_id` without polluting 3 different operational tables. |
| `mobile_sync_logs` (Idempotency & Sync Audit) | **JUSTIFIED (OR `idempotency_keys` TABLE)** | Required if supporting offline queueing: stores `(user_id, client_mutation_id)` unique key, endpoint, request hash, `status ('processing'\|'completed'\|'failed')`, response payload/resource ID, and conflict metadata so retries never create duplicate attendance punches, progress updates, or comments. |
| `mobile_app_versions` | **OPTIONAL / REUSE `system_settings` FIRST** | A whole table is overkill until multi-channel forced upgrades are needed; storing `mobileMinAndroidVersion`, `mobileMinIosVersion`, `mobileLatestVersion`, `forceUpdate` inside `system_settings` (`admin/public-config`) reuses existing infrastructure with zero migration overhead. Create a table only if per-build release notes/rollout %, or phased rollouts are required. |

---

## 4. Genuine Additive Database Changes Needed Before Mobile Launch

1. **Extend `user_sessions`:** Add `refresh_token_hash` (unique nullable `varchar(128)`), `refresh_expires_at` (`timestamptz`), and `device_fingerprint_id` (`varchar(128)`) for rotating mobile refresh tokens.
2. **Extend `sites` (`customers.ts:142-176`):** Add nullable `latitude` (`numeric(10,7)`), `longitude` (`numeric(10,7)`), and `geofence_radius_meters` (`integer`, default `200`) to enable site arrival validation and map navigation.
3. **Extend `notification_user_devices`:** Add `device_id` (`varchar(128)`), `os_version` (`varchar(40)`), `device_model` (`varchar(80)`) and unique index on `(user_id, platform, device_id)` where `device_id IS NOT NULL` to prevent stale duplicate push tokens on reinstall.
4. **Create `action_location_events` (or `task_location_events`):** Stores action-scoped GPS telemetry (`ATTENDANCE_CHECK_IN`, `ATTENDANCE_CHECK_OUT`, `TASK_START`, `VISIT_CHECK_IN`, `VISIT_CHECK_OUT`, `TASK_COMPLETION`) with `accuracy_meters`, `captured_at`, `server_received_at`, `is_mock_location`, `provider`, and `client_event_id`.
5. **Create `mobile_idempotency_keys` (or `mobile_sync_logs`):** Unique `(user_id, idempotency_key)` for offline retry safety.
6. **Optional New Feature Tables (Only If Product Scope Requires Them):**
   - `company_announcements` & `announcement_reads` (if Announcements screen is in scope).
   - `hr_employee_requests` (if general HR letters/NOC/requests are in scope).
   - Add `updated_at` / index on `tasks` query responses and FK integrity on `attendance_records.site_id` / `task_id` and `amc_visits.linked_task_id`.
