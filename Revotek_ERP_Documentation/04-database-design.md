# 4. Database Design Standards

## 4.1 General rules
- Use PostgreSQL.
- Use Drizzle ORM schema definitions in TypeScript.
- Use Drizzle Kit for generating and applying migrations.
- Use UUID primary keys for most business entities, unless a reviewed reason supports another key.
- Use human-readable business numbers (for example `EMP-0001`, `TASK-0001`) as separate unique fields.
- Use `created_at`, `updated_at` and, where appropriate, `created_by`, `updated_by`.
- Use `deleted_at` only for soft-deletable master records; do not soft-delete ledger transactions as a substitute for reversal.
- Store timestamps as `timestamptz`; display in Asia/Kolkata.
- Use `numeric(precision, scale)` for money and quantities where decimal accuracy matters. Do not use floating-point types for money.
- Add foreign keys, unique constraints, check constraints and indexes.
- Store sensitive personal data only when necessary and restrict access.

## 4.2 Core entity groups

### Identity and access
- users
- roles
- permissions
- user_roles
- role_permissions
- user_sessions
- login_events

### Organization and HR
- departments
- designations
- employees
- employee_documents
- shifts
- holidays
- leave_types
- leave_balances
- leave_requests
- attendance_records
- attendance_events
- location_events
- salary_structures
- salary_components
- payroll_runs
- payroll_items
- payslips

### Operations
- tasks
- task_assignments
- task_status_history
- task_checklists
- task_work_reports
- task_attachments
- task_materials

### CRM and customer assets
- leads
- lead_activities
- follow_ups
- customers
- customer_contacts
- sites
- elevators
- elevator_service_history

### Commercial documents and AMC
- estimates
- estimate_items
- contracts
- contract_items
- invoices
- invoice_items
- payments
- receipts
- amc_contracts
- amc_visits

### Inventory and procurement
- items
- item_categories
- units
- warehouses
- stock_balances (optional derived/cache table)
- stock_movements
- suppliers
- purchase_requests
- purchase_orders
- purchase_order_items
- goods_receipts
- goods_receipt_items
- supplier_invoices

### Platform
- media_assets
- notifications
- notification_preferences
- approval_requests
- audit_logs
- system_settings

## 4.3 Important relationships
- A user may be linked to one employee.
- An employee belongs to a department and designation; an employee may report to another employee.
- A customer can have many contacts and sites.
- A site can have many elevators.
- An elevator can have many service tasks and service-history records.
- A lead may be converted into a customer and site; preserve source lead history.
- An AMC contract can cover one or more elevators and generate scheduled visits/tasks.
- A task can have multiple assignments, reports, attachments and material movements.
- Inventory movements reference an item and warehouse, and may reference a task or purchase receipt.
- Estimates and invoices have item rows; totals should be calculated and validated server-side.
- Media assets link to an owning entity through explicit foreign keys or a carefully designed polymorphic relation.

## 4.4 Ledger integrity
Inventory and financial history must be append-oriented. Corrections should create reversal/adjustment entries with a reason and reference to the original transaction. Never silently overwrite a posted stock movement or paid invoice.

## 4.5 Migration workflow
1. Update Drizzle schema files.
2. Run the project's Drizzle Kit generate command.
3. Review generated SQL carefully.
4. Test migration on a disposable/local database.
5. Commit schema and migration together.
6. Apply migration in staging.
7. Verify data and application behaviour.
8. Apply to production using a controlled release and backup plan.

Exact package scripts and Drizzle Kit configuration must be recorded in the repository README. Never edit production schema manually without a tracked migration.
