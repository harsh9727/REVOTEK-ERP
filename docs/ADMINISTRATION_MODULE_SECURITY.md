# Revotek Elevators ERP — Administration Security Specification

Reference: [ADMINISTRATION_MODULE_AUDIT.md](./ADMINISTRATION_MODULE_AUDIT.md) | [ADMINISTRATION_MODULE_ARCHITECTURE.md](./ADMINISTRATION_MODULE_ARCHITECTURE.md)

---

## 1. Threat Model & Mandatory Controls

### 1.1 Privilege Escalation Prevention
- **Super Admin Isolation**:
  - `ceo_super_admin` (`hierarchy_level = 100`) can only be assigned, edited, suspended, reset, or removed by another authenticated `ceo_super_admin`.
  - Non-Super Admin administrators (`system_admin`, `hierarchy_level = 90`) receive `403 FORBIDDEN` + a `security_events` alert (`role_escalation_blocked`) if they attempt to assign `ceo_super_admin` or permissions they do not possess.
- **Self-Modification Lock**:
  - No user can modify their own assigned roles (`roleIds`), archive themselves, suspend/deactivate themselves, or approve their own `access_requests` or `backup_history` restore requests (enforces strict maker-checker separation).
- **Last Super Admin Guard**:
  - Reject deactivation, archiving, or stripping the `ceo_super_admin` role from the sole remaining active `ceo_super_admin` account.
- **System-Critical Role Protection**:
  - Built-in roles (`isSystem === true`) cannot have their `code` changed, cannot be archived/deleted, and `ceo_super_admin` cannot have wildcard permissions deactivated.

### 1.2 Session & Authentication Hardening
- **Dynamic Security Policy Enforcement**:
  - Enforce `minPasswordLength`, complexity, `maxFailedLoginAttempts`, and `lockoutDurationMinutes` from `system_settings['admin_security_policy']` (falling back safely to hardened defaults).
  - Enforce `mustChangePassword === true` in `requireAuth` (rejecting general ERP routes with `403 PASSWORD_CHANGE_REQUIRED` until password is updated).
  - Enforce idle `sessionTimeoutMinutes` against `user_sessions.lastSeenAt` (updating `lastSeenAt` cleanly and expiring stale sessions).
  - Compare `x-csrf-token` against `sessionContext.csrfToken` using `crypto.timingSafeEqual`.
- **Automatic Session Revocation**:
  - Revoke active sessions in `user_sessions` (`revokedAt = now()`, `revokedByUserId`, `revokeReason`) and log `session_revoked` in `login_events` whenever:
    - Password is changed or admin-reset
    - Account status transitions from `active` to `inactive` / `locked` / `suspended` / archived
    - Assigned `roleIds` are altered
    - Temporary elevated `access_request_grants` expire
    - Administrator triggers explicit session revocation.

### 1.3 Audit Trail & Data Protection
- **Append-Only Audit Logs**:
  - Expose read & export routes only (`audit_logs.read`). No `PUT`, `PATCH`, or `DELETE` API endpoints exist for `audit_logs`.
  - Sanitize all sensitive fields (`password`, `passwordHash`, `token`, `tokenHash`, `csrfToken`, `otp`, `secret`, SMTP/Cloudinary/DB secrets) before writing `beforeData`/`afterData` and never return secrets or password hashes in API responses.
- **Backup & Infrastructure Redaction**:
  - `backup_history` and `GET /admin/system-health` report status, timestamps, file sizes, SHA-256 checksums, and service health only—never exposing `DATABASE_URL`, SMTP passwords, `CLOUDINARY_API_SECRET`, or connection strings.
  - Database restore operations require two distinct authorized actors (`restoreRequestedByUserId !== restoreApprovedByUserId`) with explicit audit logging.
