# Revotek ERP — Phase 2A Security Hardening & RBAC Alignment Report

**Date:** 2026-12-08  
**Phase:** Phase 2A (Pre-Mobile Backend Security Hardening & RBAC Fixes)  
**Scope:** Critical, High, Medium, and targeted Low security findings from Phase 1 (`docs/employee-app/MOBILE_SECURITY_AUDIT.md`, `RBAC_MOBILE_PERMISSION_MATRIX.md`, `PHASE_1_FINAL_AUDIT_REPORT.md`)  
**Strict Restrictions Compliance:**
- `apps/employee-mobile` was **NOT** created.
- New mobile-only APIs were **NOT** introduced.
- No new database tables or destructive migrations were performed.
- No unrelated modules were refactored; backward compatibility for existing Admin Web workflows was preserved and regression-tested.

---

## 1. Phase 1 Report High-Severity Count Reconciliation

During Phase 1 documentation review, a phrasing difference appeared between Section 5 and Section 6 of `docs/employee-app/PHASE_1_FINAL_AUDIT_REPORT.md`:

- **Section 5 (`Summary of Security Findings`)** and `MOBILE_SECURITY_AUDIT.md` report **`6` High findings (`HIGH-01`–`HIGH-06`)**:
  1. `HIGH-01`: Exit request deletion IDOR (`DELETE /api/v1/hr/exits/:exitId`)
  2. `HIGH-02`: Task checklist item update IDOR (`PATCH /api/v1/tasks/checklist-items/:itemId`)
  3. `HIGH-03`: Task material consume/return IDOR (`POST /api/v1/tasks/materials/:requestId/consume-return`)
  4. `HIGH-04`: Unscoped company expenses list/submission (`GET /api/v1/finance/expenses`, `GET /api/v1/finance/expenses/paginated`, `PATCH /api/v1/finance/expenses/:id/submit`)
  5. `HIGH-05`: DMS permission/share revocation IDOR (`DELETE /api/v1/dms/permissions/:permId`, `POST /api/v1/dms/shares/:shareId/revoke`)
  6. `HIGH-06`: Missing mobile JSON token delivery on `POST /api/v1/auth/login` (cookie-only session emission)
- **Section 6 (`Consolidated Required Backend & Database Changes`)** states: *"Patch all 2 Critical + 5 High IDORs"*.

**Verified Reconciliation:** Both statements refer to the same underlying findings. **`6` total High-severity findings** exist in Phase 1 (`MOBILE_SECURITY_AUDIT.md`): **`5` are High-severity IDOR/authorization flaws (`HIGH-01`–`HIGH-05`)** fixed immediately in **Phase 2A**, while **`1` (`HIGH-06`)** is the architectural mobile JSON Bearer/refresh token delivery gap intentionally deferred to **Phase 2B** (explicitly excluded from Phase 2A under the "Do not introduce new mobile APIs" rule).

---

## 2. Summary of Security Vulnerabilities & Fixes Implemented

### A. Critical Vulnerabilities

| ID | Finding | Affected Endpoints & Original Files | Root Cause | Fix Implemented |
|---|---|---|---|---|
| **CRITICAL-01** | Unscoped Commercial Documents & PDFs | `GET /api/v1/documents`, `GET /api/v1/documents/:documentId`, `POST /api/v1/documents`, `PATCH /api/v1/documents/:documentId`, `POST /api/v1/documents/:documentId/status`, `GET /api/v1/documents/:documentId/pdf`, `DELETE /api/v1/documents/:documentId`<br>(`documents.controller.ts`, `documents.service.ts`, `documents.repository.ts`, `crud-ops.service.ts`, `rbac-catalog.ts`) | `employee` and `technician` roles held `documents.read`, and `documentsService` (`listDocuments`, `getDocument`, `createDocument`, `updateDraftDocument`, `generatePdf`) + `safeDeleteCommercialDocument` performed zero customer, creator, or assignment scoping. | Removed `documents.read` from generic `employee` role in `rbac-catalog.ts`. Passed `AuthContext` from `documents.controller.ts` to all service methods and added `resolveDocumentListScope` / `assertCanAccessCommercialDocument` (reused by `safeDeleteCommercialDocument`). Admins/sales/service/finance/customer-care managers retain full access; `sales_executive` is scoped to created/assigned/customer-linked documents; `technician` is restricted strictly to `work_order`/`service_report` documents for assigned customer sites (blocking `invoice`/`estimate`/`receipt`/`contract`); general `employee` is denied (`403`). |
| **CRITICAL-02** | Media Authorization, Cross-Module Bypass & Upload Entity-Binding Flaws | `POST /api/v1/media/signature`, `POST /api/v1/media`, `GET /api/v1/media`, `GET /api/v1/media/:mediaId/signed-url`, `DELETE /api/v1/media/:mediaId`<br>(`media.controller.ts`, `media.service.ts`) | `createUploadSignature` and `registerUploadedAsset` ignored caller authorization and accepted arbitrary `publicId` values across entity folders. `getSignedDownloadUrl` granted global cross-module access to any user with `employee_documents.verify`, allowed any `tasks.read` holder to download confidential `task` files, omitted `site`/`elevator` customer scoping, and returned non-confidential `secureUrl` values with zero ownership/module check. `listMediaAssets` had similar non-confidential and `task`/`customer` bypasses. | Added centralized `canAccessMediaEntity(auth, target, mode, ownerUserId)` enforcing HR, Task (`tasks.scope.ts`), Customer/Site/Elevator (`customers.scope.ts`), Finance (`finance.scope.ts` + expense creator/employee check), Recruitment, DMS, AMC, and Purchase ownership/permission rules on **all** endpoints (`createUploadSignature`, `registerUploadedAsset`, `listMediaAssets`, `getSignedDownloadUrl`, and `deleteMediaAsset`) for both confidential and non-confidential assets. Scoped `employee_documents.verify` strictly to employee HR entities. Added `publicId` folder prefix binding (`${rootFolder}/${category}/${sanitizedEntityId}/`) and path-traversal rejection in `registerUploadedAsset`, and forced `secureUrl: null` on confidential DB inserts. |

### B. High-Priority IDOR Fixes

| ID | Finding | Affected Endpoints & Original Files | Root Cause | Fix Implemented |
|---|---|---|---|---|
| **HIGH-01** | HR Exit Deletion IDOR | `DELETE /api/v1/hr/exits/:exitId`<br>(`crud-ops.routes.ts`, `crud-ops.service.ts`) | Route permits `exit.create` (held by `employee` and `technician`), and `safeDeleteEmployeeExit` never verified `existing.employeeId` ownership against `auth`. | Updated `safeDeleteEmployeeExit` to resolve `resolveHrAccessScope(meta.auth)` and call `assertSelfOrHr(scope, existing.employeeId)`. |
| **HIGH-02** | Task Checklist Update IDOR | `PATCH /api/v1/tasks/checklist-items/:itemId`<br>(`tasks.service.ts`, `tasks-field.repository.ts`) | Route checked `tasks.update` without resolving the parent task or verifying assignee/supervisor authorization. | Added `tasksFieldRepository.findChecklistItemTaskContext(itemId)` to resolve parent `taskId` and `taskStatus`; blocked edits on `verified`/`cancelled` tasks (`409`); enforced `getTaskDetail(ctx.taskId, meta.auth)` and `assertAssigneeOrSupervisor`. |
| **HIGH-03** | Task Material Consume/Return IDOR | `POST /api/v1/tasks/materials/:requestId/consume-return`<br>(`tasks.service.ts`, `tasks-field.repository.ts`) | Checked `tasks.update` without task scope checks before invoking warehouse `applyStockMovementInTx`. | Added `tasksFieldRepository.findMaterialRequestTaskContext(requestId)` and enforced `getTaskDetail` + `assertAssigneeOrSupervisor` prior to inventory stock adjustment. |
| **HIGH-04** | Unscoped Company Expenses & Draft Submission IDOR | `GET /api/v1/finance/expenses`, `GET /api/v1/finance/expenses/paginated`, `PATCH /api/v1/finance/expenses/:id/submit`<br>(`finance.scope.ts`, `finance.controller.ts`, `finance.service.ts`, `finance.repository.ts`) | `listExpenses` and `listExpensesPaginated` returned all company expenses for any `expenses.read` caller; `submitExpense` accepted any expense UUID without verifying creator/employee ownership. | Added `hasFullExpenseRead` to `resolveFinanceScope`, passed `AuthContext` from controllers through `financeService` to `financeRepository`, filtered non-full-read callers to `createdBy === userId`, `employeeId === ownEmployeeId`, or `departmentId IN managedDepartmentIds`, and enforced creator/employee ownership in `submitExpense`. |
| **HIGH-05** | DMS Permission & Share Revocation IDOR | `DELETE /api/v1/dms/permissions/:permId`, `POST /api/v1/dms/shares/:shareId/revoke`<br>(`dms.service.ts`, `dms-ops.repository.ts`) | Route checked `dms.share` globally, and `revokePermission` / `revokeShare` mutated grants/shares directly without verifying caller `'share'` rights on the parent DMS document. | Added `findPermissionById` and `findShareById` in `dms-ops.repository.ts` and enforced `await authorizeDoc(existing.documentId, auth, 'share')` before revocation in `dms.service.ts`. |

### C. Task/Service Scope, CRM/Customer CRUD, HR/RBAC Alignment & Additional Checks (Medium & Low)

| ID | Category | Finding & Root Cause | Fix Implemented |
|---|---|---|---|
| **MED-01** | Task & Service Scope | `GET /api/v1/tasks/schedules` and `GET /api/v1/tasks/complaints` returned global records (`tasks.service.ts:349, 727`, `tasks-field.repository.ts`). `tasks-analytics.repository.ts` (`getDashboard`, `generateTaskReport`, `getEmployeePerformanceAnalytics`) skipped scoping when `!ownEmployeeId`, excluded `department_manager` team filters on several queries, and ran unfiltered queries for `material_consumption`, `customer_confirmations`, `technician_visits`, active site visits, and active employees. Field actions (`addProgressUpdate`, `completeWork`, `recordCustomerConfirmation`, `siteCheckOut`, `requestMaterial`) lacked `assertAssigneeOrSupervisor`, silently fell back to `assignees[0]`, and `POST /tasks/:taskId/archive` used `tasks.update` (`tasks.routes.ts:112`). | Scoped `listSchedules` and `listComplaints` via `resolveTaskAccessScope` (preserving `customer_care`, `service_manager`, `service_coordinator`, `sales_manager`, and `readonly_user` visibility while restricting technicians to assigned/created tasks and linked complaints). Added unified `buildTaskScopeSql(scope)` in `tasks-analytics.repository.ts` across dashboard KPIs, employee workload, visits, AMC/complaints counters, performance analytics, and all report types. Added `assertAssigneeOrSupervisor`, closed/verified state guards, and removed non-admin `assignees[0]` impersonation on field execution handlers. Restricted `POST /:taskId/archive` to `requireAnyPermission(['tasks.delete', 'tasks.approve', 'tasks.dispatch'])`. |
| **MED-02** | Attendance & Leave Team Boundaries | `attendance.service.ts` (`reviewShiftChangeRequest`, `correctAttendance`, `reviewCorrectionRequest`, `reviewLeaveRequest`) checked `assertNotSelfApproval` but omitted `assertReadableEmployee(scope, existing.employeeId)`. Furthermore, a `department_manager` calling `reviewLeaveRequest` on an already `manager_approved` leave caused `managerOnlyStage = false`, bypassing HR final approval (`L463-466`). | Added `assertReadableEmployee(scope, existing.employeeId)` to all four review/correction handlers. In `reviewLeaveRequest`, explicitly blocked non-HR managers when `approvalStage !== 'submitted'` and rejected callers who are neither HR admins nor managers (`403`). |
| **MED-03** | Unscoped Customer & CRM Sub-Resources | `crud-ops.service.ts` omitted `resolveCrmAccessScope` / `resolveCustomerAccessScope` on `updateFollowUp`, `safeDeleteFollowUp`, `safeDeleteCustomer`, `updateContact`, `deleteContact`, `updateSite`, `safeDeleteSite`, `updateElevator`, `safeDeleteElevator`, and `updateServiceHistory`. | Enforced `resolveCrmAccessScope` / `assertCanAccessCrmRecord` on follow-ups (resolving parent lead creator/assignee) and `resolveCustomerAccessScope` / `assertCanAccessCustomerId` across customer delete, contacts, sites, elevators (via `sites.customerId`), and elevator service history. |
| **MED-04** | HR & Payroll Role-Code Drift | `hr.scope.ts` (`FULL_HR_ROLES`, `PAYROLL_ADMIN_ROLES`, `canViewSensitiveIdentity`) referenced `super_admin`/`admin`/`accounts_manager` while omitting canonical seeded codes (`ceo_super_admin`, `system_admin`, `finance_manager`, `accountant`), and `findUserEmployeeScope` lacked `isNull(employees.deletedAt)`. `payroll.service.ts` `canReadAllPayslips` also omitted `ceo_super_admin`, `system_admin`, `finance_manager`, and `*`. | Aligned all 19 canonical role codes across `hr.scope.ts` and `payroll.service.ts` while retaining legacy aliases for backward test compatibility, and added `isNull(employees.deletedAt)` to `hrScopeRepository.findUserEmployeeScope`. Verified all 19 roles in `rbac-catalog.ts`. |
| **MED-05** | Password Reset Policy Enforcement | `auth.service.ts` `resetPassword` verified only Zod static rules and bypassed `adminSecurityService.assertPasswordMeetsPolicy`. *(Note: SMTP `503` failure cleanup on `forgot-password` was preserved as-is because `auth-rbac.test.ts:312` explicitly asserts `503`.)* | Added `await adminSecurityService.assertPasswordMeetsPolicy(input.newPassword)` inside `authService.resetPassword`. |
| **MED-06** | CGNAT-Safe Rate Limiting | `rate-limit.ts` applied a flat per-IP limit across all authenticated traffic (`auth.routes.ts` `loginLimiter` also keyed solely by IP), risking false lockouts across employees sharing mobile carrier CGNAT / corporate NAT IPs. | Updated `createApiRateLimiter()` in `rate-limit.ts` to key authenticated traffic by SHA-256 prefix of Bearer/session cookie (`sess:<digest>`) with IP fallback for unauthenticated requests (`ENABLE_RATE_LIMIT_IN_TEST` supported). Updated `loginLimiter` in `auth.routes.ts` to key by `login:<email>:<ip>` when email is provided. |
| **LOW-01** | Audit Payload Sanitization | `audit.service.ts` `SENSITIVE_KEYS` omitted statutory/tax/token identifiers (`uanNumber`, `esicNumber`, `gstin`, `pan`, `aadhaarNumber`, `ifscCode`, `accessToken`, `refreshToken`, etc.). | Expanded `SENSITIVE_KEYS` in `audit.service.ts` while intentionally preserving commercial `documentNumber` visibility in audit logs. |
| **LOW-02** | `passwordChangedAt` & Active Role Hygiene | `auth.repository.ts` `updateUserPassword` and `completePasswordReset` did not stamp `users.passwordChangedAt`, and `getUserRolesAndPermissions` lacked `isNull(roles.deletedAt)`. | Stamped `passwordChangedAt = now` on password change and reset; added defense-in-depth `sessionCreatedAt < passwordChangedAt` check in `findActiveSessionContext`; added `isNull(roles.deletedAt)` to `getUserRolesAndPermissions`. |

---

## 3. Verification & Test Execution Results

All checks below were executed **after the final code edit**:

1. **Workspace Typecheck (`pnpm.cmd typecheck`):**
   - **Command:** `pnpm.cmd typecheck` (`packages/shared`, `apps/api`, `apps/admin`)
   - **Result:** **Passed** (`exit code 0`, 0 errors).

2. **Workspace Lint (`pnpm.cmd lint`):**
   - **Command:** `pnpm.cmd lint` (`eslint .`)
   - **Result:** **Passed** (`exit code 0`, 0 errors, 0 warnings).

3. **Workspace Build (`pnpm.cmd build`):**
   - **Command:** `pnpm.cmd build` (`@revotek/shared`, `@revotek/api`, `@revotek/admin`)
   - **Result:** **Passed** (`exit code 0`, Vite & TypeScript production bundles built cleanly in `43.22s`).

4. **Shared Package Tests (`pnpm.cmd --filter @revotek/shared test`):**
   - **Result:** **Passed** (`1/1` file, `5/5` tests passed).

5. **Phase 2A Security & RBAC Regression Suite (`apps/api/src/__tests__/phase2a-security.test.ts`):**
   - **Command:** `pnpm.cmd --filter @revotek/api exec vitest run src/__tests__/phase2a-security.test.ts`
   - **Result:** **Passed** (`1/1` file, **`16/16` tests passed**), explicitly verifying authorized, unauthorized (`403`), cross-employee, cross-team, manager/admin, password policy, audit redaction, and CGNAT session-keyed rate limiting scenarios.

6. **Full API Test Suite (`pnpm.cmd --filter @revotek/api test`):**
   - **Result:** **`48/50` files passed, `197/199` tests passed**.
   - **All security, Admin, documents, media, DMS, finance, tasks, attendance, payroll, and auth regression files passed**, including: `phase2a-security.test.ts` (`16/16`), `documents.test.ts` (`3/3`), `hr-media.test.ts` (`3/3`), `finance.test.ts` (`2/2`), `finance-phase1.test.ts` (`6/6`), `finance-enterprise.test.ts` (`6/6`), `tasks.test.ts` (`2/2`), `tasks-field-service.test.ts` (`7/7`), `attendance-leave.test.ts` (`3/3`), `auth-rbac.test.ts` (`7/7`), `security-readiness.test.ts`, `security-cleanup.test.ts` (`4/4`), `dms-enterprise.test.ts` (`4/4`), `customers.test.ts` (`2/2`), `customers-360.test.ts` (`6/6`), `crm.test.ts` (`2/2`), `crm-lifecycle.test.ts` (`4/4`), `admin.test.ts` (`1/1`), `admin-phase1`–`admin-phase8`, `reports-phase1`–`reports-phase8`.
   - **Pre-existing Unrelated Failures Disclosed (`2`):**
     - `src/__tests__/hr-phase16.test.ts:413` (`passedCategories?.has('task')` returned `undefined` in Notification mock).
     - `src/__tests__/amc.test.ts:77` (`expected 422 to be 400` in AMC contract date schema validation test).
     *(Neither file is part of Phase 2A scope and both failed identically prior to Phase 2A edits.)*

7. **Admin Web Regression Suite (`pnpm.cmd --filter @revotek/admin test`):**
   - **Result:** **Passed** when run cleanly standalone (`1/1` file `App.test.tsx`, **`58/58` tests passed** in `78.65s`). *(An earlier concurrent run hit 1 `waitFor` timeout under parallel build+API test CPU contention; the standalone re-run confirmed 58/58 pass.)*

---

## 4. Files Changed (`29` Files)

### Modified Backend & Test Files (`27`)
1. `apps/api/src/db/seed/rbac-catalog.ts`
2. `apps/api/src/middleware/rate-limit.ts`
3. `apps/api/src/modules/attendance/attendance.service.ts`
4. `apps/api/src/modules/audit/audit.service.ts`
5. `apps/api/src/modules/auth/auth.repository.ts`
6. `apps/api/src/modules/auth/auth.routes.ts`
7. `apps/api/src/modules/auth/auth.service.ts`
8. `apps/api/src/modules/crud-ops/crud-ops.service.ts`
9. `apps/api/src/modules/dms/dms-ops.repository.ts`
10. `apps/api/src/modules/dms/dms.service.ts`
11. `apps/api/src/modules/documents/documents.controller.ts`
12. `apps/api/src/modules/documents/documents.repository.ts`
13. `apps/api/src/modules/documents/documents.service.ts`
14. `apps/api/src/modules/finance/finance.controller.ts`
15. `apps/api/src/modules/finance/finance.repository.ts`
16. `apps/api/src/modules/finance/finance.scope.ts`
17. `apps/api/src/modules/finance/finance.service.ts`
18. `apps/api/src/modules/hr/hr.scope.ts`
19. `apps/api/src/modules/media/media.controller.ts`
20. `apps/api/src/modules/media/media.service.ts`
21. `apps/api/src/modules/payroll/payroll.service.ts`
22. `apps/api/src/modules/tasks/tasks-analytics.repository.ts`
23. `apps/api/src/modules/tasks/tasks-field.repository.ts`
24. `apps/api/src/modules/tasks/tasks.controller.ts`
25. `apps/api/src/modules/tasks/tasks.routes.ts`
26. `apps/api/src/modules/tasks/tasks.service.ts`
27. `apps/api/src/__tests__/documents.test.ts` *(added `createdBy` creator metadata to fixture documents so ownership checks are exercised without weakening existing assertions)*

### New Files (`2`)
- `apps/api/src/__tests__/phase2a-security.test.ts` *(16 Phase 2A regression tests)*
- `docs/employee-app/PHASE_2A_SECURITY_HARDENING_REPORT.md` *(this report)*

---

## 5. Database Changes

- **Schema / Table / Migration Changes:** **None.** Zero tables, columns, or Drizzle migrations were added or modified in Phase 2A.
- **Seed Synchronization Note:** `apps/api/src/db/seed/rbac-catalog.ts` removed `documents.read` from the `employee` role. Running the RBAC seed (or deleting `documents.read` from `role_permissions` for `employee`) updates existing database rows, while server-side enforcement in `documents.service.ts` already blocks unauthorized `employee` requests (`403`) independently of seed state.

---

## 6. Remaining Risks & Items Deferred to Phase 2B

1. **Mobile JSON Token Delivery & Refresh Rotation (`HIGH-06`):** `POST /api/v1/auth/login` still sets cookie-only sessions; JSON `accessToken` + rotating `refreshToken` for mobile clients will be implemented in Phase 2B.
2. **Mobile Push Transport (`MEDIUM-07`):** `notification-dispatcher.service.ts:330` `platform = 'android'` filter and Expo/FCM/APNs delivery remain scheduled for Phase 2B.
3. **Audit Context Columns (`LOW-03`):** `audit_logs.user_agent` and `audit_logs.module` population remain optional telemetry improvements for Phase 2B.
4. **Password Reset SMTP `503` Response:** Returning `503` when SMTP delivery fails for an active account remains intact to preserve existing `auth-rbac.test.ts:312` contract; mitigated by `5/15m` per-email OTP rate limits.
5. **Distributed Rate-Limit Store:** `express-rate-limit` still uses an in-memory store (sufficient for single-node deployments; move to Redis store before multi-replica horizontal scaling).
6. **Pre-existing Test Failures:** `hr-phase16.test.ts:413` and `amc.test.ts:77` pre-existed outside Phase 2A scope and should be cleaned up in a targeted fix if desired.

---

**Phase 2A Status:** Complete and verified. Ready for user review before beginning **Phase 2B (Database & Core Mobile API Foundations)**.
