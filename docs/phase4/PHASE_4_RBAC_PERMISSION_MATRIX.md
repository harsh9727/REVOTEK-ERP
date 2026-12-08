# Revotek ERP — Phase 4 RBAC & Security Permission Matrix

**Audit Basis:** [rbac-catalog.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/api/src/db/seed/rbac-catalog.ts), [auth.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/api/src/middleware/auth.ts), [tasks.scope.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/api/src/modules/tasks/tasks.scope.ts), [amc.scope.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/api/src/modules/amc/amc.scope.ts), [customers.scope.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/api/src/modules/customers/customers.scope.ts), and [media.service.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/api/src/modules/media/media.service.ts).

---

## 1. Critical Existing RBAC & Security Findings (To Fix Before/In Phase 4A)

1. **`technician` Self-Approves Material Issues & Self-Verifies Returns (HIGH):**
   - `technician` currently holds `inventory.material.issue` and `inventory.material.return` in `rbac-catalog.ts:620`.
   - `POST /api/v1/inventory/material-issues/:issueId/decision` (`inventory.routes.ts:119`) and `POST /api/v1/inventory/material-returns/:returnId/verify` (`L125`) permit those permissions, allowing technicians to self-approve issues and self-verify stock restocking; `POST /material-returns` (`L124`) also leaves `verifyImmediately: true` ungated.
   - **Remediation:** Restrict issue decisions, return verification, and `verifyImmediately` strictly to `inventory.approve` (`inventory_manager`, `store_manager`, `ceo_super_admin`). Keep `technician` scoped to request + receipt acknowledgement + return submission only.
2. **`tasks.field_execute` Dead Permission + Too-Broad `tasks.update`:**
   - Both `employee` and `technician` hold `tasks.field_execute`, yet `tasks.routes.ts` never enforces it and requires `tasks.update` on field actions (`/respond`, `/site-check-in`, `/start-work`, `/complete-work`, `/site-check-out`).
   - **Remediation:** Enforce `requireAnyPermission(['tasks.field_execute', 'tasks.update'])` on technician field execution/response endpoints, and separate supervisor/office metadata editing (`PATCH /tasks/:id` restricted to `tasks.update` + creator/supervisor/admin, NOT arbitrary assignee mutation of closed tasks).
3. **`canAccessCustomerRecord` Fail-Open Default (`customers.scope.ts:172`):**
   - Roles outside `{fullAdmin, accountant, customerCare, technician, salesExecutive}` (e.g., `employee`, `department_manager`, `inventory_manager`, `purchase_manager`) fall through `canAccessCustomerRecord` returning `true`!
   - **Remediation:** Change fallback in `canAccessCustomerRecord` to **fail-closed (`false`)** unless explicitly scoped or holding `customers.read` org scope, and close missing scope checks on `POST /customers/documents`, `archive`, `restore`, `addresses`.
4. **Missing Media Permission & Asset Ownership Binding:**
   - `media.routes.ts:20` checks `'media.read'`, which does **not** exist in `PERMISSION_CATALOG`.
   - `POST /tasks/:taskId/attachments`, `/progress`, `/complete-work`, `/checklist-items/:itemId`, and `/customer-confirmation` do not verify that supplied `mediaAssetId` belongs to `relatedEntityType === 'task' && relatedEntityId === taskId`.
   - `canAccessMediaEntity` lacks explicit rules for `amc_visit` & `service_complaint`.
   - **Remediation:** Add `media.read` OR remove phantom check (relying on domain read scopes), enforce strict `taskId` ownership on all attached media UUIDs, block `DELETE /media/:id` while referenced by active task/AMC/complaint evidence, and add `amc_visit` + `service_complaint` scope handlers in `media.service.ts`.
5. **Other Scoped Security Gaps Discovered:**
   - `PATCH /tasks/complaints/:complaintId` lacks record-level scope check (`tasks.service.ts:917`).
   - `POST /amc/contracts/:id/amend`, `renew`, `billing/*`, `coverage-check` lack `canAccessAmcContract` record scope.
   - `tasks.materials.approve` erroneously grants global task read visibility in `listTasks` & `dashboard`.
   - `authRepository.getUserRolesAndPermissions` does not evaluate active non-expired `access_request_grants`.

---

## 2. Target Role-by-Operation Matrix (Phase 4 Modules A–D)

**Existing System Role Codes Mapping:**
- **Employee:** `employee`
- **Technician:** `technician`
- **Supervisor / Team Leader:** `service_coordinator` (`level 35`) & `department_manager` (`level 60` + `teamLeaderEmployeeId` / `supervisorEmployeeId` record roles)
- **Manager:** `service_manager` (`level 60`)
- **HR:** `hr_manager` (`level 60`), `hr_executive` (`level 35`)
- **Finance:** `finance_manager` (`level 60`), `accountant` (`level 35`)
- **Customer Care:** `customer_care` (`level 20`, relevant to Module D complaint intake)
- **Admin / CEO:** `system_admin` (`level 90`), `ceo_super_admin` (`level 100`)

### 2.1 Module A (Tasks) & Module B (Field Work & Service Visits)

| Operation & Scope | Employee (`employee`) | Technician (`technician`) | Coordinator / Team Lead (`service_coordinator` / `dept_mgr`) | Service Mgr (`service_manager`) | HR (`hr_manager` / `hr_exec`) | Finance (`finance_mgr` / `accountant`) | Admin / CEO (`system_admin` / `ceo_super_admin`) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **View Own / Assigned** (`/tasks/my`) | **Own / Assigned** | **Assigned** | **Assigned / Team** | **All Dept/Org** | **Own / HR Team** | **Own** | **All** *(CEO)* / Scoped *(sys_admin)* |
| **View Dept / Team** (`scope=team`) | No | No | **Dept / Team (`tasks.read`)** | **All (`tasks.read`)** | **HR Dept** | No | **All** *(CEO)* |
| **Create Task** (`tasks.create`) | Own/Office *(needs opt-in)* | Optional / No *(coord/mgr)* | **Yes** (`tasks.create`) | **Yes** | **Yes** *(HR tasks)* | Accountant: Self | **Yes** *(CEO)* |
| **Update Metadata** (`tasks.update`) | Assigned non-terminal | Field execution remarks | **Yes (Dept/Team)** | **Yes (All)** | Yes (HR) | Accountant: Own | **Yes** *(CEO)* |
| **Assign / Dispatch** (`tasks.assign`, `tasks.dispatch`) | No | No | **Yes (`service_coordinator`: assign/dispatch; `dept_mgr`: assign)** | **Yes** | `assign` only | No | **Yes** *(CEO)* |
| **Accept / Reject / Field Execute & Site Check-In/Out** (`tasks.field_execute`) | Own office tasks | **Assigned visits/tasks only** | Assigned / Supervisor override | **Yes** | Own | Own *(accountant)* | **Yes** *(CEO)* |
| **Checklist Update & Photo/Signature Upload** (`media.upload`) | Own/assigned | **Assigned task only** *(verified entity match)* | **Dept/Team** | **Yes** | Own | Own | **Yes** *(CEO)* |
| **Material Request / Consume** (`tasks.materials.request`) | No | **Assigned task only** *(cannot self-approve)* | **Yes (`dept_mgr` / `coord`)** | **Yes** | No | No | **Yes** *(CEO)* |
| **Approve / Reject / Complete / Close / Reopen** (`tasks.approve`) | No | **Complete only** *(cannot Approve/Verify/Close/Reopen)* | **Review/Team Approve** (`dept_mgr` yes; `coord` needs owner decision) | **Approve / Verify / Reopen / Close** | Yes (HR tasks) | No | **Yes** *(CEO)* |
| **Export Task Reports** (`tasks.export`) | No | No | **Yes** (`service_coordinator` / `dept_mgr`) | **Yes** | Yes | No | **Yes** *(CEO)* |

### 2.2 Module C (AMC Preventive Maintenance) & Module D (Complaints & Breakdowns)

| Operation & Scope | Employee | Technician | Service Coordinator | Service Manager | HR | Finance (`finance_mgr` / `accountant`) | Customer Care (`customer_care`) | Admin / CEO |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **AMC Contracts: View** (`amc.read`) | No | **Assigned contracts/visits only** | **All/Scoped** | **All** | No | **View + Billing** | **View (`amc.read`)** | CEO: **All** |
| **AMC Contracts: Create / Update / Amend** (`amc.create`, `amc.update`) | No | **No** | Update only (Coordinator) | **Yes** | No | Billing milestones only | No | CEO: **Yes** |
| **AMC Contracts: Approve / Terminate** (`amc.approve`) | No | No | No | **Yes** | No | No | No | CEO: **Yes** |
| **AMC Visits: Assign & Schedule** (`amc.visits.assign`) | No | No | **Yes** | **Yes** | No | No | No | CEO: **Yes** |
| **AMC Visits: Execute Checklist & Remarks** (`tasks.field_execute` / `amc.visits.execute`*) | No | **Assigned visits only** *(via linked Task or proposed `amc.visits.execute`)* | **Yes (`amc.update`)** | **Yes** | No | No | No | CEO: **Yes** |
| **AMC Visits: Verify / Close / Export** (`amc.approve`, `amc.export`) | No | No | No | **Verify & Export** | No | Billing export | No | CEO: **Yes** |
| **Complaints: View** (`complaints.read`) | No | **Assigned/linked only** *(scope fix needed)* | **All (`complaints.read`)** | **All** | No | No | **All (`complaints.read`)** | CEO: **All** |
| **Complaints: Register (`POST`)** (`complaints.create`) | No *(or self-report?)* | **Proposed review** *(currently No)* | **Yes** | **Yes** | No | No | **Yes** | CEO: **Yes** |
| **Complaints: Assign / Escalate / Reopen / Close** (`complaints.update`, `complaints.approve`*, `complaints.escalate`*) | No | Own action remarks via Task | **Assign / Escalate** | **All + Verify/Close/Reopen** | No | No | **Register / Follow-up** | CEO: **Yes** |
| **Complaints: Export Reports** (`complaints.export`*) | No | No | **Proposed (`complaints.export`)** | **Yes** | No | No | Report read | CEO: **Yes** |

---

## 3. Role-Mapping & New Permission Proposals Requiring Separate Owner Approval

> **Governance Rule:** Zero RBAC grants were changed in this audit. Any change below requires explicit owner authorization prior to Phase 4A migration/seed.

| Proposal ID | Proposed Change | Security Justification |
| --- | --- | --- |
| **RBAC-P4-01** | Remove `inventory.material.issue` & `inventory.material.return` from `technician` *(or split approval into `inventory.approve` only on backend routes)* | Closes self-approval of material issues & self-verification of restocked returns by field technicians. |
| **RBAC-P4-02** | Add **`amc.visits.execute`** *(or allow `tasks.field_execute` on self-assigned AMC visits)* and assign to `technician` | Lets technicians complete/update their own assigned AMC visit fields safely without granting full contract edit (`amc.update`). |
| **RBAC-P4-03** | Scope `technician` `complaints.read` strictly to assigned/site-linked complaints *(remove unrestricted `elevators.create` or audit whether site technicians should register new elevators)* | Enforces least privilege on Customer 360°/complaint registers. |
| **RBAC-P4-04** | Add granular complaint permissions: **`complaints.assign`**, **`complaints.close`**, **`complaints.reopen`**, **`complaints.escalate`**, **`complaints.export`** (granting `assign`/`escalate` to `service_coordinator`, all to `service_manager`) | Separates intake (`customer_care`: `complaints.create`/`read`) from dispatch and final SLA closure (`service_manager`). |
| **RBAC-P4-05** | Clean up **`media.read`** (add to catalog or standardize domain-scoped reads) & grant **`system_admin`** operational read/manage only if owner intends IT admin visibility into Tasks/AMC/Complaints (currently `system_admin` has 0 task/amc/complaint perms). | Eliminates dead permission references in `media.routes.ts:20`. |
