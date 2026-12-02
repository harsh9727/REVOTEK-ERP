# Revotek Elevators ERP — Task & Field Service Security Controls

**Last Updated:** 2026-12-02

---

## 1. Threat Model & Mitigations

1. **Broken Object Level Authorization (IDOR) Prevention:**
   - Every task endpoint resolves caller scope via `resolveTaskAccessScope(auth)` (`apps/api/src/modules/tasks/tasks.scope.ts`).
   - Company-wide visibility is granted only to `ceo_super_admin`, `system_admin`, `service_manager`, `service_coordinator`, or callers holding broad management permissions (`tasks.assign` / `tasks.dispatch` / `tasks.approve`).
   - Department managers see tasks in their managed department(s), team, or created by them.
   - Technicians and general employees only see tasks where they are assigned (`task_assignments`), `team_leader_employee_id`, `supervisor_employee_id`, or `created_by`.
   - Same scoping is enforced on task detail, comments, attachments, site visits, material requests, audit logs, and individual PDF/Excel exports (`record-export.service.ts`).

2. **Privilege Escalation & Workflow Integrity:**
   - Technicians (`tasks.update` / `tasks.field_execute`) cannot transition a task to `approved` or `verified`, cannot reopen closed tasks, and cannot reassign tasks without `tasks.assign`.
   - Status transitions use strict backend validation (`ALLOWED_TASK_TRANSITIONS`), atomic optimistic checks (`WHERE status = fromStatus`), and mandatory non-empty `remarks` for `on_hold`, `cancelled`, `reopened`, `rejected`, and overrides.
   - Parent tasks cannot be completed before incomplete subtasks; blocked tasks cannot start/complete while prerequisite dependencies remain open; circular dependencies are rejected via graph cycle detection.

3. **Inventory & Financial Integrity:**
   - Material requests never deduct inventory at request time.
   - Stock deduction happens only on explicit approved `issue` via `inventoryRepository.applyStockMovementInTx` with negative-stock guard, transactional locking, and `stock_movements.task_id` linkage. Unused returns invoke controlled `stock_in` ledger entries referencing `reversal_of_movement_id`.

4. **Media & Privacy Controls:**
   - Photos adhere to `< 500 KB` JPEG/PNG/WebP validation (`MAX_IMAGE_UPLOAD_BYTES = 512000`); inspection/technical reports and customer confirmation signatures support confidential `'authenticated'` Cloudinary storage with short-lived signed download URLs (`GET /api/v1/media/:mediaId/signed-url`).
   - Attachment association validates `mediaAssetId` existence and access before linking to a task.
   - GPS coordinates are recorded strictly during explicit Site Check-In / Check-Out actions — no continuous background tracking.

5. **Immutable Audit History:**
   - Every critical event writes both to `task_audit_logs` (module timeline) and `audit_logs` (`recordAuditEvent`) with `actorUserId`, `action`, `previousValue`, `newValue`, `reason`, `requestId`, and `createdAt`. No delete/edit endpoints exist for audit logs.
