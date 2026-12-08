# Revotek ERP — Phase 3C Security & RBAC Audit Review

**Date:** 2026-12-08  
**Scope:** Backend ESS Extensions (`apps/api`) & Employee Mobile ESS Modules (`apps/employee-mobile`)

---

## 1. RBAC Separation & Justification (Condition 5 Compliance)

All seeded roles in [rbac-catalog.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/api/src/db/seed/rbac-catalog.ts) were audited. To satisfy the strict Condition 5 mandate—*do not grant administrative permissions, do not grant all roles identical permissions automatically, and do not grant salary/payslip access without explicit role policy*—Phase 3C separates **Self-Service Ownership Endpoints (`requireAuth` + `auth.user.id` / `ownEmployeeId`)** from **Department/Admin Permissions**:

| Endpoint / Feature | Access Policy Enforced | Justification |
| --- | --- | --- |
| `GET /dashboard/my`, `GET/PATCH /hr/me` | `requireAuth` + strict `user.id` link + `.strict()` 14-field allowlist | Prevents horizontal IDOR and blocks editing `departmentId`, `designationId`, `joiningDate`, `status`, or salary fields (`422`). |
| `GET /attendance/me/records`, `GET/POST /attendance/me/correction-requests`, `GET /attendance/me/schedule` | `requireAuth` + forced `ownEmployeeId` (`employeeId` omitted from body/overridden from auth user) | Enables employees across all roles (`sales_manager`, `finance_manager`, etc.) to view/correct *own* attendance without granting team/global `attendance.read` or `attendance.update` approvals. |
| `GET /attendance/correction-requests/:id/review`, `POST /hr/requests/:id/review` | `attendance.update` / `employees.update \| hr.settings.update` + `assertNotSelfApproval` | Separates administrative approval authority strictly from self-service submission and prohibits self-approval. |
| `GET/POST /hr/requests`, `GET /:id`, `POST /:id/comment`, `POST /:id/cancel` | `requireAuth` + owner check (`userId === auth.user.id` or `employeeId === ownEmployeeId`) | `?scope=all` silently forces self-only unless HR admin; cross-employee reads/cancels return `403`. |
| `GET /announcements`, `POST /:id/read` vs `POST/PATCH/publish/archive` | Feed: `requireAuth` (`status = 'published'`, active window, dept/role visibility). Manage: `employees.update \| hr.settings.update \| notifications.manage`. | Regular employees get `403` on manage/publish/create routes and `404` on unpublished drafts or out-of-window notices. |
| `GET /payroll/payslips` & `/:id/pdf` | `payslips.read \| payroll.read` + `employees.userId === auth.user.id` + `runStatus !== 'draft'` | **Existing RBAC preserved unchanged:** Only roles already holding `payslips.read` / `payroll.read` (`employee`, `technician`, `department_manager`, `hr_manager`, `finance_manager`, `accountant`, `ceo_super_admin`) can pull payslips. |
| `GET /hr/documents/:id/download-url` & `GET /dms/documents/:id/download-url` | Existing `hr.scope` / `dms.scope` enforcement (`300s` signed URLs) | Commercial `/api/v1/documents` stays excluded from ESS mobile UI. Signed URLs are never logged or stored in AsyncStorage/cache. |
| `POST /media/signature` (`leave_request`, `employee_request`, `company_announcement`) | `media.upload` + ownership lookup in `canAccessMediaEntity` | Fixes prior `403` failure for valid owners while rejecting cross-employee UUIDs with `403`. |

---

## 2. Security Controls Verified in Automated Tests

1. **IDOR Prevention Verified (`phase3c-ess.test.ts`):**
   - Employee B reading or cancelling Employee A's request returns `403`.
   - Regular employee attempting `/hr/requests?scope=all` gets forced self-only scope; `/hr/requests/:id/review` returns `403`.
   - Regular employee attempting `POST /announcements` or `?scope=manage` returns `403`; hidden `draft` notices return `404`; department-restricted notices return `403` to other departments.
   - `GET /attendance/me/records?employeeId=<other>` overrides `employeeId` cleanly with authenticated user's own employee ID.
   - Cross-employee `POST /media/signature` for `employee` or `employee_request` returns `403`.
2. **Confidential File & Token Handling (`ess.test.ts`):**
   - Payslip PDF downloads (`downloadPayslipPdf`) pass live `Authorization: Bearer` header via `expo-file-system` rather than exposing unauthenticated URLs.
   - Restricted field mutations (`departmentId`, `salary`) fail `updateMyHrProfileSchema.safeParse()`.
   - Zero secrets, tokens, or signed Cloudinary URLs logged (`eslint` `no-console` verified with 0 errors).
