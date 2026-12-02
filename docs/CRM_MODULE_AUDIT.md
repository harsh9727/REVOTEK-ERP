# Revotek Elevators ERP — CRM Management Module Audit & Gap Analysis

**Audit Date:** 2026-12-02  
**Auditor:** Revotek ERP Architecture & Security Audit  
**Scope:** Existing `crm`, `customers`, `documents` (Estimates/Quotations/Contracts/Invoices), `amc`, `tasks`, `service_complaints`, `dashboard`, `reports`, `exports`, `notifications`, and `rbac-catalog.ts` modules.

---

## 1. Executive Summary & Feature Classification

| Module / Feature | Classification | Current Reality & Key Gaps |
|---|---|---|
| Lead Management (`leads`, `lead_sources`) | `Partially Implemented` | `leads` and `lead_sources` exist with basic CRUD, stage update, and exact phone+building duplicate check. Missing extended lead fields (priority, WhatsApp, alt phone, address/area/state/PIN, expected closing date, internal remarks), configurable duplicate policy, lead history/audit timeline, notes UI, lead-to-opportunity/quotation linkage, and `sales_executive` IDOR ownership scoping. `PATCH /crm/leads/:id` bypasses `lostReason` guard. |
| Lead Sources Management (`lead_sources`) | `Fully Implemented` (Basic) | CRUD and safe deletion exist (`CrmSourcesPage.tsx`). Missing custom default seeding (`Website`, `Google Business Profile`, `Justdial`, `IndiaMART`, `Facebook`, `Instagram`, `WhatsApp`, `Phone Call`, `Reference`, `Existing Customer`, `Walk-in`, `Advertisement`, `Other`). |
| CRM Dashboard | `Partially Implemented` | `dashboardRepository.getCrmMetrics()` only returns `totalLeads`, `newInquiries`, and raw `stageBreakdown`. Missing date-range & employee/source/customer-type filters, enquiry stats, quotation/sales conversion stats, overdue follow-ups, and AMC pipeline KPIs. |
| Enquiry Management | `Not Implemented` | Currently merged loosely with `leads` (`Leads & Inquiries` page). No independent `crm_enquiries` entity for multi-enquiry customers, building specs (floors, elevators count, capacity, speed), or enquiry workflow. |
| Sales Pipeline & Opportunity Management | `Partially Implemented` | `/crm/pipeline` reuses `CrmLeadsPage` table with 7 stage cards. Missing Kanban drag-and-drop board, independent `crm_opportunities` entity (probability %, deal value, competitor info, expected revenue, ageing), and win/order confirmation guard. |
| Follow-up & Reminder Management (`lead_follow_ups`) | `Partially Implemented` | Basic `lead_follow_ups` table exists for leads only. Missing enquiry/opportunity/customer linkage, Today/Upcoming/Overdue views, Reschedule/Cancel statuses, discussion summary + customer response + next follow-up chaining, and notifications. |
| Customer Management (`customers`, 360° View) | `Partially Implemented` | Basic table CRUD + edit modal exist. Missing customer status (`potential`, `active`, `inactive`, `on_hold`, `blacklisted`), PAN, account manager, communication address, PIN, and 15-tab Customer 360° profile aggregating contacts, sites, elevators, enquiries, opportunities, quotes, orders, AMC, complaints, tasks, payments, docs, follow-ups, and timeline. |
| Contact Person Management (`customer_contacts`) | `Partially Implemented` | Basic customer contact CRUD exists. Missing alternate phone, WhatsApp, preferred method, department, site responsibility, contact status, `isPrimary` uniqueness enforcement, and audit log on `createContact`. |
| Site & Building Management (`sites`) | `Partially Implemented` | `sites` exists with address/city/state/floors. Missing building type, area, building count, site contact person/phone, site status, and site visit/inspection/document/photo history view. |
| Elevator Management & CRM Requirements | `Partially Implemented` | `elevators` & `elevator_service_history` exist. Missing elevator brand, speed, current condition, existing maintenance provider, and CRM sales requirement tracking without duplication. |
| Sales Service Catalogue | `Not Implemented` | No configurable service catalogue (`crm_service_catalogue`) linked to CRM opportunities or estimates. |
| Site Visit & Sales Inspection | `Not Implemented` | No `crm_site_visits` scheduling, visit purpose/types, technical observations, photos, or Site Visit PDF report. |
| Quotation / Estimate Integration (`commercial_documents`) | `Partially Implemented` / `Security Missing` | `commercial_documents` (`estimate`) supports line-item GST pricing and PDF generation, but lacks lead/enquiry/opportunity/AMC links, quote-to-contract/invoice workflow, and **critical RBAC gap**: `POST /documents/:documentId/status` only requires `documents.read` and lacks state-machine transitions. |
| AMC Sales & Renewal CRM (`amc_contracts`) | `Partially Implemented` | AMC contracts and renewal exist, but no dedicated AMC renewal sales opportunity pipeline (existing provider, expiry tracking, quote/negotiation tracking, renewal conversion analytics). |
| Customer Communication History | `Not Implemented` | No centralized `crm_communications` timeline (`Phone Call`, `WhatsApp`, `Email`, `Meeting`, `Site Visit`, `Internal Note`). |
| Lead Conversion & Lost Reason Analysis | `Partially Implemented` | `POST /customers/convert-lead/:leadId` converts lead -> customer/contact/site in TX, but skips duplicate customer phone check, allows converting `lost` leads, and cannot link to an existing customer. `lost` report & competitor analysis are missing. |
| Task & Notification Integration | `Backend Missing` | `tasks` has no FK to `leads`/`enquiries`/`opportunities`/`followups`/`amc_renewal` (only `customers`/`sites`/`elevators`/`complaints`). No event-driven CRM notifications exist. |
| CRM Reports & Exports | `Partially Implemented` | `/crm/reports` shows stage cards; `reportsRepository` (`crm`, `sales`, `amc`) silently caps at 200 rows; `record-export.service.ts` omits assigned employee, lost reason, quotes, tasks, and AMC links on `lead`/`customer` exports. |
| CRM Security, RBAC & Audit History | `Security Missing` | No `sales_executive` / `customer_care` role scoping (IDOR across all leads/follow-ups), `customers.update` permission unused (`crud-ops` uses `.create`), `documents/:id/status` accepts `documents.read`, `customer_care` role absent from `rbac-catalog.ts`, and CRM activity log lacks immutable history table. |

---

## 2. Existing Database Tables & Integration Points Audited

- **CRM (`apps/api/src/db/schema/crm.ts`):** `lead_sources`, `leads`, `lead_follow_ups`.
- **Customers (`apps/api/src/db/schema/customers.ts`):** `customers`, `customer_contacts`, `sites`, `elevators`, `elevator_service_history`.
- **Documents (`apps/api/src/db/schema/documents.ts`):** `commercial_documents` (`estimate`, `contract`, `invoice`, `receipt`, `work_order`, `service_report`), `commercial_document_items`.
- **AMC (`apps/api/src/db/schema/amc.ts`):** `amc_contracts`, `amc_contract_elevators`, `amc_visits`.
- **Tasks & Complaints (`apps/api/src/db/schema/tasks.ts`, `tasks-field.ts`):** `tasks`, `service_complaints` (just added in Task & Field Service module — CRM will reuse directly!).
- **Finance (`apps/api/src/db/schema/finance.ts`):** `customer_payments`.
- **Notifications, Media & Audit:** `notifications`, `media_assets`, `audit_logs`.

---

## 3. Critical Security & Data Integrity Weaknesses Found

1. **Broken Object-Level Authorization (IDOR) on CRM:** `GET /crm/leads`, `GET /crm/leads/:id`, `PATCH /crm/leads/:id`, `GET /crm/follow-ups` have no ownership check — `sales_executive` can view/modify leads assigned to other sales executives.
2. **Broken Access Control on Document Status (`POST /documents/:id/status`):** Route uses `requirePermission('documents.read')` and no state-machine transition check (`draft` could be moved arbitrarily).
3. **Stage Bypass on `PATCH /crm/leads/:id`:** Direct `stage` edit in `crud-ops.service.ts` bypasses `lostReason` enforcement and allows setting a converted lead to `lost`.
4. **Duplicate Customer Risk in Lead Conversion:** `convertLeadToCustomerTransaction` does not check `customers.primary_phone` / existing customer link before inserting a new customer.
5. **Race-Prone Numbering & Missing Indexes/FKs:** `LEAD-XXXX`, `CUST-XXXX`, `SITE-XXXX`, `ELV-XXXX` use `count(*) + 1`; `leads.converted_customer_id` lacks an explicit FK constraint.

---

## 4. Phased Implementation Plan

1. **Architecture, Docs & Schema Extensions (`docs/CRM_*.md`, `packages/shared/src/crm`, `apps/api/src/db/schema/crm.ts` + `crm-ops.ts`, `customers.ts`, `documents.ts`, `tasks.ts`, `rbac-catalog.ts`, Drizzle migration `0022`):** Reuse `customers`, `sites`, `elevators`, `commercial_documents`, `amc_contracts`, `tasks`, `service_complaints`, `notifications`, `media_assets`, and add normalized CRM entities (`crm_enquiries`, `crm_opportunities`, `crm_opportunity_history`, `crm_site_visits`, `crm_communications`, `crm_service_catalogue`, `crm_lost_reasons`, `crm_amc_opportunities`, `crm_activity_logs`).
2. **Backend CRM Engine (`apps/api/src/modules/crm/`):** `crm.scope.ts` (IDOR scoping), `crm.repository.ts`, `crm-ops.repository.ts`, `crm-analytics.repository.ts`, `crm.service.ts`, `crm.controller.ts`, `crm.routes.ts`, plus security hardening in `documents.routes.ts`/`documents.service.ts` and enhanced `customers` 360° profile + duplicate-safe lead conversion + task/estimate/AMC/notification integration.
3. **Admin UI (`apps/admin/src/features/crm/` & `customers/`):** Full 14-item CRM sidebar (`CRM Dashboard`, `Leads`, `Enquiries`, `Sales Pipeline`, `Opportunities`, `Follow-ups`, `Site Visits`, `Customers`, `Contacts`, `Customer Sites`, `AMC Renewals`, `Communication History`, `CRM Reports`, `CRM Settings`), Kanban drag-and-drop Pipeline, 11-tab Lead Detail workspace, 15-tab Customer 360° Profile, Site Visit PDF report, and comprehensive tests.
