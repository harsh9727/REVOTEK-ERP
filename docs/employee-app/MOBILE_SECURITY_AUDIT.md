# Mobile Security Audit — Revotek Employee App Phase 1

**Audit Scope:** Backend authentication, authorization/IDOR controls, sensitive data exposure, file uploads, token/session security, rate limits, validation, and audit logging across `apps/api`.  
**Methodology:** Direct source-code verification of routes, middleware, services, repositories, and shared schemas. Every finding below cites verified code paths and exact behavior.

---

## Summary of Findings by Severity

| Severity | Count | Key Themes |
|---|---|---|
| **Critical** | `2` | Unscoped commercial document PDF/list exposure (`documents.read`); unauthenticated/unverified media download & entity-binding bypasses (`media.service.ts`) |
| **High** | `6` | IDOR on exit deletion (`crud-ops`), IDOR on task checklist updates, IDOR on task material consume-return, unscoped company expenses (`finance/expenses`), IDOR on DMS permission/share revocation, missing Bearer JSON token on login |
| **Medium** | `7` | Unscoped complaints & task schedules/reports, unscoped `crud-ops` customer/CRM mutations, missing team check on manager attendance/leave approvals, legacy role-code drift (`hr.scope.ts`/`payroll.service.ts`), password reset policy bypass + 503 email oracle, tight CGNAT rate limits, iOS push silently dropped |
| **Low** | `3` | Incomplete audit log sanitization keys (`uanNumber`/`gstin`), `passwordChangedAt` not updated, unpopulated `user_agent`/`module` in `audit_logs` |

---

## Detailed Security Findings

### CRITICAL-01: Unscoped Access to All Commercial Documents & PDFs
- **Source Files:** `apps/api/src/modules/documents/documents.routes.ts` (L16–L29), `documents.service.ts` (L24–L43, L149–L156), `apps/api/src/db/seed/rbac-catalog.ts` (L622, L635)
- **Technical Explanation:** Both `technician` and `employee` roles are seeded with `documents.read`. However, `GET /api/v1/documents`, `GET /api/v1/documents/:documentId`, and `GET /api/v1/documents/:documentId/pdf` check only `requirePermission('documents.read')` with **zero customer, creator, or task scoping**.
- **Potential Impact:** Any regular employee or field technician can enumerate, inspect, and download PDFs of all company commercial Estimates, Contracts, Invoices, Receipts, and Work Orders (confidential pricing & customer billing data).
- **Remediation:** Apply `resolveCustomerAccessScope` / assignment checks inside `documents.service.ts`, or remove broad `documents.read` from `employee` / `technician` if they only need `service_reports.read` / `work_orders.read` scoped to assigned tasks.

### CRITICAL-02: Media Signed-URL Download & Entity-Ownership Bypass (`media`)
- **Source Files:** `apps/api/src/modules/media/media.routes.ts` (L15–L36), `media.service.ts` (L178–L284, L317, L474–L550)
- **Technical Explanation:**
  1. `GET /api/v1/media/:mediaId/signed-url` only runs `requireAuth` (no module permission middleware). For non-confidential categories (`employee_profile`, `task_photo`, `service_photo`, `site_photo`), `getSignedDownloadUrl` (L542–L550) returns `asset.secureUrl` with **no ownership or entity check**.
  2. For confidential assets (`CONFIDENTIAL_CATEGORIES`, L26–L46): holding `employee_documents.verify` (L477) grants access to **all** confidential files across **all** modules (`finance`, `customer`, `task`); and for `relatedEntityType === 'task'` (L483–L486), any user with `tasks.read` can download any task's `task_document` / `customer_signature` without verifying task assignment!
  3. `createUploadSignature` & `registerUploadedAsset` (L178–L284) never validate whether the uploader has access to `relatedEntityType`/`relatedEntityId`, allowing a `media.upload` user to bind an asset to an arbitrary entity and gain `ownerUserId` rights, and trusts client-reported `bytes`/`mimeType`/`secureUrl` without verifying Cloudinary's signature/API metadata.
- **Potential Impact:** Cross-employee/cross-task leakage of confidential documents and photos; arbitrary entity attachment tampering.
- **Remediation:** Enforce target entity access checks on `createUploadSignature`, `registerUploadedAsset`, `listMediaAssets`, and `getSignedDownloadUrl` (checking `tasks.scope`, `hr.scope`, `customers.scope`, `finance.scope` instead of bare permission existence), remove cross-module `employee_documents.verify` bypass, and verify Cloudinary response metadata server-side.

### HIGH-01: Exit Request Deletion IDOR (`DELETE /api/v1/hr/exits/:exitId`)
- **Source Files:** `apps/api/src/modules/crud-ops/crud-ops.routes.ts` (L159–L166), `apps/api/src/modules/crud-ops/crud-ops.service.ts` (L412–L434), `rbac-catalog.ts` (L625, L640)
- **Technical Explanation:** Route allows `requireAnyPermission(['employees.delete', 'exit.create'])`. Both `employee` and `technician` have `exit.create`, and `safeDeleteEmployeeExit` performs no ownership or `hr.scope` validation before deleting `submitted`/`withdrawn` exit requests.
- **Potential Impact:** Any employee can delete another employee's resignation/exit request by UUID.
- **Remediation:** Enforce `assertSelfOrHr(scope, exitRow.employeeId)` in `safeDeleteEmployeeExit`.

### HIGH-02: Task Checklist Update IDOR (`PATCH /api/v1/tasks/checklist-items/:itemId`)
- **Source Files:** `apps/api/src/modules/tasks/tasks.routes.ts` (L64), `tasks.service.ts` (L589–L606)
- **Technical Explanation:** `updateChecklistItem` checks `tasks.update` (held by all `employee` & `technician` users) and never resolves or validates access to the parent `taskId`.
- **Potential Impact:** Any technician or employee can mark, fail, or alter checklist items and attach photos on tasks assigned to other technicians.
- **Remediation:** Look up parent `taskId` first and enforce `assertAssigneeOrSupervisor` (and `ALLOWED_TASK_TRANSITIONS` / active status guard).

### HIGH-03: Task Material Consume/Return IDOR (`POST /api/v1/tasks/materials/:requestId/consume-return`)
- **Source Files:** `apps/api/src/modules/tasks/tasks.routes.ts` (L68), `tasks.service.ts` (L672–L697)
- **Technical Explanation:** Checks `tasks.update` without validating parent task assignment or team scope, and directly mutates warehouse inventory via `applyStockMovementInTx`.
- **Potential Impact:** Any `employee`/`technician` can alter material consumption and stock return balances on unrelated tasks.
- **Remediation:** Enforce `assertAssigneeOrSupervisor` on the material request's `taskId` before allowing `consumeReturnMaterial`.

### HIGH-04: Unscoped Company Expenses Exposure (`GET /api/v1/finance/expenses`)
- **Source Files:** `apps/api/src/modules/finance/finance.routes.ts`, `finance.controller.ts`, `finance.repository.ts` (L81–L179, L284), `finance.scope.ts`
- **Technical Explanation:** `GET /finance/expenses` and `/expenses/paginated` require `expenses.read` and return all company expenses without filtering by `employeeId` or `createdBy` (`finance.scope.ts` is unused in `listExpenses`). Similarly, `PATCH /finance/expenses/:id/submit` lacks an ownership check.
- **Potential Impact:** Enabling expense tracking for mobile staff with `expenses.read` exposes all company expenses (vendors, amounts, payroll/operational bills).
- **Remediation:** Implement `GET /finance/expenses/my`, scope `listExpenses` by `resolveFinanceScope`, and verify `createdBy === auth.user.id || employeeId === ownEmployeeId` on self-service draft submission.

### HIGH-05: DMS ACL & Share Revocation IDOR (`DELETE /dms/permissions/:permId`, `POST /dms/shares/:shareId/revoke`)
- **Source Files:** `apps/api/src/modules/dms/dms.routes.ts` (L105, L107), `dms.service.ts` (L533–L544, L583–L594)
- **Technical Explanation:** `revokePermission` and `revokeShare` check `dms.share` permission on the route but omit `authorizeDoc(docId, auth, 'share')`.
- **Potential Impact:** Any user holding `dms.share` can revoke document permissions or share links on documents they do not own or access.
- **Remediation:** Resolve the target `documentId` from `permId`/`shareId` and call `authorizeDoc(documentId, auth, 'share')` before mutating.

### HIGH-06: Mobile Token Delivery Blocker (`POST /api/v1/auth/login`)
- **Source Files:** `apps/api/src/modules/auth/auth.controller.ts` (L29–L38)
- **Technical Explanation:** Session token (`rawSessionToken`) is sent exclusively in an `HttpOnly` cookie and omitted from JSON, despite `requireAuth` supporting Bearer auth cleanly.
- **Potential Impact:** Forces mobile clients either to attempt fragile `Set-Cookie` extraction (risking token handling errors) or leaves mobile unable to use `expo-secure-store` + `Authorization: Bearer`.
- **Remediation:** Return Bearer `accessToken` + rotating `refreshToken` in JSON strictly when requested by mobile (`clientType: 'mobile_*'`), while keeping Web on `HttpOnly` cookies.

### MEDIUM Findings
1. **Unscoped `GET /tasks/complaints`, `GET /tasks/schedules`, and Task Dashboard/Reports (`tasks-field.repository.ts:436,1565`, `tasks-analytics.repository.ts:80-199, 284-428`):** Expose all company complaints, all technician schedules, and organization-wide workload/material consumption/visit reports to any `tasks.read` / `complaints.read` user.
2. **Missing Team-Boundary Check on Manager Attendance & Leave Approvals (`attendance.service.ts:264,335,447`):** Only checks `assertNotSelfApproval`, missing `assertReadableEmployee` to keep `department_manager` within their reporting team.
3. **Unscoped `crud-ops` Mutations (`crud-ops.service.ts:792-848, 954-1229`):** `PATCH/DELETE /crm/follow-ups/:id`, `/customers/contacts/:id`, `/customers/sites/:id`, `/customers/elevators/:id`, and `DELETE /customers/:id` lack record-level scope verification (`customers.scope` / `crm.scope`).
4. **Role-Code Drift (`hr.scope.ts:7-8`, `payroll.service.ts:26-27`):** Checks `super_admin` / `admin` / `accounts_manager` instead of `ceo_super_admin` / `system_admin` / `finance_manager`. Causes `system_admin` to be self-scoped in `GET /hr/employees`.
5. **Password Reset Policy Bypass & Email Enumeration Oracle (`auth.service.ts:47-93, 401-420`):** `resetPassword` skips `adminSecurityService.assertPasswordMeetsPolicy`, and SMTP failure returns `503` for active emails vs `200` for non-existent emails.
6. **In-Memory `100 req / 15m` Global Rate Limit (`middleware/rate-limit.ts`, `env.ts:29-30`):** Per-IP cap breaks mobile users behind carrier CGNAT and won't scale across API instances.
7. **iOS Push Silently Ignored (`notification-dispatcher.service.ts:330`):** Filters `platform = 'android'` only on `mobile_push`, dropping all `ios` device registrations.

### LOW Findings
1. **Audit Sanitization Key Gaps (`audit.service.ts:5-20`):** `SENSITIVE_KEYS` redacts `aadharNumber`, `panNumber`, `bankAccountNumber`, `token`, `otp`, `password`, `secret`, etc., but does not include `uanNumber`, `esicNumber`, `documentNumber`, `gstin`, or `pan`.
2. **`users.passwordChangedAt` Not Updated (`auth.repository.ts:181,399`):** Remains `null` after password change/reset.
3. **`audit_logs.user_agent` & `audit_logs.module` Left Null (`audit.service.ts:47-63`):** Columns exist in schema (`audit.ts:15,17`) but aren't populated by `recordAuditEvent`.

---

## Verified Security Controls Working Properly
- **Payroll Draft & Payslip Isolation (`payroll.service.ts:206-229`, `payroll.repository.ts:1172-1266`):** Employees with `payslips.read` cannot list or download `draft` payslips or access other employees' payslips (`403`).
- **Sensitive Field Masking (`hr.scope.ts:174-200`, `payroll.repository.ts:92-95`, `finance.scope.ts:34-37`, `customers.scope.ts:207-215`):** Bank accounts, Aadhar/PAN/UAN/ESIC, and customer GST/PAN are masked when unauthorized.
- **Self-Service Attendance & Leave Isolation (`attendance.service.ts:168-229, 305-313`):** Employees can punch/request only for their own `employeeId` and cannot approve their own requests (`assertNotSelfApproval`).
- **Media Extension & Size Screening (`media.service.ts:48-138`):** Rejects executable/HTML/SVG files, validates MIME types, and signs Cloudinary parameters server-side (`CLOUDINARY_API_SECRET` never leaves API).

---

## Phase 2B Security Status Update (2026-12-08)

- **Resolved in Phase 2B:**
  - **HIGH-07 (iOS Push Ignored):** Fixed `notification-dispatcher.service.ts` to target `['android', 'ios']` devices and wired Expo Push API (`exp.host/--/api/v2/push/send`) + deep-link metadata.
  - **LOW-03 (`audit_logs.user_agent` & `audit_logs.module` Null):** Populated automatically via `AsyncLocalStorage` request context (`request-context.ts`, `request-id.ts`, `audit.service.ts`).
  - **Mobile Session Security:** Opt-in Bearer access tokens with opaque SHA-256 hashed rotating refresh tokens, refresh reuse detection revoking all active user sessions, `GET/DELETE /auth/sessions`, and `POST /auth/logout-all`.
  - **GPS & Offline Integrity:** Action-based foreground GPS (`capturedAt` bounds + `isMockLocation` audit event `mobile.mock_location_detected`), server-side Haversine geofencing, strict `.strict()` self-service `PATCH /hr/me` allowlist, and SHA-256 payload-verified `Idempotency-Key` replay locks.
- **Deferred Beyond Phase 2B:**
  - **HIGH-06 (`express-rate-limit` in-memory store):** External Redis rate-limit store recommended before multi-instance production deployment.
