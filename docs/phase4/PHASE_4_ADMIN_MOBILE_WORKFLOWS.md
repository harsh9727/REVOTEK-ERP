# Revotek ERP — Phase 4 Admin Web & Employee Mobile Workflows

---

## 1. Admin Web Operational Requirements (`apps/admin`)

Reuse existing [DataTable.tsx](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/admin/src/components/shared/DataTable.tsx), `DataTableFilterDrawer`, [RequirePermission](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/admin/src/components/auth/ProtectedRoute.tsx), `ConfirmDialog`, `RecordDetailDialog`, and `table-export.ts` (`CSV` / `Excel`). Do **not** redesign existing ERP modules.

| Admin Module / Route | Current Reusable State | Required Phase 4 Enhancements |
| --- | --- | --- |
| **Tasks Dashboard & Assignments** (`/tasks/dashboard`, `/tasks/assignments`) | `TaskDashboardView.tsx` already shows Field Operations Snapshot & Workload table; `/tasks/assignments` renders generic `TasksPage`. | Add technician workload + schedule-clash summary card on `/tasks/assignments`, bulk assign action, searchable Task selector for Dependencies in `TaskDetailDrawerModal.tsx` (replacing raw UUID paste), and clickable Kanban status filters. |
| **Tasks Approvals Queue** (`/tasks/approvals`) | Generic table (`scope: 'approvals'`) requiring opening each drawer tab individually. | Expose inline `Approve` / `Verify` / `Reopen` action buttons + multi-select bulk approve dialog (`tasks.approve`) showing checklist pass rate, customer confirmation rating, and visit duration columns. |
| **Field Work Visit Monitoring** (`/tasks/field-work`) | Shows field tasks list (`DataTable`); visit details buried inside per-task drawer. | Add **All Site Visits & Verification Log** tab/view on `/tasks/field-work` listing `checkInAt`, `checkOutAt`, `siteDurationMinutes`, `geofenceStatus`, `distanceFromSiteMeters`, `isMockLocation` flags, and linked photos/signatures cleanly (tabular audit without external map SDK dependency unless desired). |
| **Materials & Spares Visibility** (`TaskDetailDrawerModal`, `/inventory/material-issues`, `/inventory/material-returns`) | Full inventory issue/return workflows exist; `TaskDetailDrawerModal` hardcodes `consumedQty = issuedQty`. | Add editable `consumedQty`, `returnedQty`, `damagedQty`, and `billingDisposition` fields in `TaskDetailDrawerModal` Materials tab, linked to `inventory_material_issues` slip & verification badge; add `.xlsx`/PDF export on `InventoryReportsPage.tsx`. |
| **AMC Preventive Planning** (`/amc/visits`, `/amc/calendar`, `/amc/dashboard`) | Full PM visit list, KPIs, 6-month trends, PDF service report. | Make `AmcCalendarPage.tsx` chips interactive (click -> Visit Detail / Assign modal); add bulk technician assign & cycle reschedule actions on `AmcVisitsPage.tsx`; add Defects & Failed Checklist Queue tab on `AmcContractDetailModal.tsx`; add `.xlsx` export on `AmcReportsPage.tsx`; remove 60-row cap on analytics PDF. |
| **Customers & Elevators** (`/customers/elevators`, `/customers/service-history`) | Static `RecordDetailDialog` on `ElevatorsPage.tsx`. | Upgrade Elevator row inspect into an **Elevator Dossier Drawer** showing active AMC contract status, open complaints, upcoming PM visits, defects, and chronological `service_history`. |
| **Complaints & Breakdowns Register** *(NEW Admin Route Group `/complaints`)* | **Only `ServiceComplaintModal` in `TasksPage.tsx`!** Zero list/detail/SLA UI. | Add dedicated `/complaints` (All Complaints & Breakdowns `DataTable` with Severity, Source, Category, AMC Coverage, SLA Breach badge, Status filters + CSV/Excel export), `/complaints/emergency` (urgent triage queue), Complaint Detail Drawer (Timeline, Linked Task/Visit, Assign/Escalate/Reopen/Verify/Close actions), and Breakdown MTTR/SLA analytics (`/reports/service` + CEO `DashboardOverviewPage` Emergency Complaints & SLA Breach KPI cards). |
| **Service Reports Clarification** (`/documents/service-reports` vs PDF Exports) | `CommercialDocumentsPage` (`service_report`) is commercial billing, NOT technical site execution report. | Keep commercial billing intact; surface direct **Technical Service Report PDF** download links (`/exports/records/task/:id/pdf` & `/amc/visits/:id/service-report/pdf`) directly inside Visit Monitor, Complaints Detail, and Elevator Dossier views. |

---

## 2. Employee Mobile App Screen Workflows (`apps/employee-mobile`)

Preserve the 5-tab architecture (`index`, `tasks`, `attendance`, `alerts`, `profile`), reuse Bearer auth + refresh mutex (`api-client.ts`), SecureStore (`secure-storage.ts`), `location-helper.ts`, `uploadPrivateMedia()` (`ess.service.ts`), `createAttendancePunchRetryGuard()` (`ess-controllers.ts`), `AppCard`, `StatusBadge`, `ErrorState`, and foreground-only GPS policy.

### 2.1 Navigation & Auth Guard Additions
- **5 Bottom Tabs ([_layout.tsx](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/app/(tabs)/_layout.tsx)):** Preserve all 5 tabs; upgrade [tasks.tsx](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/app/(tabs)/tasks.tsx) from placeholder into the unified **Work Hub** (`My Tasks` | `AMC Visits` | `Breakdowns` | `Team/Review` tabs filtered by caller's `hasPermission` flags).
- **New Stack Routes (in Root `_layout.tsx` & `navigation-guard.ts` `isProtectedRouteSegment`):**
  - `tasks/[taskId].tsx` — Full Task & Field Visit Workspace (Overview, Assignment Respond, Schedule/Check-In/Out, Technical Inspection, Checklists, Materials, Photos & Customer Sign-Off, Comments, Audit/History).
  - `tasks/create.tsx` *(for `tasks.create` supervisors/coordinators only)* — Quick assign/create task.
  - `amc/visits/[visitId].tsx` — AMC Preventive Visit Detail + Linked Task launch + Service Report PDF share (`expo-sharing`).
  - `complaints/index.tsx` & `complaints/[complaintId].tsx` *(for `complaints.read`/`create` coordinators/techs)* — Breakdown triage queue & escalation/status detail.
  - `settings/notifications.tsx` — Mobile Push opt-in (`expo-notifications`), Quiet Hours, DND toggles (`GET/PUT /notifications/preferences`).

### 2.2 Step-by-Step Mobile Technician & Supervisor Flows

1. **Technician Assignment Acceptance Flow (`/(tabs)/tasks` -> `/tasks/[taskId]`):**
   - Pull-to-refresh `GET /tasks/my?updatedAfter=...` (plus Home dashboard `tasksSummary` / `amcSummary` tap deep-links).
   - Pending assignments show clear **Accept**, **Request Clarification**, or **Request Reassignment / Reject** actions (`POST /tasks/:id/respond`) requiring remarks for non-acceptance.
2. **Foreground Site Check-In & Start Work (`/tasks/[taskId]`):**
   - Protected by `useAttendancePunchRetryGuard` (`Idempotency-Key` retained across `network_error`/`timeout`) + `expectedUpdatedAt`.
   - Captures foreground GPS via generalized `captureForegroundFieldLocation()`, displays geofence status banner (`Within Geofence` / `Outside Geofence` / `GPS Denied Fallback`), and optionally captures check-in photo.
   - Calls `POST /tasks/:id/site-check-in`, then enables **Start Work** (`POST /tasks/:id/start-work`) capturing initial elevator condition & safety confirmation.
3. **Checklist, Camera Photos (< 500 KB) & Progress Updates:**
   - Interactive checklist rows calling `PATCH /tasks/checklist-items/:itemId` (`completed | not_applicable | failed`) with required notes and optional **Camera / Gallery capture**.
   - **Mobile Media Upgrade (`file-helper.ts`):** Add `captureCameraPhotoFile()` + `expo-image-manipulator` resizing/compression so device camera photos (commonly 3–8 MB) automatically compress below `500 KB` prior to `uploadPrivateMedia()`.
   - Log progress (`POST /tasks/:id/progress`) or **Pause (`on_hold` / `pending_material` / `pending_customer`) / Resume (`in_progress`)** cleanly.
4. **Spare Parts / Material Request & Consumption:**
   - Request parts (`POST /tasks/:id/materials/request` using `inventory/items` + `inventory/warehouses` lookups) or inspect issued items, and submit actual `consumedQty`, `returnedQty`, `damagedQty`, and `billingDisposition` (`POST /tasks/materials/:reqId/consume-return` with idempotency guard).
5. **Work Completion, Customer Confirmation Signature & Site Check-Out:**
   - Validate all required checklists, log `workPerformed`, `testingResults`, `elevatorFinalCondition`, and completion photos via `POST /tasks/:id/complete-work` (`expectedUpdatedAt` + `Idempotency-Key`).
   - Open lightweight in-app **Signature Pad** component (`react-native-svg` touch path exported/captured to `< 500 KB` PNG -> Cloudinary `customer_signature`) + star rating (1–5) + feedback or unavailable/refusal reason -> `POST /tasks/:id/customer-confirmation`.
   - Complete **Site Check-Out** (`POST /tasks/:id/site-check-out` + foreground GPS) and offer **Share Service Report PDF** (`expo-file-system` + `expo-sharing`).
6. **Supervisor Mobile Workflow (`tasks.approve` / `tasks.assign`):**
   - Access **Pending Review** segment on `/(tabs)/tasks` (`scope=approvals`), inspect checklists/photos/materials/GPS duration, and execute **Approve**, **Verify**, or **Reopen** with remarks (`POST /tasks/:id/review` or `/status`), plus assign team tasks (`POST /tasks/:id/assign`) or escalate breakdowns (`POST /tasks/:id/escalate`).
7. **Push Notification Registration & Deep Linking (`/(tabs)/alerts` + `_layout.tsx`):**
   - Register Expo push token (`POST /notifications/devices`) on login/enable and revoke on logout (`DELETE /notifications/devices/:id`).
   - Route notification taps via `actionPath` / `relatedEntityType` + `relatedEntityId` (`task` -> `/tasks/[id]`, `amc_visit` -> `/amc/visits/[id]`, `complaint` -> `/complaints/[id]`).
   - Strictly show non-blocking loading skeletons, user-friendly network timeout retries (retaining `Idempotency-Key`), and zero offline background sync queue unless separately approved.
