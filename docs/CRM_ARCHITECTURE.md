# Revotek Elevators ERP — CRM Management Module Architecture

**Last Updated:** 2026-12-02  
**Status:** Design & Active Implementation  
**Scope:** End-to-End Customer Lifecycle (`Lead → Enquiry → Qualification → Follow-up → Site Visit → Quotation → Negotiation → Order Confirmation → Customer Conversion → AMC / Renewal`)

---

## 1. Architectural Strategy (Reuse First, Zero Duplication)

- **Shared Contracts (`packages/shared/src/crm/`):** Split cleanly into `crm.enums.ts`, `crm.validators.ts`, `crm.types.ts`, and barrel `crm.schema.ts` (preserving all existing exported names like `LEAD_STAGES`, `createLeadSchema`, `LeadItem`, etc.).
- **Normalized PostgreSQL Schema (`apps/api/src/db/schema/`):**
  - Extend `crm.ts` (`leads`, `lead_sources`, `lead_follow_ups`) with full customer-journey fields (`whatsapp_number`, `alternate_phone`, `customer_type`, `address`, `area`, `state`, `postal_code`, `department_id`, `priority`, `expected_closing_date`, `internal_remarks`, FK to `customers`, multi-target follow-up linkage).
  - Add `crm-ops.ts`: `crm_enquiries`, `crm_opportunities`, `crm_opportunity_history`, `crm_site_visits`, `crm_communications`, `crm_service_catalogue`, `crm_lost_reasons`, `crm_amc_opportunities`, `crm_activity_logs`.
  - Extend `customers.ts` (`customers`, `customer_contacts`, `sites`, `elevators`) with customer status (`potential | active | inactive | on_hold | blacklisted`), PAN, account manager, communication address, site contact/building type, elevator brand/speed/condition/existing AMC provider.
  - Extend `documents.ts` (`commercial_documents`) with `lead_id`, `enquiry_id`, `opportunity_id`, `amc_opportunity_id`, `valid_until`, `sales_employee_id`, `viewed_at`, `revision_of_document_id`, and `'negotiation' | 'accepted' | 'rejected' | 'expired' | 'revised'` statuses.
  - Extend `tasks.ts` (`tasks`) with `lead_id`, `enquiry_id`, `opportunity_id`, `follow_up_id`, `crm_site_visit_id`, `amc_opportunity_id` so CRM-created tasks reuse the unified Task Management engine cleanly without duplication!
- **Backend Modules (`apps/api/src/modules/crm/`):**
  - `crm.scope.ts`: RBAC & record-level ownership (`sales_executive`, `customer_care`, `department_manager`, `sales_manager`, `service_manager`, `accountant`, `ceo_super_admin`).
  - `crm.repository.ts`: Lead Sources, Leads (duplicate-guarded, history, conversion to Customer/Opportunity), Enquiries, Opportunities & Pipeline stage tracking.
  - `crm-ops.repository.ts`: Follow-ups (Lead/Enquiry/Opportunity/Customer + completion chaining), Site Visits & PDF inspection data, Customer Communications, Service Catalogue, AMC Renewal Opportunities, Lost Reasons, and Customer 360° bundle.
  - `crm-analytics.repository.ts`: Live PostgreSQL CRM Dashboard + 30+ CRM/Lead/Sales/Enquiry/Follow-up/Customer/AMC reports.
  - Security fixes in `documents.routes.ts` / `documents.service.ts` (`status` route requires proper write/approve permissions + state-machine enforcement) and `crud-ops` (`customers.update`, `leads.update` stage guard).
- **Frontend Modules (`apps/admin/src/features/crm/` & `customers/`):**
  - Unified 14-item CRM sidebar covering Dashboard, Leads, Enquiries, Sales Pipeline (Kanban + List), Opportunities, Follow-ups, Site Visits, Customers (with 15-tab 360° profile), Contacts, Customer Sites, AMC Renewals, Communication History, CRM Reports, and CRM Settings.
