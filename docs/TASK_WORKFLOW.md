# Revotek Elevators ERP — Task Lifecycle & Status Workflow

**Last Updated:** 2026-12-02

---

## 1. Unified Task Lifecycle Statuses

The backend enforces strict state-machine transitions (`ALLOWED_TASK_TRANSITIONS` in `packages/shared/src/tasks/tasks.schema.ts`):

| Status | Meaning | Notes |
|---|---|---|
| `draft` | Saved before official release | Editable; not yet queued for execution |
| `new` | Newly logged task awaiting triage/assignment | Equivalent to legacy `pending` for newly created un-assigned tasks |
| `pending` | Legacy / unassigned backlog | Preserved for backward compatibility |
| `assigned` | Assigned to employee(s) or team | Waiting for technician acceptance or schedule |
| `accepted` | Assigned technician accepted responsibility | Can proceed to schedule, dispatch, or start |
| `scheduled` | Visit date/time slot scheduled | Calendar & Field Dispatch queue |
| `dispatched` | Technician dispatched toward customer site | Captures `dispatchedAt` timestamp for SLA |
| `in_progress` | Active execution underway | Captures `workStartedAt` timestamp |
| `on_hold` | Temporarily paused (remarks required) | Preserves hold reason in status history |
| `pending_material` | Waiting for spare parts/material approval or issue | Integrated with `task_material_requests` |
| `pending_customer` | Waiting for customer access or sign-off | Prevents unfair employee SLA penalty |
| `completed` | Execution work finished by assignee | Sets `completedAt`; does **not** auto-approve |
| `submitted_for_review` | Work report & checklist submitted to supervisor | Queued in Task Approvals |
| `approved` | Supervisor/manager approved closure | Authorized roles (`tasks.approve`) only |
| `verified` | Legacy final verified status | Preserved for existing records; terminal unless authorized reopen |
| `reopened` | Returned for rework after review (remarks required) | Clears `completedAt` and logs reason |
| `cancelled` | Cancelled operational task (remarks required) | Preserves audit history; never silently deleted |

---

## 2. Standard End-to-End Flow

`draft / new` → `assigned` → `accepted` → `scheduled` → `dispatched` → (Site Check-In & Work Start) → `in_progress` → (`on_hold` / `pending_material` / `pending_customer` as needed) → `completed` → `submitted_for_review` → `approved` (Closed)

- **Mandatory Remarks:** `on_hold`, `cancelled`, `reopened`, `rejected` assignment responses, and reassignment actions **require** non-empty remarks on the backend.
- **Subtask Completion Guard:** A parent task cannot transition to `completed` or `submitted_for_review` while any non-cancelled child subtask remains incomplete.
- **Dependency Guard:** A task cannot start (`in_progress`) or complete (`completed`) while a `blocks` predecessor task is incomplete.
- **Authorized Review Separation:** Technicians cannot approve/verify their own work; approval/verification/reopen requires `tasks.approve` (or authorized manager role).
