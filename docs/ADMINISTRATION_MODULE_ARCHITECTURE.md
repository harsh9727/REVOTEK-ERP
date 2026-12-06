# Revotek Elevators ERP — Administration Management Architecture

Reference: [ADMINISTRATION_MODULE_AUDIT.md](./ADMINISTRATION_MODULE_AUDIT.md) | [ADMINISTRATION_MODULE_SECURITY.md](./ADMINISTRATION_MODULE_SECURITY.md)

---

## 1. Architectural Principles

1. **Single Source of Truth (Zero Table Duplication)**:
   - User login identities live strictly in `users`; HR master profiles live in `employees` (linked via `employees.userId`).
   - Departments and designations live exclusively in `departments` and `designations`.
   - Company/system configuration values live in `system_settings`.
   - Compliance events append exclusively to `audit_logs`.
   - Reporting stays 100% inside the existing `modules/reports` engine (`report_definitions` + `ReportViewerPage`).
2. **Backend-Enforced Security Before UI Visibility**:
   - Every Administration API validates authentication (`requireAuth`), RBAC permission (`requirePermission`/`requireAnyPermission`), privilege hierarchy (`assertCanMutateTargetUser`, `assertCanMutateRole`), and immutable audit logging.
3. **Reusable API Design (Web Admin + Future Mobile App)**:
   - Standardized `{ success, data, error, meta }` envelopes, Bearer + HttpOnly Cookie auth support, paginated JSON query contracts, and Zod schemas in `@revotek/shared`.

---

## 2. Backend Module Layout (`apps/api/src/modules/`)

- `apps/api/src/modules/users/` (expanded):
  - `users.service.ts` / `users.repository.ts` / `users.routes.ts`: Adds employee linking (`employees.userId`), `username` uniqueness, invitation dispatch/resend/revoke (`user_invitations`), `POST /users/:id/unlock`, `/suspend`, `/reactivate`, `/restore`, `/revoke-sessions`, `GET /users/:id/sessions`, `GET /users/:id/activity`, `GET /users/export`, and hierarchy guards.
- `apps/api/src/modules/roles/` (expanded):
  - `roles.service.ts` / `roles.repository.ts` / `roles.routes.ts`: Adds `GET /roles/:id` (with assigned users), `POST /roles/:id/duplicate`, `DELETE /roles/:id` (custom unused roles only), full permission matrix grouping & sensitivity metadata, and system-role protection.
- `apps/api/src/modules/admin/` (expanded modular services):
  - `admin.routes.ts` (cleanly delegates to domain services below)
  - `admin-dashboard.service.ts` (KPI counts + monthly growth + dept/role distribution + security alerts + health summary)
  - `admin-organization.service.ts` (reads HR `departments`, `designations`, `employees`, and RBAC `user_roles` to render Dept/Role mapping & reporting tree)
  - `admin-security.service.ts` (`login_events` explorer, `user_sessions` global & per-user management, `security_events` alert management, security policy enforcement)
  - `access-requests.service.ts` (multi-step Employee -> Manager -> Admin -> CEO access request engine + scheduled expiry revocation)
  - `admin-operations.service.ts` (Backup metadata & restore approval, Live System Health probe, Feature Flags with dependency checks, Import/Export summary, and Administration settings)
- `apps/api/src/db/schema/`:
  - Additive columns in `identity.ts`, `audit.ts`, and `admin.ts`.
  - New additive tables in `admin.ts`: `user_invitations`, `access_requests`, `access_request_grants`, `backup_history`, `security_events`, `feature_flags`.

---

## 3. Shared Validation & Contracts (`packages/shared/src/admin/`)

- Extend [admin.schema.ts](file:///d:/Revotek-ERP/packages/shared/src/admin/admin.schema.ts) and [rbac.schema.ts](file:///d:/Revotek-ERP/packages/shared/src/rbac/rbac.schema.ts) with strictly typed Zod schemas & response DTOs for:
  - `AdminDashboardSummary`, `AdminSecurityPolicy`, `ExtendedCompanySettings`, `ExtendedSystemConfig`, `PublicBootstrapConfig`
  - `UserInvitationItem`, `SessionListItem`, `LoginEventListItem`, `SecurityEventItem`
  - `AccessRequestItem`, `CreateAccessRequestInput`, `DecideAccessRequestInput`
  - `BackupHistoryItem`, `FeatureFlagItem`, `SystemHealthDetails`

---

## 4. Admin Frontend Architecture (`apps/admin/src/features/admin/`)

All pages reuse `PageHeader`, `DataTable`, `DataTableFilterDrawer`, `ConfirmDialog`, `RecordDetailDialog`, `FormFields`, and existing chart components (`recharts`):

| Route | Component | Permission |
| :--- | :--- | :--- |
| `/admin/dashboard` | `AdminDashboardPage` | `admin.read` |
| `/admin/users` | `UsersManagementPage` (upgraded) | `users.read` |
| `/admin/roles` | `RolesPermissionsPage` (upgraded) | `roles.read` |
| `/admin/permissions` | `PermissionManagementPage` | `roles.read` |
| `/admin/departments` | `AdminDepartmentsPage` (HR-backed) | `departments.read` |
| `/admin/hierarchy` | `OrgHierarchyPage` (HR-backed tree) | `designations.read` |
| `/admin/company-settings` | `CompanySettingsPage` (upgraded + logo) | `settings.read` |
| `/admin/system-settings` | `SystemSettingsPage` (upgraded) | `settings.read` |
| `/admin/security-settings` | `SecuritySettingsPage` | `settings.read` |
| `/admin/login-history` | `LoginHistoryPage` | `audit_logs.read` |
| `/admin/sessions` | `ActiveSessionsPage` | `users.read` |
| `/admin/audit-logs` | `AuditLogsPage` (upgraded SQL + diff) | `audit_logs.read` |
| `/admin/access-requests` | `AccessRequestsPage` | `admin.read` (or self-service `/my-access-requests`) |
| `/admin/workflows` | `WorkflowsPage` (upgraded full edit) | `workflows.read` |
| `/admin/backups` | `BackupRecoveryPage` | `admin.backup.manage` |
| `/admin/system-health` | `SystemHealthPage` | `admin.health.view` |
| `/admin/features` | `FeatureManagementPage` | `settings.read` |
| `/admin/import-export` | `ImportExportMonitorPage` | `audit_logs.read` |
| `/admin/settings` | `AdministrationSettingsPage` | `settings.read` |
| `/reports/admin` | `ModuleReportsHubPage` (15 `admin.*` reports) | `reports.list.view` |
