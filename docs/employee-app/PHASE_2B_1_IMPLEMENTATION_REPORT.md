# Revotek ERP — Phase 2B.1 Implementation Report

**Date:** 2026-12-08  
**Phase:** Phase 2B.1 — Security Hardening, Concurrency Fixes & Live Database Verification  
**Scope Executed:** Backend (`apps/api`) & Documentation (`docs/employee-app/`). Zero Admin Web (`apps/admin`) functional changes and zero Mobile App (`apps/employee-mobile`) scaffolding created in this phase.

---

## 1. Executive Summary

All 3 High, 5 Medium, and 2 Low findings raised in `PHASE_2B_FINAL_AUDIT_BEFORE_PHASE_3.md` have been remediated or formally documented within policy, verified via both unit regression suites and live PostgreSQL concurrency integration tests against an isolated test database (`revotek_erp_phase2b1_test`).

---

## 2. File-by-File Implementation Summary

| Finding ID | Classification | Code / Schema Changes Implemented | Files Modified / Created |
|---|---|---|---|
| **HIGH-01** | Fixed & Verified | Updated `adminSecurityService.cleanupExpiredAuthRecords()` so refreshable mobile sessions are only expired when `refresh_expires_at < now()` (web/non-refreshable sessions continue expiring on `expires_at < now()`). Added `sessionRefreshExpiresAt` to `AuthContext` (`auth.context.ts`, `authRepository.findActiveSessionContext`) and updated `requireAuth` idle-timeout handling in `middleware/auth.ts` so idle Bearer sessions with a valid `refreshExpiresAt` window return `401` (prompting `/auth/refresh`) without revoking the underlying session family. Updated `listActiveUserSessions()` to list active mobile sessions whose `refreshExpiresAt` is still valid. | `apps/api/src/modules/admin/admin-security.service.ts`, `apps/api/src/modules/auth/auth.context.ts`, `apps/api/src/middleware/auth.ts`, `apps/api/src/modules/auth/auth.repository.ts` |
| **HIGH-02** | Fixed & Verified | Added additive `user_refresh_tokens` ledger table via Drizzle schema + migration `0035_phase2b1_security_hardening.sql` (including idempotent backfill of any existing active sessions). Updated `createSession` to insert initial ledger token atomically inside `db.transaction`. Rewrote `rotateMobileSessionToken()` to atomically claim `WHERE id = $id AND consumed_at IS NULL AND revoked_at IS NULL` AND CAS-update `user_sessions WHERE id = $sessionId AND refresh_token_hash = $expected AND revoked_at IS NULL`, then insert replacement token with `replaced_by_id`. Updated `authService.refreshMobileSession()` so consumed/revoked/racing replay invokes `revokeSessionFamily()` (revoking compromised `user_sessions` row and all its `user_refresh_tokens` rows without terminating unrelated device sessions), logs `session_revoked`, records `auth.refresh_reuse_detected` audit log, and returns `401`. Extended `revokeSessionById`, `revokeUserSessionOwned`, `revokeAllUserSessions`, `completePasswordReset`, and `adminSecurityService.revokeSession` to revoke `user_refresh_tokens` transactionally. | `apps/api/src/db/schema/identity.ts`, `apps/api/src/db/migrations/0035_phase2b1_security_hardening.sql`, `apps/api/src/modules/auth/auth.repository.ts`, `apps/api/src/modules/auth/auth.service.ts`, `apps/api/src/modules/admin/admin-security.service.ts` |
| **HIGH-03** | Fixed & Verified | Added full live PostgreSQL integration test suite running against isolated local database `revotek_erp_phase2b1_test` (with hard localhost + database-name safety assertion) verifying all 13 authentication, concurrency, unique constraint, idempotency, cleanup, audit log, and bidirectional AMC sync scenarios. | `apps/api/src/__tests__/phase2b1-live-db.integration.test.ts` |
| **MEDIUM-01** | Fixed & Verified | Acquired PostgreSQL transaction advisory lock `SELECT pg_advisory_xact_lock(74001)` at the start of `generateDueRecurringAndAmcTasks()` and added additive partial unique index `uq_tasks_active_amc_visit` (`WHERE amc_visit_id IS NOT NULL AND deleted_at IS NULL`) via `schema/tasks.ts` and migration `0035`. | `apps/api/src/modules/tasks/tasks-field.repository.ts`, `apps/api/src/db/schema/tasks.ts`, `apps/api/src/db/migrations/0035_phase2b1_security_hardening.sql` |
| **MEDIUM-02** | Fixed & Verified | Moved the `tasks` update to execute first inside `completeWork()`'s database transaction with an atomic conditional `WHERE` excluding terminal statuses (`completed`, `submitted_for_review`, `approved`, `verified`, `cancelled`) and `deleted_at IS NULL`. Zero updated rows throws `ConflictError` (`409`) and rolls back cleanly. | `apps/api/src/modules/tasks/tasks-field.repository.ts` |
| **MEDIUM-03** | Fixed & Verified | Updated `loginLimiter` in `createAuthRouter()` to normalize `identifier ?? email` and hash it with SHA-256 for per-account throttling (`max: 15`) across mobile login formats (`email`, `phone`, `employeeCode`, `identifier`) without storing plaintext PII in keys or locking out coworkers on shared NAT IPs. Added secondary per-IP burst limiter (`loginIpLimiter`, `max: 60`) cleanly. | `apps/api/src/modules/auth/auth.routes.ts` |
| **MEDIUM-04** | Intentionally Deferred (Documented) | Preserved `employee` role permissions strictly unchanged (`24` permissions; `documents.read` remains absent from Phase 2A). `POST /api/v1/finance/expenses` remains gated behind `expenses.create` for Phase 2C/4 decision without unapproved RBAC mutation. | Verified in `revotek_erp` DB (`24` permissions on `employee`) |
| **MEDIUM-05** | Fixed & Verified | Added batched deletion (`LIMIT 500`, up to 20 iterations per sweep) of expired `mobile_idempotency_keys` (`expires_at < now()`) inside `cleanupExpiredAuthRecords()`. Added clean PostgreSQL SQLSTATE `23505` handling in `attendanceRepository.checkIn()` mapping `uq_attendance_employee_date` conflicts to `409 ConflictError`. Completed full `pg_dump` + isolated `pg_restore` drill verification. | `apps/api/src/modules/admin/admin-security.service.ts`, `apps/api/src/modules/attendance/attendance.repository.ts` |
| **LOW-01** | Fixed & Verified | Added `.catch(...)` warning logger before `.finally(...)` on response persistence inside `withMobileIdempotency()` and `.catch(() => {})` on aborted `res.on('close')` cleanup (`!finalized && !res.writableEnded`) to prevent unhandled promise rejections. | `apps/api/src/middleware/idempotency.ts` |
| **LOW-02** | Preserved & Documented | Verified `MAX_IMAGE_UPLOAD_BYTES = 500 * 1024` (`512,000` bytes / `500 KB`) remains intact in `packages/shared/src/media/media.schema.ts`. Phase 3 Mobile Client Contract documented below. | `packages/shared/src/media/media.schema.ts` |

---

## 3. Backup & Migration Verification Summary

- **Existing Pre-Phase-2B Backup Verified:** `C:\Users\Infinity\Revotek-ERP-Backups\revotek_erp_pre_phase2b_2026-12-08T07-19-38-518Z.dump` (`980,944` bytes, SHA-256 `79CB906382CFC129C445CCF0507A3BF06D599F0CD7CC468CAD97A8BC68FB9B20`, `1,726` TOC entries).
- **Fresh Pre-Phase-2B.1 Backup Taken:** `C:\Users\Infinity\Revotek-ERP-Backups\revotek_erp_pre_phase2b1_2026-12-08T09-32-51-914Z.dump` (`989,811` bytes, created `2026-12-08T09:33:00.661Z`, SHA-256 `5AC9F7471665C87E41330F678EF25CCA6A67911215E46FBC54AAD9E18160B0A4`, `1,744` TOC lines).
- **Restore Drill Performed:** Restored pre-Phase-2B.1 backup into disposable local DB `revotek_erp_restore_drill` via `pg_restore.exe` (exit code `0`; verified `215` public tables, `1` user, `19` roles, `1,240` role permissions, `5` sessions, `latest_migration_id = 35`), then dropped `revotek_erp_restore_drill`.
- **Migration `0035_phase2b1_security_hardening.sql`:** Tested first against isolated DB `revotek_erp_phase2b1_test`, then applied cleanly to development DB `revotek_erp` (`drizzle.__drizzle_migrations` id `36`).
- **Pre-Migration & Post-Verification DB State (`revotek_erp`):** `users: 1`, `employees: 0`, `user_sessions: 5`, `tasks: 0`, `amc_visits: 0`, `employee` permissions: `24` (`documents.read` = false).

---

## 4. Phase 3 Mobile Client Contract Notes (LOW-02 & Auth Flow)

1. **Image Compression Before Upload (`LOW-02`):** `apps/employee-mobile` must compress and resize camera/gallery images using `expo-image-manipulator` (e.g., max width `1280px`–`1600px`, JPEG quality `0.7`–`0.75`) until binary payload size is strictly `<= 500 KB` (`512,000` bytes = `MAX_IMAGE_UPLOAD_BYTES`) before requesting a Cloudinary upload signature.
2. **Client Refresh Mutex (`HIGH-01` / `HIGH-02`):** Although the backend now enforces strict atomic single-use refresh rotation + session-family reuse revocation against concurrent requests, `apps/employee-mobile` should also wrap `/auth/refresh` in an in-memory promise lock (single-flight refresh queue) so simultaneous 401-retried API calls share one refresh request instead of triggering replay detection on the second request.
3. **Expense Submission Decision (`MEDIUM-04`):** Either keep mobile Expense submission hidden unless `expenses.create` is granted, or authorize `expenses.read` + `expenses.create` for `employee` prior to Phase 4.
