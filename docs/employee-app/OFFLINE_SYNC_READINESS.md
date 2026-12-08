# Offline Sync Readiness Audit — Revotek Employee App

**Audit Scope:** Offline readiness for assigned tasks, task notes/progress, service checklists, visit reports, pending image uploads, attendance/GPS validation, and conflict/idempotency handling.  
**Verification Basis:** `apps/api/src/modules/tasks/*`, `attendance/*`, `media/*`, `packages/shared/src/tasks/*`, `attendance/*`, `media/*`.

---

## 1. Current Backend Readiness Verdict: **NOT READY FOR OFFLINE SYNC**

Source inspection shows the backend currently assumes **live, ordered online connectivity** for every mutation:

| Gap Area | Verified Code Evidence | Impact When Offline / Flaky Network |
|---|---|---|
| **No Idempotency Keys** | No `Idempotency-Key` header or `clientMutationId` exists anywhere in `apps/api/src` | Network retry after server commit creates **duplicate** `task_progress_updates`, `task_comments`, `task_attachments`, `task_material_requests`, `task_customer_confirmations`, or throws `409 Conflict` on `attendance` / `site-check-in`. |
| **No Client Timestamps** | `attendance.repository.ts:569`, `tasks-field.repository.ts:644, 822, 916, 1085` default to server `new Date()` (or `attendanceCheckInSchema` accepts raw unvalidated string) | Delayed offline sync records wrong check-in/out time, distorting `siteDurationMinutes`, SLA compliance, and payroll late marks. |
| **Chained Unknown UUIDs** | `POST /attendance/records/:recordId/check-out` needs server-generated `:recordId`; `POST /tasks/:taskId/progress` / `complete-work` / `checklist-items/:itemId` need `mediaAssetId` from `POST /media` | Offline check-out cannot reference a queued check-in `recordId`; offline checklist/progress photos cannot reference un-uploaded `mediaAssetId`s until sequential resolution runs. |
| **Strict State Order** | `startWork` fails `400` if `task_site_visits` check-in row isn't open; `completeWork` fails `400` if required checklist items aren't already patched | Out-of-order queue replay fails entire batch. |
| **No Delta Sync / Versioning** | `listTasksQuerySchema` has no `updatedSince` filter; `TaskItem` omits `updatedAt`; only `changeStatusTransaction` (`tasks.repository.ts:1178`) checks previous status (`updateTask`, `completeWork` use last-write-wins) | Mobile must re-fetch full task lists and risks silently overwriting concurrent supervisor edits/reassignments. |
| **Live Signature Upload Flow + 500 KB Limit** | `POST /media/signature` generates time-limited Cloudinary signature; `media.service.ts:127` rejects images `>= 500 KB` | Photos captured offline must stay stored in local encrypted/app sandbox filesystem, compressed to `< 500 KB`, and uploaded sequentially before dependent task API calls run. |

---

## 2. Recommended Offline Architecture (`apps/employee-mobile`)

### 2.1 Local Persistence (`expo-sqlite`)
Maintain normalized SQLite tables in the mobile app:
- `cached_tasks`, `cached_amc_visits`, `cached_checklists`, `cached_sites_elevators`: hydrated while online for offline viewing of assigned tasks, elevator specs, checklists, and previous service notes.
- `pending_media_uploads`: `{ localId, localFileUri, compressedFileUri, category, relatedEntityType, relatedEntityId, mimeType, bytes, status ('pending'|'uploading'|'uploaded'|'failed'), remoteMediaId, retryCount, lastError }`.
- `sync_queue`: FIFO ordered outbox `{ id (UUID idempotencyKey), entityType, entityId, actionType, payloadJson, dependsOnLocalId, capturedAtIso, status ('queued'|'in_flight'|'conflict'|'failed'|'synced'), attempts, nextRetryAt, serverError }`.

### 2.2 Synchronization & Ordering Rules
1. **Strict Dependency Order Per Task/Day:**
   - First upload pending photos (`POST /media/signature` -> Cloudinary -> `POST /media`), resolving `localMediaId -> remoteMediaId`.
   - Next replay `sync_queue` items strictly in FIFO `capturedAtIso` order per `(entityType, entityId)`:
     1. `VISIT_CHECK_IN` -> 2. `TASK_START` -> 3. `CHECKLIST_ITEM_UPDATE` -> 4. `PROGRESS_UPDATE` / `COMMENT` -> 5. `MATERIAL_CONSUME` -> 6. `TASK_COMPLETE` -> 7. `CUSTOMER_CONFIRMATION` -> 8. `VISIT_CHECK_OUT`.
2. **Retry & Backoff Strategy:**
   - Trigger queue flush automatically on network reconnect (`@react-native-community/netinfo`), app foreground resume, and manual "Sync Now" tap.
   - Exponential backoff (`5s, 15s, 60s, 5m`, capped) for transient `5xx` / network errors. Never auto-retry `401` (refresh token first) or `400/403/409` validation conflicts—surface them to the user in a **Sync Conflicts / Failed Queue** banner.
3. **Mandatory Verification Rule for Attendance & GPS:**
   - Locally queued `ATTENDANCE_CHECK_IN`, `ATTENDANCE_CHECK_OUT`, `VISIT_CHECK_IN`, `VISIT_CHECK_OUT`, `TASK_START`, and `TASK_COMPLETION` events MUST display a **"Pending Sync — Unverified"** badge in the mobile UI.
   - **Never** mark attendance or GPS location as verified locally before the server responds `2xx` after validating shift, ownership, timestamp window, and mock-location/accuracy checks.

---

## 3. Required Backend Additions for Safe Offline Sync

1. **Idempotency Middleware (`Idempotency-Key` header / `clientMutationId`):** Backed by `mobile_idempotency_keys (user_id, key)` unique index. Returns cached `200/201` response on duplicate retries for all mutating mobile endpoints.
2. **Client Timestamp Support (`capturedAt`) with Bounds:** Accept `capturedAt` ISO-8601 on field/attendance actions, store alongside `serverReceivedAt`, and validate against reasonable offline window (e.g., max `72h` past, max `5m` future skew).
3. **Date-Based Check-Out Resolution:** Allow `POST /api/v1/attendance/me/check-out` to resolve the open attendance row by `attendanceDate` instead of requiring server-generated `:recordId`.
4. **Delta Sync Support:** Include `updatedAt` in `TaskItem` / `AmcVisitItem` and support `?updatedAfter=<ISO>` on `GET /api/v1/tasks` and `GET /api/v1/amc/visits`.
5. **Optimistic Version Check (`expectedUpdatedAt` / `version`):** Reject stale updates with `409 Conflict` when a manager reassigned or cancelled a task while the technician was offline, letting the mobile client surface conflict resolution cleanly.
