# Revotek Elevators — CRM Management Module Development Progress

**Status:** Complete (All Phases Implemented, Verified & Built)  
**Last Updated:** 2026-12-02

---

## 1. Architecture & Documentation Deliverables
- `docs/CRM_MODULE_AUDIT.md` — Initial gap classification across CRM, Customers, Estimates, AMC, Reports, Notifications, Exports & RBAC.
- `docs/CRM_ARCHITECTURE.md` — System architecture integrating CRM into `@revotek/shared`, `apps/api`, and `apps/admin`.
- `docs/CRM_WORKFLOW.md` — Full lifecycle state flows (Lead Intake → Enquiry → Pipeline Kanban → Quotation → Order Won → Customer 360° → AMC Renewal).
- `docs/CRM_PERMISSION_MATRIX.md` — Role-by-role CRM, Customer, Approval & Setting RBAC matrix (`customer_care`, `sales_executive`, `sales_manager`, `service_manager`, `admin`).
- `docs/CRM_SECURITY.md` — IDOR scoping, quotation status state-machine enforcement, PATCH stage bypass prevention, duplicate checks & immutable activity logs.
- `docs/CRM_DATABASE_SCHEMA.md` — ERD & relational documentation for extended CRM, Customer & Commercial tables.
- `docs/CRM_TEST_REPORT.md` — Final automated test & build verification record.

---

## 2. Database & Shared Contract Changes
- **Shared Schemas & Types (`packages/shared/src/`):**
  - Split CRM contracts cleanly into `crm.enums.ts`, `crm.validators.ts`, `crm.types.ts`, and `crm.schema.ts` covering Leads, Enquiries, Pipeline Opportunities, Follow-ups, Site Visits, Communications, Service Catalogue, AMC Opportunities, Task-Link, Dashboard, 15 CRM Reports, and Settings.
  - Extended `customers/customers.schema.ts` with `CUSTOMER_STATUSES`, full contact/site/elevator fields, and `Customer360Profile` (15-tab model).
  - Extended `documents/documents.schema.ts` with `COMMERCIAL_DOCUMENT_STATUSES`, `ALLOWED_DOCUMENT_STATUS_TRANSITIONS` state machine, and CRM link FKs (`leadId`, `enquiryId`, `opportunityId`, `amcOpportunityId`, `salesEmployeeId`, `validUntil`).
- **Drizzle Schema & Migration (`apps/api/src/db/`):**
  - Extended `schema/crm.ts`, `schema/customers.ts`, `schema/documents.ts`, `schema/tasks.ts`.
  - Added `schema/crm-ops.ts` (`crm_service_catalogue`, `crm_lost_reasons`, `crm_enquiries`, `crm_opportunities`, `crm_opportunity_history`, `crm_site_visits`, `crm_communications`, `crm_amc_opportunities`, `crm_activity_logs`).
  - Generated additive SQL migration `apps/api/src/db/migrations/0022_married_skaar.sql`.
  - Updated `seed/rbac-catalog.ts` with new CRM/Customer permissions and `customer_care` role.

---

## 3. Backend API Modules Implemented (`apps/api/src/modules/`)
- **CRM Module (`modules/crm/`):**
  - `crm.scope.ts`: Role & record ownership IDOR guardrails + immutable `crm_activity_logs` + notifications.
  - `crm.repository.ts`, `crm-ops.repository.ts`, `crm-analytics.repository.ts`, `crm.service.ts`, `crm.controller.ts`, `crm.routes.ts`: Full REST endpoints for Dashboard, 15 Reports, Settings, Lead Sources, Service Catalogue, Leads (+ 11-tab `/detail`, `/assign`, `/stage`), Enquiries, Pipeline Opportunities (with Order Confirmation Won guard & Lost reason guard), Follow-ups (with next follow-up chaining), Site Visits, Communications, Task Linking (`/crm/tasks`), and AMC Renewal Sync & Tracking.
- **Commercial Documents (`modules/documents/`):**
  - Enforced `documents.create` route minimum, `estimates.approve` / `invoices.approve` permission check on approval/issuance transitions, and `ALLOWED_DOCUMENT_STATUS_TRANSITIONS` state machine in `documents.service.ts`; persisted CRM links in `documents.repository.ts`.
- **Customers 360° (`modules/customers/`):**
  - Added `GET /api/v1/customers/:customerId/profile` querying all 15 lifecycle tabs in `getCustomer360Profile`.
  - Hardened `convertLeadToCustomerTransaction` with existing-customer linking, duplicate phone check, `'lost'`/`'not_interested'` guard, site creation, and optional Won Opportunity creation; added primary-contact reset & audit logging on `createContact`.
- **CRUD Ops, Exports, Reports, Dashboard & Notifications:**
  - Hardened `PATCH /crm/leads/:leadId` in `crud-ops.service.ts` against stage bypasses and added IDOR scope verification + extended Customer/Contact/Site/Elevator fields.
  - Upgraded `record-export.service.ts` (Lead & Customer PDF/Excel with CRM access scoping and linked tables), `reports.repository.ts` (`crm` and `sales` analytics), `dashboard.repository.ts` (open pipeline value), and `notifications.repository.ts` (overdue CRM follow-up & AMC renewal opportunity reminders).

---

## 4. Admin Web Panel UI (`apps/admin/src/`)
- **`features/crm/`:**
  - `CrmDashboardView.tsx` (`/crm/dashboard`): Live database KPIs, preset/date/employee/department/source/stage/type filters, and employee follow-up accountability table.
  - `CrmLeadsPage.tsx` (`/crm/leads`, `/crm/lost`): Extended Lead capture/edit modal with duplicate override toggle, priority & segment filters, row quick actions, and 11-tab `LeadDetailModal.tsx`.
  - `CrmEnquiriesPage.tsx` (`/crm/enquiries`): Detailed elevator enquiry intake, stage tracking, and one-click conversion to Sales Pipeline Opportunity.
  - `CrmPipelineBoard.tsx` (`/crm/pipeline`, `/crm/opportunities`): Drag-and-drop 10-stage Kanban Pipeline + List toggle, weighted forecast, Lost Reason modal, and Order Confirmation Won modal.
  - `CrmSiteVisitsPage.tsx` (`/crm/site-visits`): Site inspection scheduler, observation notes, and HTML Inspection Report download.
  - `CrmAmcRenewalsPage.tsx` (`/crm/amc-renewals`): Sync Expiring AMCs + AMC Sales Renewal tracking.
  - `CrmCommunicationsPage.tsx` (`/crm/communications`): Central communication timeline log.
  - `CrmReportsPage.tsx` (`/crm/reports`): 15 analytical CRM reports with Excel/CSV export.
  - `CrmSettingsPage.tsx` (`/crm/settings`): Lead Sources, Elevator Service Catalogue, and Duplicate/Alert Rules.
- **`features/customers/`:**
  - `Customer360Modal.tsx` & `CustomersPage.tsx`: 15-tab Customer 360° dossier modal and extended Customer management form.
- **`config/navigation.ts` & `App.tsx`:** Wired all CRM sidebar links, permissions, and routes cleanly.
