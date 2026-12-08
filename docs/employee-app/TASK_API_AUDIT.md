# Task Management API Mobile Readiness Audit — Revotek Employee App

**Audit Scope:** Task schema, multi-employee assignment, status state machine, field-work execution, checklists, media, materials, access scope, and offline/sync readiness.  
**Verification Basis:** `apps/api/src/modules/tasks/*`, `apps/api/src/db/schema/tasks.ts`, `apps/api/src/db/schema/tasks-field.ts`, `packages/shared/src/tasks/*`, `apps/api/src/modules/media/*`, `apps/api/src/modules/notifications/*`.

---

## 1. Database Schema & Relationships

### Core Tables (`apps/api/src/db/schema/tasks.ts`)
- **`tasks` (`L177–L263`):** `taskNumber` (`TASK-XXXX`), `title`, `description`, `taskCategory` (`office|field_service|project_installation`), `taskType` (36 enum values), `priority` (`low|normal|medium|high|urgent|emergency`), `status` (17 states: `draft`, `new`, `pending`, `assigned`, `accepted`, `scheduled`, `dispatched`, `in_progress`, `on_hold`, `pending_material`, `pending_customer`, `completed`, `submitted_for_review`, `approved`, `verified`, `reopened`, `cancelled`), `source` (`manual|customer_complaint|amc_schedule|...`). Foreign links to `departmentId`, `customerId`, `siteId`, `elevatorId`, `amcContractId`, `amcVisitId`, `complaintId`, `parentTaskId`, `teamId`, `teamLeaderEmployeeId`, `supervisorEmployeeId`, `recurringRuleId`. Audit columns + soft delete `deletedAt`.
- **`task_assignments` (`L265–L288`):** Composite PK `(taskId, employeeId)` supporting multiple employees per task (`role`: `'lead'|'assistant'|'assignee'`, `isPrimary`, `acceptanceStatus`: `'pending'|'accepted'|'rejected'|'clarification_requested'|'reassignment_requested'`, `acceptanceRemarks`, `respondedAt`).
- **`task_assignment_history` (`L290–L307`)**, **`field_teams` (`L143–L158`)**, **`field_team_members` (`L160–L175`)**.
- **`task_status_history` (`L309–L325`)**, **`task_comments` (`L327–L345`)**, **`task_attachments` (`L347–L365`)**, **`task_dependencies` (`L367–L387`)**.

### Field Execution Tables (`apps/api/src/db/schema/tasks-field.ts`)
- **`task_site_visits` (`L139–L186`):** `taskId`, `employeeId`, `scheduleId`, `attendanceRecordId` (never written by code), `checkInAt`, `checkInLat`/`checkInLng` (`numeric(10,7)`), `checkInRemarks`, `checkInPhotoMediaId`, `workStartedAt`, `initialElevatorCondition`, `initialInspectionNotes`, `problemObserved`, `safetyInspectionPassed`, `exceptionOverrideReason`, `workCompletedAt`, `workPerformed`, `partsReplacedSummary`, `testingResults`, `elevatorFinalCondition`, `pendingIssues`, `followUpRequired`, `nextVisitRequired`, `completionRemarks`, `checkOutAt`, `checkOutLat`/`checkOutLng`, `siteDurationMinutes`.
- **`task_progress_updates` (`L188–L212`)**, **`task_schedules` (`L107–L137`)**, **`task_checklists` & `task_checklist_items` (`L214–L280`)**, **`task_material_requests` (`L282–L329`)**, **`task_customer_confirmations` (`L331–L357`)**, **`task_recurring_rules` (`L359–L393`)**, **`task_approvals` (`L395–L408`)**, **`task_audit_logs` (`L410–L431`, includes `locationLat`, `locationLng`)**, **`service_complaints` (`L73–L105`)**.

---

## 2. Verified API Mapping (`/api/v1/tasks`)

All routes in `apps/api/src/modules/tasks/tasks.routes.ts` enforce `requireAuth` (L53).

| Mobile Capability | Method & Endpoint | Permission Required | Current Status & Verified Behavior |
|---|---|---|---|
| My assigned task list | `GET /api/v1/tasks?scope=my` | `tasks.read` (L82) | Filters `teamLeaderEmployeeId`, `supervisorEmployeeId`, or `task_assignments` (`tasks.repository.ts:203-214`). No `/tasks/my` alias. |
| Task detail | `GET /api/v1/tasks/:taskId` | `tasks.read` (L84) | Returns full bundle (`assignees`, `comments`, `attachments`, `siteVisits`, `progressUpdates`, `checklists`, `materialRequests`, `customerConfirmations`, `history`, `dependencies`). Unpaginated single payload. |
| Accept / Reject / Request Reassignment | `POST /api/v1/tasks/:taskId/respond` | `tasks.update` (L88) | Supports `accepted \| rejected \| clarification_requested \| reassignment_requested`. Requires `ownEmployeeId`; non-accept requires remarks & notifies managers. |
| Site Check-In (with GPS & photo) | `POST /api/v1/tasks/:taskId/site-check-in` | `tasks.update` (L99) | Checks `assertAssigneeOrSupervisor`; prevents duplicate open visit (`409`); writes `task_site_visits` + `task_audit_logs` GPS + optional `before_work` attachment. |
| Start work | `POST /api/v1/tasks/:taskId/start-work` | `tasks.update` (L100) | Requires open `task_site_visits` for `field_service`/`project_installation` (unless `exceptionOverrideReason` + manager/admin); checks blocking deps. |
| Checklist updates | `POST /api/v1/tasks/:taskId/checklists`<br>`PATCH /api/v1/tasks/checklist-items/:itemId` | `tasks.update` (L107, L64) | Enforces `photoMediaId` when `requiresPhoto && status === 'completed'`. **IDOR bug on `PATCH /checklist-items/:itemId`**. |
| Progress update | `POST /api/v1/tasks/:taskId/progress` | `tasks.update` (L101) | Saves % complete, description, problems, and attaches `photoMediaIds[]` as `during_work`. |
| Comments | `POST /api/v1/tasks/:taskId/comments` | `tasks.update` (L109) | Creates comment. **Missing:** `GET`, `PATCH`, `DELETE` comment endpoints (`updateTaskCommentSchema` unused), and `isInternal` comments are NOT hidden. |
| Photo & Document upload | `POST /api/v1/media/signature` + Cloudinary + `POST /api/v1/media` + `POST /api/v1/tasks/:taskId/attachments` | `media.upload` + `tasks.update` (L110) | **Caveats:** `< 500 KB` limit on images (`media.service.ts:127`); confidential `task_document`/`customer_signature` return `secureUrl: null` in `GET /:taskId` and need `/api/v1/media/:id/signed-url`. |
| Spare parts / Materials | `POST /api/v1/tasks/:taskId/materials/request`<br>`POST /api/v1/tasks/materials/:requestId/consume-return` | `tasks.update` (L108, L68) | Requests parts and logs consumed/returned qty (`issue` & `review` require `tasks.materials.approve`). **IDOR bug on `consume-return`**. |
| Task completion | `POST /api/v1/tasks/:taskId/complete-work` | `tasks.update` (L102) | Enforces zero `pending` required checklist items, deps, & subtasks; syncs `elevatorServiceHistory`, `amcVisits`, `serviceComplaints`. |
| Customer sign-off | `POST /api/v1/tasks/:taskId/customer-confirmation` | `tasks.update` (L103) | Captures rating, remarks, `signatureMediaId`, or refusal reason; optional `submitted_for_review` transition. |
| Site Check-Out (with GPS) | `POST /api/v1/tasks/:taskId/site-check-out` | `tasks.update` (L104) | Closes open `task_site_visits` and computes `siteDurationMinutes`. |
| Manager Approval / Reopen | `POST /api/v1/tasks/:taskId/review` | `tasks.approve` (L89) | `approved` or `reopened` (remarks mandatory). Writes `task_approvals`. |
| Status history & audit logs | Inline in `GET /:taskId` + `GET /:taskId/audit-logs` | `tasks.read` (L111) | `getAuditLogs` returns `task_audit_logs` (omits `locationLat`/`locationLng`). |
| Task reassignment (Manager) | `POST /api/v1/tasks/:taskId/assign` | `tasks.assign` (L87) | Replaces assignees, checks `taskSchedules` conflicts unless `overrideConflict=true`. |

---

## 3. Employee Access Validation & Security Findings

1. **IDOR on `PATCH /api/v1/tasks/checklist-items/:itemId` (`tasks.service.ts:589-606`):** Does NOT call `getTaskDetail` or `assertAssigneeOrSupervisor`. Any user with `tasks.update` (`employee` / `technician`) can alter any task's checklist item.
2. **IDOR on `POST /api/v1/tasks/materials/:requestId/consume-return` (`tasks.service.ts:672-697`):** Does NOT validate access to the parent task. Any `tasks.update` user can manipulate consumed/returned stock quantities across tasks.
3. **Unscoped `GET /api/v1/tasks/schedules` (`tasks-field.repository.ts:436-471`):** Ignores `TaskAccessScope`; leaks all technicians' schedules to any user with `tasks.read`.
4. **Unscoped `GET /api/v1/tasks/complaints` (`tasks-field.repository.ts:1565-1608`):** Returns up to 200 company complaints without scoping to technician's linked tasks/sites.
5. **Unscoped `GET /api/v1/tasks/reports/summary` & `dashboard` (`tasks-analytics.repository.ts:80-199, 284-428`):** `material_consumption`, `customer_confirmations`, `technician_visits`, and global employee workload lists expose organization-wide operational rows to non-admin roles.
6. **Weak Write Guard on Field Actions (`tasks.service.ts:479-586`):** `addProgressUpdate`, `completeWork`, `recordCustomerConfirmation`, `siteCheckOut`, and `requestMaterial` call `getTaskDetail` (which passes for non-assigned creators or `tasks.materials.approve` holders) rather than `assertAssigneeOrSupervisor`. Also, `tasks.service.ts:415,459,482,503,559` fall back to `detail.assignees[0]?.employeeId` if a coordinator/manager lacks an `ownEmployeeId`.
7. **State Machine Bypasses:** Field endpoints (`completeWork`, `siteCheckIn`, `startWork`, `recordCustomerConfirmation`) update `tasks.status` without validating `ALLOWED_TASK_TRANSITIONS` (e.g., `completeWork` can update a `cancelled` task). Meanwhile generic `POST /:taskId/status` allows moving to `completed` without checking site check-in or required checklist items.
8. **Archive under `tasks.update` (`tasks.routes.ts:112`):** `POST /api/v1/tasks/:taskId/archive` requires `tasks.update` rather than `tasks.delete`.

---

## 4. Missing Functionality & Mobile Integration Gaps

1. **Notifications Never Push to Mobile (`tasks.scope.ts:177-242`):** `notifyUsersForTaskEvent` calls `notificationsRepository.emitForUsers` (DB + SSE + email only) instead of `dispatchDomainEvent`, so **mobile push alerts never fire** for task assignment, emergency dispatch, or material request approval. It also omits `relatedEntityType`/`relatedEntityId` for native deep linking and sends no alerts on comments, progress updates, or material approvals/issues.
2. **No Offline / Idempotency / Delta Sync:**
   - Zero `Idempotency-Key` support across `/site-check-in`, `/progress`, `/comments`, `/attachments`, `/complete-work`, `/customer-confirmation`.
   - Server timestamps (`new Date()`) overwrite actual offline field execution times.
   - `TaskItem` omits `updatedAt`, and `listTasksQuerySchema` lacks `updatedSince` for delta sync.
3. **Upload Constraints for Field Cameras:** `MAX_IMAGE_UPLOAD_BYTES = 500 KB` (`media.schema.ts:32`) will reject standard smartphone photos (`2–8 MB`) unless the mobile client compresses images first (or the API limit is raised for photos). `TaskSiteVisitDto` also omits `checkInPhotoMediaId` (`tasks.repository.ts:792-820`), and no delete-attachment endpoint exists.
4. **Permissions on `tasks.update` vs `tasks.field_execute`:** Both `technician` and `employee` have `tasks.field_execute`, yet routes guard every field endpoint with `tasks.update`.

---

## 5. Recommendations

1. Patch IDORs immediately: enforce `assertAssigneeOrSupervisor` on `updateChecklistItem`, `consumeReturnMaterial`, `addProgressUpdate`, `completeWork`, `recordCustomerConfirmation`, `siteCheckOut`; scope `listSchedules`, `listComplaints`, and task dashboard/reports by `TaskAccessScope`.
2. Require `ALLOWED_TASK_TRANSITIONS` across field endpoints (or unify state transitions), remove the `assignees[0]` attribution fallback, and require `tasks.delete` on `/archive`.
3. Route `notifyUsersForTaskEvent` through `dispatchDomainEvent` with `entityType: 'task'` and `entityId: task.id` so Android/iOS push & deep-linking work.
4. Add `clientMutationId` / `Idempotency-Key`, optional `capturedAt` timestamp bounds, `accuracyMeters`, `updatedAfter` sync filtering, and `GET/PATCH/DELETE` comments + attachment delete.
