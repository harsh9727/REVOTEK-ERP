# Customer Management Database Schema

## 1. Additive Columns on Existing Tables (`customers.ts`)
- `customers`: `customer_category`, `registration_date`, `contact_person_name`, `contact_designation`, `alternate_email`, `preferred_method`, `tax_category`, `business_reg_details`, `same_as_billing_address`, `country`, `profile_photo_media_id`, `company_logo_media_id`, `is_archived`, `archived_at`, `archived_by`, `archive_reason`.
- `customer_type` enum expanded additively: `hotel`, `office`, `shopping_mall`, `government`, `other`.
- `customer_contacts`: `contact_code`, `is_archived`, `archived_at` (preserves soft history alongside existing active flag).
- `sites`: `site_manager_employee_id`, `is_archived`, `archived_at`, `photo_media_ids`, `document_media_ids`.
- `elevators`: `warranty_start_date`, `controller_details`, `technical_remarks`.

## 2. New Customer Operations Tables (`customers-ops.ts`)
| Table | Purpose | Key FKs & Indexes |
| :--- | :--- | :--- |
| `customer_addresses` | Billing, communication, registered, and branch addresses | `customer_id -> customers.id` (`idx_cust_addr_customer`) |
| `customer_status_history` | Immutable audit log of operational status changes with reason | `customer_id -> customers.id`, `changed_by_user_id -> users.id` (`idx_cust_status_hist_cust`) |
| `customer_documents` | Metadata + Cloudinary media links, category, confidentiality & expiry | `customer_id -> customers.id`, `site_id -> sites.id`, `elevator_id -> elevators.id`, `media_asset_id -> media_assets.id` (`idx_cust_docs_customer`) |
| `customer_activity_logs` | Immutable Customer 360 chronological timeline | `customer_id -> customers.id`, `actor_user_id -> users.id` (`idx_cust_activity_cust`) |

## 3. Foreign-Key Reuse Map
- Reuses `leads`, `crm_enquiries`, `crm_opportunities`, `crm_communications`, `lead_follow_ups` (CRM)
- Reuses `amc_contracts`, `amc_contract_elevators`, `amc_visits` (AMC)
- Reuses `commercial_documents`, `commercial_document_items`, `customer_payments` (Billing & Finance)
- Reuses `service_complaints`, `tasks`, `media_assets` (Complaints, Field Tasks & Cloudinary Media)
