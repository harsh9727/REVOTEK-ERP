# Revotek ERP — Phase 4 Repository & Codebase Baseline Audit

**Audit Date:** 2026-12-08  
**Git Baseline:** Branch `main` at commit `bd7a6bf` (`Phase 3C Done`), clean working tree  
**Authorization Scope:** Audit & Planning Only (Phase 4 implementation NOT started)

---

## 1. Monorepo Architecture Overview

| Workspace Package | Directory | Tech Stack & Primary Role | Baseline Status |
| --- | --- | --- | --- |
| **`@revotek/shared`** | `packages/shared/src/` | Zod validators, TypeScript contracts, RBAC enums & state transition maps (`27` module dirs + `__tests__/`) | **Active & Verified** (`5/5` tests) |
| **`@revotek/api`** | `apps/api/src/` | Node.js, Express, TypeScript, Drizzle ORM, PostgreSQL (`26` feature modules, `31` schema files, `37` migrations `0000`–`0036`) | **Active & Verified** (`212/212` unit; `11/11` live DB + Cloudinary) |
| **`@revotek/admin`** | `apps/admin/src/` | React 19, Vite, TypeScript, Tailwind CSS, shadcn/ui (`features/*`, `components/shared/DataTable`, `58/58` tests) | **Active & Verified** (zero placeholder nav routes) |
| **`@revotek/employee-mobile`** | `apps/employee-mobile/` | React Native `0.88.1`, Expo SDK `58`, Expo Router, TanStack Query, Axios mutex, SecureStore (`45/45` unit tests) | **Phase 3A–3C Complete** (Tasks tab placeholder deferred) |

---

## 2. Verified Implementation Inventory & Placeholders

### 2.1 Existing Completed Operational Surfaces (Reused in Phase 4)
- **Authentication, Mobile Sessions & Location Telemetry:** Phase 2B/2B.1 & 3B implemented Bearer JWT + rotating refresh tokens (`user_sessions`, `user_refresh_tokens`), single-flight refresh mutex ([api-client.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/src/services/api/api-client.ts)), SecureStore storage ([secure-storage.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/src/services/storage/secure-storage.ts)), Haversine geofencing (`action_location_events`), and `mobile_idempotency_keys` middleware ([idempotency.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/api/src/middleware/idempotency.ts)).
- **Shared Mobile Media & ESS Helpers (Phase 3C):** Foreground-only GPS helper ([location-helper.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/src/services/ess/location-helper.ts)), signed Cloudinary 3-step upload with `BUG-3C-05` FormData fix ([ess.service.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/src/services/ess/ess.service.ts#L122-L198)), file picker/PDF share ([file-helper.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/src/services/ess/file-helper.ts)), and transient timeout idempotency guard ([ess-controllers.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/src/services/ess/ess-controllers.ts)).
- **Backend `/tasks`, `/amc`, `/customers`, `/crm`, `/inventory`, `/notifications`, `/exports`:** All mounted cleanly in [app.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/api/src/app.ts#L76-L126) behind `requireAuth`.
- **Background Scheduler (`server.ts:26-49`):** Runs notification/report ticks every 60s and `generateDueRecurringAndAmcTasks(null)` every 15 minutes.

### 2.2 Unfinished Placeholders & Incomplete Connections
- **Employee Mobile `Tasks` Tab:** [tasks.tsx](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/app/(tabs)/tasks.tsx#L1-L59) is a static Phase 3A placeholder (`"Planned Capabilities — Connected via Phase 2B Task & AMC APIs"`) with zero API calls.
- **Employee Mobile `Alerts` Tab:** [alerts.tsx](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/app/(tabs)/alerts.tsx) polls notifications & announcements cleanly, **but** ignores `actionPath` / `relatedEntityType` deep links, lacks push token registration (`expo-notifications` not installed), and lacks preference toggles.
- **Complaints Register in Admin Web:** No `features/complaints/` folder or `/complaints` routes exist in [App.tsx](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/admin/src/App.tsx); complaints exist only inside `ServiceComplaintModal` ([TaskBoardAndCalendarViews.tsx:218-371](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/admin/src/features/tasks/TaskBoardAndCalendarViews.tsx#L218-L371)) and read-only customer/AMC modal tabs.
- **Shadowed CRUD Routes:** `createAmcCrudRouter` (`PATCH`/`DELETE /contracts/:contractId` in [crud-ops.routes.ts:438-455](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/api/src/modules/crud-ops/crud-ops.routes.ts#L438-L455)) is shadowed by [amc.routes.ts:64-65](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/api/src/modules/amc/amc.routes.ts#L64-L65).
- **Orphaned DB Tables (`guidance_*`):** Migration `0033_harsh_nomad.sql` left 15 `guidance_*` tables in PostgreSQL not registered in [schema/index.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/api/src/db/schema/index.ts).

---

## 3. Capability Classification Matrix

### Module A — Task Management

| Capability | Classification | Observed Evidence & Key Gaps |
| --- | --- | --- |
| Task CRUD, Dept/Team/Supervisor/Subtasks/Dependencies | **IMPLEMENTED BUT NEEDS ENHANCEMENT** | Backend (`tasks.repository.ts`), Shared (`tasks.validators.ts`), Admin (`TasksPage.tsx`, `TaskCreateEditModal.tsx`, `TaskDetailDrawerModal.tsx`) real & tested; **gaps**: task number race (no advisory lock), `PATCH /:taskId` allows mutating closed/verified tasks, UUID text input for dependencies in Admin Web. |
| Technician & Employee Assignment + Workload Dashboard | **IMPLEMENTED BUT NEEDS ENHANCEMENT** | `POST /tasks/:id/assign` clash checks + Admin `TaskDashboardView.tsx`; **gaps**: no `expectedUpdatedAt`/`FOR UPDATE` on `/assign`, `/tasks/assignments` route renders generic table instead of workload-balancing view. |
| Assignment Acceptance / Rejection / Reassignment Request | **PARTIALLY IMPLEMENTED** | `POST /tasks/:id/respond` updates `task_assignments.acceptanceStatus` + notifies managers; **gap**: `rejected` / `reassignment_requested` leaves `tasks.status = 'assigned'`, not surfaced in Mobile. |
| Start / Pause / Resume / Status Lifecycle | **PARTIALLY IMPLEMENTED** | 17-state machine in `ALLOWED_TASK_TRANSITIONS` (`tasks.enums.ts`); **gaps**: `start-work` & `/dispatch` bypass state guard and can overwrite `verified`/`cancelled` tasks; no dedicated pause/resume visit duration tracking (`on_hold`/`pending_material`). |
| Supervisor Review, Approval, Comments & Attachments | **IMPLEMENTED BUT NEEDS ENHANCEMENT** | `/review`, `/status`, `/comments`, `/audit-logs`, `/attachments`; **gaps**: `addAttachment` lacks `mediaAsset.relatedEntityId === taskId` check (IDOR), `/review` omits `verified` decision, no bulk approval in Admin Web. |
| Overdue Detection, Filters, Search & Reports | **IMPLEMENTED BUT NEEDS ENHANCEMENT** | List/Kanban/Calendar + 16 reports; **gap**: `GET /tasks/reports/summary` ignores `query.employeeId` and lacks true daily/weekly/response_time SQL aggregations. |
| Mobile Task Execution UI (`@revotek/employee-mobile`) | **NOT IMPLEMENTED** | `app/(tabs)/tasks.tsx` is an empty Phase 3A placeholder. |

### Module B — Field Work & Service Visits

| Capability | Classification | Observed Evidence & Key Gaps |
| --- | --- | --- |
| Customer / Site / Elevator Lookup & Scoping | **IMPLEMENTED AND VERIFIED** *(API/Admin)* / **NOT IMPLEMENTED** *(Mobile)* | `GET /customers/sites/:id`, `elevators/:id` & Customer 360° verified (`customers.scope.ts`); Admin lacks Elevator 360° modal; Mobile has no site/elevator UI. |
| Scheduling, Dispatch, Check-In, Check-Out & Duration | **IMPLEMENTED BUT NEEDS ENHANCEMENT** | `task_schedules` + `task_site_visits` + `withMobileIdempotency()`; **gaps**: no partial unique index blocking concurrent open visits per task/tech, `siteCheckOut` lacks DB transaction/`FOR UPDATE`, Admin lacks dedicated all-visits monitor & map view. |
| Foreground GPS Telemetry & Haversine Geofence | **IMPLEMENTED AND VERIFIED** *(Backend + `location-helper.ts`)* | `action_location_events` (`location.service.ts`) + foreground-only Expo config; note GPS coordinates are currently optional (`requireCoordinates: false`) and stored outside the visit DB transaction. |
| Inspection Checklists, Work Remarks & Technical PDF | **IMPLEMENTED BUT NEEDS ENHANCEMENT** | Checklists seeded + `completeWork` + Task/AMC PDF (`record-export.service.ts:1537`, `amc-visit-pdf.ts`); **gap**: `completeWork` allows finishing when required checklist items are `'failed'`, mobile camera/multi-photo/compression helper missing. |
| Material Requests, Issue, Consume & Return | **PARTIALLY IMPLEMENTED** *(Security & Race Gaps)* | Dual unlinked systems (`task_material_requests` vs `inventory_material_issues`); `tasks/materials/:id/issue` & `consume-return` lack `idempotencyKey`/`FOR UPDATE`; `technician` can self-approve `inventory/material-issues` & self-verify `material-returns`! |
| Customer Confirmation & Signature | **IMPLEMENTED BUT NEEDS ENHANCEMENT** | `POST /tasks/:id/customer-confirmation` (`task_customer_confirmations`); **gaps**: no signature pad UI in Mobile, `signatureMediaId` ownership unverified, `completedAt` not set if confirmed before `completeWork`. |
| Mobile Field Work Execution UI | **NOT IMPLEMENTED** | No mobile screens for site check-in, checklists, materials, photos, or signature capture. |

### Module C — AMC Preventive Maintenance

| Capability | Classification | Observed Evidence & Key Gaps |
| --- | --- | --- |
| Contract Lifecycle, Multi-Elevator Coverage, Amendments & Billing | **IMPLEMENTED BUT NEEDS ENHANCEMENT** | Rich Admin UI (`features/amc/*`) + transactional backend (`amc.repository.ts`, `amc-ops.repository.ts`); **gaps**: missing scope checks on `/amend`, `/renew`, `/billing/*`; no automated contract expiry transition job. |
| Preventive Scheduling (`per_elevator` vs `grouped_site`) | **PARTIALLY IMPLEMENTED** | `per_elevator` frequency math, Sundays/holidays skipping, reconciliation (`amc.utils.ts`); **gaps**: `grouped_site` mode unimplemented; `shiftOffNonWorkingDay` can overshoot `endDate`. |
| Automatic Task Dispatch & `amc_visits <-> tasks` Sync | **PARTIALLY IMPLEMENTED** *(Defects Found)* | 15m scheduler (`generateDueRecurringAndAmcTasks`) with `pg_advisory_xact_lock(74001)` & `uq_tasks_active_amc_visit`; **bugs**: skips `'assigned'` visits, hardcodes 7d instead of `autoDispatchTaskDaysBefore`, ignores `contract.checklistTemplateId`, skips `'reopened'`/`'in_progress'` reverse sync, `/dashboard/my` omits `'assigned'` visits. |
| AMC Service Report PDF | **IMPLEMENTED AND VERIFIED** | `GET /amc/visits/:visitId/service-report/pdf` verified in `phase2b-mobile.test.ts` & Admin Web. |
| Missed Visit Job, Defect Register & Analytics PDF | **PARTIALLY IMPLEMENTED** / **NOT IMPLEMENTED** | Daily overdue notifications exist, **but** no scheduler marks overdue visits `missed`; no structured Defect Register/auto-repair task; analytics PDF truncates at 60 rows; `technician` lacks `amc.update` for mobile visit updates. |
| Mobile AMC Preventive Visit UI | **NOT IMPLEMENTED** | Only dashboard summary count (`amcSummary`) renders on Home; no AMC visit list, execution flow, or service report download in Mobile. |

### Module D — Complaint & Breakdown Management

| Capability | Classification | Observed Evidence & Key Gaps |
| --- | --- | --- |
| Registration & Linked Breakdown Dispatch | **PARTIALLY IMPLEMENTED** | `POST /tasks/complaints` creates `serviceComplaints` + optional breakdown `tasks` + alerts; **gaps**: race-prone `count(*)` `CMP-XXXX`, missing `customerId/siteId/elevatorId` consistency check, missing `complaintSource` & `complaintCategory`, zero HTTP tests. |
| AMC Coverage Check & Callout Quota Accounting | **PARTIALLY IMPLEMENTED** | `amcOpsRepository.checkComplaintCoverage` validates contract/elevator/quota; **gap**: complaint creation doesn't create an `amc_visits` (`breakdown`/`emergency`) row, so callout limits are never decremented! |
| SLA Response / Resolution, Reopen & Escalation | **PARTIALLY IMPLEMENTED** / **NOT IMPLEMENTED** | SLA/escalation exist on linked `tasks` only — `serviceComplaints` has no SLA breach columns, no `reopened` enum/flow, unscoped/unlogged `PATCH /tasks/complaints/:id`, and `verified`/`in_progress` task updates do not sync back to `serviceComplaints`. |
| Dedicated Admin Complaints Register & Mobile Complaint UI | **NOT IMPLEMENTED** | No Admin Web `/complaints` page/workflow and no Mobile complaint triage/execution screen. |

### Physical Device Hardware Gates (Carried Over from Phase 3C)

| Dependency | Classification | Notes |
| --- | --- | --- |
| Live Android Emulator / Physical Device Runtime QA | **BLOCKED BY DEPENDENCY** | No Android SDK / AVD / ADB present on workstation; Phase 3C Android checklist ready. |
| Live iOS Simulator / Physical Device Runtime QA | **BLOCKED BY DEPENDENCY** | Windows workstation lacks Xcode / iOS Simulator; Phase 3C iOS checklist ready. |
