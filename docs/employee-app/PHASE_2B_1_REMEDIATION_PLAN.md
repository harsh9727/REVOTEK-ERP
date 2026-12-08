# Revotek ERP — Phase 2B.1 Remediation Plan

**Date:** 2026-12-08  
**Target Scope:** Resolve High, Medium, and Low findings identified in `PHASE_2B_FINAL_AUDIT_BEFORE_PHASE_3.md` cleanly and add live PostgreSQL concurrency integration tests without modifying Admin Web UX or creating `apps/employee-mobile`.

---

## 1. Environment & Data Safety Verification

- **Database:** `revotek_erp` on `localhost` (`::1:5432`), PostgreSQL `19.0`.
- **Conflict Pre-Check (`duplicateActiveTasksPerAmcVisit`):** `0` conflicting rows (`[]`).
- **Existing Data Counts:** `users: 1`, `employees: 0`, `user_sessions: 5`, `active_tasks: 0`, `amc_visits: 0`.
- **Destructive Migration Check:** All schema additions (`user_refresh_tokens`, partial unique index `uq_tasks_active_amc_visit`) are 100% additive; zero `DROP`, `TRUNCATE`, or data cleanup needed.

---

## 2. Finding-to-File Remediation Plan

| Finding ID | Root Cause Verified | Planned Fix | Affected Files | DB Impact | Risk |
|---|---|---|---|---|---|
| **HIGH-01** | `cleanupExpiredAuthRecords()` (`admin-security.service.ts:475-481`) revokes sessions where `expires_at < now()`, killing mobile refresh sessions after 120m. `middleware/auth.ts:79-82` also revokes entire refreshable session on access idle timeout. | Cleanup only revokes sessions when `(refresh_expires_at IS NULL AND expires_at < now()) OR (refresh_expires_at IS NOT NULL AND refresh_expires_at < now())`. On Bearer idle timeout, return `401` requiring `/auth/refresh` without destroying `refreshExpiresAt` session eligibility (explicit revocations & password reset still revoke `user_sessions`). | `admin-security.service.ts`, `middleware/auth.ts`, `auth.repository.ts` | None | Low |
| **HIGH-02** | `rotateMobileSessionToken()` (`auth.repository.ts:186-214`) overwrites `refresh_token_hash` without atomic compare-and-swap or consumed-token history, enabling concurrent rotation races and blind reuse for rotated tokens. | Add `user_refresh_tokens` ledger table (`0035`) with unique `token_hash`, `consumed_at`, `revoked_at`, `replaced_by_id`. Inside transaction, atomically claim `WHERE id = $id AND consumed_at IS NULL AND revoked_at IS NULL` + update `user_sessions WHERE id = $sessionId AND refresh_token_hash = $oldHash AND revoked_at IS NULL`. On consumed/revoked replay, revoke compromised session family (`user_sessions.revokedAt` + session's `user_refresh_tokens`), audit `auth.refresh_reuse_detected`, return `401`. | `db/schema/identity.ts`, `0035_phase2b1_security_hardening.sql`, `auth.repository.ts`, `auth.service.ts`, `phase2b-mobile.test.ts` | Additive table `user_refresh_tokens` | Low–Med |
| **HIGH-03** | API suite mocks `getDb()` / repositories against synthetic `revotek_erp_test`. | Add isolated live PostgreSQL integration suite (`phase2b1-live-db.integration.test.ts`) running against isolated local DB (`revotek_erp_phase2b1_test`) verifying constraints, transactions, concurrency, cleanup, and `audit_logs`. | `apps/api/src/__tests__/phase2b1-live-db.integration.test.ts` | Isolated disposable local test DB | None on `revotek_erp` |
| **MEDIUM-01** | `generateDueRecurringAndAmcTasks()` (`tasks-field.repository.ts:1423-1617`) lacks advisory lock and unique index on active `tasks.amc_visit_id`. | Acquire `pg_advisory_xact_lock(74001)` at tx start, keep `isNull(amcVisits.linkedTaskId)` guard, add partial unique index `uq_tasks_active_amc_visit` in `0035`. | `tasks-field.repository.ts`, `db/schema/tasks.ts`, `0035_phase2b1_security_hardening.sql` | Additive partial unique index (`0` existing conflicts) | Low |
| **MEDIUM-02** | `completeWork()` (`tasks-field.repository.ts:979`) checks terminal status only prior to transaction without conditional SQL `WHERE`. | Update `tasks` first inside `tx` with `WHERE id = $id AND deleted_at IS NULL AND status NOT IN ('completed','submitted_for_review','approved','verified','cancelled')` returning row; throw `ConflictError` (`409`) if `0` rows updated. | `tasks-field.repository.ts`, `tasks.service.ts` | None | Low |
| **MEDIUM-03** | `loginLimiter` (`auth.routes.ts:47-50`) ignores `body.identifier`, falling back to shared IP bucket on mobile logins. | Support normalized `identifier ?? email`, hash with SHA-256 in rate-limit keys (zero plaintext PII in keys), split per-account limiter (`max: 15`) and secondary IP burst limiter (`max: 60`) cleanly. | `auth.routes.ts`, `phase2b-mobile.test.ts` | None | Low |
| **MEDIUM-04** | Default `employee` role lacks `expenses.read` / `finance.expense.submit` for creating expenses. | **Documented / Deferred intentionally:** `employee` role permissions remain unchanged per Phase 2B.1 rule against modifying role permissions without approval; mobile Expense Submit remains gated for Phase 2C/4 decision. | Reports only | None | None |
| **MEDIUM-05** | Expired `mobile_idempotency_keys` not pruned; concurrent attendance check-in PG `23505` surfaces `500`. | Prune expired `mobile_idempotency_keys` in batches of 500 inside `cleanupExpiredAuthRecords()`; catch PG SQLSTATE `23505` on constraint `uq_attendance_employee_date` in `attendance.repository.ts` and throw `409 ConflictError`. Perform backup restore drill on isolated DB. | `admin-security.service.ts`, `attendance.repository.ts` | None | Low |
| **LOW-01** | `idempotency.ts:127-130` chains `.finally` without `.catch`, risking unhandled promise rejection on DB failure. | Attach `.catch` logging warning cleanly before `.finally` and `.catch(() => {})` on close cleanup. | `middleware/idempotency.ts` | None | Low |
| **LOW-02** | `MAX_IMAGE_UPLOAD_BYTES = 500 KB` (`media.schema.ts:32`). | Preserve `500 KB` security cap unchanged; document `expo-image-manipulator` compression contract for Phase 3. | Documentation only | None | None |
