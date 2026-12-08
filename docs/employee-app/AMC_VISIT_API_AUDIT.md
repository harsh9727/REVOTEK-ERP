# AMC Visit & Field Service API Audit — Revotek Employee App

**Audit Scope:** AMC contracts, multi-elevator mapping, preventive visit schedules, technician assignment, visit execution, checklists, photos, materials, customer confirmation, verification, and complaints/service integration.  
**Verification Basis:** `apps/api/src/modules/amc/*`, `apps/api/src/modules/customers/*`, `apps/api/src/modules/tasks/*`, `apps/api/src/modules/documents/*`, `apps/api/src/db/schema/amc.ts`, `amc-ops.ts`, `customers.ts`, `tasks-field.ts`, `documents.ts`, and live PostgreSQL inspection.

---

## 1. Existing Database Architecture & Relationships

| Table | Source Schema | Relationships & Key Behavior |
|---|---|---|
| `amc_contracts` | `apps/api/src/db/schema/amc.ts` (L89–L162) | Links `customer_id -> customers.id` (`restrict`), `site_id -> sites.id` (`restrict`), `technician_employee_id`, `backup_technician_employee_id`, `sales_owner_id`, `supervisor_employee_id` (`set null`). `visit_frequency` (`weekly..yearly\|custom`), `schedule_mode` (`per_elevator\|grouped_site`). |
| `amc_contract_elevators` | `amc.ts` (L164–L178) | Composite PK `(amc_contract_id, elevator_id)` (`cascade`). Supports **multiple elevators per contract**, validated against `site_id` and non-decommissioned status. |
| `amc_visits` | `amc.ts` (L180–L223) | `visit_number` (`AMCV-YYYY-XXXX`), `visit_group_code` (`{contractNumber}-{YYYYMMDD}`), `amc_contract_id -> amc_contracts.id` (cascade), `elevator_id -> elevators.id` (`set null`), `assigned_employee_id -> employees.id` (`set null`), `linked_task_id` (bare UUID, no FK), `status` (`scheduled\|assigned\|in_progress\|completed\|verified\|missed\|rescheduled\|cancelled`), `technician_summary`, `elevator_condition_on_exit`, `checklist_summary` (jsonb), `customer_confirmed`. Unique `(amc_contract_id, elevator_id, scheduled_date, visit_type)`. |
| `amc_packages`, `amc_billing_schedules`, `amc_renewal_followups`, `amc_contract_amendments` | `amc-ops.ts` (L45–L177) | Package defaults (`default_checklist_items` JSONB), milestone billing links to `commercial_documents`, renewal queue, amendments. |
| `sites` & `elevators` & `elevator_service_history` | `customers.ts` (L142–L231) | Multi-site per customer, multi-elevator per site (`capacity_kg`, `stops_count`, `drive_type`, `controller_details`, `serial_number`). **Gap:** `sites` has **no `latitude`/`longitude`** columns; `elevators` has no QR code field. |
| `service_complaints` | `tasks-field.ts` (L73–L105) | `CMP-XXXX`, `customer_id`, `site_id`, `elevator_id`, `amc_contract_id`, `amc_coverage_outcome`, `linked_task_id`, `status` (`open\|task_created\|in_progress\|resolved\|closed`). |

### Multi-Elevator Visit Generation Behavior
- `buildMultiElevatorVisitPlan` (`amc.utils.ts:221-243`) creates **one `amc_visits` row per elevator per date** (sharing `visit_group_code`), even if `scheduleMode` is `'grouped_site'`.
- `assignAndDispatchVisit` (`amc.repository.ts:911-1071`) supports `applyToVisitGroup: true` to assign a technician and optionally spawn a linked `field_service` (`amc_service`) `tasks` row per visit (`tasks` links to one `elevatorId` and one `amcVisitId`).

---

## 2. Existing API Endpoints (`/api/v1/amc`, `/customers`, `/tasks/complaints`, `/documents`)

| Function | Method & Endpoint | Permission | Notes |
|---|---|---|---|
| Technician / All AMC Visits | `GET /api/v1/amc/visits` (`amc.routes.ts:82`) | `amc.read` | Scoped for `technician` to `assignedEmployeeId` OR contract-level `technicianEmployeeId` / `backupTechnicianEmployeeId`. |
| Visit Calendar | `GET /api/v1/amc/calendar` (`amc.routes.ts:38`) | `amc.read` | Filterable by `fromDate`, `toDate`, `technicianEmployeeId`, `customerId`, `siteId`, `status`. |
| Contract Detail (360°) | `GET /api/v1/amc/contracts/:contractId` (`amc.routes.ts:60`) | `amc.read` | Returns `elevators[]`, `visits[]`, `billingMilestones[]`, `complaints[]`, `documents[]`. |
| Dispatch Visit -> Task | `POST /api/v1/amc/visits/:visitId/assign` (`amc.routes.ts:83`) | `amc.visits.assign` | Assigns technician, optionally creates linked task & attaches `contract.checklistTemplateId`. |
| Update / Verify Visit | `PATCH /api/v1/amc/visits/:visitId` (`amc.routes.ts:88`) | `amc.update` (`amc.approve` if `verified`) | **Blocked for `technician`** (`technician` lacks `amc.update`). |
| Generate Schedule Visits | `POST /api/v1/amc/contracts/:contractId/visits/generate` (`amc.routes.ts:75`) | `amc.visits.assign` | Generates planned `amc_visits` dates (`amc.utils.ts`). |
| Customer / Site / Elevator | `GET /api/v1/customers/sites`, `GET /api/v1/customers/elevators`, `GET /api/v1/customers/service-history` | `sites.read`, `elevators.read` | Technician-scoped via `customers.scope.ts`. **Missing:** `GET /sites/:siteId`, `GET /elevators/:elevatorId`. |
| Complaints | `GET/POST /api/v1/tasks/complaints`, `PATCH /tasks/complaints/:complaintId` | `complaints.read/create/update` | Technician has `complaints.read` only; **`GET /complaints` lacks technician scoping** and detail endpoint. |
| Visit Field Execution | Via linked Task (`/api/v1/tasks/:taskId/site-check-in`, `start-work`, `checklist-items/:id`, `progress`, `materials/*`, `complete-work`, `customer-confirmation`, `site-check-out`) | `tasks.update` | Executes the physical visit once `linkedTaskId` exists. |

---

## 3. Mobile 15-Point Compatibility Assessment

| # | Mobile Requirement | Status | Verified Behavior & Gap |
|---|---|---|---|
| 1 | Technician's assigned AMC visits | **READY** | `GET /api/v1/amc/visits` and `GET /api/v1/tasks?scope=amc` scope to technician. *(Mismatch: `amc.scope` also includes un-dispatched visits where technician is contract primary/backup; `customers.scope` omits contract-level technicians.)* |
| 2 | Today's scheduled visits | **PARTIALLY READY** | `/amc/calendar?fromDate=today&toDate=today` works; `/amc/visits` lacks a quick `today` preset filter and depends on `linkedTaskId` existing for execution. |
| 3 | Visit details | **MISSING (`GET /amc/visits/:visitId`)** | No single-visit endpoint exists (`amc.routes.ts:81-89`); mobile must load `/amc/visits` list, `/amc/contracts/:id`, or `/tasks/:linkedTaskId`. |
| 4 | Site & elevator information | **PARTIALLY READY** | Available via `/amc/contracts/:id`, `/customers/sites`, `/customers/elevators`. Missing `GET /sites/:siteId`, `GET /elevators/:elevatorId`, and `sites.latitude`/`longitude`. |
| 5 | Visit check-in | **READY (Via Linked Task)** | `POST /api/v1/tasks/:taskId/site-check-in` works **only if `linkedTaskId` exists**. Fails if visit is still in `amc_visits` without a generated task. |
| 6 | Task-based GPS capture | **PARTIALLY READY** | Stores `checkInLat`/`Lng` & `checkOutLat`/`Lng` on `task_site_visits`; lacks accuracy, timestamp, mock-location, and `sites` coordinates for geofence check. |
| 7 | Elevator-wise checklist | **READY (1 Task/Elevator)** | Multi-elevator visits generate one `amc_visit` + one `tasks` per elevator, so `task_checklists` executes per-elevator cleanly. However, `amc_packages.default_checklist_items` JSONB doesn't auto-link to `checklist_template_id`. |
| 8 | Maintenance remarks | **PARTIALLY READY** | Captured on `tasks` (`start-work`, `progress`, `complete-work`), **but `completeWork` never copies `technicianSummary` or `elevatorConditionOnExit` back onto `amc_visits`**. |
| 9 | Before / after photos | **PARTIALLY READY** | `site-check-in` (`before_work`), `progress` (`during_work`), and `complete-work` (`after_work`) store Cloudinary photos, **capped at `< 500 KB`**. |
| 10 | Material usage | **READY (Via Linked Task)** | `task_material_requests` + `consume-return` updates inventory stock ledger. |
| 11 | Customer feedback | **PARTIALLY READY** | Saved in `task_customer_confirmations` (`rating`, `feedback`), **never synced to `amc_visits.customer_confirmed`**. |
| 12 | Customer signature | **PARTIALLY READY** | `signatureMediaId` stored on `task_customer_confirmations` (`deliveryType='authenticated'`); requires `/media/:id/signed-url` to render. |
| 13 | Visit completion submission | **PARTIALLY READY** | `completeWork` sets `amc_visits.status = 'completed'`, but skips `technicianSummary`, `checklistSummary`, `elevatorConditionOnExit`. |
| 14 | Manager verification | **PARTIALLY READY** | Dual-track split: `reviewTask` approves `tasks` (`approved`/`verified`) **without updating `amc_visits.status = 'verified'`**, forcing managers to verify `amc_visits` separately! |
| 15 | Visit history | **READY** | Available on `GET /tasks/:taskId` and `GET /customers/service-history`. Missing auto-generated **Field Service Report PDF** combining visit, checklist, parts, photos, and signature. |

---

## 4. Critical Synchronization & Automation Defects Found

1. **Schedule-to-Task Automation Broken (`apps/api/src/server.ts`, `tasks-field.repository.ts:1369-1563`):**
   - `generateDueRecurringAndAmcTasks` is **never scheduled** in `server.ts` background jobs (runs only via manual `POST /tasks/recurring-rules/run`).
   - It filters `amc_visits.status IN ('scheduled', 'rescheduled')` and **skips `'assigned'`** visits (which is the status created whenever a contract already has `technicianEmployeeId`!).
   - When it creates a `tasks` row, it fails to write back `amc_visits.linked_task_id`, leaving `amc_visits.linkedTaskId = null`!
2. **Broken Bi-Directional `tasks` <-> `amc_visits` Sync (`tasks-field.repository.ts:979-990`, `tasks.service.ts:160-230`):**
   - `completeWork`, `recordCustomerConfirmation`, and `reviewTask` do not keep `amc_visits.technicianSummary`, `elevatorConditionOnExit`, `checklistSummary`, `customerConfirmed`, and `status = 'verified'` in sync.
3. **Service Report PDF Missing for Visits (`documents.schema.ts:60-76`):**
   - `commercial_documents` has `service_report` + `task_id`, but `createCommercialDocumentSchema` requires invoice line items (`unitPrice`) and omits `taskId` / `attachmentMediaId`. There is no automatic Service Report PDF generator for a completed AMC/breakdown visit.
4. **Technician Notifications Missing Push:** `assignVisit` / `updateVisit` call `dispatchDomainEvent` with default `['in_app']` unless rule-configured, and `notification-dispatcher.service.ts:330` ignores `'ios'` devices.
5. **Scope & Security Mismatch:**
   - `GET /api/v1/tasks/complaints` (`complaints.read`) has zero technician scoping (`tasks-field.repository.ts:1565`).
   - `customers.scope.ts:125-152` omits `amcContracts.technicianEmployeeId` / `backupTechnicianEmployeeId` (causing 403/empty when opening site/elevator details for contract-assigned technicians before visit dispatch).

---

## 5. Proposed Minimal Changes (Without Duplicating Records)

1. **Keep single-source execution:** Continue executing physical visits through `tasks` + `task_site_visits`, **do not create a parallel `amc_visit_executions` table**.
2. **Add `GET /api/v1/amc/visits/:visitId`:** Return hydrated visit + contract + site + elevator + `linkedTaskId` (and auto-dispatch or cleanly prompt task link if `linkedTaskId` is null).
3. **Fix `generateDueRecurringAndAmcTasks` & schedule in `server.ts`:** Include `'assigned'` visits, honor `amcSettings.autoDispatchTaskDaysBefore`, and always update `amc_visits.linked_task_id`.
4. **Unify `tasks` -> `amc_visits` completion/verification sync:** Copy summary, exit condition, checklist summary, customer confirmation, and `verified` status automatically onto `amc_visits` inside the same DB transaction.
5. **Add `sites.latitude` / `longitude` (nullable) & Field Service Report PDF endpoint:** Generate a clean service report PDF directly from `tasks` + `task_site_visits` + `task_checklists` + `task_customer_confirmations` + `amc_visits`.
6. **Align `customers.scope.ts` & scope `GET /tasks/complaints`**, plus fix `amc.routes.ts` / `crud-ops` duplicate `PATCH/DELETE /contracts/:contractId`.
