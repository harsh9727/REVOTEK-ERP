# Revotek ERP — API Architecture & Complete Endpoint Inventory

**Audit Phase:** Phase 1 (Read-Only API Audit — No Endpoints Modified)  
**Date:** 2026-12-06  
**Base URL:** `/api/v1` (`APP_CONSTANTS.apiBasePath`)  
**Total Registered Route Handlers:** **675** across `23` route files mounted in [app.ts](file:///D:/Revotek-ERP/apps/api/src/app.ts) (plus `/openapi.json`, `/docs`, and duplicate `/purchase` mount)

---

## 1. Standard Response & Error Contract

- **Success (`sendSuccess` in [response.ts](file:///D:/Revotek-ERP/apps/api/src/shared/http/response.ts)):**
  ```json
  { "success": true, "data": "<T>", "meta": { "requestId": "<uuid>", "pagination?": { "page": 1, "pageSize": 25, "totalItems": 100, "totalPages": 4 } } }
  ```
- **Error (`sendError` via [error-handler.ts](file:///D:/Revotek-ERP/apps/api/src/middleware/error-handler.ts)):**
  ```json
  { "success": false, "error": { "code": "VALIDATION_ERROR", "message": "...", "details?": [{ "field": "...", "message": "..." }] }, "meta": { "requestId": "<uuid>" } }
  ```
- **Binary / Streaming Exceptions:** `*/pdf`, `*/export`, `*/slip`, `/dms/documents/bulk-zip` stream binary `application/pdf`, `text/csv`, `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, or `application/zip`; `/notifications/stream` emits `text/event-stream`.

---

## 2. Mount Summary & Permission Coverage ([app.ts](file:///D:/Revotek-ERP/apps/api/src/app.ts))

| Mount Prefix | Router File(s) | Handlers | `requireAuth` Coverage | Route Permission Guards | Primary Frontend Consumers | Primary DB Tables Accessed |
|---|---|---|---|---|---|---|
| `/health` | `health.routes.ts` | `1` | Public | None | External / monitoring probes | `SELECT 1` health check |
| `/auth` | `auth.routes.ts` | `8` | 3 protected (`/logout`, `/me`, `/change-password`); 5 public (login/OTP rate-limited) | Authenticated session only | `PermissionProvider`, `LoginPage`, `ForgotPasswordPage` | `users`, `user_sessions`, `login_events`, `password_reset_tokens` |
| `/dashboard` | `dashboard.routes.ts` | `1` | Router `requireAuth` | `dashboard.read` | `DashboardOverviewPage`, `BusinessAnalyticsPage` | Read-only aggregates across 10+ domain tables |
| `/admin` | `admin.routes.ts` + `createAdminCrudRouter` | `41` + `1` | Router `requireAuth` | `37` route guards + in-handler checks on `/public-config` & `/access-requests` | `features/admin/*`, `AdminLayout` (`/public-config`) | `system_settings`, `approval_workflows`, `audit_logs`, `access_requests`, `access_request_grants`, `backup_history`, `security_events`, `login_events`, `user_sessions`, `feature_flags` |
| `/users` | `users.routes.ts` | `18` | Router `requireAuth` | All `18` guarded (`users.*`) | `UsersManagementPage` | `users`, `user_roles`, `user_invitations`, `user_sessions`, `login_events` |
| `/roles` | `roles.routes.ts` | `7` | Router `requireAuth` | All `7` guarded (`roles.*`) | `RolesPermissionsPage`, `PermissionManagementPage` | `roles`, `permissions`, `role_permissions`, `user_roles` |
| `/hr` | `hr.routes.ts` + `createHrCrudRouter` | `61` + `11` | Router `requireAuth` | `70` route guards (`/hr/me` auth-only self-service + `employees.read` / `hr.*`) | `features/hr/*`, cross-module employee/dept lookups | `departments`, `designations`, `employees`, `employee_documents`, `performance_*`, `recruitment_*`, `employee_onboardings`, `employee_exits`, `skills`, `training_*`, `employee_asset_allocations` |
| `/attendance` | `attendance.routes.ts` + `createAttendanceCrudRouter` | `24` + `8` | Router `requireAuth` | All `32` guarded (`attendance.*`, `shifts.*`, `holidays.*`, `leave.*`) | `features/attendance/*` | `shifts`, `shift_change_requests`, `holidays`, `attendance_records`, `attendance_correction_requests`, `leave_*` |
| `/payroll` | `payroll.routes.ts` + `createPayrollCrudRouter` | `19` + `1` | Router `requireAuth` | All `20` guarded (`payroll.*`, `payslips.read`) | `features/payroll/*` | `salary_structures`, `salary_advances`, `employee_loans`, `payroll_runs`, `payroll_attendance_reviews`, `payroll_items` |
| `/tasks` | `tasks.routes.ts` | `45` | Router `requireAuth` | All `45` guarded (`tasks.*`, `complaints.*`) | `features/tasks/*` | `tasks`, `task_*`, `field_teams`, `service_complaints` |
| `/crm` | `crm.routes.ts` + `createCrmCrudRouter` | `33` + `6` | Router `requireAuth` | All `39` guarded (`crm.*`, `leads.*`) | `features/crm/*` | `lead_sources`, `leads`, `lead_follow_ups`, `crm_*` |
| `/customers` | `customers.routes.ts` + `createCustomersCrudRouter` | `31` + `10` | Router `requireAuth` | All `41` guarded (`customers.*`, `sites.*`, `elevators.*`, `customer_*`) | `features/customers/*` | `customers`, `customer_*`, `sites`, `elevators`, `elevator_service_history` |
| `/dms` | `dms.routes.ts` | `39` | Router `requireAuth` | All `39` guarded (`dms.*`) | `features/documents/*` (DMS Vault pages/modals) | `dms_*` (10 tables) |
| `/documents` | `documents.routes.ts` + `createDocumentsCrudRouter` | `6` + `1` | Router `requireAuth` | All `7` guarded (`documents.*` / commercial doc read/create/approve) | `CommercialDocumentsPage` | `commercial_documents`, `commercial_document_items` |
| `/amc` | `amc.routes.ts` + `createAmcCrudRouter` | `27` + `2` | Router `requireAuth` | All `29` guarded (`amc.*`) | `features/amc/*` | `amc_contracts`, `amc_contract_elevators`, `amc_visits`, `amc_*` |
| `/inventory` | `inventory.routes.ts` + `createInventoryCrudRouter` | `56` + `8` | Router `requireAuth` | All `64` guarded (`inventory.*`) | `features/inventory/*` | `item_categories`, `units`, `warehouses`, `items`, `stock_balances`, `stock_movements`, `inventory_*` |
| `/purchases` *(+ `/purchase`)* | `purchases.routes.ts` + `createPurchasesCrudRouter` | `46` + `6` | Router `requireAuth` | All `52` guarded (`purchases.*`, `suppliers.*`) | `features/purchases/*` | `suppliers`, `purchase_requests`, `purchase_orders`, `goods_receipts`, `supplier_invoices`, `purchase_*` |
| `/finance` | `finance.routes.ts` + `createFinanceCrudRouter` | `69` + `4` | Router `requireAuth` | All `73` guarded (`finance.*`, `expenses.*`, `invoices.*`, `payments.*`) | `features/finance/*` | `expense_categories`, `expenses`, `customer_payments`, `supplier_payments`, `finance_*` |
| `/media` | `media.routes.ts` | `5` | Router `requireAuth` | `4` permission-guarded + owner/scope check on `/:mediaId/signed-url` & `DELETE` | `lib/media/cloudinary-upload.ts` | `media_assets` |
| `/notifications` | `notifications.routes.ts` | `41` | `POST /webhooks/delivery` public (`timingSafeEqual` secret); rest `requireAuth` | `23` admin routes guarded (`notifications.manage`, etc.); `17` user self-service feed/device/pref routes auth-scoped | `Header`, `features/notifications/*` | `notifications`, `notification_*` (11 tables) |
| `/reports` | `reports.routes.ts` | `36` | Router `requireAuth` | `34` route guards + in-handler `assertReportPermission` on `/:domain` & `/:domain/pdf` | `features/reports/*` | `report_*` (8 tables) + cross-domain reporting sources |
| `/exports` | `record-export.routes.ts` | `2` | Router `requireAuth` | In-service entity RBAC guard (`assertPerm`) per entity type (`46` types) | `useRecordDownload()`, `record-download.ts` | Cross-module entity detail tables |

*(Full 675-line route inventory with exact subpaths is cataloged from `apps/api/src/modules/*/*.routes.ts` — key anomaly/gap findings below.)*

---

## 3. Public / Special Endpoints Detail

| Method & Path | File | Protection Mechanism | Purpose |
|---|---|---|---|
| `GET /api/v1/health` | `health.routes.ts` | Unauthenticated | Returns DB connection & latency status (`503` if `?strict=true` and disconnected) |
| `POST /api/v1/auth/login` | `auth.routes.ts` | `loginLimiter` (IP) + DB lockout counter | Issues HttpOnly cookie + CSRF token |
| `POST /api/v1/auth/forgot-password`, `/resend-reset-otp`, `/verify-reset-otp`, `/reset-password` | `auth.routes.ts` | `passwordResetIpLimiter` (IP) + OTP expiry/attempt limits | 4-step SMTP OTP password recovery |
| `POST /api/v1/notifications/webhooks/delivery` | `notifications.routes.ts` | `x-webhook-secret` verified with `crypto.timingSafeEqual` | External SMS/WhatsApp delivery status webhook callback |
| `GET /api/v1/openapi.json` & `/docs` | `app.ts` | `requireAuth` in `NODE_ENV=production`; open in dev/test | Swagger UI & OpenAPI spec |

---

## 4. API Architecture Gaps, Inconsistencies & Findings

| Finding Category | Exact Location(s) & Details | Severity / Priority |
|---|---|---|
| **Duplicate / Asymmetric Route Mount (`/purchases` vs `/purchase`)** | [app.ts#L97-L99](file:///D:/Revotek-ERP/apps/api/src/app.ts#L97-L99) mounts `createPurchasesRouter()` + `createPurchasesCrudRouter()` on `/purchases`, but only `createPurchasesRouter()` on legacy alias `/purchase` (meaning `PATCH`/`DELETE` routes in `crud-ops` work on `/purchases` only). `apps/admin` exclusively uses `/purchases`. | **Low** (Clean up alias after confirming mobile client) |
| **Broken Frontend Lookup Path (`/employees` vs `/hr/employees`)** | Frontend inventory pages (`InventoryMaterialIssuesPage`, `InventorySetupPage`, `InventoryToolsPage`) call `GET /employees`, whereas `hr.routes.ts` is mounted under `/hr` (`/hr/employees`) — **no `/api/v1/employees` route exists in [app.ts](file:///D:/Revotek-ERP/apps/api/src/app.ts)**. | **High (Bug)** — Employee dropdowns in Inventory fail silently or return 404 |
| **Route Ordering Hazard with Parameterized `/:id` Routes (`crud-ops` vs Feature Routers)** | In `app.ts`, domain routers mount before CRUD routers (e.g. `customers.routes.ts` + `createCustomersCrudRouter()` on `/customers`). Inside `crud-ops.routes.ts`, `GET /:customerId` avoids colliding with `/customers/sites` only because `customers.routes.ts` runs first; reordering mounts in `app.ts` would shadow sub-resources. | **Medium** |
| **Inconsistent Controller Architecture (`admin.routes.ts` & `notifications.routes.ts`)** | `21` modules use dedicated `*.controller.ts` files, while `admin.routes.ts` (`41` handlers) and `notifications.routes.ts` (`41` handlers) embed inline route callbacks + Zod schemas directly inside routes. | **Medium** |
| **Missing Pagination on List Endpoints** | Several sub-resource list endpoints (e.g., `/hr/departments`, `/hr/designations`, `/admin/workflows`, `/admin/backups` hardcoded `limit(100)`, `/purchases/suppliers`, `/inventory/categories`, `/inventory/warehouses`, `/finance/accounts`, `/dms/folders`) return flat arrays instead of `{ items, pagination }`, forcing clients/types to branch between array vs paginated envelope shapes. | **Medium** |
| **Stale `openapi.ts` Coverage** | [openapi.ts](file:///D:/Revotek-ERP/apps/api/src/docs/openapi.ts) (315 lines) documents early core endpoints (`/health`, `/auth`, `/dashboard`, `/hr`, etc.) rather than all 675 routes across Administration, DMS, Reports, Finance, Purchases, Inventory, Notifications, AMC, and Tasks. | **Low** |
| **Report Adapter Unbounded Queries (`reports` module)** | `supply-finance-gov.adapter.ts` & `operations-crm.adapter.ts` pull broad `SELECT *` queries without date/row pushdowns on several sub-reports. | **Medium (Perf)** |
