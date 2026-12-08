# Revotek ERP — Phase 4 Functional Requirements

**Architecture Rules:**
- Single backend API (`/api/v1/*`) and single PostgreSQL database (`revotek_erp`).
- Reuse existing `customers`, `sites`, `elevators`, `amc_contracts`, `amc_visits`, `tasks`, `service_complaints`, `inventory`, `media_assets`, and `notifications` infrastructure. **Zero duplicate customer, elevator, AMC billing, or inventory master data.**
- Location capture is strictly **event-based and foreground-only** (`ATTENDANCE_CHECK_IN`, `ATTENDANCE_CHECK_OUT`, `VISIT_CHECK_IN`, `TASK_START`, `TASK_COMPLETION`, `VISIT_CHECK_OUT`). Continuous background GPS tracking is explicitly prohibited.
- Offline synchronization queues remain **out of scope** for Phase 4 (safe loading/timeout retry + idempotency keys required instead).

---

## Module A — Task Management

| Req ID | Requirement | Target Implementation Rules |
| --- | --- | --- |
| **FR-A-01** | Task Creation & Master Linkage | Managers/coordinators create office, field service, or installation tasks linking optional Customer -> Site -> Elevator, Dept, Field Team, Checklist Template, Priority, SLA minutes, Due Date (`YYYY-MM-DD`), and multi-assignees via atomic advisory-locked `TASK-XXXX` generation. |
| **FR-A-02** | Assignment Acceptance, Clarification & Rejection | Assigned employees/technicians view assignment instructions and submit `accepted`, `rejected`, `clarification_requested`, or `reassignment_requested` with mandatory remarks on non-acceptance; rejection/reassignment notifies coordinator/supervisor and flags task as awaiting reassignment (`reopened` or assignment banner). |
| **FR-A-03** | Start, Pause/Resume & Strict Status Lifecycle | Enforce `ALLOWED_TASK_TRANSITIONS` uniformly on **every** endpoint (`/status`, `/start-work`, `/dispatch`, `/schedule`, `/complete-work`), preventing mutations on `verified`/`approved`/`cancelled` tasks. Support Pause (`on_hold` / `pending_material` / `pending_customer`) and Resume with tracked active duration. |
| **FR-A-04** | Comments, Attachments & Photo Binding | Thread comments with author-only edit/delete; photo/document uploads via 3-step Cloudinary pipeline (`< 500 KB` images with client compression for camera captures, `<= 10 MB` docs) verifying server-side that `mediaAsset.relatedEntityId === taskId` before linking. |
| **FR-A-05** | Checklists & Failed Item Governance | Required checklist items must be resolved (`completed` or `not_applicable` or documented `failed`); marking required items `failed` must require defect notes/photo and trigger supervisor review/defect follow-up rather than silent bypass. |
| **FR-A-06** | Supervisor Review, Approval & Reopen | Supervisors filter pending review queue (`/tasks?scope=approvals`), inspect checklists/photos/materials/visit times/customer sign-off, and `approve`, `verify`, or `reopen` with mandatory remarks (all exposed cleanly in `/tasks/:id/review` + bulk/drawer UI). |
| **FR-A-07** | Overdue Alerts, Search, Dashboards & Reports | Scheduled overdue scan + actionable filters (`scope: my \| team \| field \| approvals`, priority, status, date, overdue-only, search); accurate employee/department/SLA summary reports honoring `employeeId` filter. |

---

## Module B — Field Work & Service Visits

| Req ID | Requirement | Target Implementation Rules |
| --- | --- | --- |
| **FR-B-01** | Customer, Site & Elevator Verification | Dispatched visits surface customer contact (role-masked if non-manager), site address, geofence radius (`geofence_radius_meters`), and linked elevator specs (`code`, `serialNumber`, `brand`, `stopsCount`, `warrantyExpiryDate`, current `status`). |
| **FR-B-02** | Visit Scheduling & Dispatch | Assign technician + date/time window (`task_schedules`), detect schedule overlaps with explicit override reason, support dispatch timestamp tracking. |
| **FR-B-03** | Foreground GPS Visit Check-In / Check-Out | Capture single foreground GPS reading on `site-check-in`, `start-work`, `complete-work`, `site-check-out` via `captureForegroundAttendanceLocation()`, evaluate Haversine distance (`geofence_status`), enforce single open visit per `(taskId, employeeId)` with `Idempotency-Key` + `expectedUpdatedAt` + fallback notice if GPS denied. |
| **FR-B-04** | Structured Technical Inspection & Remarks | Capture initial elevator condition, safety inspection check, problem observed, work performed, parts replaced summary, testing results, final elevator condition, pending issues, and follow-up flags on `task_site_visits`. |
| **FR-B-05** | Site Photos, Docs & Customer Signature | Multi-photo camera/library upload (`task_photo`, `service_photo`) compressed client-side `< 500 KB` + touch signature pad (`customer_signature` saved as private/authenticated PNG asset), verified via `media_assets` ownership. |
| **FR-B-06** | Material & Spare Parts Consumption | Technician requests/consumes spares with explicit `billingDisposition` (`covered_by_amc \| chargeable \| warranty`), reconciled cleanly with Inventory ledger under `FOR UPDATE` + idempotency keys and store-verified returns (`technician` cannot self-approve/self-verify). |
| **FR-B-07** | Customer Feedback, Visit PDF & Supervisor Sign-Off | Record customer name, contact, rating (1–5), feedback or unavailable/refused reason, generate standardized technical Visit Report PDF (`/exports/records/task/:id/pdf` or `/amc/visits/:id/service-report/pdf`), and route to supervisor verification. |

---

## Module C — AMC Preventive Maintenance

| Req ID | Requirement | Target Implementation Rules |
| --- | --- | --- |
| **FR-C-01** | Contract Coverage & Elevator Linkage | Reuse existing `amc_contracts` & `amc_contract_elevators`; honor `defaultGraceDaysAfterExpiry` and automatically expire past-due contracts via scheduler unless renewed. |
| **FR-C-02** | Visit Schedule Planning & `grouped_site` Support | Support both `per_elevator` and `grouped_site` schedule modes cleanly (fixing nullable `elevator_id` partial uniqueness); clamp `shiftOffNonWorkingDay` cleanly inside contract `endDate`. |
| **FR-C-03** | Reliable Automatic Task Dispatch | Fix 15-minute scheduler to process both `'scheduled'` and `'assigned'` visits within `amcSettings.autoDispatchTaskDaysBefore`, prevent duplicates via `uq_tasks_active_amc_visit`, and instantiate `contract.checklistTemplateId` / `package.defaultChecklistItems` onto created tasks. |
| **FR-C-04** | Elevator-Wise Visit Execution & Bidir Sync | Technician executes preventive visit on Mobile (linked `task` or direct visit view), synchronizes status (`in_progress` -> `completed` -> `verified`/`reopened`), updates `amc_visits`, writes deduplicated `elevator_service_history`, and displays next scheduled maintenance date. |
| **FR-C-05** | Defect Register & Repair Recommendations | Failed checklist items or site issues create structured `amc_defects` entries (`severity`, `recommendedAction`, photo) that supervisors can convert into chargeable repair quotations or corrective tasks. |
| **FR-C-06** | Missed Visit Detection & Full Analytics | Scheduled job detects past-due unstarted visits, sends missed-visit alerts (or transitions after configurable grace window per `amcSettings`), and generates scoped portfolio/compliance PDF & Excel exports without 60-row truncation. |

---

## Module D — Complaint & Breakdown Management

| Req ID | Requirement | Target Implementation Rules |
| --- | --- | --- |
| **FR-D-01** | Registration & Master Data Validation | Validate `siteId` belongs to `customerId` and `elevatorId` belongs to `siteId`; generate `CMP-XXXX` under advisory lock; record `complaintSource`, `complaintCategory`, `severity`, `reportedByName`, `reportedByPhone`, and validate AMC coverage (`checkComplaintCoverage`). |
| **FR-D-02** | Breakdown Visit & Callout Quota Linkage | When linked to an active AMC contract, creating/dispatching a breakdown task links a `breakdown`/`emergency` row in `amc_visits` so AMC `includedBreakdownCalls` quotas track accurately. |
| **FR-D-03** | Assignment, Technician Acceptance & Dispatch | Coordinators assign immediately or via Breakdown queue; technician accepts/executes via linked breakdown task using full Field Work flow (check-in, diagnosis, action taken, parts used, photos, customer sign-off). |
| **FR-D-04** | SLA Response & Resolution Timers | Track `firstRespondedAt`, `responseBreached`, `resolvedAt`, `resolutionBreached` on `service_complaints` aligned with severity SLA policies (e.g., `30m` response / `240m` resolution for `emergency`/`urgent`), triggering automated breach escalation alerts. |
| **FR-D-05** | Customer Confirmation, Review, Reopen & Closure | Bidirectional sync between linked breakdown task and `service_complaints` (`open -> task_created -> in_progress -> resolved -> closed` plus `reopened` state); mandatory resolution summary & supervisor verification before final `closed` state. |
| **FR-D-06** | Dedicated Admin Register & Mobile Breakdown Queue | Dedicated Admin `/complaints` DataTable, Detail/SLA/Reopen/Escalation drawer, and Analytics + Mobile emergency/breakdown task prioritization & complaint detail visibility. |

---

## Notifications & Automation Requirements

| Event Type | Current State | Phase 4 Requirement |
| --- | --- | --- |
| `task.assigned`, `task.accepted`, `task.rejected`, `task.dispatched`, `task.checked_in`, `task.completed`, `task.reopened`, `task.approved`, `task.verified` | **Partial (`'task.event'` fallback)** | Refactor `tasks.service.ts` to emit explicit `eventType` strings instead of defaulting to `'task.event'` so `notification_rules` & `notification_templates` route accurately. |
| `task.overdue`, `amc.visit_due`, `amc.visit_overdue`, `amc.visit_missed`, `amc.expiring` | **Existing (Daily sync)** | Preserve `notificationReminderLogs` dedup keys; enable `mobile_push` channel for assigned technicians/supervisors; add multi-instance scheduler lock (`pg_advisory_xact_lock`). |
| `complaint.received`, `complaint.assigned`, `complaint.emergency`, `complaint.sla_breached`, `complaint.reopened`, `complaint.escalated` | **Partial (`complaint.emergency` only)** | Emit full complaint lifecycle events with deep links (`actionPath`) to `/complaints` (Admin) and `/tasks/[id]` (Mobile). |
| `supervisor.approval_pending`, `service_visit.completed` | **Partial** | Dispatch in-app + optional mobile push when field visit submits `submitted_for_review`. |
| **Expo Push Delivery & Retry Infrastructure** | **Needs Fix** | Install `expo-notifications` + `expo-device` in mobile, fix `retryDeliveryLog` to support `mobile_push`/`browser_push`, inspect Expo `DeviceNotRegistered` tickets to deactivate invalid tokens, expose Mobile Push toggle in Mobile Notification Preferences. |
