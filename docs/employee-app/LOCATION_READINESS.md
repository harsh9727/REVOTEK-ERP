# Location Tracking Architecture Readiness Audit — Revotek Employee App

**Constraint:** Location tracking is permitted **ONLY for foreground, explicit task-related and site-visit/attendance action events** (`TASK_START`, `VISIT_CHECK_IN`, `VISIT_CHECK_OUT`, `TASK_COMPLETION`, plus explicit attendance check-in/out). **No continuous background tracking.**  
**Verification Basis:** `apps/api/src/db/schema/attendance.ts`, `tasks-field.ts`, `customers.ts`, `apps/api/src/modules/attendance/*`, `tasks/*`, `hr/hr.controller.ts`.

---

## 1. Current State Verified in Source Code

| Area | Current Implementation | Gap Assessment |
|---|---|---|
| Attendance GPS (`attendance.ts:132-135`, `attendance.schema.ts:82-92`) | `check_in_lat`, `check_in_lng`, `check_out_lat`, `check_out_lng` (`numeric(10,7)`), optional & nullable | No `accuracyMeters`, no `capturedAt` GPS timestamp, no `provider`, no mock-location check. `hr_settings.fieldVisitGpsRequired` (`hr.controller.ts:37`) is never enforced in `attendance.service.ts`. |
| Task Visit GPS (`tasks-field.ts:154-155, 176-177`) | `task_site_visits.check_in_lat/lng`, `check_out_lat/lng` (`numeric(10,7)`), optional & nullable; `task_audit_logs.location_lat/lng` on check-in/out only | **No GPS captured on `TASK_START` (`start-work`) or `TASK_COMPLETION` (`complete-work`)**; `startWorkSchema` & `completeWorkSchema` do not accept coordinates. |
| Site Coordinates (`customers.ts:142-176`) | `sites` stores `address`, `area`, `city`, `state`, `postalCode` | **`sites` has ZERO `latitude`, `longitude`, or `geofenceRadiusMeters` columns** — impossible to validate whether technician is near the building site! |
| Duplicate Event Protection | `attendance`: unique `(employeeId, attendanceDate)`; `tasks`: prevents second open visit on `site-check-in` (`409`) | No idempotency protection for offline replay of `TASK_START`, `VISIT_CHECK_OUT`, or `TASK_COMPLETION`. |
| Audit Trail | `task_audit_logs` stores `locationLat`/`Lng` (not returned by `getAuditLogs`); `attendance` writes `audit_logs` without `accuracy`/`mock` metadata | Incomplete telemetry audit visibility. |

---

## 2. Evaluation Against Required Location Controls

1. **Foreground Location Permission Only (`expo-location`):**
   - Use **only** `Location.requestForegroundPermissionsAsync()` (`ACCESS_FINE_LOCATION` on Android, `NSLocationWhenInUseUsageDescription` on iOS). Do **NOT** declare `ACCESS_BACKGROUND_LOCATION` or iOS `location` background modes.
   - Trigger GPS capture strictly inside user-initiated button handlers (`Check In`, `Start Work`, `Complete Work`, `Check Out`).
2. **Expected 4+ Action Events Mapping:**
   - `VISIT_CHECK_IN` -> `POST /api/v1/tasks/:taskId/site-check-in`
   - `TASK_START` -> `POST /api/v1/tasks/:taskId/start-work` *(needs GPS payload support)*
   - `TASK_COMPLETION` -> `POST /api/v1/tasks/:taskId/complete-work` *(needs GPS payload support)*
   - `VISIT_CHECK_OUT` -> `POST /api/v1/tasks/:taskId/site-check-out`
   - *(Plus Attendance `ATTENDANCE_CHECK_IN` / `ATTENDANCE_CHECK_OUT` for field-visit punches)*
3. **GPS Accuracy Validation:**
   - Capture `accuracy` (meters) from OS location API.
   - Server should accept and store `accuracyMeters`: flag low-accuracy fixes (e.g., `> 100m` as `accuracy_warning` / `low_accuracy`), and reject invalid negative or spoofed zero-exact floats if policy dictates.
4. **Timestamp Validation:**
   - Record both `capturedAt` (GPS `coords.timestamp` from device) and `serverReceivedAt` (`now()` on API).
   - Reject future timestamps (`> +5 min` clock skew) and overly stale coordinates (`> 10 min` old for live actions, unless explicitly flagged as `offlineQueued: true` on sync).
5. **Task Ownership & Site Relationship Validation:**
   - Enforce `assertAssigneeOrSupervisor` on **all 4 task location endpoints** (currently missing on `completeWork` & `siteCheckOut` in `tasks.service.ts:499, 559`).
   - Validate `attendance.siteId` & `attendance.taskId` actually exist and relate to the employee (`attendance.service.ts` currently ignores validation).
   - Compare captured `(lat, lng)` against `sites.latitude, sites.longitude` via Haversine distance when site coordinates exist, storing `distanceFromSiteMeters` and `geofenceStatus` (`within_radius | outside_radius | site_coords_missing`) without hard-blocking basement/elevator-shaft dead-zones unless configured.
6. **Mock Location Risk Detection:**
   - Capture Android `mocked` (`LocationObject.mocked`) / iOS simulated/jailbreak heuristics on client and store `isMockLocation` flag + raise a security/manager audit warning (and allow HR/Service policy to reject or flag for supervisor review).
7. **Offline Limitations:**
   - Indoor elevator machine rooms & basements often lack GPS lock and cellular signal. Allow falling back to last recent coarse fix (`accuracyMeters` recorded transparently) and queue offline events with `capturedAt` + `clientEventId` (idempotency key), marking `verificationStatus = 'pending_sync'` locally until server confirms.
8. **Privacy & Data Retention:**
   - Display clear disclosure in mobile UI explaining GPS is captured **only on punch/visit button tap**, never continuously.
   - Restrict raw coordinate visibility via RBAC (`technician` sees own check-in/out; `service_manager` / `hr_manager` / `ceo_super_admin` view operational audit; mask/omit from unrelated roles).
   - Define retention window (e.g. align with `auditRetentionDays` in Admin Settings, default `365` days) to purge/anonymize old coordinate rows while preserving completed job records.
