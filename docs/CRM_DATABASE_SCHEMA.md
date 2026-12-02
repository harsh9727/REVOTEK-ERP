# Revotek Elevators ERP — CRM Database Schema Reference

**Last Updated:** 2026-12-02  
**Migration:** `0022_crm_complete_module` (additive, zero destructive drops)

---

## 1. Extended Existing Tables

- **`leads` (`apps/api/src/db/schema/crm.ts`):** Added `lead_date`, `lead_name`, `alternate_phone`, `whatsapp_number`, `customer_type`, `address`, `area`, `state`, `postal_code`, `interested_service`, `expected_closing_date`, `department_id` (FK `departments`), `priority`, `internal_remarks`, FK on `converted_customer_id` (`customers`), `converted_opportunity_id`, extended `lead_stage` enum values.
- **`lead_follow_ups`:** Added `enquiry_id`, `opportunity_id`, `customer_id`, `follow_up_time`, `communication_method`, `discussion_summary`, `customer_response`, `next_follow_up_date`, `next_follow_up_time`, `remarks`, and extended `follow_up_type` & `follow_up_status` enums.
- **`customers`, `customer_contacts`, `sites`, `elevators` (`customers.ts`):** Added `customer_status`, `pan`, `whatsapp_number`, `alternate_phone`, `communication_address`, `postal_code`, `account_manager_employee_id`, `customer_source`; contact `department`, `alternate_phone`, `whatsapp_number`, `preferred_method`, `site_id`, `is_active`, `remarks`; site `building_name`, `building_type`, `area`, `buildings_count`, `contact_person`, `contact_phone`, `remarks`; elevator `brand`, `speed_mps`, `current_condition`, `existing_maintenance_provider`, `amc_status`.
- **`commercial_documents` (`documents.ts`):** Added `lead_id`, `enquiry_id`, `opportunity_id`, `amc_opportunity_id`, `valid_until`, `sales_employee_id`, `viewed_at`, `revision_of_document_id`, and CRM quote statuses (`negotiation`, `accepted`, `rejected`, `expired`, `revised`).
- **`tasks` (`tasks.ts`):** Added `lead_id`, `enquiry_id`, `opportunity_id`, `follow_up_id`, `crm_site_visit_id`, `amc_opportunity_id`.

## 2. New Normalized CRM Tables (`apps/api/src/db/schema/crm-ops.ts`)

1. **`crm_service_catalogue`**: Configurable Revotek elevator services (installation, AMC, repair, modernization, breakdown, inspection, replacement, spare parts).
2. **`crm_lost_reasons`**: Configurable lost reason categories.
3. **`crm_enquiries`**: Independent multi-enquiry tracking (`ENQ-XXXX`, building specs, floors, elevator count, capacity, speed, status workflow, lead & customer links).
4. **`crm_opportunities` & `crm_opportunity_history`**: Deal value, probability %, pipeline stage, expected closing date, competitor info, lost reason, order confirmation ref, stage transition history.
5. **`crm_site_visits`**: Sales/technical site visits (`VIS-XXXX`, linked lead/enquiry/customer/site, purpose, observations, required work, estimated material, photos JSON/media, recommendation, next action).
6. **`crm_communications`**: Centralized call/WhatsApp/email/meeting/visit/internal note timeline linked to lead/enquiry/opportunity/customer/follow-up.
7. **`crm_amc_opportunities`**: Dedicated AMC sales & renewal pipeline linking customer, site, elevator, existing contract, expiry date, proposed plan, expected amount, status.
8. **`crm_activity_logs`**: Immutable CRM audit history across all entities.
