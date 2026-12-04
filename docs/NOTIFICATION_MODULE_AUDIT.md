# Revotek Elevators ERP — Notification Management Module Existing System Audit

**Audit Date:** 2026-12-04  
**Scope:** Complete read-only audit of `apps/api`, `apps/admin`, and `packages/shared` across all 20 audit areas required prior to Notification Management implementation.

---

## 1. Existing Notification Implementation

### Backend (`apps/api/src/modules/notifications/`)
- **Files:** Only two files exist (`notifications.routes.ts`, `notifications.repository.ts`). There is no separate controller, service layer, channel dispatcher, delivery tracking, template engine, rules engine, or retry worker.
- **Endpoints mounted at `/api/v1/notifications` (`apps/api/src/app.ts`):**
  - `GET /api/v1/notifications` (`?unreadOnly=true`) — fetches up to 150 rows matching `recipientUserId = userId OR recipientUserId IS NULL`, filters null-recipient rows by `getAllowedNotificationCategories()`, returns top 100 + `unreadCount`.
  - `POST /api/v1/notifications/:id/read` — marks one row read (has a fallback for `recipientUserId IS NULL`).
  - `POST /api/v1/notifications/read-all` — marks user-owned unread rows read.
  - `GET /api/v1/notifications/preferences` & `PUT /api/v1/notifications/preferences` — reads/updates 12 boolean preference toggles.
  - `POST /api/v1/notifications/sync-reminders` — executes `notificationsRepository.syncSystemReminders()` (only checks that user isn't strictly `readonly_user`).
- **Emission helpers:**
  - `notificationsRepository.emitForUsers({ userIds, category, severity, title, message, actionPath })` — inserts per-user in-app rows without checking `notification_preferences`, without template substitution, and without idempotency keys.

### Frontend (`apps/admin`)
- **Global Bell (`apps/admin/src/components/layout/Header.tsx`):**
  - Queries `GET /notifications?unreadOnly=true` via TanStack Query (`staleTime: 30_000`). No `refetchInterval`, no SSE/WebSocket, and no multi-tab sync (`BroadcastChannel`).
  - Popover lists up to 4 items and links to `alert.actionPath ?? '/notifications'`. Missing: mark read on click, mark as unread, archive, mark all read inside popover, loading/error states inside popover.
- **Pages (`apps/admin/src/features/notifications/NotificationsPage.tsx`):**
  - Single component handling `'all' | 'history' | 'settings'` routes (`/notifications`, `/notifications/history`, `/notifications/settings` in `navigation.ts` and `App.tsx`).
  - Uses client-side filtering; lacks detail page/drawer, server-side pagination, date/category filters, bulk actions, templates, rules, schedules, delivery logs, failed queue, and reports/analytics.
  - **UI vs Shared Contract Gap:** `packages/shared/src/notifications/notifications.schema.ts` defines 12 preference booleans, but `NotificationsPage.tsx` only renders 8 checkboxes (`amcVisitAlerts`, `inventoryWorkflowAlerts`, `purchaseWorkflowAlerts`, and `documentAlerts` are missing from the form).

---

## 2. Database Schema & Migrations Audit

### Existing Tables (`apps/api/src/db/schema/notifications.ts`)
- **Enums:**
  - `notification_category`: `'amc' | 'customer' | 'documents' | 'task' | 'inventory' | 'purchases' | 'finance' | 'hr' | 'system'` (notice `'crm'`, `'payroll'`, `'complaints'` are absent).
  - `notification_severity`: `'info' | 'warning' | 'critical'` (existing 3-level severity vs required 5-level priority `critical | high | medium | normal | low`).
- **`notifications`:** `id`, `recipient_user_id`, `category`, `severity`, `title`, `message`, `action_path`, `is_read`, `read_at`, `created_at`. Missing: `module`, `event_type`, `priority`, `related_entity_type`, `related_entity_id`, `created_by_user_id`, `scheduled_for`, `sent_at`, `is_archived`, `archived_at`, `idempotency_key`, `metadata_json`, `required_permission`.
- **`notification_preferences`:** `id`, `user_id`, 11 module/workflow boolean flags + `email_digest_enabled`, `updated_at`. Missing: channel toggles (`in_app`, `email`, `whatsapp`, `sms`, `push`), quiet hours, Do Not Disturb, sound toggle, weekly summary, and module/event/priority JSON preferences.
- **Existing Reminder Deduplication Tables (Reuse Only — Do Not Duplicate):**
  - `amc_reminder_logs` (`apps/api/src/db/schema/amc-ops.ts`)
  - `finance_reminder_logs` (`apps/api/src/db/schema/finance-ops.ts`)
  - `inventory_reminder_logs` (`apps/api/src/db/schema/inventory-ops.ts`)
  - `purchase_reminder_logs` (`apps/api/src/db/schema/purchases-ops.ts`)
  - `dms_document_expiry_logs` (`apps/api/src/db/schema/dms.ts`)
- **Missing Tables:**
  - `notification_recipients` (per-user read/unread/archive/snooze for shared/targeted dispatches)
  - `notification_templates`, `notification_rules`, `notification_settings`
  - `notification_delivery_logs` (channel tracking, provider message ID, retry count, next retry)
  - `notification_schedules`, `notification_job_runs`
  - `notification_user_devices` (Web Push subscriptions & future mobile push tokens)
- **Migration State:** Latest Drizzle migration is `0028_tiresome_night_nurse.sql` (`idx: 28` in `apps/api/src/db/migrations/meta/_journal.json`). Next migration will be `0029_*`.

---

## 3. Delivery Providers, Email, Scheduler & Real-Time Audit

- **Email (`apps/api/src/shared/mail/mailer.ts`):**
  - Uses `nodemailer` (`^10.6.1`) with env vars `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM_NAME`, `SMTP_FROM_EMAIL`, `SMTP_FROM`.
  - Exports `sendMailMessage({ to, subject, text, html })` and `sendPasswordResetOtpEmail(...)`.
  - **Limitations:** Creates a new transport per email, has no `attachments` parameter, no retry queue, no delivery log persistence, and several module callers pass comma-separated `to` recipients.
  - `emailDigestEnabled` in `notification_preferences` is saved in DB but never triggers any digest email.
- **WhatsApp / SMS / Push:** Zero outbound integrations exist (only contact metadata fields `whatsappNumber` and preference enums `'whatsapp'` in `crm` / `customers`). No Web Push (`VAPID`) or `public/sw.js` exists.
- **Background Scheduler (`apps/api/src/server.ts`):**
  - Only a single 6-hour `setInterval` calling `notificationsRepository.syncSystemReminders()`.
  - Does not run on startup, has no persistent schedule store, no execution history/status tracking, no retry worker, and no distributed lock to prevent duplicate execution across instances.
  - `taskRecurringRules` and `financeRecurringTemplates` exist in DB without automatic scheduler execution in `server.ts`.
- **Real-Time Transport:** Zero `socket.io`, `ws`, or SSE (`text/event-stream`) implementation exists anywhere in `apps/api` or `apps/admin`.

---

## 4. Security, RBAC & Audit Log Audit

- **Authentication & RBAC (`apps/api/src/db/seed/rbac-catalog.ts`, `middleware/auth.ts`):**
  - Cookie + CSRF + session JWT auth (`requireAuth`), plus `requirePermission` / `requireAnyPermission`.
  - Existing roles (19 total in `INITIAL_ROLES`): `ceo_super_admin`, `system_admin`, `hr_manager`, `hr_executive`, `department_manager`, `accountant`, `finance_manager`, `sales_manager`, `sales_executive`, `customer_care`, `service_manager`, `service_coordinator`, `inventory_manager`, `purchase_manager`, `purchase_executive`, `store_manager`, `technician`, `employee`, `readonly_user`.
  - Existing notification permissions: only `notifications.sync`. Missing granular permissions: `notifications.view`, `notifications.read`, `notifications.manage`, `notifications.send`, `notifications.templates.manage`, `notifications.rules.manage`, `notifications.settings.manage`, `notifications.reports.view`.
- **Audit Logs (`apps/api/src/modules/audit/audit.service.ts`):** `recordAuditEvent()` logs mutations to `audit_logs` with automatic redaction (`password`, `passwordHash`, `token`, `tokenHash`, `csrfToken`).
- **Identified Bugs / Security Gaps in Current Notification Code:**
  1. `getAllowedNotificationCategories` (`notifications.routes.ts:10-37`) omits `'purchases'`, so purchase broadcasts are filtered out even for `ceo_super_admin` and `purchase_manager`.
  2. `notifications.routes.ts` & `notifications.repository.ts` check non-existent role codes `'super_admin'`, `'admin'`, and `'accounts_manager'`, while omitting `ceo_super_admin` and `system_admin` in HR/Payroll & CRM renewal recipient queries and omitting `finance_manager` in Finance recipient queries.
  3. `POST /api/v1/notifications/sync-reminders` lacks `requirePermission('notifications.sync')`.
  4. `markRead()` mutates rows with `recipientUserId IS NULL` globally instead of per-user read tracking.
  5. `ProtectedRoute.tsx` falls back to `'/notifications'` when a user lacks all core module permissions, so `My Notifications` / `All Notifications` must remain safe for any authenticated non-locked user while management tabs enforce RBAC.

---

## 5. Module-by-Module Event Integration Audit

| ERP Module | Actual Existing Entities & Workflows | Current Notification / Email Hooks | Missing Hooks & Conflicts to Resolve |
| --- | --- | --- | --- |
| **HR & Attendance** (`modules/hr/`, `attendance/`) | Employees, documents, probation, performance reviews/goals, recruitment/interviews, onboarding, exits/resignations, trainings/certifications, asset allocations, shifts, holidays, attendance (`present/absent/late/wfh`), attendance corrections, leave requests | **Batch only:** Pending leaves/corrections, expiring docs/certs (hardcoded 30d), ending probation (14d), scheduled interviews | No real-time alerts on leave submit/approve/reject, exit submit/approve, doc verification, onboarding, interview scheduling; ignores `hr_settings` birthday/anniversary & reminder day config; lacks reminder dedup table |
| **Payroll** (`modules/payroll/`) | `salary_structures`, `salary_advances`, `employee_loans`, `payroll_runs` (`draft`/`approved`/`paid`), `payroll_items` (payslips + PDF). *(Reimbursements live in Finance `expenses`)* | **Batch only:** Draft payroll run count | No alerts on payroll generated/approved/paid, payslip ready, salary advance/loan requests |
| **Tasks & Field Complaints** (`modules/tasks/`) | `tasks`, `task_assignments`, `task_schedules`, `task_site_visits`, `task_checklists`, `task_material_requests`, `task_customer_confirmations`, `task_recurring_rules`, `service_complaints` (inside `tasks-field.ts`, no separate `complaints/` module) | **Real-time (`tasks.scope.ts`):** Create, assign, status review/reopen, schedule, dispatch, check-in, complete, material request, emergency complaint (+ email), escalate (+ email). **Batch:** Overdue tasks | Batch overdue misses assigned technicians; no hooks for material approve/issue, comments/mentions, complaint resolved/closed, customer feedback, or cron-generated recurring tasks |
| **CRM** (`modules/crm/`) | Leads, follow-ups (incl. `whatsapp` type field), enquiries, opportunities (`won/lost`), site visits, communications, AMC opportunities | **Real-time (`crm.scope.ts`):** Lead assign, enquiry assign, opp won/lost, site visit. **Batch:** Overdue follow-ups, expiring AMC opps | Uses hardcoded `category: 'system'`; ignores `crm_settings.autoAlertOverdueFollowUps`; `createLinkedTask` doesn't fire task notifications; no quotation/upcoming follow-up alerts |
| **Customers** (`modules/customers/`) | Customers, contacts (`whatsappNumber`), addresses, status history, docs, sites, elevators (`operational/breakdown/...`), service history | **Batch only:** Expiring customer docs (`<= 30d`) | No real-time alerts on lead conversion, customer blacklisted/hold, elevator breakdown registered |
| **AMC** (`modules/amc/`) | Packages, contracts, elevators, amendments, visits, renewal follow-ups, billing schedules | **Batch (`amc_reminder_logs`):** Expiring contracts, due/overdue visits | Zero real-time hooks on contract pending approval/approved/renewed or visit assigned/completed/missed; bug skipping 60d lead reminders unless exact day match; visits don't alert assigned technician |
| **Inventory** (`modules/inventory/`) | Warehouses, items, stock balances, movements, material issues, returns, transfers, adjustments, reservations, serials, tools | **Batch (`inventory_reminder_logs`):** Low/out-of-stock, pending GRN/issues/returns/adjustments, overdue tools, expiring reservations/warranties | Zero real-time hooks on issue approve/reject/dispatch, transfer dispatch/receive, adjustment approval; ignores `lowStockReminderCooldownHours` |
| **Purchases** (`modules/purchases/`) | Suppliers, PRs, approvals, RFQs, quotations, comparisons, POs, GRNs, supplier invoices, returns, budgets | **Batch (`purchase_reminder_logs`):** Pending PR/PO, overdue PO, due bills, budgets. **Email:** RFQ & PO dispatch | Zero real-time hooks on PR/PO approvals, GRN discrepancies, supplier invoice verification mismatch; `'purchases'` omitted from route category filter |
| **Finance** (`modules/finance/`) | Settings, expenses (incl. `EMP`/`FUEL` claims), incomes, sales invoices (`commercial_documents`), customer/supplier payments, ageing, journals, bank reco, GST, credit/debit notes, budgets, recurring templates | **Batch (`finance_reminder_logs`):** Overdue invoices & supplier bills (duplicates Purchases alert on bills). **Email:** Manual invoice send | Zero real-time hooks on expense submit/approve/reject, payment received/reversed, credit/debit notes, budget threshold reached (75/90/100%), bank reco pending; ignores `finance_settings` reminder days |
| **DMS & Commercial Docs** (`modules/dms/`, `documents/`) | DMS folders, docs, versions, approvals, shares, expiry; Commercial estimates/contracts/work orders/invoices | **Real-time (`dms.service.ts`):** Direct DB insert bypasses `emitForUsers()` & preferences. **Batch:** `dms_document_expiry_logs` | `submitForApproval` doesn't emit alert; DMS ignores `notificationPreferences.documentAlerts`; `commercial_documents` (estimate sent/accepted/rejected) has zero hooks |
| **Auth / Admin / System** (`modules/auth/`, `users/`, `admin/`) | Users, roles, permissions, sessions, `login_events` (`login_failed` tracked), `password_reset_tokens`, audit logs | **Email only:** Password reset OTP | Zero security alerts on 5+ failed login lockouts, new user creation, password changed, or role/permission edits |
