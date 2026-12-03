# Customer Management Module Integrations

| ERP Module | Integration Mechanism | Source of Truth |
| :--- | :--- | :--- |
| **CRM & Leads** | `customers.source_lead_id`, `convertLeadToCustomerTransaction` (prevents duplicate customers/sites), linked `crm_enquiries`, `crm_opportunities`, `lead_follow_ups`, `crm_communications` | CRM module for pre-sale leads/deals; Customer module owns converted customer account |
| **Sites & Elevators** | `sites.customer_id -> customers.id`, `elevators.site_id -> sites.id`, `customer_contacts.site_id -> sites.id` | Shared Customer/Site/Elevator tables |
| **AMC Contracts & Visits** | `amc_contracts.customer_id`, `amc_contract_elevators`, `amc_visits` joined into Customer 360° & Dashboard without duplicate records | AMC module (`apps/api/src/modules/amc/`) |
| **Quotations, Orders, Invoices & Payments** | `commercial_documents.customer_id` (`estimate`, `contract`, `work_order`, `invoice`, `receipt`) & `customer_payments.customer_id` summarized into Financial KPIs & Invoices/Payments tabs | Documents & Finance modules (`documents/`, `finance/`) |
| **Service Complaints & Field Tasks** | `service_complaints.customer_id`, `tasks.customer_id`, `elevator_service_history` surfaced in Customer 360°, Service Dashboard & Reports | Complaints & Tasks modules (`tasks/`) |
| **Media & Cloudinary** | `customer_documents.media_asset_id -> media_assets.id` using `POST /media/signature` + `GET /media/:id/signed-url` | Media module (`apps/api/src/modules/media/`) |
| **Exports & Reports** | `record-export.service.ts` (`customer`, `site`, `elevator`, `service_history`) + `reports.repository.ts` (`domain: 'customers'`) | Shared Export & Reporting engines |
| **Notifications** | `notifications.repository.ts` (`customer` alerts for status changes, overdue follow-ups, AMC expiry, invoice dues, doc expiry) | Notifications module |
