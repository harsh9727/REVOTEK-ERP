# Revotek ERP — Database & Relationship Architecture

**Audit Phase:** Phase 1 (Read-Only Schema & Migration Audit — No Schemas/Migrations Modified)  
**Date:** 2026-12-06  
**Database & ORM:** PostgreSQL (v18/v19 compatible) + Drizzle ORM (`0.45.2`) + Drizzle Kit (`0.31.10`)  
**Totals:** **198 PostgreSQL Tables** | **118 `pgEnum` Types** | **28 Schema Modules** ([schema/index.ts](file:///D:/Revotek-ERP/apps/api/src/db/schema/index.ts)) | **33 Migrations** (`0000`–`0032`)

---

## 1. Database Infrastructure & Migration Mechanics

- **Pool & ORM Initialization ([db/index.ts](file:///D:/Revotek-ERP/apps/api/src/db/index.ts)):** Lazy singleton `pg.Pool` (`max: 10`, `idleTimeoutMillis: 30_000`, `connectionTimeoutMillis: 3_000`, `statement_timeout: 30_000`, Pino `error` listener) backing a memoized `drizzle(pool, { schema })` instance (`getDb()`).
- **Drizzle Kit Config ([drizzle.config.ts](file:///D:/Revotek-ERP/apps/api/drizzle.config.ts)):** `dialect: 'postgresql'`, `schema: './src/db/schema/index.ts'`, `out: './src/db/migrations'`, `strict: true`, `verbose: true`.
- **Enum Pre-Migration Guard ([pre-migrate-enums.ts](file:///D:/Revotek-ERP/apps/api/src/db/pre-migrate-enums.ts)):** PostgreSQL forbids executing `ALTER TYPE ... ADD VALUE` and using that new enum value inside the same transaction (`SQLSTATE 55P04`). Before `drizzle-kit migrate` runs, this script reads `meta/_journal.json`, finds pending migrations (`when > lastCreatedAt`), and commits `ALTER TYPE ... ADD VALUE IF NOT EXISTS ...` outside the transaction.
- **Migration History ([_journal.json](file:///D:/Revotek-ERP/apps/api/src/db/migrations/meta/_journal.json)):** `33` sequential SQL migrations (`0000_greedy_cyclops` through `0032_nostalgic_spencer_smythe`) with `33` snapshot JSONs. **0** custom SQL triggers, views, stored procedures, or RLS policies exist; integrity is enforced via PKs, FKs, unique indexes, and application/service rules.
- **Shared Column Helpers ([base.ts](file:///D:/Revotek-ERP/apps/api/src/db/schema/base.ts)):**
  - `auditTimestamps`: `createdAt` (`created_at`), `updatedAt` (`updated_at`, `defaultNow()` — updated in application code, no DB trigger).
  - `softDeleteTimestamp`: `deletedAt` (`deleted_at`, nullable `timestamptz`).
  - `actorColumns`: `createdBy` (`created_by`), `updatedBy` (`updated_by`, nullable `uuid` without FK constraint).

---

## 2. Core Cross-Module Entity-Relationship Diagram

```mermaid
erDiagram
  users ||--o{ user_roles : has
  roles ||--o{ role_permissions : grants
  permissions ||--o{ role_permissions : mapped_to
  users ||--o{ user_sessions : authenticates
  users ||--o| employees : links_profile
  departments ||--o{ employees : contains
  designations ||--o{ employees : classifies
  employees ||--o{ attendance_records : logs
  employees ||--o{ leave_requests : submits
  employees ||--o| salary_structures : configured
  payroll_runs ||--o{ payroll_items : computes
  employees ||--o{ payroll_items : paid_via

  leads ||--o{ crm_enquiries : spawns
  leads ||--o{ crm_opportunities : converts
  leads ||--o| customers : converts_to
  customers ||--o{ sites : owns
  sites ||--o{ elevators : houses
  customers ||--o{ commercial_documents : billed_via
  customers ||--o{ amc_contracts : subscribes
  amc_contracts ||--o{ amc_visits : schedules
  amc_contracts ||--o{ amc_billing_schedules : milestones

  customers ||--o{ tasks : site_work
  amc_visits ||--o| tasks : dispatches
  customers ||--o{ service_complaints : raises
  service_complaints ||--o| tasks : triggers
  tasks ||--o{ task_site_visits : field_checkins
  tasks ||--o{ task_material_requests : consumes

  warehouses ||--o{ stock_balances : holds
  items ||--o{ stock_balances : stocked_in
  items ||--o{ stock_movements : ledger_entries
  suppliers ||--o{ purchase_orders : fulfills
  purchase_requests ||--o{ purchase_orders : procures
  purchase_orders ||--o{ goods_receipts : receives
  purchase_orders ||--o{ supplier_invoices : invoices
  commercial_documents ||--o{ customer_payments : collects
  finance_accounts ||--o{ finance_journal_lines : posts
  finance_journal_entries ||--o{ finance_journal_lines : balances

  dms_categories ||--o{ dms_documents : classifies
  dms_folders ||--o{ dms_documents : organizes
  dms_documents ||--o{ dms_document_versions : versions
  media_assets ||--o{ dms_document_versions : backs_binary
  users ||--o{ notifications : receives
  report_definitions ||--o{ report_executions : runs
  report_executions ||--o{ report_exports : generates
```

---

## 3. Domain-Wise Schema Catalog (27 Modules, 198 Tables)

| # | Schema File | Owning ERP Domain | Tables (Count) | Enums | Soft-Delete / Archive Pattern |
|---|---|---|---|---|---|
| 1 | [system-settings.ts](file:///D:/Revotek-ERP/apps/api/src/db/schema/system-settings.ts) | System Config | `system_settings` (1) | 0 | Active config key-value store |
| 2 | [identity.ts](file:///D:/Revotek-ERP/apps/api/src/db/schema/identity.ts) | Auth & RBAC | `users`, `roles`, `permissions`, `user_roles`, `role_permissions`, `user_sessions`, `login_events`, `password_reset_tokens` (8) | 3 | `deletedAt` on `users`, `roles` |
| 3 | [audit.ts](file:///D:/Revotek-ERP/apps/api/src/db/schema/audit.ts) | Security & Audit | `audit_logs` (1) | 0 | Immutable append-only |
| 4 | [media.ts](file:///D:/Revotek-ERP/apps/api/src/db/schema/media.ts) | Cloudinary Media | `media_assets` (1) | 0 | `deletedAt` |
| 5 | [admin.ts](file:///D:/Revotek-ERP/apps/api/src/db/schema/admin.ts) | Administration | `approval_workflows`, `user_invitations`, `access_requests`, `access_request_grants`, `backup_history`, `security_events`, `feature_flags` (7) | 5 | Immutable / status-driven |
| 6 | [hr.ts](file:///D:/Revotek-ERP/apps/api/src/db/schema/hr.ts) | HR & Directory | `departments`, `designations`, `employees`, `employee_documents`, `performance_reviews` (5) | 5 | `deletedAt` on all except `performance_reviews` |
| 7 | [hr-lifecycle.ts](file:///D:/Revotek-ERP/apps/api/src/db/schema/hr-lifecycle.ts) | Recruitment, Onboarding, Exit, Training, Assets | `recruitment_jobs`, `recruitment_candidates`, `candidate_interviews`, `employee_onboardings`, `onboarding_checklist_items`, `employee_exits`, `performance_goals`, `skills`, `employee_skills`, `training_programs`, `training_enrollments`, `employee_asset_allocations` (12) | 6 | Status lifecycle (no `deletedAt`) |
| 8 | [attendance.ts](file:///D:/Revotek-ERP/apps/api/src/db/schema/attendance.ts) | Attendance, Shifts, Holidays, Leave | `shifts`, `shift_change_requests`, `holidays`, `attendance_records`, `attendance_correction_requests`, `leave_types`, `leave_balances`, `leave_balance_transactions`, `leave_requests` (9) | 4 | Status / ledger (no `deletedAt`) |
| 9 | [payroll.ts](file:///D:/Revotek-ERP/apps/api/src/db/schema/payroll.ts) | Payroll & Loans | `salary_structures`, `salary_advances`, `employee_loans`, `payroll_runs`, `payroll_attendance_reviews`, `payroll_items` (6) | 1 | Financial status locking |
| 10 | [tasks.ts](file:///D:/Revotek-ERP/apps/api/src/db/schema/tasks.ts) | Tasks Core & Field Teams | `task_custom_types`, `field_teams`, `field_team_members`, `tasks`, `task_assignments`, `task_assignment_history`, `task_status_history`, `task_comments`, `task_attachments`, `task_dependencies` (10) | 8 | `deletedAt` on `tasks`, `task_comments` |
| 11 | [tasks-field.ts](file:///D:/Revotek-ERP/apps/api/src/db/schema/tasks-field.ts) | Field Service, Checklists & Complaints | `service_complaints`, `task_schedules`, `task_site_visits`, `task_progress_updates`, `task_checklist_templates`, `task_checklist_template_items`, `task_checklists`, `task_checklist_items`, `task_material_requests`, `task_customer_confirmations`, `task_recurring_rules`, `task_approvals`, `task_audit_logs` (13) | 5 | Log / operational lifecycle |
| 12 | [crm.ts](file:///D:/Revotek-ERP/apps/api/src/db/schema/crm.ts) | CRM Leads Core | `lead_sources`, `leads`, `lead_follow_ups` (3) | 6 | `deletedAt` on `leads` |
| 13 | [crm-ops.ts](file:///D:/Revotek-ERP/apps/api/src/db/schema/crm-ops.ts) | CRM Enquiries, Pipeline & Visits | `crm_service_catalogue`, `crm_lost_reasons`, `crm_enquiries`, `crm_opportunities`, `crm_opportunity_history`, `crm_site_visits`, `crm_communications`, `crm_amc_opportunities`, `crm_activity_logs` (9) | 7 | `deletedAt` on `crm_enquiries`, `crm_opportunities` |
| 14 | [customers.ts](file:///D:/Revotek-ERP/apps/api/src/db/schema/customers.ts) | Customers, Sites & Elevators | `customers`, `customer_contacts`, `sites`, `elevators`, `elevator_service_history` (5) | 5 | `deletedAt` on `customers`, `sites`, `elevators`; `isArchived` on `customers`, `customer_contacts`, `sites` |
| 15 | [customers-ops.ts](file:///D:/Revotek-ERP/apps/api/src/db/schema/customers-ops.ts) | Customer Addresses, Docs & Logs | `customer_addresses`, `customer_status_history`, `customer_documents`, `customer_activity_logs` (4) | 3 | Active / archived status |
| 16 | [documents.ts](file:///D:/Revotek-ERP/apps/api/src/db/schema/documents.ts) | Commercial Documents | `commercial_documents`, `commercial_document_items` (2) | 2 | `deletedAt` on `commercial_documents` |
| 17 | [dms.ts](file:///D:/Revotek-ERP/apps/api/src/db/schema/dms.ts) | Document Management Vault | `dms_categories`, `dms_folders`, `dms_documents`, `dms_document_versions`, `dms_document_approvals`, `dms_document_permissions`, `dms_document_shares`, `dms_document_favorites`, `dms_document_expiry_logs`, `dms_activity_logs` (10) | 5 | `deletedAt` on `dms_documents`; `isArchived` on `dms_folders`, `dms_documents` |
| 18 | [amc.ts](file:///D:/Revotek-ERP/apps/api/src/db/schema/amc.ts) | AMC Contracts & Visits | `amc_contracts`, `amc_contract_elevators`, `amc_visits` (3) | 9 | `deletedAt` on `amc_contracts` |
| 19 | [amc-ops.ts](file:///D:/Revotek-ERP/apps/api/src/db/schema/amc-ops.ts) | AMC Packages, Renewals & Billing | `amc_packages`, `amc_contract_status_history`, `amc_contract_amendments`, `amc_renewal_followups`, `amc_billing_schedules`, `amc_reminder_logs` (6) | 2 | `deletedAt` on `amc_packages` |
| 20 | [inventory.ts](file:///D:/Revotek-ERP/apps/api/src/db/schema/inventory.ts) | Inventory Master & Stock Ledger | `item_categories`, `units`, `warehouses`, `items`, `stock_balances`, `stock_movements` (6) | 3 | `deletedAt` on `items` |
| 21 | [inventory-ops.ts](file:///D:/Revotek-ERP/apps/api/src/db/schema/inventory-ops.ts) | Issues, Returns, Transfers, Serials, Tools | `inventory_material_issues`, `inventory_material_issue_items`, `inventory_material_returns`, `inventory_material_return_items`, `inventory_stock_transfers`, `inventory_stock_transfer_items`, `inventory_stock_adjustments`, `inventory_reservations`, `inventory_reservation_items`, `inventory_serial_batches`, `inventory_tools`, `inventory_tool_assignments`, `inventory_reminder_logs` (13) | 10 | Immutable stock ledger entries |
| 22 | [purchases.ts](file:///D:/Revotek-ERP/apps/api/src/db/schema/purchases.ts) | Purchasing Core | `suppliers`, `purchase_requests`, `purchase_orders`, `purchase_order_items`, `goods_receipts`, `goods_receipt_items`, `supplier_invoices`, `purchase_returns` (8) | 7 | `deletedAt` on `suppliers`, `purchase_requests`, `purchase_orders`, `supplier_invoices` |
| 23 | [purchases-ops.ts](file:///D:/Revotek-ERP/apps/api/src/db/schema/purchases-ops.ts) | RFQs, Quotations, Budgets & Approvals | `purchase_request_items`, `purchase_approvals`, `purchase_rfqs`, `purchase_rfq_items`, `purchase_rfq_suppliers`, `supplier_quotations`, `supplier_quotation_items`, `quotation_comparisons`, `quotation_comparison_items`, `purchase_order_revisions`, `purchase_budgets`, `purchase_budget_revisions`, `supplier_evaluations`, `purchase_reminder_logs` (14) | 4 | Revisions & audit trail |
| 24 | [finance.ts](file:///D:/Revotek-ERP/apps/api/src/db/schema/finance.ts) | Expenses & Payments | `expense_categories`, `expenses`, `customer_payments`, `supplier_payments` (4) | 2 | `deletedAt` on `expenses` |
| 25 | [finance-ops.ts](file:///D:/Revotek-ERP/apps/api/src/db/schema/finance-ops.ts) | Ledgers, Journals, GST, Recon, Budgets | `finance_settings`, `finance_account_groups`, `finance_accounts`, `finance_incomes`, `finance_payment_allocations`, `finance_supplier_payment_allocations`, `finance_follow_ups`, `finance_journal_entries`, `finance_journal_lines`, `finance_bank_reconciliations`, `finance_bank_reconciliation_lines`, `finance_tax_rates`, `finance_credit_debit_notes`, `finance_budgets`, `finance_budget_revisions`, `finance_recurring_templates`, `finance_recurring_logs`, `finance_approval_requests`, `finance_reminder_logs` (19) | 0 | `deletedAt` on `finance_incomes`; reversal model on journals |
| 26 | [notifications.ts](file:///D:/Revotek-ERP/apps/api/src/db/schema/notifications.ts) | Notifications Core & Preferences | `notifications`, `notification_recipients`, `notification_reminder_logs`, `notification_preferences` (4) | 3 | Uses boolean `isDeleted` + `isArchived` (no `deletedAt`) |
| 27 | [notifications-ops.ts](file:///D:/Revotek-ERP/apps/api/src/db/schema/notifications-ops.ts) | Rules, Templates, Schedules & Push | `notification_settings`, `notification_templates`, `notification_rules`, `notification_delivery_logs`, `notification_schedules`, `notification_job_runs`, `notification_user_devices` (7) | 5 | Delivery logs & job run audit |
| 28 | [reports.ts](file:///D:/Revotek-ERP/apps/api/src/db/schema/reports.ts) | Centralized BI & Exports | `report_definitions`, `report_favorites`, `report_saved_filters`, `report_shares`, `report_schedules`, `report_schedule_recipients`, `report_executions`, `report_exports` (8) | 8 | `deletedAt` on `report_definitions`, `report_schedules` |

---

## 4. Architectural Risks, Gaps & Improvement Targets

1. **Missing PostgreSQL Indexes on Foreign Keys:**
   - PostgreSQL does **not** automatically index FK columns. High-volume child and operational tables with unindexed FKs include:
     - **Purchases:** `purchase_requests` (`9` FKs, `0` indexes), `goods_receipts` (`3` FKs, `0` indexes), `goods_receipt_items` (`3` FKs, `0` indexes), `supplier_invoices` (`3` FKs, `0` indexes), `purchase_returns` (`6` FKs, `0` indexes), `purchase_rfq_items`, `purchase_rfq_suppliers`, `supplier_quotation_items`, `quotation_comparisons`, `quotation_comparison_items`.
     - **Payroll:** `payroll_items.payrollRunId`, `payroll_items.salaryStructureId`, `salary_advances.employeeId`, `employee_loans.employeeId`.
     - **Inventory:** `inventory_material_return_items`, `inventory_stock_transfer_items`, `inventory_reservation_items`, `stock_movements.taskId`.
     - **AMC / Commercial Docs / DMS / Admin / Notifications:** `amc_contract_elevators.elevatorId`, `amc_visits.elevatorId`, `commercial_documents.(siteId, leadId)`, `notification_delivery_logs.recipientUserId`, `backup_history` user FKs, `access_requests` user/role/dept FKs.
2. **Inconsistent Soft-Delete Patterns:**
   - `28` tables use `deletedAt`, `2` (`notifications`, `notification_recipients`) use boolean `isDeleted`, and `3` (`customers`, `sites`, `dms_documents`) have **both** `deletedAt` and `isArchived`/`archivedAt`, requiring queries to consistently filter both flags.
3. **Denormalized / Overlapping Data:**
   - `notifications` blends direct-recipient fields (`recipientUserId`, `isRead`) with a separate `notification_recipients` join table.
   - `dms_documents` duplicates current version file metadata alongside `dms_document_versions`.
   - `leave_balance_transactions` and `onboarding_checklist_items` duplicate parent FKs (`employeeId`, `leaveTypeId`).
   - `tasks` stores site contact snapshots alongside `siteId`.
4. **Un-enforced Cross-Module UUID Columns:**
   - Dozens of cross-domain columns (e.g. `tasks.complaintId`, `expenses.payrollRunId`, `expenses.amcContractId`, `stock_movements.amcContractId`, `amc_contracts.packageId`, `actorColumns` `createdBy`/`updatedBy`) are typed as bare `uuid` without `.references(...)` — preventing cyclic migration deadlocks, though risking orphaned references if records are deleted without service cleanup.
5. **String vs Enum Drift:** `media_assets.category` and `purchase_returns.status` remain plain `varchar` columns validated only by Zod in `@revotek/shared`.
