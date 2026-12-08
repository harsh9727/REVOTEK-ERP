# Revotek ERP — Phase 4 API Readiness Matrix

**Audit Basis:** Direct inspection of `apps/api/src/modules/*` (`routes`, `controller`, `service`, `repository`, `scope`), `apps/api/src/middleware/*`, `packages/shared/src/*`, and `apps/api/src/__tests__/*`.

---

## 1. Module A & B — Tasks & Field Work (`/api/v1/tasks/*`)

All routes under `createTasksRouter()` ([tasks.routes.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/api/src/modules/tasks/tasks.routes.ts#L58)) require `requireAuth`.

| Feature | Existing Endpoint | Method | Permission | Ownership Check | Test Coverage | Gap |
| --- | --- | --- | --- | --- | --- | --- |
| My tasks feed (`updatedAfter`) | `/api/v1/tasks/my` | `GET` | Auth only | Forces `scope: 'my'` (`tasks.service.ts:112`) | Mocked HTTP (`phase2b-mobile.test.ts`) | Not live-DB tested; pagination cursor relies on `limit`/`page`. |
| List all / team / field tasks | `/api/v1/tasks` | `GET` | `tasks.read` | `buildTaskScopeSql` (`tasks.repository.ts:245-268`) | Mocked HTTP (`phase2a-security.test.ts`) | `tasks.materials.approve` erroneously grants global task read scope (`L245`). |
| Create task | `/api/v1/tasks` | `POST` | `tasks.create` | Sets `createdBy = actorUserId` | Schema unit only | `generateNextTaskNumber` (`MAX`) lacks `pg_advisory_xact_lock` (collision race); `dueDate` lacks `YYYY-MM-DD` regex. |
| Task detail bundle | `/api/v1/tasks/:taskId` | `GET` | `tasks.read` | `assertCanAccessTaskRecord` (`tasks.service.ts:123`) | Mocked HTTP | None on auth; no live-DB HTTP test. |
| Edit task metadata | `/api/v1/tasks/:taskId` | `PATCH` | `tasks.update` | `canAccessTaskRecord` only | None | Missing `expectedUpdatedAt` & `Idempotency-Key`; non-assignee `createdBy` can mutate; allows edits in `verified`/`cancelled`. |
| Transition task status | `/api/v1/tasks/:taskId/status` | `POST` | `tasks.update` (+ `tasks.approve` for final states) | `canAccessTaskRecord` | Mocked HTTP (`tasks.test.ts`) | No `Idempotency-Key`; non-assignee `createdBy` can change status; syncs only `verified` to `amc_visits` (`tasks.repository.ts:1208`), ignoring `reopened`/`completed`/`cancelled`. |
| Assign employees | `/api/v1/tasks/:taskId/assign` | `POST` | `tasks.assign` | `isFullTaskAdmin` via perm | Mocked HTTP 403 (`tasks.test.ts`) | No `expectedUpdatedAt`, no `FOR UPDATE`, allows reassigning closed/verified tasks. |
| Accept / reject / clarify assignment | `/api/v1/tasks/:taskId/respond` | `POST` | `tasks.update` | Own row in `task_assignments` (`L1354`) | Schema unit only | Uses `tasks.update` instead of `tasks.field_execute`; no `Idempotency-Key`; `rejected`/`reassignment_requested` leaves `tasks.status = 'assigned'`. |
| Supervisor review | `/api/v1/tasks/:taskId/review` | `POST` | `tasks.approve` | Delegates to `changeStatus` | None | `taskReviewDecisionSchema` omits `verified` and `expectedUpdatedAt`. |
| Escalate task | `/api/v1/tasks/:taskId/escalate` | `POST` | `tasks.dispatch` | `getTaskDetail` | None | Missing `Idempotency-Key`; allows escalating terminal `verified`/`cancelled` tasks. |
| Task dependencies | `/api/v1/tasks/:taskId/dependencies` | `POST`/`DELETE` | `tasks.update` | `canAccessTaskRecord` | None | Duplicate `(taskId, dependsOnTaskId)` allowed; `DELETE` lacks `NotFoundError` & audit entry. |
| Schedule & Dispatch | `/api/v1/tasks/:taskId/schedule`, `/dispatch` | `POST` | `tasks.dispatch` | `getTaskDetail` | None | Bypass `ALLOWED_TASK_TRANSITIONS` (`tasks-field.repository.ts:605, 664`), overwriting terminal tasks; no `Idempotency-Key`/`expectedUpdatedAt`. |
| Site Check-In | `/api/v1/tasks/:taskId/site-check-in` | `POST` | `tasks.update` | `assertAssigneeOrSupervisor` (`L444`) | None | `withMobileIdempotency` + `expectedUpdatedAt` present; **missing DB unique index / `FOR UPDATE`** for single open visit; `photoMediaId` unverified; GPS runs outside tx. |
| Start Work | `/api/v1/tasks/:taskId/start-work` | `POST` | `tasks.update` | `assertAssigneeOrSupervisor` (`L503`) | None | Bypasses `ALLOWED_TASK_TRANSITIONS` (`tasks-field.repository.ts:833`); ignores `verified`/`cancelled`; GPS logged outside tx. |
| Progress Updates | `/api/v1/tasks/:taskId/progress` | `POST` | `tasks.update` | `assertAssigneeOrSupervisor` (`L551`) | Mocked HTTP (`phase2a-security.test.ts`) | No `expectedUpdatedAt`; allows before `in_progress`/check-in; `photoMediaIds` unverified. |
| Complete Work | `/api/v1/tasks/:taskId/complete-work` | `POST` | `tasks.update` | `assertAssigneeOrSupervisor` (`L580`) | **Live DB** (`phase2b1-live-db.integration.test.ts`) | Required checklists only block `'pending'`, letting `'failed'` complete; does not check open `taskMaterialRequests` or bind `photoMediaIds`; `serviceComplaints` `linkedTaskId` sync limited to `resolved`. |
| Customer Confirmation | `/api/v1/tasks/:taskId/customer-confirmation` | `POST` | `tasks.update` | `assertAssigneeOrSupervisor` (`L648`) | Schema unit only | No `expectedUpdatedAt`; `signatureMediaId` ownership unverified; `submitted_for_review` misses `completedAt`. |
| Site Check-Out | `/api/v1/tasks/:taskId/site-check-out` | `POST` | `tasks.update` | `assertAssigneeOrSupervisor` (`L677`) | None | Missing `db.transaction` & `FOR UPDATE` (`L1219`); does not bump `tasks.updatedAt`. |
| Attach & Update Checklists | `/api/v1/tasks/:taskId/checklists`, `/checklist-items/:itemId` | `POST`/`PATCH` | `tasks.update` | `assertAssigneeOrSupervisor` on `PATCH` only | Mocked HTTP (`phase2a-security.test.ts`) | Missing `Idempotency-Key` & `FOR UPDATE` on `PATCH`; `photoMediaId` unverified; `POST` allows attaching on terminal tasks. |
| Task Material Workflow | `/api/v1/tasks/:taskId/materials/request`, `/materials/:id/review`, `/issue`, `/consume-return` | `POST` | `tasks.update` (`request`, `consume-return`), `tasks.materials.approve` (`review`, `issue`) | Assignee on `request`/`consume-return`; **NONE** on `review`/`issue` | Mocked `consume-return` 403 (`phase2a-security.test.ts`) | **Critical race**: `issue` & `consume-return` pass **no `idempotencyKey`** to `applyStockMovementInTx` and use **no `FOR UPDATE`**; `consume-return` ignores `damagedQty` stock & terminal tasks; disconnected from `inventory_material_issues`. |
| Comments & Attachments | `/api/v1/tasks/:taskId/comments*`, `/attachments` | `GET`/`POST`/`PATCH`/`DELETE` | `tasks.read` / `tasks.update` | Author on edit/delete; **weak on `/attachments`** | Mocked HTTP (`phase2b-mobile.test.ts`) | **IDOR risk on `/attachments`**: checks `canAccessTaskRecord` & `mediaAsset` existence without verifying asset `relatedEntityId === taskId`. |
| Task Dashboard, Schedules, Teams, Recurring, Performance, Archive | `/dashboard`, `/schedules`, `/teams`, `/recurring-rules/run`, `/analytics/performance`, `/:taskId/archive` | `GET`/`POST` | `tasks.*` | `resolveTaskAccessScope` | Live DB (`recurring-rules/run`), Mocked (`schedules`) | `tasks.materials.approve` leaks dashboard scope; `reports/summary` ignores `employeeId`; `/archive` lacks `amcVisits`/material cleanup. |

---

## 2. Task-Linked Inventory (`/api/v1/inventory/*`) & Media (`/api/v1/media/*`)

| Feature | Existing Endpoint | Method | Permission | Ownership Check | Test Coverage | Gap |
| --- | --- | --- | --- | --- | --- | --- |
| Stock movement (manual/task) | `/api/v1/inventory/movements` | `POST` | `inventory.write \|\| stock.inward \|\| material.issue \|\| transfer.manage` | **None** on `taskId` | Partial (`inventory*.test.ts`) | Any `technician` (`inventory.material.issue`) can adjust stock referencing any `taskId`. |
| Material Issues CRUD & Decision | `/api/v1/inventory/material-issues*` | `GET`/`POST`/`POST /:id/decision`/`acknowledge`/`slip` | `READ_ANY \|\| inventory.material.issue` (`decision` allows `inventory.material.issue`!) | `InventoryAccessScope` on `GET`/`ack`; **None** on `POST`/`decision` | Minimal (`inventory-ops`) | **Critical RBAC bug**: `technician` holds `inventory.material.issue`, enabling self-approval (`decision`)! `/slip` queries `pageSize: 100` (404 on >100 issues); no `FOR UPDATE` on `decision`. |
| Material Returns & Verify | `/api/v1/inventory/material-returns*` | `GET`/`POST`/`POST /:id/verify` | `READ_ANY \|\| inventory.material.return` (`verify` allows `inventory.material.return`!) | `InventoryAccessScope` (bugs when `!ownEmployeeId`); **None** on `POST`/`verify` | Minimal | **Critical RBAC bugs**: `verifyImmediately` ungated on `POST` & `technician` holds `inventory.material.return` to self-verify returns! |
| Material Reservations | `/api/v1/inventory/reservations*` | `GET`/`POST`/`release`/`convert-to-issue` | `inventory.reservation.manage` / `material.issue` | **None** on `taskId` | Minimal | Missing `FOR UPDATE` on `inventory_reservations` row during release/convert. |
| Cloudinary Upload Signature & Registration | `/api/v1/media/signature`, `/media` | `POST` | `media.upload` | `canAccessMediaEntity(..., 'write')` (`media.service.ts:495`) | Mocked (`hr-media`, `phase3c-ess`) + **Live Cloudinary** (`phase3c-live-db`) | No `DRAFT_PLACEHOLDER_ID` for pre-create tasks; no handlers for `amc_visit` / `service_complaint` `relatedEntityType`; `technician` gets wide `customer`/`site`/`elevator` write perm. |
| Media Signed Download & Delete | `/api/v1/media/:mediaId/signed-url`, `DELETE /:mediaId` | `GET`/`DELETE` | Auth only (`LIST` references nonexistent `'media.read'`) | `canAccessMediaEntity` (`ownerUserId === auth.user.id`) | Mocked (`phase2a-security.test.ts`) + **Live Cloudinary** | Owner can `DELETE` an asset while still linked to `task_attachments` (cascading deletion of audit evidence!). |

---

## 3. Module C — AMC Preventive Maintenance (`/api/v1/amc/*`)

All routes under `createAmcRouter()` ([amc.routes.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/api/src/modules/amc/amc.routes.ts#L36)) require `requireAuth`.

| Feature | Existing Endpoint | Method | Permission | Ownership Check | Test Coverage | Gap |
| --- | --- | --- | --- | --- | --- | --- |
| AMC Dashboard, Calendar, Settings, Packages | `/dashboard`, `/calendar`, `/settings`, `/packages` | `GET`/`POST`/`PATCH`/`PUT` | `amc.read` / `amc.settings.manage` | Scoped (`dashboard`/`calendar`); org (`settings`/`packages`) | Unit only (`amc*.test.ts`) | `/calendar` not tested via HTTP; `grouped_site` contract flag ignored in visit plan. |
| Contracts CRUD, Status, Amend, Renew | `/contracts*` | `GET`/`POST`/`PATCH`/`DELETE`/`POST /:id/status\|amend\|renew` | `amc.read`/`create`/`update`/`delete`/`approve` | Scoped on `GET`/`PATCH`; **NONE** on `/amend`, `/renew`, `/renewal-followup`, `/delete` | Mocked `POST /contracts`, `/renew` (`amc-enterprise.test.ts`) | `crud-ops` routes shadowed; no background job auto-expiring overdue `active` contracts; `defaultGraceDaysAfterExpiry` unused. |
| Coverage Check | `/api/v1/amc/coverage-check` | `GET` | `amc.read` | **NONE** | Unit logic tested | Missing customer/AMC scope check; breakdowns don't insert `amc_visits` so callout quota undercounts. |
| Visit Generation & Schedule | `/contracts/:id/visits/generate`, `/visits`, `/visits/:id` | `GET`/`POST` | `amc.read` / `tasks.read` (`GET :id`), `amc.visits.assign` | Scoped via `canAccessAmcVisit` | Mocked `GET /visits/:id` (`phase2b-mobile.test.ts`) | `generateVisitsForContract` ignores `createTasksForDueDays`; auto-scheduler skips `'assigned'` visits & ignores `autoDispatchTaskDaysBefore`. |
| Visit Assign & Dispatch | `/api/v1/amc/visits/:visitId/assign` | `POST` | `amc.visits.assign` | Permission-gated only | None | Re-assigning updates `tasks.teamLeaderEmployeeId` without updating `task_assignments` or `task_schedules`. |
| Visit Execution & Verification | `/api/v1/amc/visits/:visitId` | `PATCH` | `amc.update` (+ `amc.approve` for `verified`) | Scoped via `canAccessAmcVisit` | Mocked (`amc-enterprise.test.ts`) + **Live DB** (`phase2b1-live-db`) | **`technician` lacks `amc.update`!** Reverse-sync misses `in_progress`/`rescheduled`/`missed`; dual `elevator_service_history` insert with `completeWork`. |
| AMC Visit Service Report PDF | `/api/v1/amc/visits/:visitId/service-report/pdf` | `GET` | `amc.read \|\| tasks.read` | `getVisitDetail` scope | Mocked (`phase2b-mobile.test.ts`) | Well implemented (`amc-visit-pdf.ts`). |
| AMC Reports & Billing Milestones | `/reports`, `/reports/export`, `/billing/*` | `GET`/`POST` | `amc.read` / `amc.export` / `amc.billing.manage` | **Partial/None** (`lost_contracts`/financials/billing unscoped) | Unit only | Analytics PDF truncates at 60 rows; billing endpoints lack contract scope. |

---

## 4. Module D — Complaints & Breakdowns (`/api/v1/tasks/complaints*`) & Customers/CRM

| Feature | Existing Endpoint | Method | Permission | Ownership Check | Test Coverage | Gap |
| --- | --- | --- | --- | --- | --- | --- |
| List service complaints | `/api/v1/tasks/complaints` | `GET` | `complaints.read` | `tasks-field.repository.ts:1726-1743` (`customer_care`/`sales_manager` full) | Mocked scope forwarding (`phase2a-security.test.ts`) | Hardcoded `.limit(200)`, no pagination/search/filters. |
| Register breakdown complaint | `/api/v1/tasks/complaints` | `POST` | `complaints.create` | **None** on customer/site/elevator matching | Zod unit only (`tasks-field-service.test.ts`) | **No advisory lock** on `CMP-XXXX`; no `siteId -> customerId` / `elevatorId -> siteId` validation; no `complaintSource`/`complaintCategory`; does not create breakdown `amc_visits`; zero HTTP tests. |
| Update / resolve / close complaint | `/api/v1/tasks/complaints/:complaintId` | `PATCH` | `complaints.update` | **NONE** (`tasks.service.ts:917`) | **None** | **Unscoped, non-transactional, unaudited**; no state transition checks; no reverse sync to `linkedTaskId`; no `reopened` status or escalation fields; `technician` lacks `complaints.create`/`update`. |
| Customers, Sites & Elevators | `/api/v1/customers*` (`sites`, `elevators`, `service-history`, `/:id/profile`) | `GET`/`POST`/`PATCH`/`DELETE` | `customers.*`, `sites.*`, `elevators.*` | `customers.scope.ts` (`technician` scoped to linked customers; others need fix!) | Mocked HTTP (`sites/:siteId`, 360 masking) | **Security gaps**: `POST /documents`, `POST /documents/:id/archive`, `POST /:id/restore`, `POST /addresses` lack customer scope check; `canAccessCustomerRecord` leaks `true` to unrecognized roles (`customers.scope.ts:172`). |
| CRM Leads, Follow-Ups, Site Visits & AMC Opps | `/api/v1/crm*` | `GET`/`POST`/`PATCH`/`DELETE` | `leads.*`, `crm.settings.manage`, `amc.read` | `crm.scope.ts` | Mocked `POST /leads`, `/stage` (`crm*.test.ts`) | Missing record-level scope on `/leads/:id/assign`, `PATCH /enquiries/:id`, `PATCH /opportunities/:id`, `/follow-ups/:id/complete`, `PATCH /site-visits/:id`, `PATCH /amc-opportunities/:id`. |

---

## 5. Notifications, Push Devices & Exports (`/api/v1/notifications/*`, `/exports/*`)

| Feature | Existing Endpoint | Method | Permission | Ownership Check | Test Coverage | Gap |
| --- | --- | --- | --- | --- | --- | --- |
| Personal Notifications Feed & Read | `/api/v1/notifications`, `/unread-count`, `/:id/read`, `/read-all` | `GET`/`POST` | Auth (`scope=my` self) or `notifications.read` | `recipientUserId = auth.user.id` | Mocked HTTP (`notifications*.test.ts`) | `tasks.service.ts` omits explicit `eventType` (defaults to `'task.event'`), breaking rule/template matching! |
| Mobile Push Device Registration | `/api/v1/notifications/devices*` | `GET`/`POST`/`DELETE` | Auth only | `userId = auth.user.id` | Partial unit | No DB unique index on `(userId, platform, deviceId)`; **`retryDeliveryLog` ignores `mobile_push`**; Expo Push ticket `DeviceNotRegistered` errors ignored; `mobile_push_enabled` & `pushEnabled` default `false`. |
| Task / AMC / Record PDF Export | `/api/v1/exports/records/:entityType/:id/pdf` & `/data` | `GET` | Delegates to module (`tasks.read \| tasks.export`, etc.) | Delegates to `getTaskDetail` + phone masking | Mocked HTTP | None for `task`; no standalone `complaint` record PDF type. |
