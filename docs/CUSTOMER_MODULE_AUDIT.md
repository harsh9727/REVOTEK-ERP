# Revotek Elevators — Existing Customer Management Module Audit

**Audit Date:** 2026-12-03  
**Scope:** Full repository inspection across `packages/shared`, `apps/api`, `apps/admin`, Drizzle schemas/migrations, RBAC catalog, media uploads, exports, reports, and notifications.

---

## 1. Executive Classification Matrix

| Capability / Area | Classification | Existing Evidence & Key Gaps |
| :--- | :--- | :--- |
| **Customer Master CRUD** | **Partially Implemented** | `customers.routes.ts` (`GET/POST /customers`), `crud-ops.routes.ts` (`GET/PATCH/DELETE /:customerId`). Missing: `customerStatus` list filter, duplicate checks on GSTIN/PAN/Company, `sameAsBillingAddress`, `customer_category`, `country`, `registrationDate`, `alternateEmail`. |
| **Customer Dashboard** | **Backend Missing** | `dashboard.repository.ts` only computes a single `totalCustomers` count. No `/customers/dashboard` KPIs for sites/elevators/AMC/financials/service visits/city distribution. |
| **Customer Status Workflow & History** | **Database Missing** | `customerStatusEnum` exists (`potential`, `active`, `inactive`, `on_hold`, `blacklisted`), but no `customer_status_history` table, no transition validation/remarks requirement, and no blacklist-restricted endpoint. |
| **Archive & Restore Customer** | **Partially Implemented** | Soft delete (`deletedAt` + `isActive = false`) exists in `crud-ops.service.ts:safeDeleteCustomer`, but `archiveReason`/`isArchived`, archived filtering, and `POST /:id/restore` are missing. |
| **Multiple Contact Persons** | **Partially Implemented** | `customer_contacts` table & routes exist, `createContact` clears prior `isPrimary`, but `updateContact` does NOT unset `isPrimary`, `site_id` lacks a FK, `GET /contacts` is unpaginated, and UI omits extended fields. |
| **Multiple Sites & Buildings** | **Partially Implemented** | `sites` table has `buildingName`, `buildingType`, `buildingsCount`, `floorsCount`, but UI form omits them (and resets `postalCode`/`state` on edit); no duplicate site check, no site archive/restore, no site photos/documents links, unpaginated list. |
| **Elevator Management Integration** | **Partially Implemented** | `elevators` & `elevator_service_history` exist, but UI omits `brand`, `speedMps`, `currentCondition`, `existingMaintenanceProvider`, `warrantyStartDate`, `controllerDetails`, `technicalRemarks`; `ServiceHistoryPage` edit loses `technicianEmployeeId`; unpaginated list. |
| **Customer 360° Profile** | **Partially Implemented** | `GET /customers/:customerId/profile` & `Customer360Modal.tsx` expose 15 tabs. Missing 4 tabs (dedicated Basic Info, Invoices, Documents, separate Communication vs Activity Timeline), tab-level RBAC gating, financial totals card, and inline quick actions. |
| **AMC & Contract Integration** | **Partially Implemented** | `amc_contracts`, `amc_contract_elevators`, `amc_visits` integrated cleanly in AMC module and summarized in Customer 360; lacks AMC visit tab & AMC status summary/filtering on Customer table/dashboard. |
| **Financial & Payment Integration** | **Partially Implemented** | `commercial_documents` (invoices/receipts) and `customer_payments` (`RCPT-XXXX`) exist. However `finance.routes.ts` gates `POST /customer-payments` behind `expenses.approve`, list endpoints lack `customerId` filter/pagination, and Customer 360 merges Orders & Invoices without financial KPI totals. |
| **Customer Documents (Cloudinary)** | **Database Missing / Security Missing** | `media_assets` & Cloudinary signed URLs exist, but `MEDIA_CATEGORIES` lacks `customer_document`/`site_photo`/`site_document`/`elevator_document`, no `customer_documents` table with expiry/confidential flags, and `media.service.ts` lacks customer/site ACL checks. |
| **Complaints, Tasks & Service History** | **Partially Implemented** | `service_complaints`, `tasks`, and `elevator_service_history` are linked by `customerId` and displayed in 360°, though complaint KPI breakdown and upcoming AMC visits aren't shown on Customer Dashboard. |
| **Communication & Follow-up** | **Partially Implemented** | `crm_communications` and `lead_follow_ups` integrated cleanly and surfaced in 360°, needs inline add/schedule from Customer 360 and separation from audit timeline. |
| **Customer Activity Timeline** | **Partially Implemented** | `audit_logs` + `crm_activity_logs` are merged in `getCustomer360Profile`, but no dedicated `customer_activity_logs` explorer or automatic logging for contact/site/status/document actions in one chronological feed. |
| **Table Filters, Search & Bulk Actions** | **Partially Implemented** | `DataTable.tsx` already supports right-side `FilterDrawer`, debounced search, column visibility, and checkbox row selection (`bulkActions`), but `CustomersPage` only uses 3 basic filters, doesn't wire `bulkActions`, and lacks Active/Inactive preset views. |
| **Individual Customer PDF & Excel Export** | **Security Missing** | `record-export.service.ts` supports `customer` PDF/XLSX, but checks `customers.read` instead of `customers.export` and performs zero PII/GSTIN/PAN/financial masking. |
| **Bulk Operations API** | **Not Implemented** | No backend/frontend bulk status, bulk account manager assignment, bulk archive, or bulk export endpoints. |
| **Customer Reports & Notifications** | **Not Implemented / Partially Implemented** | `'customers'` missing from `REPORT_DOMAINS` (`reports.repository.ts`), `notificationCategoryEnum` lacks `'customer'`, and notifications omit customer status/doc-expiry/pending-follow-up triggers. |
| **Security & RBAC Scoping** | **Security Missing** | No `customers.scope.ts` (IDOR vulnerability allowing technicians/sales execs to view all customers & financial data); `crud-ops.routes.ts` allows `customers.create` to trigger `PATCH`/`DELETE`; `accountant` lacks `customers.read`; legacy `'admin'`/`'super_admin'` role mismatches in code vs `system_admin`. |

---

## 2. Reusable Existing Assets Identified (No Duplication)
- `customers`, `customer_contacts`, `sites`, `elevators`, `elevator_service_history` (`apps/api/src/db/schema/customers.ts`)
- `amc_contracts`, `amc_contract_elevators`, `amc_visits` (`amc.ts`)
- `commercial_documents`, `commercial_document_items` (`documents.ts`)
- `customer_payments` (`finance.ts`)
- `service_complaints`, `tasks`, `task_site_visits` (`tasks-field.ts`, `tasks.ts`)
- `crm_enquiries`, `crm_opportunities`, `crm_communications`, `lead_follow_ups` (`crm.ts`, `crm-ops.ts`)
- `media_assets`, Cloudinary upload/signed-download pipeline (`apps/api/src/modules/media/`, `apps/admin/src/lib/media/cloudinary-upload.ts`)
- `record-export.service.ts` + `record-export-pdf.ts`
- `DataTable`, `DataTableFilterDrawer`, `ActiveFilterChips`, `ConfirmDeleteDialog`, `FormFields`, `useRecordDownload` (`apps/admin/src/components/shared/`)

---

## 3. Non-Destructive Upgrade Strategy
All extensions will be strictly additive:
1. New columns on `customers`, `customer_contacts`, `sites`, and `elevators` (all nullable or defaulted).
2. Additive enums/values (`customer_type`, `media_category`, `notification_category`) and 4 new customer tables (`customer_addresses`, `customer_status_history`, `customer_documents`, `customer_activity_logs`).
3. New `customers.scope.ts` for strict backend IDOR protection, field masking, and permission-filtered Customer 360° / Export payloads.
4. Full preservation of existing routes (`/api/v1/customers`, `/api/v1/customers/convert-lead/:leadId`, etc.) and backward compatibility with `customers.test.ts` and `App.test.tsx`.
