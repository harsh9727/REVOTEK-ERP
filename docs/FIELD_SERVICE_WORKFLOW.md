# Revotek Elevators ERP — Field Service Execution Workflow

**Last Updated:** 2026-12-02

---

## 1. End-to-End Field Operations Flow

Every Field Service task links directly to **Customer → Site → Elevator** (plus optional **AMC Contract / Visit** or **Service Complaint**), **Assigned Technician / Team Leader**, and **Scheduled Visit Date / Arrival Window**.

### Step 1 — Intake & Triage
- Created manually, escalated from a `service_complaints` record (`Emergency` / `Breakdown`), or auto-generated from `amc_contracts` / `task_recurring_rules`.
- Captures SLA response & resolution targets for emergency/breakdown tracking.

### Step 2 — Scheduling & Dispatch
- Coordinator/Manager checks technician shift availability, workload, and overlapping field slots before assigning/scheduling.
- Technician responds with **Accept**, **Reject** (reason required), **Request Clarification**, or **Request Reassignment** (reason required).
- Coordinator dispatches task (`dispatchedAt` recorded, notification sent to technician).

### Step 3 — Site Check-In (`POST /api/v1/tasks/:taskId/site-check-in`)
- Technician confirms arrival on site with optional permission-based GPS coordinates, arrival photo, and remarks.
- Backend validates assignment/team membership and prevents duplicate active check-ins without check-out.

### Step 4 — Work Start (`POST /api/v1/tasks/:taskId/start-work`)
- Blocked until an active `task_site_visits` check-in exists (unless supervisor overrides with documented `exceptionOverrideReason`).
- Captures initial elevator condition, initial inspection notes, problem observed, and safety check confirmation.

### Step 5 — Progress Updates, Checklists & Spare Parts
- **Work Progress (`POST /:taskId/progress`):** Unlimited timestamped progress logs with `progressPercent`, completed/pending steps, problems found, and progress photos (`task_photo` / `service_photo`).
- **Configurable Checklists:** Automatically instantiated from `task_checklist_templates` (e.g., *Elevator Preventive Maintenance* 19-point list or *Breakdown Service* 11-point list). Items support `pending`, `completed`, `not_applicable`, `failed`, remarks, and photo proof.
- **Material / Spare Parts (`task_material_requests`):**
  1. Technician requests part (`itemId`, `warehouseId`, `requestedQty`) → stock is **not** deducted yet.
  2. Store/Service Manager approves (`approved`).
  3. Warehouse issues stock (`issued`) → invokes `inventoryRepository.applyStockMovementInTx(..., 'allocation')`, checking non-negative stock and creating an immutable `stock_movements` entry linked to `taskId`.
  4. Technician records `consumedQty`, `returnedQty`, `damagedQty` → unused returned items invoke `applyStockMovementInTx(..., 'stock_in')` with `taskId` & `reversalOfMovementId` back to warehouse stock.

### Step 6 — Work Completion & Customer Confirmation
- Technician records work performed, testing results, final elevator condition, pending issues, and completion photos.
- **Customer Confirmation (`POST /:taskId/customer-confirmation`):** Records customer contact name, feedback, rating, and optional private digital signature (`customer_signature` stored securely via Cloudinary `'authenticated'`). If customer is unavailable or declines signature, technician logs `unavailableOrRefusedReason` and submits for supervisor review.

### Step 7 — Site Check-Out & Supervisor Approval
- Technician performs **Site Check-Out** (`POST /:taskId/site-check-out`) which calculates exact `siteDurationMinutes` from `checkInAt` to `checkOutAt`.
- Technician submits report for review (`submitted_for_review`).
- Supervisor/Service Manager reviews report, checklist, photos, materials, and customer confirmation, then marks **`approved`** (automatically syncing `amc_visits` & `elevator_service_history` where linked) or **`reopened`** with remarks.
