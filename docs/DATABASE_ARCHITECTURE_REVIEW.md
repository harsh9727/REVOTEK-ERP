# Database Architecture Review

Audit date: 2026-12-12. Code audited: commit `015d58a`.

The figures come from a scratch PostgreSQL 19 database built by running the repository's 37 migrations on an empty server. The development and production databases were not inspected, so drift, bad data or missing migrations there are unknown.

## 1. Summary

| Measure | Value |
|---|---|
| Tables | 220 (205 used by code, 15 leftover `guidance_*`) |
| Columns | 3,578 |
| Enum types | 122 |
| Foreign keys | 524: 161 cascade, 300 set null, 63 restrict or no action |
| Unique indexes, apart from primary keys | 146 (116 of them unique constraints) |
| Indexes in total | 679 |
| CHECK constraints | **0** |
| Foreign-key columns without a leading index | 336 |
| uuid `*_id` columns without a foreign key | 132 |
| Float columns | 0. Money and quantity use `numeric` |
| Soft-deleted tables | 30 |

**Assessment.** The design is sound: uuid keys, typed enums, exact money, history tables, unique document numbers, and a partial unique index that prevents two active tasks per AMC visit. The weak point is that almost every business limit lives only in application code, and several of those checks are missing or can be raced.

## 2. Structure

```mermaid
erDiagram
  customers ||--o{ sites : has
  sites ||--o{ elevators : has
  customers ||--o{ amc_contracts : signs
  amc_contracts ||--o{ amc_contract_elevators : covers
  elevators ||--o{ amc_contract_elevators : covered
  amc_contracts ||--o{ amc_visits : schedules
  amc_contracts ||--o{ amc_billing_schedules : bills
  amc_visits ||--o| tasks : creates
  customers ||--o{ commercial_documents : receives
  commercial_documents ||--o{ customer_payments : paid_by
  employees ||--o{ attendance_records : punches
  employees ||--o{ leave_requests : asks
  employees ||--o{ payroll_items : paid
  payroll_runs ||--o{ payroll_items : contains
  employees |o--o| users : signs_in
  users ||--o{ user_roles : has
  roles ||--o{ role_permissions : grants
  tasks ||--o{ task_assignments : assigned
  employees ||--o{ task_assignments : does
  items ||--o{ stock_movements : moves
  warehouses ||--o{ stock_balances : holds
  purchase_requests ||--o{ purchase_orders : becomes
  purchase_orders ||--o{ goods_receipts : received
  suppliers ||--o{ supplier_invoices : bills
```

`commercial_documents` holds estimates, contracts, invoices and receipts. Finance sales invoices are the same table, so there is one store of invoices, but three code paths write to it with different rules (CD-06, CD-16, TA-16).

## 3. Integrity concerns

| ID | Severity | Concern |
|---|---|---|
| CD-02 | Critical | An invoice can be `paid` with `paid_amount` 0 and no payment row (reproduced) |
| SF-02 | Critical | Journal reversal leaves the opposite balance (reproduced) |
| SF-03 | High | Reversing an increase adjustment adds stock again (reproduced) |
| SF-05, SF-06 | High | Returns can exceed the issued quantity; receipts can exceed the order |
| TA-15 | High | Two invoices for one AMC milestone under parallel clicks (reproduced). No unique key prevents it |
| SF-17 | High | Expense amount and tax totals disagree after an edit (reproduced) |
| TA-01 | High | Editing one AMC contract cancels visits of another (reproduced) |
| EN-05 | Medium | No CHECK constraints |
| EN-06 | Medium | 132 uuid links without a foreign key |
| EN-08 | Medium | Hard deletes cascade into history |
| CD-16, CD-18, TA-27 | Medium | Document numbers with different formats, or without locks |
| HR-15 | Medium | Unique keys include soft-deleted rows, so an archived employee's e-mail or code cannot be reused |

### Protections worth adding first

1. Partial unique indexes: one live invoice per AMC milestone, and one open site check-in per task and employee.
2. CHECK constraints: `paid_amount` between 0 and the total on `commercial_documents` and `supplier_invoices`, quantities above 0, end date not before start date.
3. Foreign keys on `amc_visits.linked_task_id`, `tasks.complaint_id`, `service_complaints.amc_contract_id`, `customer_payments.account_id`, `expenses.payroll_run_id` and `employees.reporting_manager_id`.

Each needs a check of existing data first. These are recommendations; no schema was changed.

### What cascades

The application soft-deletes most of these parents, so this applies to direct SQL or future hard deletes.

| Deleting a row in | Also deletes rows in |
|---|---|
| `employees` | `employee_documents`, `performance_reviews`, `attendance_records`, `leave_balances`, `leave_requests`, `task_assignments`, `employee_loans`, `salary_advances`, `salary_structures`, `payroll_attendance_reviews`, `employee_asset_allocations`, `employee_exits`, `employee_onboardings`, `employee_skills`, `onboarding_checklist_items`, `performance_goals`, `training_enrollments`, `attendance_correction_requests`, `leave_balance_transactions`, `shift_change_requests`, `field_team_members`, `task_site_visits`, `employee_requests` |
| `customers` | `customer_contacts`, `sites`, `crm_amc_opportunities`, `customer_activity_logs`, `customer_addresses`, `customer_documents`, `customer_status_history`, `finance_follow_ups` |
| `sites` | `elevators` |
| `elevators` | `elevator_service_history`, `amc_contract_elevators` |
| `amc_contracts` | `amc_contract_elevators`, `amc_visits`, `amc_billing_schedules`, `amc_contract_amendments`, `amc_contract_status_history`, `amc_renewal_followups` |
| `tasks` | `task_assignments`, `task_attachments`, `task_comments`, `task_status_history`, `task_assignment_history`, `task_dependencies`, `task_approvals`, `task_audit_logs`, `task_checklists`, `task_customer_confirmations`, `task_material_requests`, `task_progress_updates`, `task_schedules`, `task_site_visits` |
| `payroll_runs` | `payroll_items` |
| `leave_types` | `leave_balances`, `leave_balance_transactions` |
| `items` | `stock_balances` |
| `warehouses` | `stock_balances` |
| `media_assets` | `task_attachments` |
| `users` | `user_roles`, `user_sessions`, `notification_preferences`, `notifications`, `password_reset_tokens`, `dms_document_favorites`, `dms_document_shares`, `amc_reminder_logs`, `notification_recipients`, `notification_user_devices`, `report_exports`, `report_favorites`, `report_saved_filters`, `report_schedule_recipients`, `report_schedules`, `report_shares`, `access_request_grants`, `access_requests`, `user_invitations`, `guidance_favorites`, `action_location_events`, `mobile_idempotency_keys`, `user_refresh_tokens`, `employee_requests`, `employee_request_comments`, `announcement_reads` |
| `roles` | `role_permissions`, `user_roles`, `report_shares`, `access_request_grants` |
| `customer_payments` | `finance_payment_allocations` |
| `supplier_payments` | `finance_supplier_payment_allocations` |
| `finance_journal_entries` | `finance_journal_lines` |
| `purchase_orders` | `purchase_order_items`, `purchase_order_revisions` |
| `goods_receipts` | `goods_receipt_items` |

## 4. Migration status

| Check | Result |
|---|---|
| Migrations | 37 files, `0000` to `0036_phase3c_ess_extensions.sql`, in `apps/api/src/db/migrations/` |
| Run on an empty database | Success, then seed success |
| Every table and column in code exists in the database | Yes (3,331 code columns, none missing) |
| Extra in the database | 15 `guidance_*` tables with 247 columns, and 4 enums. The guidance module now uses static content in `packages/shared/src/guidance` |
| Drizzle snapshot `meta/0036_snapshot.json` | **Out of date** |

The snapshot still contains the 15 guidance tables and lacks:

- tables `action_location_events`, `announcement_reads`, `company_announcements`, `employee_request_comments`, `employee_requests`, `mobile_idempotency_keys`, `user_refresh_tokens`;
- `sites.latitude`, `longitude`, `geofence_radius_meters`;
- `user_sessions.device_id`, `refresh_token_hash`, `refresh_expires_at`, `last_refreshed_at`;
- `notification_user_devices.device_id`, `os_version`, `device_model`;
- indexes including `uq_tasks_active_amc_visit`.

The last three migrations add these objects, but the snapshots saved with them were not updated. A database built from the migrations is correct, but `pnpm db:generate` stops and asks whether new tables are renames of guidance tables.

**Avoid `db:generate` and `db:push` until the snapshot is repaired.** `db:push` compares the code with the live database, so it can be expected to propose dropping the guidance tables and any data in them. It was not run.

`db:migrate` first runs `apps/api/src/db/pre-migrate-enums.ts`. Deployments should use that script and not call `drizzle-kit migrate` alone.

## 5. Performance

- 336 foreign-key columns have no index that starts with them. Small tables do not need one. Start with columns used in filters on tasks, stock movements, payments and audit logs.
- Reports, dashboards and the DMS list load whole tables into Node and filter there (RN-27, CD-31, TA-37). Indexes will not fix that.
- The pool has 10 connections, a 30 s statement timeout and a 3 s connect timeout (`apps/api/src/db/index.ts`).

## 6. Backup

The application makes no backup. The Backups screen only records rows that claim success (AD-01). Whether the database host takes its own backups could not be checked and should be confirmed now.

## 7. Tables

"Key columns" shows enum, amount, number, code and date columns, up to nine. "Foreign keys" leaves out the created, updated, deleted and archived-by columns.

### `apps/api/src/db/schema/admin.ts` (7)

| Table | Columns | Key columns | Unique on | Foreign keys |
|---|---|---|---|---|
| `approval_workflows` | 15 | `workflow_code`, `approver_role_code`, `min_amount_threshold`, `max_amount_threshold` | workflow_code | `department_id` → departments |
| `user_invitations` | 10 | `status` | token_hash | `invited_by_user_id` → users<br>`user_id` → users (cascade) |
| `access_requests` | 27 | `request_number`, `request_type`, `target_permission_code`, `status` | request_number | `admin_decider_user_id` → users<br>`ceo_decider_user_id` → users<br>`manager_approver_user_id` → users<br>`requester_employee_id` → employees<br>`requester_user_id` → users (cascade)<br>`target_department_id` → departments<br>`target_role_id` → roles |
| `access_request_grants` | 9 | `granted_permission_code` | - | `access_request_id` → access_requests (cascade)<br>`granted_role_id` → roles (cascade)<br>`user_id` → users (cascade) |
| `backup_history` | 18 | `backup_code`, `status` | backup_code | `initiated_by_user_id` → users<br>`restore_approved_by_user_id` → users<br>`restore_requested_by_user_id` → users |
| `security_events` | 12 | `severity` | - | `resolved_by_user_id` → users<br>`user_id` → users |
| `feature_flags` | 11 | - | feature_key | - |

### `apps/api/src/db/schema/amc-ops.ts` (6)

| Table | Columns | Key columns | Unique on | Foreign keys |
|---|---|---|---|---|
| `amc_packages` | 24 | `plan_type`, `default_billing_frequency`, `default_visit_frequency`, `default_price_per_elevator`, `default_tax_rate_percent` | code | - |
| `amc_contract_status_history` | 8 | `effective_date` | - | `amc_contract_id` → amc_contracts (cascade)<br>`changed_by_user_id` → users |
| `amc_contract_amendments` | 11 | `amendment_number`, `previous_value`, `new_value` | amendment_number | `amc_contract_id` → amc_contracts (cascade)<br>`changed_by_user_id` → users |
| `amc_renewal_followups` | 12 | `status`, `followup_date`, `proposed_value` | amc_contract_id | `amc_contract_id` → amc_contracts (cascade)<br>`owner_employee_id` → employees |
| `amc_billing_schedules` | 16 | `milestone_number`, `due_date`, `amount_before_tax`, `tax_rate_percent`, `tax_amount`, `total_amount`, `status` | amc_contract_id, milestone_number | `amc_contract_id` → amc_contracts (cascade)<br>`commercial_document_id` → commercial_documents |
| `amc_reminder_logs` | 8 | `trigger_date` | reminder_key | `recipient_user_id` → users (cascade) |

### `apps/api/src/db/schema/amc.ts` (3)

| Table | Columns | Key columns | Unique on | Foreign keys |
|---|---|---|---|---|
| `amc_contracts` | 52 | `contract_number`, `plan_type`, `billing_frequency`, `visit_frequency`, `start_date`, `end_date`, `contract_value`, `status`, `contract_type` | contract_number | `backup_technician_employee_id` → employees<br>`customer_id` → customers<br>`sales_owner_id` → employees<br>`site_id` → sites<br>`supervisor_employee_id` → employees<br>`technician_employee_id` → employees |
| `amc_contract_elevators` | 5 | `allocated_value` | - | `amc_contract_id` → amc_contracts (cascade)<br>`elevator_id` → elevators (cascade) |
| `amc_visits` | 25 | `scheduled_date`, `completed_date`, `status`, `visit_number`, `visit_group_code`, `visit_type`, `rescheduled_from_date` | visit_number; amc_contract_id, elevator_id, scheduled_date, visit_type | `amc_contract_id` → amc_contracts (cascade)<br>`assigned_employee_id` → employees<br>`elevator_id` → elevators |

### `apps/api/src/db/schema/attendance.ts` (9)

| Table | Columns | Key columns | Unique on | Foreign keys |
|---|---|---|---|---|
| `shifts` | 15 | `overtime_rate_multiplier` | code | - |
| `shift_change_requests` | 14 | `effective_date`, `status` | - | `current_shift_id` → shifts<br>`employee_id` → employees (cascade)<br>`requested_shift_id` → shifts<br>`reviewed_by_user_id` → users |
| `holidays` | 11 | `holiday_date`, `holiday_type` | - | `department_id` → departments |
| `attendance_records` | 27 | `attendance_date`, `status`, `check_in_lat`, `check_in_lng`, `check_out_lat`, `check_out_lng` | employee_id, attendance_date | `corrected_by_user_id` → users<br>`employee_id` → employees (cascade)<br>`shift_id` → shifts |
| `attendance_correction_requests` | 19 | `attendance_date`, `original_status`, `requested_status`, `status` | - | `attendance_record_id` → attendance_records<br>`employee_id` → employees (cascade)<br>`reviewed_by_user_id` → users |
| `leave_types` | 12 | - | code | - |
| `leave_balances` | 8 | `allocated_days`, `used_days` | employee_id, leave_type_id, year | `employee_id` → employees (cascade)<br>`leave_type_id` → leave_types (cascade) |
| `leave_balance_transactions` | 12 | `delta_days`, `balance_after` | - | `employee_id` → employees (cascade)<br>`leave_balance_id` → leave_balances (cascade)<br>`leave_type_id` → leave_types (cascade) |
| `leave_requests` | 22 | `start_date`, `end_date`, `total_days`, `status` | - | `employee_id` → employees (cascade)<br>`leave_type_id` → leave_types<br>`manager_approved_by_user_id` → users<br>`reviewed_by_user_id` → users<br>`supporting_media_id` → media_assets |

### `apps/api/src/db/schema/audit.ts` (1)

| Table | Columns | Key columns | Unique on | Foreign keys |
|---|---|---|---|---|
| `audit_logs` | 14 | - | - | `actor_user_id` → users |

### `apps/api/src/db/schema/crm-ops.ts` (9)

| Table | Columns | Key columns | Unique on | Foreign keys |
|---|---|---|---|---|
| `crm_service_catalogue` | 11 | `category`, `default_price_reference` | code; name | - |
| `crm_lost_reasons` | 6 | - | code | - |
| `crm_enquiries` | 26 | `enquiry_number`, `enquiry_date`, `enquiry_type`, `building_type`, `budget`, `expected_requirement_date`, `priority`, `stage` | enquiry_number | `assigned_employee_id` → employees<br>`customer_id` → customers<br>`interested_service_id` → crm_service_catalogue<br>`lead_id` → leads |
| `crm_opportunities` | 25 | `opportunity_number`, `service_category`, `estimated_value`, `expected_closing_date`, `stage` | opportunity_number | `assigned_employee_id` → employees<br>`customer_id` → customers<br>`enquiry_id` → crm_enquiries<br>`lead_id` → leads<br>`service_catalogue_id` → crm_service_catalogue |
| `crm_opportunity_history` | 7 | - | - | `changed_by_user_id` → users<br>`opportunity_id` → crm_opportunities (cascade) |
| `crm_site_visits` | 28 | `visit_number`, `visit_date`, `purpose`, `status` | visit_number | `assigned_employee_id` → employees<br>`customer_id` → customers<br>`enquiry_id` → crm_enquiries<br>`lead_id` → leads<br>`opportunity_id` → crm_opportunities<br>`site_id` → sites<br>`supporting_employee_id` → employees |
| `crm_communications` | 17 | `communication_type` | - | `attachment_media_id` → media_assets<br>`author_user_id` → users<br>`customer_id` → customers<br>`employee_id` → employees<br>`enquiry_id` → crm_enquiries<br>`lead_id` → leads<br>`opportunity_id` → crm_opportunities |
| `crm_amc_opportunities` | 21 | `opportunity_number`, `current_expiry_date`, `expected_amount`, `next_follow_up_date`, `status` | opportunity_number | `assigned_employee_id` → employees<br>`customer_id` → customers (cascade)<br>`elevator_id` → elevators<br>`existing_contract_id` → amc_contracts<br>`renewed_contract_id` → amc_contracts<br>`site_id` → sites |
| `crm_activity_logs` | 10 | - | - | `actor_user_id` → users |

### `apps/api/src/db/schema/crm.ts` (3)

| Table | Columns | Key columns | Unique on | Foreign keys |
|---|---|---|---|---|
| `lead_sources` | 8 | - | name; code | - |
| `leads` | 41 | `lead_number`, `requirement_type`, `estimated_value`, `stage`, `next_follow_up_date`, `lead_date`, `whatsapp_number`, `customer_type`, `postal_code` | lead_number | `assigned_employee_id` → employees<br>`department_id` → departments<br>`source_id` → lead_sources |
| `lead_follow_ups` | 21 | `follow_up_type`, `status`, `next_follow_up_date` | - | `assigned_employee_id` → employees<br>`lead_id` → leads (cascade) |

### `apps/api/src/db/schema/customers-ops.ts` (4)

| Table | Columns | Key columns | Unique on | Foreign keys |
|---|---|---|---|---|
| `customer_addresses` | 16 | `address_type`, `postal_code` | - | `customer_id` → customers (cascade) |
| `customer_status_history` | 7 | - | - | `changed_by_user_id` → users<br>`customer_id` → customers (cascade) |
| `customer_documents` | 16 | `document_code`, `category`, `expiry_date`, `status` | document_code | `customer_id` → customers (cascade)<br>`elevator_id` → elevators<br>`media_asset_id` → media_assets<br>`site_id` → sites |
| `customer_activity_logs` | 10 | - | - | `actor_user_id` → users<br>`customer_id` → customers (cascade) |

### `apps/api/src/db/schema/customers.ts` (5)

| Table | Columns | Key columns | Unique on | Foreign keys |
|---|---|---|---|---|
| `customers` | 42 | `customer_code`, `customer_type`, `customer_status`, `whatsapp_number`, `postal_code`, `registration_date` | customer_code | `account_manager_employee_id` → employees<br>`source_lead_id` → leads |
| `customer_contacts` | 21 | `whatsapp_number`, `contact_code` | - | `customer_id` → customers (cascade) |
| `sites` | 30 | `site_code`, `postal_code`, `latitude`, `longitude` | site_code | `customer_id` → customers (cascade)<br>`site_manager_employee_id` → employees |
| `elevators` | 25 | `elevator_code`, `serial_number`, `elevator_type`, `drive_type`, `installation_date`, `warranty_expiry_date`, `status`, `warranty_start_date` | elevator_code | `site_id` → sites (cascade) |
| `elevator_service_history` | 11 | `service_date` | - | `elevator_id` → elevators (cascade)<br>`technician_employee_id` → employees |

### `apps/api/src/db/schema/dms.ts` (10)

| Table | Columns | Key columns | Unique on | Foreign keys |
|---|---|---|---|---|
| `dms_categories` | 18 | - | code | `parent_id` → dms_categories |
| `dms_folders` | 15 | `module_scope` | - | `category_id` → dms_categories<br>`department_id` → departments<br>`parent_id` → dms_folders |
| `dms_documents` | 45 | `document_number`, `related_module`, `current_version_number`, `document_date`, `expiry_date`, `status` | document_number | `amc_contract_id` → amc_contracts<br>`approved_by_user_id` → users<br>`category_id` → dms_categories<br>`commercial_document_id` → commercial_documents<br>`current_media_asset_id` → media_assets<br>`customer_id` → customers<br>`department_id` → departments<br>`elevator_id` → elevators<br>`employee_id` → employees<br>and 4 more |
| `dms_document_versions` | 16 | `version_number`, `version_status` | document_id, version_number | `document_id` → dms_documents (cascade)<br>`media_asset_id` → media_assets<br>`uploaded_by_user_id` → users |
| `dms_document_approvals` | 12 | `step_number`, `assigned_role_code`, `action` | - | `acted_by_user_id` → users<br>`assigned_approver_user_id` → users<br>`document_id` → dms_documents (cascade)<br>`version_id` → dms_document_versions |
| `dms_document_permissions` | 19 | `grantee_type`, `grantee_code` | - | `document_id` → dms_documents (cascade)<br>`granted_by_user_id` → users<br>`revoked_by_user_id` → users |
| `dms_document_shares` | 19 | `recipient_role_code` | - | `document_id` → dms_documents (cascade)<br>`recipient_department_id` → departments (cascade)<br>`recipient_user_id` → users (cascade)<br>`revoked_by_user_id` → users<br>`shared_by_user_id` → users |
| `dms_document_favorites` | 4 | - | document_id, user_id | `document_id` → dms_documents (cascade)<br>`user_id` → users (cascade) |
| `dms_document_expiry_logs` | 5 | `expiry_date` | document_id, reminder_interval_days, expiry_date | `document_id` → dms_documents (cascade) |
| `dms_activity_logs` | 10 | - | - | `actor_user_id` → users<br>`document_id` → dms_documents (cascade) |

### `apps/api/src/db/schema/documents.ts` (2)

| Table | Columns | Key columns | Unique on | Foreign keys |
|---|---|---|---|---|
| `commercial_documents` | 49 | `document_number`, `document_type`, `issue_date`, `due_date`, `status`, `subtotal_amount`, `tax_amount`, `total_amount`, `paid_amount` | document_number | `approved_by_user_id` → users<br>`customer_id` → customers<br>`lead_id` → leads<br>`sales_employee_id` → employees<br>`site_id` → sites |
| `commercial_document_items` | 17 | `quantity`, `unit_price`, `tax_rate_percent`, `line_subtotal`, `line_tax`, `line_total`, `hsn_sac_code`, `unit_code`, `discount_percent` | - | `document_id` → commercial_documents (cascade) |

### `apps/api/src/db/schema/ess.ts` (4)

| Table | Columns | Key columns | Unique on | Foreign keys |
|---|---|---|---|---|
| `employee_requests` | 17 | `request_number` | request_number | `attachment_media_id` → media_assets<br>`employee_id` → employees (cascade)<br>`reviewed_by_user_id` → users<br>`user_id` → users (cascade) |
| `employee_request_comments` | 6 | - | - | `attachment_media_id` → media_assets<br>`author_user_id` → users (cascade)<br>`request_id` → employee_requests (cascade) |
| `company_announcements` | 17 | `target_role_code` | - | `attachment_media_id` → media_assets<br>`target_department_id` → departments |
| `announcement_reads` | 4 | - | announcement_id, user_id | `announcement_id` → company_announcements (cascade)<br>`user_id` → users (cascade) |

### `apps/api/src/db/schema/finance-ops.ts` (19)

| Table | Columns | Key columns | Unique on | Foreign keys |
|---|---|---|---|---|
| `finance_settings` | 38 | `company_state_code`, `currency_code`, `default_gst_rate_percent`, `level1_approval_limit`, `level2_approval_limit` | config_key | - |
| `finance_account_groups` | 8 | - | code; name | - |
| `finance_accounts` | 18 | `account_number`, `ifsc_code`, `opening_balance` | code | `group_id` → finance_account_groups |
| `finance_incomes` | 35 | `income_number`, `income_date`, `project_code`, `amount`, `discount_amount`, `taxable_amount`, `gst_rate_percent`, `cgst_amount`, `sgst_amount` | income_number | `account_id` → finance_accounts<br>`approved_by` → users<br>`customer_id` → customers<br>`invoice_document_id` → commercial_documents<br>`site_id` → sites |
| `finance_payment_allocations` | 10 | `allocated_amount`, `allocation_date` | - | `invoice_document_id` → commercial_documents<br>`payment_id` → customer_payments (cascade) |
| `finance_supplier_payment_allocations` | 10 | `allocated_amount`, `allocation_date` | - | `payment_id` → supplier_payments (cascade)<br>`supplier_invoice_id` → supplier_invoices |
| `finance_follow_ups` | 14 | `follow_up_date`, `next_follow_up_date` | - | `customer_id` → customers (cascade)<br>`supplier_id` → suppliers (cascade) |
| `finance_journal_entries` | 21 | `voucher_number`, `entry_date`, `total_debit`, `total_credit` | idempotency_key; voucher_number | `posted_by` → users |
| `finance_journal_lines` | 8 | `debit_amount`, `credit_amount` | - | `account_id` → finance_accounts<br>`customer_id` → customers<br>`journal_entry_id` → finance_journal_entries (cascade)<br>`supplier_id` → suppliers |
| `finance_bank_reconciliations` | 14 | `reconciliation_number`, `statement_from_date`, `statement_to_date`, `statement_closing_balance` | reconciliation_number | `account_id` → finance_accounts<br>`reconciled_by` → users |
| `finance_bank_reconciliation_lines` | 10 | `txn_date`, `debit_amount`, `credit_amount` | - | `matched_journal_entry_id` → finance_journal_entries<br>`reconciliation_id` → finance_bank_reconciliations (cascade) |
| `finance_tax_rates` | 13 | `hsn_sac_code`, `gst_rate_percent`, `cgst_percent`, `sgst_percent`, `igst_percent` | - | - |
| `finance_credit_debit_notes` | 25 | `note_number`, `note_date`, `taxable_amount`, `gst_rate_percent`, `cgst_amount`, `sgst_amount`, `igst_amount`, `total_amount` | note_number | `approved_by` → users<br>`customer_id` → customers<br>`original_invoice_document_id` → commercial_documents<br>`original_supplier_invoice_id` → supplier_invoices<br>`supplier_id` → suppliers |
| `finance_budgets` | 18 | `budget_number`, `project_code`, `allocated_amount` | budget_number | `approved_by` → users<br>`department_id` → departments |
| `finance_budget_revisions` | 8 | `previous_amount`, `new_amount` | - | `approved_by` → users<br>`budget_id` → finance_budgets (cascade) |
| `finance_recurring_templates` | 21 | `template_code`, `start_date`, `end_date`, `next_execution_date`, `amount`, `gst_rate_percent` | template_code | `customer_id` → customers<br>`supplier_id` → suppliers |
| `finance_recurring_logs` | 8 | `execution_date` | template_id, execution_date | `template_id` → finance_recurring_templates (cascade) |
| `finance_approval_requests` | 18 | `reference_number`, `approver_role_code`, `amount` | - | `assigned_user_id` → users<br>`decided_by` → users<br>`delegated_to_user_id` → users |
| `finance_reminder_logs` | 3 | - | reminder_key | - |

### `apps/api/src/db/schema/finance.ts` (4)

| Table | Columns | Key columns | Unique on | Foreign keys |
|---|---|---|---|---|
| `expense_categories` | 9 | - | name; code | - |
| `expenses` | 44 | `expense_number`, `expense_date`, `amount`, `status`, `discount_amount`, `taxable_amount`, `gst_rate_percent`, `gst_amount`, `cgst_amount` | expense_number | `category_id` → expense_categories<br>`customer_id` → customers<br>`department_id` → departments<br>`employee_id` → employees<br>`supplier_id` → suppliers<br>`supplier_invoice_id` → supplier_invoices |
| `customer_payments` | 24 | `receipt_number`, `payment_date`, `amount`, `payment_mode`, `allocated_amount`, `unallocated_amount`, `bank_charges` | receipt_number | `customer_id` → customers<br>`invoice_document_id` → commercial_documents |
| `supplier_payments` | 21 | `voucher_number`, `payment_date`, `amount`, `payment_mode`, `allocated_amount`, `unallocated_amount` | voucher_number | `supplier_id` → suppliers<br>`supplier_invoice_id` → supplier_invoices |

### `apps/api/src/db/schema/hr-lifecycle.ts` (12)

| Table | Columns | Key columns | Unique on | Foreign keys |
|---|---|---|---|---|
| `recruitment_jobs` | 14 | `job_code`, `status` | job_code | `department_id` → departments<br>`designation_id` → designations |
| `recruitment_candidates` | 16 | `applied_date`, `stage` | job_id, email | `job_id` → recruitment_jobs (cascade)<br>`linked_employee_id` → employees<br>`resume_media_id` → media_assets |
| `candidate_interviews` | 13 | `status` | - | `candidate_id` → recruitment_candidates (cascade)<br>`interviewer_employee_id` → employees |
| `employee_onboardings` | 10 | - | employee_id | `employee_id` → employees (cascade) |
| `onboarding_checklist_items` | 16 | `due_date` | - | `assigned_to_user_id` → users<br>`completed_by_user_id` → users<br>`employee_id` → employees (cascade)<br>`onboarding_id` → employee_onboardings (cascade) |
| `employee_exits` | 22 | `resignation_date`, `status`, `outstanding_advance_amount`, `final_settlement_amount`, `relieving_letter_number`, `experience_letter_number` | - | `approved_by_user_id` → users<br>`employee_id` → employees (cascade) |
| `performance_goals` | 13 | `target_value`, `achieved_value`, `due_date` | - | `employee_id` → employees (cascade) |
| `skills` | 10 | - | name; code | - |
| `employee_skills` | 11 | `level`, `assessed_date` | employee_id, skill_id | `assessed_by_employee_id` → employees<br>`employee_id` → employees (cascade)<br>`skill_id` → skills (cascade) |
| `training_programs` | 14 | `scheduled_date`, `duration_hours` | code | `skill_id` → skills |
| `training_enrollments` | 13 | `certificate_issued_date`, `certificate_expiry_date` | program_id, employee_id | `certificate_media_id` → media_assets<br>`employee_id` → employees (cascade)<br>`program_id` → training_programs (cascade) |
| `employee_asset_allocations` | 23 | `allocation_number`, `serial_number`, `quantity`, `allocated_date`, `expected_return_date`, `returned_date`, `status` | allocation_number | `employee_id` → employees (cascade)<br>`issue_movement_id` → stock_movements<br>`item_id` → items<br>`return_movement_id` → stock_movements<br>`warehouse_id` → warehouses |

### `apps/api/src/db/schema/hr.ts` (5)

| Table | Columns | Key columns | Unique on | Foreign keys |
|---|---|---|---|---|
| `departments` | 11 | - | name; code | - |
| `designations` | 13 | - | code | `department_id` → departments |
| `employees` | 42 | `employee_code`, `employment_type`, `status`, `joining_date`, `exit_date`, `postal_code`, `probation_start_date`, `probation_end_date`, `confirmation_date` | employee_code; user_id; email | `department_id` → departments<br>`designation_id` → designations<br>`profile_media_id` → media_assets<br>`user_id` → users |
| `employee_documents` | 18 | `document_type`, `document_number`, `issued_date`, `expiry_date`, `verification_status` | - | `employee_id` → employees (cascade)<br>`media_asset_id` → media_assets<br>`verified_by_user_id` → users |
| `performance_reviews` | 19 | `review_date`, `status` | - | `employee_id` → employees (cascade)<br>`reviewer_employee_id` → employees |

### `apps/api/src/db/schema/identity.ts` (9)

| Table | Columns | Key columns | Unique on | Foreign keys |
|---|---|---|---|---|
| `users` | 21 | `status` | email; username | - |
| `roles` | 12 | - | code | - |
| `permissions` | 8 | - | code | - |
| `user_roles` | 4 | - | - | `role_id` → roles (cascade)<br>`user_id` → users (cascade) |
| `role_permissions` | 3 | - | - | `permission_id` → permissions (cascade)<br>`role_id` → roles (cascade) |
| `user_sessions` | 18 | - | token_hash; refresh_token_hash | `revoked_by_user_id` → users<br>`user_id` → users (cascade) |
| `user_refresh_tokens` | 9 | - | token_hash | `session_id` → user_sessions (cascade)<br>`user_id` → users (cascade) |
| `login_events` | 9 | `event_type` | - | `user_id` → users |
| `password_reset_tokens` | 11 | `token_type` | token_hash | `user_id` → users (cascade) |

### `apps/api/src/db/schema/inventory-ops.ts` (13)

| Table | Columns | Key columns | Unique on | Foreign keys |
|---|---|---|---|---|
| `inventory_material_issues` | 29 | `issue_number`, `issue_type`, `issue_date`, `status` | issue_number | `amc_contract_id` → amc_contracts<br>`complaint_id` → service_complaints<br>`customer_id` → customers<br>`department_id` → departments<br>`elevator_id` → elevators<br>`employee_id` → employees<br>`site_id` → sites<br>`task_id` → tasks<br>`warehouse_id` → warehouses |
| `inventory_material_issue_items` | 14 | `requested_quantity`, `approved_quantity`, `issued_quantity`, `used_quantity`, `returned_quantity`, `damaged_quantity`, `unit_cost`, `serial_number`, `batch_number` | - | `item_id` → items<br>`material_issue_id` → inventory_material_issues (cascade)<br>`movement_id` → stock_movements |
| `inventory_material_returns` | 17 | `return_number`, `return_date`, `status` | return_number | `employee_id` → employees<br>`material_issue_id` → inventory_material_issues<br>`warehouse_id` → warehouses |
| `inventory_material_return_items` | 10 | `used_quantity`, `return_quantity`, `condition`, `serial_number` | - | `issue_item_id` → inventory_material_issue_items<br>`item_id` → items<br>`material_return_id` → inventory_material_returns (cascade)<br>`movement_id` → stock_movements |
| `inventory_stock_transfers` | 18 | `transfer_number`, `transfer_date`, `status` | transfer_number | `destination_warehouse_id` → warehouses<br>`source_warehouse_id` → warehouses |
| `inventory_stock_transfer_items` | 11 | `transfer_quantity`, `received_quantity`, `damaged_quantity`, `shortage_quantity`, `serial_number`, `batch_number` | - | `item_id` → items<br>`transfer_id` → inventory_stock_transfers (cascade) |
| `inventory_stock_adjustments` | 20 | `adjustment_number`, `system_quantity`, `physical_quantity`, `difference_quantity`, `reason_code`, `status` | adjustment_number | `item_id` → items<br>`movement_id` → stock_movements<br>`warehouse_id` → warehouses |
| `inventory_reservations` | 17 | `reservation_number`, `expected_usage_date`, `expiry_date`, `status` | reservation_number | `customer_id` → customers<br>`elevator_id` → elevators<br>`site_id` → sites<br>`task_id` → tasks<br>`warehouse_id` → warehouses |
| `inventory_reservation_items` | 6 | `required_quantity`, `issued_quantity`, `released_quantity` | - | `item_id` → items<br>`reservation_id` → inventory_reservations (cascade) |
| `inventory_serial_batches` | 22 | `serial_number`, `batch_number`, `manufacturing_date`, `purchase_date`, `installation_date`, `warranty_start_date`, `warranty_end_date`, `status` | item_id, serial_number | `assigned_employee_id` → employees<br>`customer_id` → customers<br>`elevator_id` → elevators<br>`item_id` → items<br>`site_id` → sites<br>`supplier_id` → suppliers<br>`warehouse_id` → warehouses |
| `inventory_tools` | 21 | `tool_code`, `serial_number`, `purchase_date`, `purchase_cost`, `issue_date`, `expected_return_date`, `actual_return_date`, `next_maintenance_date`, `status` | tool_code | `assigned_employee_id` → employees<br>`warehouse_id` → warehouses |
| `inventory_tool_assignments` | 13 | `issued_date`, `expected_return_date`, `actual_return_date` | - | `employee_id` → employees<br>`tool_id` → inventory_tools (cascade)<br>`warehouse_id` → warehouses |
| `inventory_reminder_logs` | 6 | `trigger_date` | reminder_key | - |

### `apps/api/src/db/schema/inventory.ts` (6)

| Table | Columns | Key columns | Unique on | Foreign keys |
|---|---|---|---|---|
| `item_categories` | 11 | - | code; name | - |
| `units` | 7 | - | name; code | - |
| `warehouses` | 14 | `warehouse_type`, `contact_number` | name; code | - |
| `items` | 27 | `reorder_level`, `unit_cost`, `model_number`, `hsn_code`, `gst_rate_percent`, `min_stock`, `max_stock`, `selling_price`, `tracking_type` | sku | `category_id` → item_categories<br>`unit_id` → units |
| `stock_balances` | 9 | `quantity_on_hand`, `reserved_qty`, `damaged_qty`, `in_transit_qty`, `avg_unit_cost` | item_id, warehouse_id | `item_id` → items (cascade)<br>`warehouse_id` → warehouses (cascade) |
| `stock_movements` | 26 | `movement_number`, `movement_type`, `quantity`, `balance_after`, `unit_cost`, `serial_number`, `batch_number` | movement_number; idempotency_key | `item_id` → items<br>`target_warehouse_id` → warehouses<br>`task_id` → tasks<br>`warehouse_id` → warehouses |

### `apps/api/src/db/schema/media.ts` (1)

| Table | Columns | Key columns | Unique on | Foreign keys |
|---|---|---|---|---|
| `media_assets` | 18 | - | public_id | `owner_user_id` → users |

### `apps/api/src/db/schema/mobile.ts` (2)

| Table | Columns | Key columns | Unique on | Foreign keys |
|---|---|---|---|---|
| `action_location_events` | 19 | `latitude`, `longitude`, `accuracy_meters`, `altitude_meters` | - | `employee_id` → employees<br>`site_id` → sites<br>`user_id` → users (cascade) |
| `mobile_idempotency_keys` | 12 | - | user_id, method, path, idempotency_key | `user_id` → users (cascade) |

### `apps/api/src/db/schema/notifications-ops.ts` (7)

| Table | Columns | Key columns | Unique on | Foreign keys |
|---|---|---|---|---|
| `notification_settings` | 27 | `default_priority` | config_key | - |
| `notification_templates` | 16 | `module`, `channel`, `language` | template_key, channel, language | - |
| `notification_rules` | 19 | `module`, `default_priority` | module, event_type | - |
| `notification_delivery_logs` | 19 | `channel`, `status` | idempotency_key | `notification_id` → notifications (cascade)<br>`recipient_user_id` → users |
| `notification_schedules` | 22 | `module`, `schedule_type`, `priority` | - | - |
| `notification_job_runs` | 10 | - | - | `schedule_id` → notification_schedules |
| `notification_user_devices` | 16 | `platform` | - | `user_id` → users (cascade) |

### `apps/api/src/db/schema/notifications.ts` (4)

| Table | Columns | Key columns | Unique on | Foreign keys |
|---|---|---|---|---|
| `notifications` | 22 | `category`, `severity`, `priority` | idempotency_key | `recipient_user_id` → users (cascade) |
| `notification_recipients` | 10 | - | notification_id, user_id | `notification_id` → notifications (cascade)<br>`user_id` → users (cascade) |
| `notification_reminder_logs` | 7 | `trigger_date` | reminder_key | - |
| `notification_preferences` | 30 | - | user_id | `user_id` → users (cascade) |

### `apps/api/src/db/schema/payroll.ts` (6)

| Table | Columns | Key columns | Unique on | Foreign keys |
|---|---|---|---|---|
| `salary_structures` | 22 | `basic_pay`, `hra`, `allowances`, `pf_deduction`, `esi_deduction`, `professional_tax`, `bank_account_number`, `ifsc_code`, `uan_number` | employee_id | `employee_id` → employees (cascade) |
| `salary_advances` | 13 | `advance_number`, `advance_date`, `amount`, `recovered_amount`, `recovery_installment_amount` | advance_number | `employee_id` → employees (cascade) |
| `employee_loans` | 13 | `loan_number`, `disbursed_date`, `principal_amount`, `monthly_emi`, `remaining_balance` | loan_number | `employee_id` → employees (cascade) |
| `payroll_runs` | 14 | `run_number`, `total_gross`, `total_deductions`, `total_net_pay`, `status` | run_number; payroll_month | - |
| `payroll_attendance_reviews` | 18 | `present_days`, `absent_days`, `half_days`, `paid_leaves`, `unpaid_leaves`, `weekly_offs`, `public_holidays` | payroll_month, employee_id | `employee_id` → employees (cascade) |
| `payroll_items` | 27 | `payable_days`, `gross_pay`, `statutory_deductions`, `advance_deduction`, `loan_emi_deduction`, `net_pay`, `payslip_number`, `present_days`, `absent_days` | employee_id, payroll_month; payslip_number | `employee_id` → employees<br>`payroll_run_id` → payroll_runs (cascade)<br>`salary_structure_id` → salary_structures |

### `apps/api/src/db/schema/purchases-ops.ts` (14)

| Table | Columns | Key columns | Unique on | Foreign keys |
|---|---|---|---|---|
| `purchase_request_items` | 11 | `requested_quantity`, `approved_quantity`, `ordered_quantity`, `estimated_unit_cost` | - | `item_id` → items<br>`purchase_request_id` → purchase_requests (cascade)<br>`unit_id` → units |
| `purchase_approvals` | 14 | `reference_number`, `approver_role_code`, `amount`, `decision` | - | `department_id` → departments |
| `purchase_rfqs` | 18 | `rfq_number`, `rfq_date`, `required_delivery_date`, `status` | rfq_number | `purchase_request_id` → purchase_requests<br>`warehouse_id` → warehouses |
| `purchase_rfq_items` | 7 | `quantity`, `unit_code` | - | `item_id` → items<br>`rfq_id` → purchase_rfqs (cascade) |
| `purchase_rfq_suppliers` | 9 | - | - | `rfq_id` → purchase_rfqs (cascade)<br>`supplier_id` → suppliers |
| `supplier_quotations` | 23 | `quotation_code`, `quotation_number`, `quotation_date`, `shipping_charges`, `additional_charges`, `total_amount`, `status` | quotation_code | `rfq_id` → purchase_rfqs<br>`supplier_id` → suppliers |
| `supplier_quotation_items` | 11 | `offered_quantity`, `unit_price`, `discount_percent`, `tax_rate`, `tax_amount`, `line_total` | - | `item_id` → items<br>`quotation_id` → supplier_quotations (cascade) |
| `quotation_comparisons` | 13 | `comparison_number` | comparison_number | `purchase_request_id` → purchase_requests<br>`rfq_id` → purchase_rfqs |
| `quotation_comparison_items` | 12 | `selected_quantity`, `unit_price`, `line_total` | - | `comparison_id` → quotation_comparisons (cascade)<br>`item_id` → items<br>`quotation_id` → supplier_quotations (cascade)<br>`quotation_item_id` → supplier_quotation_items (cascade)<br>`supplier_id` → suppliers |
| `purchase_order_revisions` | 9 | `revision_number`, `previous_total`, `new_total` | - | `purchase_order_id` → purchase_orders (cascade) |
| `purchase_budgets` | 16 | `budget_number`, `project_code`, `allocated_amount`, `status` | budget_number | `department_id` → departments |
| `purchase_budget_revisions` | 7 | `previous_amount`, `new_amount` | - | `budget_id` → purchase_budgets (cascade) |
| `supplier_evaluations` | 12 | `evaluation_date`, `overall_score` | - | `supplier_id` → suppliers (cascade) |
| `purchase_reminder_logs` | 6 | `trigger_date` | reminder_key | - |

### `apps/api/src/db/schema/purchases.ts` (8)

| Table | Columns | Key columns | Unique on | Foreign keys |
|---|---|---|---|---|
| `suppliers` | 32 | `supplier_code`, `pan_number`, `pin_code`, `bank_account_number`, `bank_ifsc_code`, `rating` | supplier_code | - |
| `purchase_requests` | 32 | `request_number`, `requested_date`, `required_by_date`, `status`, `request_type`, `priority`, `project_code`, `estimated_budget` | request_number | `amc_contract_id` → amc_contracts<br>`complaint_id` → service_complaints<br>`customer_id` → customers<br>`department_id` → departments<br>`elevator_id` → elevators<br>`requested_by_employee_id` → employees<br>`site_id` → sites<br>`task_id` → tasks<br>`warehouse_id` → warehouses |
| `purchase_orders` | 46 | `po_number`, `order_date`, `expected_date`, `status`, `subtotal_amount`, `tax_amount`, `total_amount`, `project_code`, `discount_amount` | po_number | `department_id` → departments<br>`purchase_request_id` → purchase_requests<br>`supplier_id` → suppliers<br>`warehouse_id` → warehouses |
| `purchase_order_items` | 16 | `ordered_quantity`, `received_quantity`, `unit_cost`, `tax_rate`, `line_total`, `hsn_code`, `discount_percent`, `discount_amount`, `taxable_amount` | - | `item_id` → items<br>`purchase_order_id` → purchase_orders (cascade) |
| `goods_receipts` | 18 | `grn_number`, `received_date`, `challan_number`, `status` | grn_number | `purchase_order_id` → purchase_orders<br>`supplier_id` → suppliers<br>`warehouse_id` → warehouses |
| `goods_receipt_items` | 14 | `received_quantity`, `ordered_quantity`, `accepted_quantity`, `rejected_quantity`, `damaged_quantity`, `pending_quantity`, `batch_number`, `unit_cost` | - | `goods_receipt_id` → goods_receipts (cascade)<br>`item_id` → items<br>`purchase_order_item_id` → purchase_order_items |
| `supplier_invoices` | 26 | `invoice_number`, `invoice_date`, `due_date`, `subtotal_amount`, `tax_amount`, `total_amount`, `paid_amount`, `status`, `discount_amount` | invoice_number | `grn_id` → goods_receipts<br>`purchase_order_id` → purchase_orders<br>`supplier_id` → suppliers |
| `purchase_returns` | 27 | `return_number`, `return_date`, `quantity`, `unit_cost`, `return_amount`, `reason_code`, `challan_number` | return_number | `grn_id` → goods_receipts<br>`item_id` → items<br>`purchase_order_id` → purchase_orders<br>`supplier_id` → suppliers<br>`supplier_invoice_id` → supplier_invoices<br>`warehouse_id` → warehouses |

### `apps/api/src/db/schema/reports.ts` (8)

| Table | Columns | Key columns | Unique on | Foreign keys |
|---|---|---|---|---|
| `report_definitions` | 27 | `category`, `report_type`, `visibility` | code | `department_id` → departments<br>`owner_user_id` → users |
| `report_favorites` | 4 | - | report_id, user_id | `report_id` → report_definitions (cascade)<br>`user_id` → users (cascade) |
| `report_saved_filters` | 8 | - | - | `report_id` → report_definitions (cascade)<br>`user_id` → users (cascade) |
| `report_shares` | 11 | `share_target_type` | - | `report_id` → report_definitions (cascade)<br>`shared_by_user_id` → users (cascade)<br>`target_department_id` → departments (cascade)<br>`target_role_id` → roles (cascade)<br>`target_user_id` → users (cascade) |
| `report_schedules` | 23 | `frequency`, `export_format` | - | `owner_user_id` → users (cascade)<br>`report_id` → report_definitions (cascade) |
| `report_schedule_recipients` | 7 | - | - | `schedule_id` → report_schedules (cascade)<br>`user_id` → users (cascade) |
| `report_executions` | 14 | `status` | idempotency_key | `executed_by_user_id` → users<br>`report_id` → report_definitions (cascade)<br>`schedule_id` → report_schedules |
| `report_exports` | 15 | `export_format`, `export_scope`, `status` | - | `execution_id` → report_executions (cascade)<br>`media_asset_id` → media_assets<br>`report_id` → report_definitions (cascade)<br>`requested_by_user_id` → users (cascade) |

### `apps/api/src/db/schema/system-settings.ts` (1)

| Table | Columns | Key columns | Unique on | Foreign keys |
|---|---|---|---|---|
| `system_settings` | 9 | - | key | - |

### `apps/api/src/db/schema/tasks-field.ts` (13)

| Table | Columns | Key columns | Unique on | Foreign keys |
|---|---|---|---|---|
| `service_complaints` | 21 | `complaint_number`, `severity`, `status` | complaint_number | `customer_id` → customers<br>`elevator_id` → elevators<br>`linked_task_id` → tasks<br>`site_id` → sites |
| `task_schedules` | 16 | `scheduled_date` | - | `dispatched_by_user_id` → users<br>`employee_id` → employees<br>`task_id` → tasks (cascade)<br>`team_id` → field_teams |
| `task_site_visits` | 30 | `check_in_lat`, `check_in_lng`, `check_out_lat`, `check_out_lng` | - | `attendance_record_id` → attendance_records<br>`check_in_photo_media_id` → media_assets<br>`employee_id` → employees (cascade)<br>`schedule_id` → task_schedules<br>`task_id` → tasks (cascade) |
| `task_progress_updates` | 15 | - | - | `employee_id` → employees<br>`site_visit_id` → task_site_visits<br>`task_id` → tasks (cascade)<br>`user_id` → users |
| `task_checklist_templates` | 10 | `task_type` | - | - |
| `task_checklist_template_items` | 6 | - | - | `template_id` → task_checklist_templates (cascade) |
| `task_checklists` | 5 | - | - | `task_id` → tasks (cascade)<br>`template_id` → task_checklist_templates |
| `task_checklist_items` | 11 | `status` | - | `checklist_id` → task_checklists (cascade)<br>`completed_by_employee_id` → employees<br>`photo_media_id` → media_assets |
| `task_material_requests` | 22 | `requested_qty`, `approved_qty`, `issued_qty`, `consumed_qty`, `returned_qty`, `damaged_qty`, `status` | - | `approved_by_user_id` → users<br>`issue_movement_id` → stock_movements<br>`issued_by_user_id` → users<br>`item_id` → items<br>`requested_by_employee_id` → employees<br>`requested_by_user_id` → users<br>`return_movement_id` → stock_movements<br>`task_id` → tasks (cascade)<br>`warehouse_id` → warehouses |
| `task_customer_confirmations` | 13 | - | - | `recorded_by_user_id` → users<br>`signature_media_id` → media_assets<br>`task_id` → tasks (cascade) |
| `task_recurring_rules` | 24 | `task_category`, `task_type`, `priority`, `frequency`, `start_date`, `end_date`, `next_run_date` | - | `amc_contract_id` → amc_contracts<br>`assigned_employee_id` → employees<br>`customer_id` → customers<br>`department_id` → departments<br>`elevator_id` → elevators<br>`site_id` → sites<br>`team_id` → field_teams |
| `task_approvals` | 6 | - | - | `actor_user_id` → users<br>`task_id` → tasks (cascade) |
| `task_audit_logs` | 11 | `location_lat`, `location_lng` | - | `actor_user_id` → users<br>`task_id` → tasks (cascade) |

### `apps/api/src/db/schema/tasks.ts` (10)

| Table | Columns | Key columns | Unique on | Foreign keys |
|---|---|---|---|---|
| `task_custom_types` | 11 | `category` | code; name | - |
| `field_teams` | 10 | - | name | `department_id` → departments<br>`team_leader_employee_id` → employees |
| `field_team_members` | 3 | - | - | `employee_id` → employees (cascade)<br>`team_id` → field_teams (cascade) |
| `tasks` | 59 | `task_number`, `task_type`, `priority`, `status`, `due_date`, `task_category`, `source`, `expected_start_date`, `expected_end_date` | amc_visit_id; task_number | `amc_contract_id` → amc_contracts<br>`amc_visit_id` → amc_visits<br>`approved_by_user_id` → users<br>`custom_task_type_id` → task_custom_types<br>`customer_id` → customers<br>`department_id` → departments<br>`elevator_id` → elevators<br>`site_id` → sites<br>`supervisor_employee_id` → employees<br>and 2 more |
| `task_assignments` | 10 | `acceptance_status` | - | `employee_id` → employees (cascade)<br>`task_id` → tasks (cascade) |
| `task_assignment_history` | 10 | - | - | `actor_user_id` → users<br>`employee_id` → employees<br>`task_id` → tasks (cascade)<br>`team_id` → field_teams |
| `task_status_history` | 7 | - | - | `changed_by_user_id` → users<br>`task_id` → tasks (cascade) |
| `task_comments` | 9 | - | - | `author_user_id` → users<br>`task_id` → tasks (cascade) |
| `task_attachments` | 7 | `attachment_category` | - | `media_asset_id` → media_assets (cascade)<br>`task_id` → tasks (cascade)<br>`uploaded_by_user_id` → users |
| `task_dependencies` | 6 | `dependency_type` | - | `depends_on_task_id` → tasks (cascade)<br>`task_id` → tasks (cascade) |

### In the database but not in the code (15)

`guidance_announcements`, `guidance_article_versions`, `guidance_articles`, `guidance_categories`, `guidance_faqs`, `guidance_favorites`, `guidance_features`, `guidance_feedback`, `guidance_fields`, `guidance_glossary`, `guidance_impact_rules`, `guidance_module_relationships`, `guidance_modules`, `guidance_views`, `guidance_workflows`
