# Revotek Employee App — Phase 2B Database Migration Report

**Date:** 2026-12-08  
**Target Database:** `revotek_erp` on `localhost:5432` (`NODE_ENV=development`, PostgreSQL `19.0`)  
**Migration File:** `apps/api/src/db/migrations/0034_phase2b_mobile_foundations.sql`

---

## 1. Pre-Migration Backup Evidence

- **Command Utility:** `C:\Program Files\PostgreSQL\19\bin\pg_dump.exe` (`19.0`)
- **Backup File:** `C:\Users\Infinity\Revotek-ERP-Backups\revotek_erp_pre_phase2b_2026-12-08T07-19-38-518Z.dump`
- **Format:** Custom PostgreSQL archive (`.dump`)
- **Size:** `980,944` bytes (exit code `0`)
- **SHA-256 Checksum:** `79cb906382cfc129c445ccf0507a3bf06d599f0cd7cc468cad97a8bc68fb9b20`
- **Integrity Verification (`pg_restore.exe --list`):** Verified readable with `1,711` archive TOC entries.
- **Note:** Only `pg_restore --list` readability was verified; a full restore drill was not executed.

---

## 2. Surgical RBAC Synchronization Summary

- **Rule Synchronized:** Removed stale `(employee, documents.read)` mapping from `role_permissions` inside an explicit `BEGIN ... COMMIT` transaction.
- **Verification Counts:**
  - Total `role_permissions`: `1241` -> `1240` (`1` row deleted)
  - `employee` (`afe3f516-7e30-44a2-961e-18473d42deff`) grants: `25` -> `24`
  - Remaining `(employee, documents.read)` rows: `0`
  - No other roles or custom permissions were modified.

---

## 3. Additive Schema Changes (`0034_phase2b_mobile_foundations.sql`)

All changes are 100% additive and idempotent (`IF NOT EXISTS`). No existing tables, rows, or columns were dropped or destructively altered.

### 3.1 Existing Table Extensions
1. **`user_sessions`** (`apps/api/src/db/schema/identity.ts`):
   - Added `device_id` (`varchar(128)`)
   - Added `refresh_token_hash` (`varchar(128)`)
   - Added `refresh_expires_at` (`timestamp with time zone`)
   - Added `last_refreshed_at` (`timestamp with time zone`)
   - Added unique index `user_sessions_refresh_token_hash_unique` and btree index `idx_user_sessions_device_id (user_id, device_id)`
2. **`sites`** (`apps/api/src/db/schema/customers.ts`):
   - Added `latitude` (`numeric(10, 7)`)
   - Added `longitude` (`numeric(10, 7)`)
   - Added `geofence_radius_meters` (`integer DEFAULT 250 NOT NULL`)
3. **`notification_user_devices`** (`apps/api/src/db/schema/notifications-ops.ts`):
   - Added `device_id` (`varchar(128)`)
   - Added `os_version` (`varchar(64)`)
   - Added `device_model` (`varchar(120)`)
   - Added index `idx_notif_devices_user_device (user_id, device_id)`

### 3.2 New Mobile Foundation Tables (`apps/api/src/db/schema/mobile.ts`)
1. **`action_location_events`**:
   - Stores single foreground action-based GPS coordinates (`ATTENDANCE_CHECK_IN`, `ATTENDANCE_CHECK_OUT`, `VISIT_CHECK_IN`, `TASK_START`, `TASK_COMPLETION`, `VISIT_CHECK_OUT`), `accuracy_meters`, `altitude_meters`, Haversine `distance_from_site_meters`, `geofence_status`, `is_mock_location`, `device_id`, `app_version`, `captured_at`, `received_at`, `metadata_json`.
   - Indexed on `(employee_id, captured_at)`, `(entity_type, entity_id)`, `(action_type, captured_at)`.
2. **`mobile_idempotency_keys`**:
   - Stores offline mutation replay locks (`idempotency_key`, `user_id`, `method`, `path`, `request_hash`, `status`, `response_status`, `response_body`, `expires_at`).
   - Unique index `uq_mobile_idempotency_user_method_path_key (user_id, method, path, idempotency_key)` and expiry index `idx_mobile_idempotency_expires_at (expires_at)`.

---

## 4. Migration Execution Status

- Applied via `pnpm.cmd --filter @revotek/api db:migrate` -> exited with code `0` (`migrations applied successfully!`).
- **Drizzle Authoring Note:** Generated as a custom additive migration (`drizzle-kit generate --custom`) so legacy non-Phase-2B metadata differences do not trigger unintended destructive statements.
