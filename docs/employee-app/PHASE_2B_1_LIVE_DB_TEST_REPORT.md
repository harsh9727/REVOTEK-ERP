# Revotek ERP — Phase 2B.1 Live PostgreSQL Integration Test Report

**Date:** 2026-12-08  
**Target Database:** `revotek_erp_phase2b1_test` (isolated PostgreSQL 19.0 database restored from backup and migrated through `0035_phase2b1_security_hardening.sql`)  
**Development Database Untouched:** `revotek_erp` verified completely clean (`test_users = 0`, `test_tasks = 0`, `test_visits = 0`)  
**Test File:** `apps/api/src/__tests__/phase2b1-live-db.integration.test.ts`  
**Command Executed:** `$env:RUN_LIVE_DB_TESTS='true'; pnpm.cmd --filter @revotek/api exec vitest run src/__tests__/phase2b1-live-db.integration.test.ts`

---

## 1. Execution Summary

- **Exit Code:** `0`
- **Test Files:** `1 passed (1)`
- **Total Integration Specs:** `9 passed (9)`
- **Test Execution Duration:** `3.78s` (`13.90s` total vitest run including transform/collection)
- **Cleanup Verification:** `afterAll` cleanly removed all synthetic test records in FK-safe order (`isolatedTestDbLeftovers: { test_users: 0, test_tasks: 0, test_visits: 0 }`).

---

## 2. Live PostgreSQL Scenario Coverage Matrix

| Scenario # | Requirement Verified Against Real PostgreSQL | Spec Name | Observed Assertion & Result |
|---|---|---|---|
| **1** | Mobile login against real DB persists session & `user_refresh_tokens` | `1 & 2. Mobile login persists user_refresh_tokens...` | **PASS** — `POST /api/v1/auth/login` (`mobile_android`) created linked `user_sessions` and `user_refresh_tokens` rows (`consumed_at = NULL`, `revoked_at = NULL`). |
| **2** | Refresh token rotation against real DB | `1 & 2. Mobile login persists user_refresh_tokens...` | **PASS** — `POST /api/v1/auth/refresh` set `consumed_at` and `replaced_by_id` on `RT1`, created `RT2`, invalidated `AT1` (`401` on `/auth/me`), and permitted `AT2` (`200`). |
| **3** | Simultaneous concurrent refresh requests (`Promise.all`) | `3. Simultaneous concurrent refresh requests...` | **PASS** — Parallel refreshes with identical `RT` produced exact `[200, 401]`; loser did not overwrite `user_sessions.refresh_token_hash`. |
| **4** | Reuse of previously rotated refresh token | `4. Reuse of previously rotated refresh token...` | **PASS** — Replaying `RT1` after `RT1 -> RT2` returned `401`, revoked victim `user_sessions` (`revoke_reason = 'refresh_token_reuse_detected'`) and all its `user_refresh_tokens`, invalidated `RT2` (`401`), recorded `auth.refresh_reuse_detected` in `audit_logs`, and kept separate iOS device session active (`200` on refresh). |
| **5** | Cleanup job after `expires_at` passes while `refresh_expires_at` valid | `5. Cleanup job preserves sessions...` | **PASS** — Setting `expires_at < now()` while `refresh_expires_at > now()` survived `cleanupExpiredAuthRecords()` (`revoked_at = NULL`, refreshes `200`), while `refresh_expires_at < now()` was revoked (`Expired automatically`, fails `401`). |
| **6** | Logout & session revocation invalidate refresh tokens | `6 & 7. Logout, session revocation, and password change...` | **PASS** — Both `POST /api/v1/auth/logout` and `DELETE /api/v1/auth/sessions/:sessionId` revoked `user_sessions` + `user_refresh_tokens`; subsequent `/auth/refresh` returned `401`. |
| **7** | Password change invalidates existing refresh tokens | `6 & 7. Logout, session revocation, and password change...` | **PASS** — `POST /api/v1/auth/change-password` revoked active sessions & refresh tokens (`401` on old refresh token) while new password logged in `200`. |
| **8** | Concurrent AMC visit task generation (scheduler + manual) | `8. Concurrent recurring/AMC task generation...` | **PASS** — Parallel `Promise.all` calls to `generateDueRecurringAndAmcTasks()` serialized cleanly via `pg_advisory_xact_lock(74001)` + `uq_tasks_active_amc_visit`, creating exact `1` `tasks` row linked to `amc_visits.linked_task_id`. |
| **9** | Simultaneous `completeWork` requests against real DB | `9 & 13. Concurrent completeWork allows 1 success...` | **PASS** — Parallel `POST /api/v1/tasks/:id/complete-work` requests returned exact `[200, 409]`, inserting `1` `task_status_history` completion row and `1` `elevator_service_history` row. |
| **10** | Mobile `Idempotency-Key` DB insert, replay, `409` mismatch & expiry cleanup | `10 & 11. Concurrent attendance check-in...` | **PASS** — Recorded `completed` key in `mobile_idempotency_keys`, replayed `201` with `X-Idempotent-Replay: true`, returned `409` on payload mismatch, and purged expired keys during `cleanupExpiredAuthRecords()`. |
| **11** | Concurrent attendance check-in without idempotency key | `10 & 11. Concurrent attendance check-in...` | **PASS** — Parallel `POST /api/v1/attendance/me/check-in` requests hit `uq_attendance_employee_date` (`23505 -> 409 ConflictError`), returning exact `[201, 409]` with `1` DB row in `attendance_records`. |
| **12** | `audit_logs` non-null `user_agent` and `module` persistence | `12. Audit logs persist non-null user_agent and module...` | **PASS** — Inserted and queried live `audit_logs` row confirming non-null `module = 'mobile_security'` and `user_agent = 'RevotekEmployeeApp/1.0 (iOS 18.1)'`. |
| **13** | Bidirectional `tasks <-> amc_visits` sync against real DB | `9 & 13. Concurrent completeWork allows 1 success...` | **PASS** — `completeWork` synced `amc_visits` to `completed` with `technician_summary`, and `amcRepository.updateVisit(..., { status: 'verified' })` synced `tasks.status` to `approved`. |
