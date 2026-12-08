# Revotek Employee Mobile App — Phase 1 Final Audit & Readiness Report

**Audit Date:** 2026-12-08  
**Target Stack:** Planned `apps/employee-mobile` (React Native + Expo + TypeScript) reusing existing `apps/api` (Express + TypeScript + PostgreSQL + Drizzle ORM), `packages/shared`, and Cloudinary media storage.  
**Verification Basis:** Source-code inspection across `apps/api`, `packages/shared`, and `apps/admin`, plus live PostgreSQL inspection (`revotek_erp`: `34` Drizzle migrations applied, `213` public tables, `19` active roles, `257` seeded permissions).

---

## 1. Executive Summary

Revotek ERP already possesses a strong, modular PostgreSQL/Drizzle backend covering Authentication, HR, Attendance/Leave, Tasks & Field Work, Multi-Elevator AMC Contracts/Visits, Payroll/Payslips, DMS, Notifications, Finance, and Guidance. **However, the system is NOT yet ready for direct Android/iOS mobile app launch without targeted pre-mobile backend hardening and endpoint extensions.**

The primary blockers are:
1. **Authentication Token Delivery:** `POST /api/v1/auth/login` sets an `HttpOnly` cookie and omits the session token from JSON, and there is no refresh token rotation.
2. **Mobile Push Bugs:** `notification-dispatcher.service.ts:330` ignores `'ios'` devices, `tasks.scope.ts` bypasses push dispatch entirely, and no native FCM/APNs/Expo push transport exists beyond a generic HTTP webhook.
3. **Security & IDOR Gaps:** Unscoped commercial document downloads (`documents.read`), unauthenticated/unscoped media signed URLs (`media.service.ts`), unscoped company expenses (`finance/expenses`), and missing ownership checks on `hr/exits` delete, `tasks/checklist-items` update, `tasks/materials/consume-return`, `tasks/complaints`, and `tasks/schedules`.
4. **Offline & Action-GPS Telemetry Gaps:** No idempotency keys, client timestamp support, GPS accuracy/mock-location capture, or `sites` latitude/longitude coordinates.
5. **AMC <-> Task Execution Sync & Missing Self-Service APIs:** Completed tasks do not sync summary/exit condition/customer confirmation/verification back onto `amc_visits`, and self-service Mobile Home Dashboard, Profile Edit, My Expenses, Announcements, and General HR Requests do not yet exist.

---

## 2. Existing Architecture Overview

- **Monorepo:** `pnpm` workspace with `apps/admin` (React + Vite + Tailwind + shadcn/ui), `apps/api` (Node.js + Express 5 + TypeScript + Drizzle ORM + PostgreSQL), and `packages/shared` (Zod schemas, enums, validators, types, Guidance Book catalog).
- **Database State (Verified Live in `revotek_erp`):** `34` migrations applied (`0000`–`0033`), `213` PostgreSQL tables, `19` roles, `257` permissions.
- **File Storage:** Direct browser/client uploads via server-signed Cloudinary upload requests (`POST /api/v1/media/signature` -> Cloudinary -> `POST /api/v1/media`), with 300-second signed download URLs for confidential categories.
- **API Surface:** 23 mounted Express routers under `/api/v1` (`apps/api/src/app.ts`), uniform `ApiSuccessResponse` envelope with `x-request-id`, centralized error handling, and Zod input validation.

---

## 3. Readiness Scores by Module (Evidence-Based Rubric)

**Scoring Rubric (0–100%):**
- `90–100%`: **READY** — Endpoints, DB tables, RBAC scoping, and security controls work cleanly for mobile as-is.
- `60–89%`: **PARTIALLY READY** — Core domain logic & schema exist, but targeted fixes (token delivery, IDORs, sync fields, push bug, or minor routes) are needed.
- `30–59%`: **NEEDS SIGNIFICANT WORK** — Major mobile workflows, offline/GPS controls, or sync bridges are broken or unbuilt.
- `0–29%`: **MISSING / NOT READY** — Core APIs/tables or mobile infrastructure do not exist yet.

| Module | Readiness Score | Classification | Verified Criteria & Evidence |
|---|---|---|---|
| **Leave Management** | **88%** | **READY (with RBAC expansion)** | `leave_types`, `leave_balances`, `leave_balance_transactions`, `leave_requests`, 2-stage approvals, and `hr.scope.ts` isolation work properly (`attendance.routes.ts:88-112`). Minor gap: non-HR/sales/finance roles lack `leave.create` & half-day leave pre-creates an attendance row that collides with check-in. |
| **Employee Profile & Self-Service** | **75%** | **PARTIALLY READY** | `GET /api/v1/hr/me` & `GET /api/v1/admin/public-config` are ready; missing `PATCH /hr/me` self-edit and `employeeId` on `/auth/login` & `/auth/me`. |
| **Payroll (Payslips)** | **75%** | **PARTIALLY READY** | `GET /payroll/payslips` & `/:id/pdf` enforce strict self-scoping and block `draft` runs (`payroll.service.ts:206-229`). Missing employee views for salary structure, advances, loans, and advance requests. |
| **Authentication & Sessions** | **68%** | **PARTIALLY READY** | `requireAuth` already accepts Bearer tokens without CSRF (`middleware/auth.ts:37-68`), OTP recovery is complete, and `user_sessions` supports concurrency. Blocked on JSON Bearer token delivery in `/auth/login` and refresh token rotation. |
| **Tasks & Field Work** | **66%** | **PARTIALLY READY** | Rich field lifecycle (`site-check-in`, `start-work`, checklists with photo rules, progress, materials, completion, signature, `site-check-out`). Lowered by checklist/material IDORs, unscoped schedules/complaints, `<500KB` image limit, and lack of offline idempotency. |
| **Documents & Media** | **64%** | **PARTIALLY READY** | HR docs (`/hr/documents`) and DMS (`/dms/documents`) are well-scoped; lowered by Critical unscoped commercial `/documents` access, unverified `media` signed-url/entity checks, and DMS share revocation IDOR. |
| **AMC Visits & Field Service** | **62%** | **PARTIALLY READY** | Multi-elevator `amc_contract_elevators` & `amc_visits` schemas are strong. Lowered by missing `GET /amc/visits/:visitId`, broken `tasks <-> amc_visits` completion/verification sync, and unscheduled/buggy PM task auto-dispatch (`server.ts`, `tasks-field.repository.ts:1471`). |
| **Attendance** | **60%** | **PARTIALLY READY** | Unique date punch, shift/overnight/OT math, basic lat/lng, and self-scoping work. Lowered by missing `/me/*` routes, half-day check-in 409 collision, and missing accuracy/mock/device/idempotency support. |
| **Guidance Center** | **70%** | **PARTIALLY READY** | `/guidance/chapters` and PDF generator work cleanly for all authenticated users; needs mobile-specific guide chapters alongside Admin Web content. |
| **RBAC & Access Control** | **62%** | **PARTIALLY READY** | 19 roles and 257 permissions seeded, `hr.scope.ts`/`customers.scope.ts`/`amc.scope.ts` exist. Lowered by missing self-service permissions on manager/sales/finance roles, legacy role-code drift, and missing IDOR guards in several handlers. |
| **Notifications & Push** | **55%** | **NEEDS WORK** | Feed, SSE, preferences, and `notification_user_devices` (`android`/`ios`) exist (`notifications-ops.ts:222`). Blocked by hardcoded `'android'`-only push query (`notification-dispatcher.service.ts:330`), no native FCM/APNs/Expo provider, and task events bypassing push. |
| **Dashboard (Mobile Home)** | **35%** | **MISSING (Mobile Home)** | `/dashboard/overview` serves executive KPIs (`dashboard.read`) cleanly, but employees lack `dashboard.read` and there is no `/dashboard/my` mobile home endpoint. |
| **Expenses** | **30%** | **NEEDS WORK / HIGH RISK** | `POST /finance/expenses` exists, but `GET /finance/expenses` has zero employee scoping (`expenses.read` leaks all company expenses), no `/expenses/my`, and employees lack `finance.expense.submit`. |
| **Location Architecture** | **40%** | **NEEDS WORK** | Basic `lat/lng` stored on attendance & `task_site_visits`; missing `sites.latitude`/`longitude`, `accuracyMeters`, `capturedAt`, mock-location check, and `TASK_START`/`TASK_COMPLETION` coordinates. |
| **Offline Sync Readiness** | **15%** | **NOT READY** | Zero `Idempotency-Key` support, server-only timestamps, no `updatedSince` delta sync, and chained ID dependencies fail offline. |
| **Employee Requests (General)** | **40%** | **PARTIALLY READY** | Access requests, shift changes, and attendance corrections exist; general HR Helpdesk / Letter / NOC requests are missing. |
| **Announcements** | **0%** | **MISSING** | No schema, routes, or services exist. |

---

## 4. Domain-by-Domain Readiness Summaries

### 3–6. Core Domains (`AUTHENTICATION_AUDIT.md`, `ATTENDANCE_API_AUDIT.md`, `TASK_API_AUDIT.md`, `AMC_VISIT_API_AUDIT.md`)
- **Authentication:** `requireAuth` works with `Authorization: Bearer`; `auth/login` must support returning `accessToken` + rotating `refreshToken` + `employee` summary when `clientType` is mobile without breaking Web `HttpOnly` cookies.
- **Attendance:** Supports self-service check-in/out & shift/OT math, but needs `/attendance/me/*` routes, idempotency keys, ISO timestamp validation, half-day leave punch fix, accuracy/mock metadata, and `hr_settings.fieldVisitGpsRequired` enforcement.
- **Tasks:** Full field lifecycle exists; requires fixing checklist/material IDORs, scoping schedules/complaints/reports, firing mobile push via `dispatchDomainEvent`, adding offline idempotency & client `capturedAt`, and compressing/raising the `<500KB` image cap.
- **AMC Visits:** Needs `GET /amc/visits/:visitId`, fixing `generateDueRecurringAndAmcTasks` (`status = 'assigned'` + writing `linked_task_id` + cron in `server.ts`), bi-directional `tasks -> amc_visits` sync (`technicianSummary`, `elevatorConditionOnExit`, `customerConfirmed`, `verified`), `sites.latitude`/`longitude`, and visit Service Report PDF generation.

### 7–11. RBAC, Database, APIs, Location & Offline (`RBAC_MOBILE_PERMISSION_MATRIX.md`, `API_INTEGRATION_MATRIX.md`, `DATABASE_MOBILE_READINESS.md`, `LOCATION_READINESS.md`, `OFFLINE_SYNC_READINESS.md`)
- **RBAC:** Audit confirmed 19 exact role codes (`ceo_super_admin`, `system_admin`, `hr_manager`, `hr_executive`, `department_manager`, `finance_manager`, `accountant`, `service_manager`, `service_coordinator`, `sales_manager`, `sales_executive`, `inventory_manager`, `purchase_manager`, `purchase_executive`, `store_manager`, `customer_care`, `technician`, `employee`, `readonly_user`). Update `hr.scope.ts`/`payroll.service.ts` role-code drift and grant self-service `attendance.create` / `leave.*` / `payslips.read` where needed.
- **Database:** Reuse `user_sessions` (extend with refresh token hash & device ID), extend `sites` (`lat/lng/geofence_radius_meters`), extend `notification_user_devices` (`device_id`, `os_version`, `device_model`), and add only two targeted new tables: **`action_location_events`** (unified task/visit/attendance GPS & mock telemetry) and **`mobile_idempotency_keys`** (offline retry safety). Add `company_announcements` / `hr_employee_requests` only if in product scope.
- **Location:** Enforce **foreground-only, explicit action-button capture** (`ATTENDANCE_CHECK_IN/OUT`, `VISIT_CHECK_IN`, `TASK_START`, `TASK_COMPLETION`, `VISIT_CHECK_OUT`) with accuracy, `capturedAt`, Haversine site distance check, and `isMockLocation` audit flagging.
- **Offline:** Implement `expo-sqlite` local cache + FIFO `sync_queue` with photo compression (`<500KB` or updated server limit), strict upload-before-mutation order, server-backed `Idempotency-Key`, and explicit **"Pending Sync — Unverified"** UI until server `2xx`.

---

## 5. Summary of Security Findings (`MOBILE_SECURITY_AUDIT.md`)

- **Critical (`2`):**
  1. Unscoped commercial documents & PDFs exposed to `employee`/`technician` via `documents.read` (`documents.service.ts`).
  2. `media` signed-url & registration authorization bypasses (`media.service.ts`: non-confidential `/signed-url` has zero entity check; `task` confidential files skip `tasks.scope`; `employee_documents.verify` bypasses all modules; `registerUploadedAsset` lacks entity/signature verification).
- **High (`6`):**
  1. Exit request deletion IDOR (`DELETE /hr/exits/:exitId` under `exit.create` without ownership check).
  2. Task checklist update IDOR (`PATCH /tasks/checklist-items/:itemId`).
  3. Task material consume/return IDOR (`POST /tasks/materials/:requestId/consume-return`).
  4. Unscoped company expenses (`GET /finance/expenses` ignores `finance.scope.ts`).
  5. DMS ACL & share revocation IDOR (`dms.service.ts:533, 583`).
  6. Missing mobile JSON token response on `POST /auth/login`.
- **Medium (`7`):** Unscoped `tasks/complaints`, `tasks/schedules`, and task dashboard/reports; unscoped `crud-ops` customer/CRM sub-resource mutations; missing team-boundary check on manager attendance/leave approvals; `hr.scope.ts`/`payroll.service.ts` role-code drift; password-reset dynamic policy bypass + `503` email oracle; `100/15m` per-IP CGNAT rate limit; iOS push hardcoded out in `notification-dispatcher.service.ts:330`.
- **Low (`3`):** Incomplete `SENSITIVE_KEYS` audit redaction; `passwordChangedAt` unupdated; `audit_logs.user_agent`/`module` unpopulated.

---

## 6. Consolidated Required Backend & Database Changes

### Required Backend Changes (Pre-Mobile & Hardening)
1. **Security Hardening (Immediate):** Patch all 2 Critical + 5 High IDORs (`documents`, `media`, `hr/exits`, `tasks/checklist-items`, `tasks/materials/consume-return`, `finance/expenses`, `dms/permissions|shares`), scope `tasks/complaints` & `tasks/schedules`, add team-scope guard on manager leave/attendance approvals, fix role-code drift in `hr.scope.ts` & `payroll.service.ts`.
2. **Mobile Auth & Refresh:** Add opt-in mobile JSON `accessToken` + rotating `refreshToken` + `employee` metadata on `/auth/login`, add `POST /auth/refresh`, support phone/employeeCode login, and record `deviceType`/`deviceLabel` in `user_sessions`.
3. **Mobile Push Activation:** Fix `inArray(platform, ['android', 'ios'])` in `notification-dispatcher.service.ts:330`, add direct Expo Push / FCM / APNs provider support in `notification-providers.ts`, and route `tasks.scope.ts` events through `dispatchDomainEvent` with `entityId` deep links.
4. **Attendance, Task, AMC & Self-Service APIs:**
   - Add `/dashboard/my`, `PATCH /hr/me`, `/attendance/me/today`, `/attendance/me/check-in|out`, `/finance/expenses/my`, `/payroll/my-structure|advances|loans`, `GET /amc/visits/:visitId`, `GET /customers/sites/:id`, `GET /customers/elevators/:id`, and Visit Service Report PDF generation.
   - Fix half-day leave check-in collision, `reviewCorrectionRequest` metrics calculation, `generateDueRecurringAndAmcTasks` scheduling & `linked_task_id` sync, and `tasks -> amc_visits` completion/confirmation/verification sync.
   - Add `Idempotency-Key` middleware, client `capturedAt` timestamp validation, `accuracyMeters` / `isMockLocation` telemetry, `updatedAfter` delta filtering, and `GET/PATCH/DELETE` comments.
   - Raise or configure image upload limit (`>= 2 MB` or enforce deterministic Expo compression `< 500 KB`) and adjust rate limiter to user-keyed + CGNAT-safe limits.

### Required Database Changes (Additive Drizzle Migration)
1. `user_sessions`: add `refresh_token_hash`, `refresh_expires_at`, `device_id`.
2. `sites`: add `latitude`, `longitude`, `geofence_radius_meters`.
3. `notification_user_devices`: add `device_id`, `os_version`, `device_model` + deduplication index.
4. New table `action_location_events`: unified action-based GPS & mock-location audit table.
5. New table `mobile_idempotency_keys`: offline mutation deduplication table.
6. Optional tables (subject to scope confirmation): `company_announcements` (+ `announcement_reads`), `hr_employee_requests`.

---

## 7. Dependencies, Blockers & Risks

| Risk / Blocker | Impact | Mitigation |
|---|---|---|
| **Unpatched IDORs before mobile release** | Mobile tokens held on personal phones could access company invoices, expenses, media, or other technicians' tasks | Patch all Critical/High security findings in Phase 2A **before** building mobile endpoints. |
| **Push Provider Credentials (FCM / APNs / Expo)** | Push notifications cannot deliver to backgrounded Android/iOS apps without FCM & APNs setup | Configure Expo Push / FCM v1 / APNs keys early and fix `ios` query bug. |
| **Cloudinary `< 500 KB` Limit** | High-res site photos fail upload (`400`) on cellular networks | Compress/resize photos on Expo client (`expo-image-manipulator`) AND consider raising image limit to `2 MB` in `media.schema.ts`. |
| **Offline Conflict & Clock Skew** | Delayed check-in/out or supervisor reassignment while offline creates inconsistent state | Enforce idempotency keys, server-side `capturedAt` bounds, optimistic locking, and UI `"Pending Sync"` badges. |
| **Incomplete Site Coordinates** | Existing `sites` lack `lat/lng`, making geofencing advisory initially | Make geofence check soft-warn (`site_coords_missing`) until Ops populates building coordinates. |

---

## 8. Recommended Phase-Wise Implementation Roadmap

1. **Phase 2A — Backend Security Hardening & RBAC Alignment (Prerequisite Blocker Removal):**
   - Fix Critical/High IDORs (`documents`, `media`, `hr/exits`, `tasks/checklist-items`, `tasks/materials`, `finance/expenses`, `dms`, `complaints`, `schedules`), role-code drift (`hr.scope.ts`, `payroll.service.ts`), and align employee/manager self-service permissions.
2. **Phase 2B — Database & Core Mobile API Foundations:**
   - Apply additive Drizzle migration (`user_sessions`, `sites`, `notification_user_devices`, `action_location_events`, `mobile_idempotency_keys`).
   - Implement opt-in mobile Bearer + refresh rotation (`/auth/login`, `/auth/refresh`), `Idempotency-Key` middleware, `ios`+`android` push fix + Expo/FCM provider, `/dashboard/my`, `/hr/me`, `/attendance/me/*`, `GET /amc/visits/:id`, `tasks <-> amc_visits` sync, and `generateDueRecurringAndAmcTasks` scheduler.
3. **Phase 2C — Optional Product Scope APIs:**
   - Announcements, General HR Requests, Self-Service Loans/Advances, and Visit Service Report PDF generator (confirm scope before creating tables).
4. **Phase 3 — Expo App Foundation (`apps/employee-mobile`):**
   - Monorepo Expo workspace consuming `@revotek/shared`, `expo-secure-store` auth & token refresh, force-password-change, role-based navigation, push registration, and offline SQLite + sync queue engine.
5. **Phase 4 — Core Employee Self-Service Screens:**
   - Home Dashboard, Profile, Attendance (GPS check-in/out + corrections), Leave (apply/balance/approvals), Payslips PDF, HR/DMS Documents, Notifications, My Expenses, Guidance Center.
6. **Phase 5 — Field Technician & AMC Execution Screens:**
   - My Tasks & AMC Visits Today, Site Arrival Check-In (`VISIT_CHECK_IN`), Start Work (`TASK_START`), Elevator Checklist + Compressed Photo Evidence, Material Requests, Customer Sign-Off + Feedback, Complete & Check-Out (`TASK_COMPLETION` / `VISIT_CHECK_OUT`), Offline Sync Queue Viewer.
7. **Phase 6 — End-to-End QA, Security Penetration Testing & Store Release:**
   - Test IDOR boundaries per role, offline airplane-mode queue replay, Android/iOS foreground GPS & mock-location flags, and push deep linking.

---

## Phase 2B Completion Note (2026-12-08)

- **Phase 2A** (Security Hardening & RBAC Fixes) and **Phase 2B** (Database Migration `0034` & Core Mobile API Foundations) are complete and verified.
- Detailed deliverables: `PHASE_2B_IMPLEMENTATION_REPORT.md`, `PHASE_2B_API_DOCUMENTATION.md`, `PHASE_2B_DATABASE_MIGRATION_REPORT.md`, and `PHASE_2B_TEST_REPORT.md`.
- **Gate Status:** Phase 3 (`apps/employee-mobile`) has not started and awaits explicit approval.
