# Revotek Elevators ERP — Task & Field Service Permission Matrix

**Last Updated:** 2026-12-02

---

## 1. Permission Keys

| Code | Purpose |
|---|---|
| `tasks.read` | View tasks (scoped by role/team/department rules) |
| `tasks.create` | Create office, field, project, and emergency tasks |
| `tasks.update` | Edit task details, comments, attachments, and execution progress |
| `tasks.assign` | Assign, reassign, and manage teams/overrides |
| `tasks.dispatch` | Schedule visits, dispatch technicians, handle escalations |
| `tasks.field_execute` | Accept/reject assignments, site check-in/out, start/complete work, checklist, customer confirmation |
| `tasks.approve` | Approve, verify, or reopen completed/submitted tasks |
| `tasks.delete` | Archive or cancel tasks with confirmation & reason |
| `tasks.export` | Download task PDF/Excel individual and analytical reports |
| `tasks.materials.request` | Request spare parts/material for assigned tasks |
| `tasks.materials.approve` | Approve material requests and issue/return warehouse stock |
| `tasks.checklists.manage` | Configure task checklist templates and custom task types |
| `tasks.recurring.manage` | Manage recurring office and AMC maintenance schedules |
| `complaints.read` / `complaints.create` / `complaints.update` | Intake customer service complaints and escalate to field tasks |

---

## 2. Role Access Matrix

| Capability | CEO / Super Admin | Service Manager | Service Coordinator | Dept Manager | Technician | Employee | Inventory Manager | Read-Only |
|---|---|---|---|---|---|---|---|---|
| Scope Visibility | Company-wide | Company-wide | Company-wide | Own + Dept/Team | Assigned + Team | Assigned + Created | Materials / Linked Tasks | Allowed Reads |
| Create / Edit Tasks | Yes | Yes | Yes | Yes (Dept/Team) | No (Update execution only) | Create/Edit Own Office | No | No |
| Assign / Reassign / Override | Yes | Yes | Yes | Dept/Team | Request Reassign only | No | No | No |
| Schedule / Dispatch | Yes | Yes | Yes | Dept/Team | No | No | No | No |
| Accept / Reject Assignment | Yes | Yes | Yes | Yes | Yes (Assigned) | Yes (Assigned) | No | No |
| Site Check-In / Work / Check-Out | Yes | Yes | View | Dept/Team | Yes (Assigned) | Office Tasks Only | No | No |
| Request Material | Yes | Yes | Yes | Yes | Yes (Assigned) | No | View | No |
| Approve & Issue Material Stock | Yes | View/Request | View | View | No | No | Yes | No |
| Approve / Reopen Completed Task | Yes | Yes | No | Dept/Team | **No** | **No** | No | No |
| Checklist Templates / Custom Types | Yes | Yes | View | View | View | View | View | View |
| Archive / Cancel Task | Yes | Yes | Cancel w/ reason | Dept/Team | **No** | **No** | No | No |
