# Revotek Elevators ERP — Notification Management Module Architecture & Implementation Plan

## 1. Core Architectural Principles

1. **Single Source of Truth & Zero Duplication:**
   - Extend existing `notifications` and `notification_preferences` tables additively rather than replacing them.
   - Reuse existing deduplication tables (`amc_reminder_logs`, `finance_reminder_logs`, `inventory_reminder_logs`, `purchase_reminder_logs`, `dms_document_expiry_logs`) and complement them with idempotency keys (`notifications.idempotency_key` & `notification_delivery_logs.idempotency_key`) plus persistent `notification_job_runs` lock logs.
   - Reuse and upgrade `apps/api/src/shared/mail/mailer.ts` (`nodemailer` SMTP) — no parallel mail transport.
2. **Real-Time Architecture (SSE + Multi-Tab BroadcastChannel):**
   - Expose authenticated Server-Sent Events at `GET /api/v1/notifications/stream` backed by an in-memory user-scoped `notificationStreamHub` (sends lightweight event metadata only, never confidential fields or global broadcasts).
   - Use browser `BroadcastChannel('revotek_notifications_sync')` (with `localStorage` fallback) so marking read/unread/archived updates across all open tabs immediately without page reload or extra npm dependencies.
3. **Strict Provider Authenticity & Security:**
   - Separate In-App record creation from external channel delivery (`notification_delivery_logs`).
   - Support Email (`SMTP`), WhatsApp (`WhatsApp Business Cloud API` via env credentials), SMS (`Twilio` / configurable HTTP SMS provider via env credentials), Browser Web Push (`VAPID` + `apps/admin/public/sw.js`), and Mobile Push Foundation (`notification_user_devices`).
   - Never simulate provider success: if credentials are missing or a provider rejects a request, mark delivery `failed` with exact failure details and permanent-failure classification.
   - Escape HTML entities during `{{variable}}` template rendering — zero arbitrary template code execution.
   - Enforce recipient ownership & module permissions before opening linked records (`actionPath` / `relatedEntityType`).

---

## 2. Target Database Architecture (`0029_*` Migration)

### Additive Extensions to `apps/api/src/db/schema/notifications.ts`
- **`notification_category` enum:** Add `'crm'`, `'payroll'`, `'complaints'` safely with `ADD VALUE IF NOT EXISTS`.
- **New `notification_priority` enum:** `'critical' | 'high' | 'medium' | 'normal' | 'low'` (mapped deterministically with legacy `severity` `info | warning | critical`).
- **Extend `notifications`:**
  - `module` (`varchar(48)`), `eventType` (`varchar(96)`), `priority` (`notification_priority` default `'normal'`), `relatedEntityType` (`varchar(64)`), `relatedEntityId` (`varchar(64)`), `requiredPermission` (`varchar(100)`), `metadataJson` (`jsonb`), `idempotencyKey` (`varchar(180)` unique nullable), `createdByUserId` (`uuid` FK -> `users.id`), `scheduledFor` (`timestamptz`), `sentAt` (`timestamptz`), `isArchived` (`boolean` default `false`), `archivedAt` (`timestamptz`), `isDeleted` (`boolean` default `false`).
- **Extend `notification_preferences`:**
  - `inAppEnabled`, `emailEnabled`, `whatsappEnabled`, `smsEnabled`, `pushEnabled`, `dailyDigestEnabled`, `weeklySummaryEnabled`, `reminderAlertsEnabled`, `soundEnabled`, `quietHoursEnabled`, `quietHoursStart` (`varchar(5)`), `quietHoursEnd` (`varchar(5)`), `dndUntil` (`timestamptz`), `modulePreferences` (`jsonb`), `eventPreferences` (`jsonb`), `priorityPreferences` (`jsonb`).

### New Operational Schema (`apps/api/src/db/schema/notifications-ops.ts`)
1. `notification_recipients` — user-specific delivery/read/unread/archive state when multi-recipient notifications target shared contexts (`userId`, `readAt`, `unreadAt`, `archivedAt`, `deletedAt`).
2. `notification_settings` — global admin policies (global channel switches, reminder defaults `[30, 15, 7, 1, 0]` for AMC & configurable offsets for Tasks/Invoices/Bills/HR Docs, retry max attempts & backoff schedule, quiet hours policy, retention days, mandatory critical security alert enforcement).
3. `notification_templates` — template name, `templateKey`, `module`, `eventType`, `channel`, `language` (`'en' | 'gu'`), `subject`, `body`, `variableKeys`, `isActive`, `isSystemDefault`, `createdBy`, `updatedBy`.
4. `notification_rules` — module, `eventType`, `defaultPriority`, `channels` (`jsonb`), `recipientRule` (`jsonb`: `assignedEmployee`, `roles`, `departmentIds`, `specificUserIds`, `notifyManager`, `notifyCustomer`), `escalationEnabled`, `escalationAfterMinutes`, `escalateToRoles`, `cooldownMinutes`, `isActive`.
5. `notification_delivery_logs` — `notificationId`, `recipientUserId`, `channel`, `targetAddress`, `status` (`pending | queued | processing | sent | delivered | read | failed | retrying | cancelled`), `providerName`, `providerMessageId`, `providerResponse` (`jsonb`), `attempts`, `maxAttempts`, `nextRetryAt`, `lastAttemptAt`, `deliveredAt`, `failureReason`, `isPermanentFailure`, `idempotencyKey`.
6. `notification_schedules` & `notification_job_runs` — persistent cron/interval/one-shot schedules (`Asia/Kolkata` timezone default), pause/resume, last/next run timestamps, execution audit history, and failure tracking.
7. `notification_user_devices` — Web Push (`endpoint`, `p256dh`, `auth`) & mobile FCM/APNs push token registration, device platform, active/revoked status, `lastSeenAt`.

---

## 3. Target Navigation, Routes & RBAC

### Sidebar Module: `Notification Management` (`apps/admin/src/config/navigation.ts`)
1. Dashboard (`/notifications/dashboard`)
2. All Notifications (`/notifications`) *(requires `notifications.view_all` or admin/manager view)*
3. My Notifications (`/notifications/my`) *(accessible to every authenticated user)*
4. Scheduled Notifications (`/notifications/scheduled`)
5. Notification Templates (`/notifications/templates`)
6. Notification Rules (`/notifications/rules`)
7. Delivery Logs (`/notifications/delivery-logs`)
8. Failed Notifications (`/notifications/failed`)
9. Notification Reports (`/notifications/reports`)
10. Notification Settings (`/notifications/settings`) *(tabs: My Preferences + Admin Policy & Devices)*
*(Preserve `/notifications/history` redirect/alias cleanly for backwards compatibility.)*

### RBAC Permissions (`apps/api/src/db/seed/rbac-catalog.ts`)
Add `notifications.read`, `notifications.view_all`, `notifications.send`, `notifications.manage`, `notifications.templates.manage`, `notifications.rules.manage`, `notifications.settings.manage`, `notifications.reports.view` alongside existing `notifications.sync`.

---

## 4. Phased Implementation Plan

- **Phase 1: Schema, Migration `0029`, RBAC, Centralized Dispatch Core, Global Bell & Core Listing/Detail UI**
  - Extend `packages/shared/src/notifications/` (`notifications.enums.ts`, `notifications.validators.ts`, `notifications.types.ts`, `notifications.schema.ts` preserving all exports).
  - Add schema extensions + `notifications-ops.ts`, generate `0029_*.sql`, seed default rules/templates/settings idempotently, and fix RBAC roles (`ceo_super_admin`, `system_admin`, `finance_manager`, `'purchases'` category).
  - Upgrade `notifications.service.ts` + `notifications.repository.ts` + `notifications.routes.ts`: server-side paginated listing (`all` vs `my`), detail endpoint, mark read/unread, archive, bulk actions, delete (authorized), and recipient ownership/IDOR checks.
  - Upgrade Header Bell popover (`Header.tsx`) with live badge, priority color indicators, mark read/unread/archive, mark all read, empty/loading states, and related record permission check + Notification Center listing (`DataTable`, right-side `FilterDrawer`, `ActiveFilterChips`) and Detail view.
- **Phase 2: Recipient Resolver, 5-Level Priority Engine, Preferences & Critical Bugs Fix**
  - Build centralized `notification-recipient.resolver.ts` (dynamic employee/assignee/manager/department/role/CEO resolution, deduplication, RBAC validation).
  - Build User Preferences API & UI (all 12 legacy flags + channels, module/event/priority preferences, quiet hours, sound toggle, critical-alert lock policy).
- **Phase 3: Real-Time SSE Stream, Popups & Multi-Tab Synchronization**
  - Implement authenticated SSE hub (`GET /api/v1/notifications/stream`) with heartbeats & automatic client reconnection.
  - Implement client `useNotificationStream` hook + `BroadcastChannel` multi-tab read/unread sync + severity-aware toast popups.
- **Phase 4: Email Upgrades, Safe Template Engine, Delivery Logs & Retry Mechanism**
  - Upgrade `mailer.ts` (attachments, pooled transport, sanitized `{{variable}}` template renderer supporting `en`/`gu`, preview/test send endpoints).
  - Implement independent per-channel `notification_delivery_logs`, backoff retry queue (`POST /notifications/:id/retry`), and manual resend.
- **Phase 5: Persistent Scheduler, Automated Reminder Engine & Escalation**
  - Replace hardcoded 6-hour `setInterval` with persistent DB-tracked scheduler (`notification_schedules`, `notification_job_runs`, 1-minute tick dispatcher in `server.ts`, pause/resume, escalation checks, recurring task/finance sync triggers, and daily/weekly email digests respecting module settings).
- **Phase 6: WhatsApp Business API & SMS Provider Integrations**
  - Env-configured WhatsApp Cloud API & SMS HTTP/Twilio dispatchers + authenticated delivery status webhook endpoints + genuine failure logging when unconfigured.
- **Phase 7: Browser Web Push (`sw.js`) & Mobile Push Token Foundation**
  - Add `apps/admin/public/sw.js` + `/api/v1/notifications/devices` (subscribe, unsubscribe, list, revoke, deep-link metadata for future mobile app).
- **Phase 8: Full UI Suite (Dashboard, Templates, Rules, Scheduled, Delivery Logs, Failed Queue, Reports)**
  - Build dedicated pages with dark navy `DataTable` headers, Recharts analytics (Daily Trend, Module-wise, Priority-wise, Channel Delivery, Read vs Unread, Failed Delivery Analysis), and PDF/Excel/CSV report exports for all 12 notification reports.
- **Phase 9: Cross-Module ERP Event Integration, Security Audit & Verification**
  - Wire centralized event dispatcher across HR/Attendance/Payroll, Tasks/Service Complaints, CRM, Customers, AMC, Inventory, Purchases, Finance, DMS/Commercial Docs, and Auth/Users security alerts.
  - Run `pnpm.cmd typecheck`, `pnpm.cmd lint`, `pnpm.cmd test`, and `pnpm.cmd build` with dedicated Notification unit, RBAC/IDOR, preference, template, retry, scheduler, and UI tests.
