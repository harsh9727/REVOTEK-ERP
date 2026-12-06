# Revotek Elevators ERP — Administration Management Module Audit

Audit Date: 2026-12-06  
Audited Scope: `apps/api`, `apps/admin`, `packages/shared`, PostgreSQL schema (`apps/api/src/db/schema/`), RBAC seed catalog (`apps/api/src/db/seed/rbac-catalog.ts`).

---

## 1. Executive Summary

Revotek ERP already has a foundational authentication, user/role CRUD, workflow rule, audit log, and `system_settings` key-value backbone. However, enterprise governance, privilege-escalation protection, session & login monitoring, access requests, HR-linked user lifecycle (username, invitation workflow, employee linking, reporting manager, suspend/unlock/restore), backup/recovery visibility, system health telemetry, and feature flags are currently missing or fragmented. Furthermore, several critical security controls stored in `system_config` (`sessionTimeoutMinutes`, `enforceStrongPasswords`, `enableAuditTrail`, `defaultPageSize`, `maintenanceBanner`) and user flags (`mustChangePassword`) are not yet enforced on the backend.

In accordance with the **no-duplication mandate**, all new Administration capabilities will extend and reuse existing `users`, `roles`, `permissions`, `role_permissions`, `user_roles`, `user_sessions`, `login_events`, `password_reset_tokens`, `employees`, `departments`, `designations`, `audit_logs`, `system_settings`, `media_assets`, `approval_workflows`, `report_definitions`, and shared UI components (`DataTable`, `DataTableFilterDrawer`, `ConfirmDialog`, `RecordDetailDialog`, `FormFields`).

---

## 2. Existing Reusable Functionality

### 2.1 Backend & Shared Contracts
- **Authentication & Cryptography** (`apps/api/src/modules/auth/`):
  - `authService`, `authRepository`, `auth.routes.ts`, `auth.controller.ts`
  - `password.ts`: Node `scrypt` password hashing, SHA-256 session tokens (`hashSessionToken`), opaque CSRF token generation, `randomInt` 6-digit OTPs, `timingSafeHexEquals`.
  - Middleware (`apps/api/src/middleware/auth.ts`): `requireAuth` (supports Bearer tokens & HttpOnly session cookies + CSRF validation), `requirePermission`, `requireAnyPermission`.
  - Rate limiters (`apps/api/src/middleware/rate-limit.ts` & `auth.routes.ts`): Global API rate limiter, `loginLimiter`, `passwordResetIpLimiter`, `passwordResetEmailLimiter`.
- **User & Role Management** (`apps/api/src/modules/users/`, `apps/api/src/modules/roles/`, `packages/shared/src/rbac/rbac.schema.ts`):
  - `GET/POST/PATCH /api/v1/users`, `/users/:id/archive`, `/users/:id/reset-password`.
  - `GET/POST/PATCH /api/v1/roles`, `GET /api/v1/roles/permissions`.
- **Administration & Audit Core** (`apps/api/src/modules/admin/`, `apps/api/src/modules/audit/`, `apps/api/src/modules/crud-ops/`):
  - `adminRepository`: `listWorkflows`, `createWorkflow`, `toggleWorkflow`, `listAuditLogs`, `getSetting<T>`, `upsertSetting<T>`, `getCompanySettings`, `updateCompanySettings`, `getSystemConfig`, `updateSystemConfig`.
  - `recordAuditEvent` (`audit.service.ts`): Best-effort sanitizer & inserter into `audit_logs`.
  - `crudOpsService.safeDeleteWorkflow`: Deletes `approval_workflows`.
  - Single-record export engine (`record-export.service.ts`): Already supports `audit_log`, `department`, `designation`, `employee`.
- **Mailer, Storage, Scheduler & Reports**:
  - Nodemailer (`apps/api/src/shared/mail/mailer.ts`): `inspectSmtpConfiguration`, `isSmtpConfigured`, `verifySmtpConnection`, `sendMailMessage`, `sendPasswordResetOtpEmail`.
  - Cloudinary (`apps/api/src/modules/media/`): Signed upload & `media_assets` table (supports `'company_logo'`, `'company_document'`, `'legal_document'`).
  - Scheduler (`apps/api/src/server.ts`): 60-second interval running `notificationSchedulerService.runTick()` and `reportSchedulerService.runTick()`.
  - Health (`apps/api/src/modules/health/`): `GET /api/v1/health` with `checkDatabaseHealth()`.
  - Report Integration (`apps/api/src/modules/reports/`): 5 existing `REP-ADM-001..005` report definitions in `report-catalog.ts` and `/reports/admin` in UI.

### 2.2 Database Tables Reused (No Duplicates Created)
- Identity & RBAC (`apps/api/src/db/schema/identity.ts`): `users`, `roles`, `permissions`, `user_roles`, `role_permissions`, `user_sessions`, `login_events`, `password_reset_tokens`.
- Organization (`apps/api/src/db/schema/hr.ts`): `employees` (contains `userId` unique FK to `users.id`), `departments` (`headEmployeeId`), `designations` (`departmentId`, `reportingManagerDesignationId`, `level`).
- Admin & Governance: `approval_workflows` (`admin.ts`), `audit_logs` (`audit.ts`), `system_settings` (`system-settings.ts`), `media_assets` (`media.ts`), `notifications` (`notifications.ts`), `report_*` (`reports.ts`).

### 2.3 Frontend (`apps/admin`)
- Existing admin pages (`apps/admin/src/features/admin/`): `UsersManagementPage.tsx`, `RolesPermissionsPage.tsx`, `WorkflowsPage.tsx`, `AuditLogsPage.tsx`, `CompanySettingsPage.tsx`, `SystemSettingsPage.tsx`.
- Existing HR organization pages (`apps/admin/src/features/hr/`): `DepartmentsPage.tsx`, `DesignationsPage.tsx` (complete CRUD pages; can be integrated/linked cleanly).
- Shared UI: `DataTable`, `DataTableFilterDrawer`, `ConfirmDialog`, `ConfirmDeleteDialog`, `RecordDetailDialog`, `FormFields`, `StateViews`, `ToastProvider`, `RequirePermission`, `ProtectedRoute`, `apiClient`.

---

## 3. Critical Missing Functionality

1. **Administration Dashboard (`/admin/dashboard`)**:
   - No KPI summary or security/user growth analytics endpoint (`GET /admin/dashboard`) or dashboard UI page.
2. **Complete User Account Lifecycle**:
   - Missing `username`, `suspended` status, `invitedAt`, invitation token send/resend/revoke workflow via Nodemailer, account unlock (`POST /users/:id/unlock`), suspend/reactivate, restore archived user, employee-user linking (`employees.userId`) directly from User Management, reporting manager / designation / department visibility, active session inspection per user, forced session revocation, and `users.export` endpoint.
3. **Complete RBAC Role & Permission Management**:
   - Missing `GET /roles/:roleId` detail view (assigned users list & permissions), custom role clone/duplicate, role edit (name/description/isActive), role delete/archive (`roles.delete`), permission search & bulk module toggle, permission catalog category grouping & sensitivity flags, and missing `designations.delete` in `PERMISSION_CATALOG` (currently breaks non-CEO delete in `hr.routes.ts:100`).
4. **Department, Designation & Org Hierarchy Integration**:
   - Missing Administration cross-module views linking existing HR `departments` and `designations` (user counts per department, role mapping, department access policy summaries, interactive reporting structure tree) without creating duplicate tables.
5. **Expanded Company Settings & System Configuration**:
   - `CompanySettingsPage` lacks company logo upload (`company_logo`), registered vs office address, alternate phones, website, CIN, timezone/language/date-time formats, working days/hours, and loading/error views.
   - System Configuration lacks `system_config` enforcement, maintenance mode banner rendering in `AdminLayout`, SMTP/Cloudinary connection verification UI (masked status without secret leaks), pagination/upload/export limits governance, and public bootstrap config endpoint (`GET /admin/public-config`).
6. **Security Settings, Login History & Session Management**:
   - No dedicated Security Policy config (`passwordMinLength`, `passwordExpiryDays`, `maxFailedLoginAttempts`, `lockoutDurationMinutes`, `mfaReady`, `loginNotificationEnabled`), no `/admin/login-events` explorer, no `/admin/sessions` explorer/revocation UI, no security alert detection.
7. **Audit Logs Explorer Enhancements**:
   - Backend `listAuditLogs` truncates at `.limit(200)` before slicing in JS, lacks server-side filters (`action`, `actorUserId`, `entityId`, `dateFrom`, `dateTo`, `requestId`, `module`) and omits `beforeData` / `afterData` in list response. UI hardcodes `pageSize=100` client-side and omits JSON diff inspection in `RecordDetailDialog`.
8. **Access Request Workflow**:
   - No `access_requests` table, multi-stage approval workflow (`Employee -> Manager -> Admin -> CEO`), temporary access expiry tracking, or automated revocation tick in `server.ts`.
9. **Backup & Recovery Visibility, System Health & Feature Management**:
   - No backup history/metadata/restore request-and-approval tracking (`backup_history` + audit logging, never exposing DB credentials), no admin system health dashboard (`GET /admin/system-health` inspecting DB latency, SMTP status, Cloudinary status, scheduler status, failed jobs, recent errors), no module/feature toggle registry with dependency checks (`feature_flags` / `system_settings`), and no unified Import/Export monitoring console (`/admin/import-export`).
10. **Administration Reports Expansion**:
    - Report catalog currently has `REP-ADM-001` through `REP-ADM-005` (`user_activity`, `login_history`, `audit_logs`, `permission_changes`, `user_access`); needs full coverage of all 15 requested admin & security reports integrated cleanly into the existing Report Management engine.

---

## 4. Security Gaps & Privilege Escalation Risks

| Severity | Finding | Current Behavior | Required Fix |
| :--- | :--- | :--- | :--- |
| **CRITICAL** | **Privilege Escalation via User Creation/Update** | Any user with `users.create` or `users.update` (e.g. `system_admin`) can pass `ceo_super_admin` `roleId` and elevate themselves or a new account to wildcard `*` Super Admin. | Block non-`ceo_super_admin` actors from creating, editing, suspending, archiving, or assigning `ceo_super_admin` users/roles; prevent self-role modification (`userId === actorUserId` cannot change `roleIds`). |
| **CRITICAL** | **System Role Tampering** | `rolesService.updateRole` only stops deactivating `ceo_super_admin`; allows altering system roles (`ceo_super_admin`, `system_admin`, etc.) and granting permissions the caller does not own. | Protect `isSystem === true` role metadata (`code`, `isActive`, `ceo_super_admin` permissions) from deletion/deactivation; enforce caller permission subset check unless caller is `ceo_super_admin`. |
| **HIGH** | **Dead Security Policy Configs** | `sessionTimeoutMinutes`, `enforceStrongPasswords`, `enableAuditTrail` in `system_settings['system_config']` are stored in UI but ignored by backend auth, password creation, and audit logger. | Enforce dynamic password policy during create/reset/change password, enforce idle timeout against `user_sessions.lastSeenAt`, and respect `auditRetentionDays`. |
| **HIGH** | **`mustChangePassword` Not Enforced** | Users with `mustChangePassword: true` can access all ERP APIs after login without changing password. | Gate `requireAuth` (or return `403 PASSWORD_CHANGE_REQUIRED`) for routes outside `/auth/change-password`, `/auth/logout`, `/auth/me`, `/admin/public-config`. |
| **HIGH** | **Incomplete Session Revocation & Account Unlock** | Changing a user's `roleIds` or setting `mustChangePassword: true` does not revoke existing sessions; `status: 'active'` does not clear `failedLoginAttempts`/`lockedUntil`. | Force session revocation in DB (`revokedAt = now()`, log `session_revoked`) whenever `roleIds`, `status !== 'active'`, `passwordHash`, or `mustChangePassword: true` changes; add explicit `/unlock` clearing counters. |
| **MEDIUM** | **Non-Constant-Time CSRF Comparison & Missing DB Token Cleanup** | `requireAuth` checks `csrfHeader !== sessionContext.csrfToken`; `purgeExpiredPasswordResetTokens` & expired session cleanup never run in `server.ts`. | Use `timingSafeHexEquals` / `crypto.timingSafeEqual` on CSRF check; run hourly/daily cleanup inside scheduler tick (when `NODE_ENV !== 'test'`). |
| **MEDIUM** | **RBAC Catalog Drift** | `designations.delete` is missing from `PERMISSION_CATALOG`; `admin.read`, `users.export`, `roles.delete` are absent or unwired; Header dropdown links `/admin/users` & `/admin/company-settings` lack `hasPermission`. | Add missing permissions in `rbac-catalog.ts`, enforce `admin.read` / `users.export`, gate Header dropdown items cleanly, and protect last active Super Admin from archive/demotion. |

---

## 5. Database Impact Analysis (Strict Additive Migration Strategy)

### Existing Tables Reused Without Duplication
`users`, `roles`, `permissions`, `user_roles`, `role_permissions`, `user_sessions`, `login_events`, `password_reset_tokens`, `employees`, `departments`, `designations`, `audit_logs`, `system_settings`, `approval_workflows`, `media_assets`, `notifications`, `report_*`.

### Additive Columns Needed
1. **`users`** (`identity.ts`):
   - `username` (`varchar(64)` nullable unique — backfill-friendly, unique when present)
   - `suspended_reason` (`text`)
   - `locked_reason` (`varchar(255)`)
   - `password_changed_at` (`timestamp with time zone`)
   - `invited_at` (`timestamp with time zone`)
   - `invited_by_user_id` (`uuid`)
   - Update `user_status` enum additively: `'active'`, `'inactive'`, `'locked'`, `'suspended'`, `'invited'`.
2. **`roles`** (`identity.ts`):
   - `hierarchy_level` (`integer default 10 not null`) — enables hierarchy-based privilege checks (`100` for Super Admin, `90` System Admin, `50` Managers, `20` Executives, `10` Staff/Employee)
   - `deleted_at` (`timestamp with time zone`) — safe soft-archive for custom roles (`isSystem === false`).
3. **`permissions`** (`identity.ts`):
   - `category` (`varchar(64)`)
   - `is_sensitive` (`boolean default false not null`) — flags financial/payroll/audit/security sensitive permissions for CEO approval in Access Requests.
4. **`user_sessions`** (`identity.ts`):
   - `device_type` (`varchar(32) default 'web' not null`)
   - `device_label` (`varchar(160)`)
   - `revoked_by_user_id` (`uuid` FK `users.id` set null)
   - `revoke_reason` (`varchar(160)`).
5. **`audit_logs`** (`audit.ts`):
   - `module` (`varchar(64)`)
   - `user_agent` (`text`)
   - `result` (`varchar(24) default 'success' not null`)
   - `remarks` (`text`)
   - Indexes: `(module, created_at)`, `(action, created_at)`.
6. **`approval_workflows`** (`admin.ts`):
   - `step_order` (`integer default 1 not null`), `department_id` (`uuid` FK `departments.id` set null), `max_amount_threshold` (`numeric(14,2)`).

### New Additive Admin Tables (`apps/api/src/db/schema/admin.ts`)
Only for domains with no existing equivalent table:
1. **`user_invitations`**: `id`, `userId`, `email`, `tokenHash` (unique), `status` (`pending | accepted | revoked | expired`), `expiresAt`, `invitedByUserId`, `acceptedAt`, `revokedAt`, `createdAt`.
2. **`access_requests`**: `id`, `requestNumber` (unique), `requesterUserId`, `requesterEmployeeId`, `requestType` (`new_module_access | additional_permission | temporary_access | role_change | department_access | restricted_report_access`), `targetModule`, `targetPermissionCode`, `targetRoleId`, `targetDepartmentId`, `reason`, `durationDays`, `expiresAt`, `status` (`draft | submitted | pending_manager | pending_admin | pending_ceo | approved | rejected | expired | cancelled`), `requiresCeoApproval`, `managerApproverUserId`, `managerDecidedAt`, `managerComments`, `adminDeciderUserId`, `adminDecidedAt`, `adminComments`, `ceoDeciderUserId`, `ceoDecidedAt`, `ceoComments`, `grantedAt`, `revokedAt`, `createdAt`, `updatedAt`.
3. **`access_request_grants`**: Tracks active temporary/approved grants so the background scheduler in `server.ts` cleanly revokes expired temporary access without disturbing baseline role assignments.
4. **`backup_history`**: `id`, `backupCode` (unique), `backupType` (`automated | manual | pre_migration`), `storageProvider` (`postgresql_pg_dump | neon_snapshot | local_archive`), `fileSizeBytes`, `checksumSha256`, `status` (`completed | failed | running | restore_requested | restore_approved | restored`), `verifiedRecoverable`, `retentionUntil`, `initiatedByUserId`, `restoreRequestedByUserId`, `restoreApprovedByUserId`, `notes`, `startedAt`, `completedAt`, `createdAt` (never stores credentials or connection strings).
5. **`security_events`**: `id`, `eventType` (`brute_force_detected | account_locked | unauthorized_access_attempt | role_escalation_blocked | critical_setting_changed | backup_restore_requested`), `severity` (`low | medium | high | critical`), `userId`, `ipAddress`, `userAgent`, `description`, `metadataJson`, `isResolved`, `resolvedByUserId`, `resolvedAt`, `createdAt`.
6. **`feature_flags`**: `id`, `featureKey` (unique), `module`, `name`, `description`, `isEnabled`, `dependsOnKeys` (`jsonb`), `configJson` (`jsonb`), `updatedBy`, `updatedAt`, `createdAt`.

---

## 6. Module Dependencies

```
Administration Module
 ├── Auth & Identity (users, roles, user_sessions, login_events, password_reset_tokens)
 ├── HR Module (reuses employees, departments, designations, holidays — zero duplicate master records)
 ├── Audit Service (audit_logs, recordAuditEvent — append-only compliance logging)
 ├── Notifications & Mailer (SMTP invitations, security alert emails, in-app notifications)
 ├── Media / Cloudinary (company_logo, company_document, asset health checks)
 ├── System Settings (shared JSON store for company_profile, system_config, admin_security_policy, etc.)
 ├── Health & Scheduler (DB latency, worker tick status, session/token/temporary-access cleanup)
 └── Report Management (extends admin.* report adapters with real session/security/backup/access data)
```

---

## 7. Phased Implementation Roadmap (8 Phases)

1. **Phase 1: Audit, Database Schema & Migrations, Security Guardrails, Administration Dashboard & Complete User Management**
   - Additive migration (`0032_*`), missing RBAC permissions (`designations.delete`, `roles.delete`, `admin.*`), privilege-escalation & Super Admin guards, Administration Dashboard (`/admin/dashboard`), full User Lifecycle (username, employee linking, invite/resend/revoke, suspend/unlock/restore, session count, `users.export`).
2. **Phase 2: Role Management & Centralized Permission Management**
   - Role detail API & drawer, role duplication, soft-delete unused custom roles, hierarchy enforcement, Permission Catalog Matrix page (`/admin/permissions`) grouped by category/sensitivity with module search and advanced access level documentation/inspection.
3. **Phase 3: Department, Designation & Organizational Reporting Hierarchy Integration**
   - Administration wrappers/views (`/admin/departments`, `/admin/hierarchy`) reading HR's `departments`, `designations`, and `employees` master data cleanly with user/role mappings, department activity counts, and visual interactive org reporting structure tree (without duplicating HR tables).
4. **Phase 4: Company Settings, Branding & System Configuration**
   - Expand `company_profile` (Company Logo upload via existing Cloudinary flow, Revotek defaults: `www.revotekelevators.com`, `revotekservices@gmail.com`, `+91 92659 99898 / +91 98981 82761`, GSTIN, PAN, CIN, working days/hours, office address, holiday link) & `system_config` + `GET /admin/public-config` + Maintenance Banner rendering + SMTP/Cloudinary non-secret status cards + Full Edit dialog for `WorkflowsPage`.
5. **Phase 5: Security Settings, Login History & Session Management**
   - Security Policy Settings page (`/admin/security-settings`) with live backend enforcement of password complexity/age, lockout thresholds, `mustChangePassword`, and idle session timeout + Login History & Security Events Monitor (`/admin/login-history`) + Active Sessions Monitor (`/admin/sessions`) with device/IP details and individual/bulk session revocation.
6. **Phase 6: Enhanced Audit Logs & Access Request Management**
   - Upgrade `/admin/audit-logs` to true SQL pagination, multi-field filters, before/after JSON diff viewer, export permission check, and append-only enforcement.
   - Build Access Request Management (`/admin/access-requests`) with Employee submission -> Manager -> Admin -> CEO (for sensitive permissions) workflow, temporary duration grants, and automated expiry revocation inside `server.ts`.
7. **Phase 7: Backup & Recovery Visibility, System Health, Feature Management & Import/Export Monitor**
   - Build Backup & Recovery console (`/admin/backups` — metadata logging, verification, two-person restore request + approval with zero credential exposure), Live System Health monitor (`/admin/system-health`), Feature & Module Toggle registry with dependency warnings (`/admin/features`), and Import/Export Activity Monitor (`/admin/import-export`), plus Administration Settings (`/admin/settings`).
8. **Phase 8: 15 Administration Reports, Cross-Module Integration, Security Penetration Audit & Final QA**
   - Implement all 15 `admin.*` report datasets in the existing Report Management adapter (reusing `report-catalog.ts` & `ReportViewerPage.tsx`), verify Header/Sidebar permission gates, audit every endpoint against escalation/IDOR/CSRF vectors, execute full live PostgreSQL migration/seed checks + `typecheck`, `lint`, `test`, `build`, and finalize `docs/ADMINISTRATION_MODULE_IMPLEMENTATION.md` and `docs/ADMINISTRATION_MODULE_SECURITY.md`.
