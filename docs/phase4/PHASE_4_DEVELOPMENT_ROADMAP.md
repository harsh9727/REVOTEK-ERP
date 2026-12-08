# Revotek ERP — Phase 4 Detailed Phased Development Roadmap

**Recommended Sequence:** **Phase 4A → Phase 4B → Phase 4C → Phase 4D → Phase 4E**  
**Rationale:** Closing backend security, concurrency, RBAC, and DB integrity gaps first (**4A**) prevents building Mobile Field Work (**4B**), AMC Execution (**4C**), and Complaints (**4D**) on top of dual material races, unguarded state transitions, and missing RBAC controls. Cross-module notifications, push, reporting, and device QA finish in **4E**.

---

## Phase 4A — Task Management Hardening & Backend/DB Security Foundation
- **Scope:** Close backend concurrency/IDOR/RBAC vulnerabilities across Tasks, Inventory Materials, Customer/Media scope, and `idempotency.ts`; add mobile Task Management foundation (`/(tabs)/tasks`, `/tasks/[taskId]` core overview/accept/reject/comments/status).
- **Prerequisites:** Owner approval of Phase 4 RBAC & schema proposals (`RBAC-P4-01`..`05`); pre-migration `pg_dump` backup + restore drill.
- **Backend Work:** Enforce `ALLOWED_TASK_TRANSITIONS` on `/start-work`, `/dispatch`, `/schedule`; add `pg_advisory_xact_lock` on `TASK-XXXX`/`CMP-XXXX`; fix `mobile_idempotency_keys` synchronous commit; enforce `mediaAsset.relatedEntityId === taskId`; remove self-approval/self-verify holes on `inventory/material-issues/:id/decision` & `material-returns/:id/verify` + `verifyImmediately`; enforce fail-closed `canAccessCustomerRecord`; update `respondToAssignment` task banner/status behavior; add `/tasks/:id/review` `'verified'` decision.
- **Database Changes Proposed (`0037`):** Add `task_site_visits` pause/update columns + partial unique index `uq_task_site_visits_open_emp`, `uq_task_schedules_active_task`, `uq_task_attachments_task_media`, `uq_task_dependencies_pair`, bare UUID FKs (`tasks.complaint_id`, `parent_task_id`, `recurring_rule_id`, `amc_visits.linked_task_id`, etc.), `task_material_requests.material_issue_id` + `billing_disposition`, and optimistic SQL `updated_at`/`version` enforcement.
- **Shared Contract Changes:** Add `pauseReason`/pause actions, update `taskReviewDecisionSchema` (`'verified'`), refine `TaskDetailItem` media/material response shapes.
- **Admin Web Work:** `/tasks/assignments` technician workload/clash view + searchable task selector for Dependencies + `/tasks/approvals` inline & bulk review controls + partial `consumedQty`/`returnedQty`/`damagedQty` controls in `TaskDetailDrawerModal`.
- **Employee Mobile Work:** Replace [tasks.tsx](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/app/(tabs)/tasks.tsx) placeholder with filtered task list (`GET /tasks/my`), `tasks/[taskId]` workspace (overview, accept/reject/clarify, pause/resume, comments, attachments), and `navigation-guard.ts` protected route registration.
- **RBAC Changes Proposed:** Enforce `tasks.field_execute`, execute `RBAC-P4-01` (strip `inventory.material.issue`/`return` approval rights from `technician`), resolve `'media.read'`.
- **Tests:** Backend Supertest IDOR/RBAC + Live PostgreSQL `TASK-XXXX` concurrency, `idempotency.ts` synchronous commit, and Material `FOR UPDATE` race tests + Mobile Vitest task lifecycle/retry tests.
- **Acceptance Criteria:** Zero duplicate task numbers/material deductions under concurrent requests; `technician` gets `403` on self-approve/self-verify; mobile Tasks tab renders live task workflows cleanly.
- **Dependencies & Risks:** Pre-existing live DB data with duplicate orphaned rows before unique index creation requires pre-flight duplicate audit query before DDL.

---

## Phase 4B — Field Work & Service Visits (Foreground Execution, Signature & Media)
- **Scope:** Full end-to-end technician site visit execution on Mobile + Visit Monitoring UI on Admin Web, using **foreground-only** GPS events.
- **Prerequisites:** Phase 4A merged and live-DB verified.
- **Backend Work:** Transactional atomic `siteCheckOut` (`FOR UPDATE` + `WHERE check_out_at IS NULL`); record `action_location_events` atomically inside check-in/start/complete/check-out flow or consistent post-commit hook; require defect notes/photo or supervisor override if required checklist item is `'failed'`; enforce `amc_visit` & `customer_signature` asset binding; set `completedAt` consistently on `customer-confirmation`; validate open unreturned materials at `completeWork`.
- **Database Changes Proposed:** Wire `visit_status` (`paused`/`active_work_minutes`) and `elevator_service_history(task_id, amc_visit_id)` deduplication columns + unique partial indexes (`0037` or `0038`).
- **Shared Contract Changes:** Add structured `pauseVisitSchema` / `resumeVisitSchema`, `billingDisposition` enums, and field inspection validation helpers.
- **Admin Web Work:** Add dedicated **All Site Visits & Verification Log** tab on `/tasks/field-work` (GPS geofence distance, mock-location badge, duration, photos, customer sign-off) + Elevator Dossier Drawer on `ElevatorsPage.tsx`.
- **Employee Mobile Work:** Extend `file-helper.ts` with camera capture + `expo-image-manipulator` (`< 500 KB` auto-compression) & multi-photo grid; generalize `location-helper.ts` for site visits; build In-App SVG Signature Pad (`customer_signature` upload); wire Check-In -> Start Work -> Checklists -> Materials Request/Consume-Return -> Customer Confirmation -> Check-Out -> Share Technical Report PDF via `expo-sharing`, all wrapped in `useAttendancePunchRetryGuard`.
- **RBAC Changes Proposed:** Add `tasks.read` read access to site/elevator media in `media.service.ts`; verify `tasks.field_execute` across all visit endpoints.
- **Tests:** Live DB concurrent `site-check-in` / `site-check-out` & dual `elevator_service_history` deduplication tests; Mobile tests for camera compression (`< 500 KB`), signature upload FormData, and timeout `Idempotency-Key` retention across all 5 visit mutations; live Cloudinary upload test.
- **Acceptance Criteria:** Re-retrying timed-out site check-in/out never creates duplicate visits; camera images `> 500 KB` compress cleanly; Admin Visit Monitor displays exact geofence & timing audit.
- **Dependencies & Risks:** Adding `expo-image-manipulator` requires `expo install --check` and rebuilding native dev clients prior to physical device QA.

---

## Phase 4C — AMC Preventive Maintenance Execution & Auto-Dispatch Fixes
- **Scope:** Repair AMC auto-dispatch & bidirectional visit sync; expose AMC Preventive Visits, Elevator Checklists, Defects, and Service Report PDF on Employee Mobile; enrich Admin AMC calendar/bulk tools.
- **Prerequisites:** Phase 4B site visit execution pipeline verified.
- **Backend Work:** Fix `generateDueRecurringAndAmcTasks` (process `'assigned'` visits, read `amcSettings.autoDispatchTaskDaysBefore`, propagate `contract.checklistTemplateId` & package default checklist items); implement `grouped_site` visit generation; clamp `shiftOffNonWorkingDay` cleanly inside `endDate`; add scheduled jobs for contract auto-expiry & missed-visit alerting/flagging honoring `defaultGraceDaysAfterExpiry`; add `amc_defects` CRUD + convert-to-task/quote endpoint; fix `/dashboard/my` `activeVisitStatuses` (`'assigned'`); complete bidirectional sync (`reopened`, `in_progress`, `cancelled`, reassign `task_assignments`/`task_schedules`); remove 60-row PDF truncation on `amc/reports`.
- **Database Changes Proposed:** Add grouped-site partial unique index on `amc_visits` (`WHERE elevator_id IS NULL`), `amc_defects` table, and `amc_visits.deleted_at`.
- **Shared Contract Changes:** Add `amc_defects` Zod schemas/DTOs and grouped-site scheduling enums.
- **Admin Web Work:** Interactive `AmcCalendarPage` chips opening Visit Detail/Assign; bulk technician assignment on `AmcVisitsPage`; Defects tab on `AmcContractDetailModal`; `.xlsx` export on `AmcReportsPage`; missing scope enforcement on `/amc/contracts/:id/amend`, `/renew`, `/billing/*`.
- **Employee Mobile Work:** Build `AMC Visits` tab/filter inside `/(tabs)/tasks` and `amc/visits/[visitId].tsx` showing contract coverage, covered elevator specs, checklist status, Defect logging, and one-tap **Share AMC Service Report PDF**.
- **RBAC Changes Proposed:** Grant `RBAC-P4-02` (`amc.visits.execute` or scoped `tasks.field_execute`) to `technician` for assigned visits without opening contract-wide `amc.update`.
- **Tests:** Live DB integration tests verifying `assigned` visit auto-dispatch, contract update reconciliation, defect-to-task creation, and bidirectional `tasks <-> amc_visits <-> elevator_service_history` idempotency.
- **Acceptance Criteria:** Zero skipped `'assigned'` AMC visits during scheduler runs; single `tasks` row per `amc_visit`; mobile technicians view & complete PM visits and download PDFs cleanly.
- **Dependencies & Risks:** Backfilling `amc_visits` sync for any active contracts must preserve historical completed/verified records untouched.

---

## Phase 4D — Complaint & Breakdown Management Register & SLA Lifecycle
- **Scope:** Elevate Module D from an embedded modal into an auditable SLA-governed Breakdown Workflow across DB, Backend, Admin Web, and Employee Mobile while reusing Customers/Sites/Elevators/AMC.
- **Prerequisites:** Phase 4A (`CMP-XXXX` lock) & 4B/4C task/AMC links ready.
- **Backend Work:** Validate `siteId -> customerId` and `elevatorId -> siteId`; record breakdown `amc_visits` link so `checkComplaintCoverage` callout quotas decrement accurately; implement full stateful transitions (`open -> task_created -> in_progress -> resolved -> closed` + `reopened`), `PATCH /tasks/complaints/:id` scope + audit log + reverse sync to `linkedTaskId`; compute SLA response/resolution breaches (`firstRespondedAt`, `responseBreached`, `resolutionBreached`); add `/tasks/complaints/:id/escalate`, `/reopen`, `/close` & pagination/search/filters on `GET /tasks/complaints`; add Complaint PDF export type.
- **Database Changes Proposed:** Add SLA/source/category/escalation/reopen/verify/close/soft-delete columns to `service_complaints`, extend `complaint_status` enum with `'reopened'`.
- **Shared Contract Changes:** Expand `ServiceComplaintDto` and add `complaintSource`, `complaintCategory`, `reopenComplaintSchema`, `escalateComplaintSchema`, and paginated list query schema.
- **Admin Web Work:** Create dedicated `/complaints` Breakdown Register (`DataTable` + severity/SLA breach filters + export), `/complaints/emergency` view, Complaint Detail/SLA/Reopen/Escalation Drawer, and Breakdown MTTR/SLA widgets on CEO `DashboardOverviewPage` & `/reports/service`.
- **Employee Mobile Work:** Surface Breakdown badge & SLA countdown on urgent tasks in `/(tabs)/tasks`, create `complaints/index.tsx` & `complaints/[complaintId].tsx` (for authorized coordinators/technicians), and breakdown triage quick-actions.
- **RBAC Changes Proposed:** Implement `RBAC-P4-03` & `RBAC-P4-04` (`complaints.assign`, `complaints.close`, `complaints.reopen`, `complaints.escalate`, `complaints.export`, plus scoped `technician` `complaints.read`).
- **Tests:** Full Live DB breakdown lifecycle test: Register -> AMC callout quota check -> Auto emergency task -> Site Check-In -> SLA evaluation -> Resolve -> Customer confirmation -> Reopen -> Escalate -> Final Close.
- **Acceptance Criteria:** Cross-customer complaints return `403`; breakdown tasks decrement AMC breakdown callout quota cleanly; Admin `/complaints` filter/export & SLA alerts work end-to-end.
- **Dependencies & Risks:** Requires coordinated enum update via `pre-migrate-enums.ts` before deploying Drizzle `service_complaints` code.

---

## Phase 4E — Notifications, Expo Push, Cross-Module Analytics & Physical Device Stabilization
- **Scope:** Fix notification/push reliability, wire Expo Push notifications + deep-links in Mobile, fix task-report analytics queries, and execute full **Android & iOS Physical-Device QA Gate**.
- **Prerequisites:** Phase 4A–4D features code-complete; test Android + iOS hardware & EAS dev/preview builds available.
- **Backend Work:** Refactor `tasks.service.ts` notification helpers to pass explicit `eventType`s (`task.assigned`, `task.rejected`, `task.overdue`, `complaint.emergency`, `complaint.sla_breached`, etc.); fix `retryDeliveryLog` for `mobile_push`/`browser_push`; handle Expo Push `DeviceNotRegistered` tickets to deactivate invalid tokens; wrap `notificationSchedulerService.runTick()` in `pg_advisory_xact_lock` / `SKIP LOCKED`; fix `GET /tasks/reports/summary` to aggregate `daily`/`weekly`/`response_time`/`employeeId`; wire `access_request_grants` evaluation in `authRepository` (if owner-approved).
- **Database Changes Proposed:** Partial unique indexes on `notification_user_devices` (`user_id, platform, device_id` and active `push_token`).
- **Employee Mobile Work:** Install `expo-notifications` + `expo-device` (after Phase 4E authorization); implement push token registration (`POST /notifications/devices`) & revocation (`DELETE`), notification tap deep-link routing into `/tasks/[id]`, `/amc/visits/[id]`, `/complaints/[id]`, and `settings/notifications.tsx` preference toggles.
- **Admin Web Work:** UI regression tests covering `TaskDetailDrawerModal`, `Complaints`, `AmcVisitsPage`, `AmcCalendarPage`, `InventoryMaterialReturnsPage`; dashboard PDF/Excel export enhancements.
- **Testing & Physical QA:** Complete full automated + Live DB + Live Cloudinary + **Android & iOS Physical-Device QA Checklists** (both Phase 3C checklists + Phase 4 push/camera/signature/GPS/escalation checklists).
- **Acceptance Criteria:** Physical Android & iOS push notifications route directly to target records; `retryDeliveryLog` cleanly retries push; zero high/critical defects open; `100%` pass on `typecheck`, `lint`, unit, live DB, and Expo builds.
- **Dependencies & Risks:** Physical push testing on iOS requires valid Apple Developer / APNs credentials wired to EAS/Expo Push; Android requires Firebase FCM configuration for production APKs.
