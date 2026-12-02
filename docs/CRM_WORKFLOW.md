# Revotek Elevators ERP — CRM Business Workflows

**Last Updated:** 2026-12-02

---

## 1. Complete Customer Lifecycle

`Lead Generation` → `Enquiry` → `Qualification` → `Follow-up` → `Site Visit` → `Quotation` → `Negotiation` → `Order Confirmation` → `Customer Conversion` → `AMC / Service Relationship` → `Renewal`

## 2. Lead Stages & Enquiry Workflow

- **Lead Stages (Backward-Compatible + Extended):** `new`, `contacted`, `interested`, `qualified`, `site_visit_required`, `site_visit_scheduled`, `site_visit`, `quotation_pending`, `proposal_sent`, `quotation_sent`, `negotiation`, `won`, `lost`, `not_interested`, `on_hold`.
- **Enquiry Workflow:** `new` → `assigned` → `contacted` → `requirement_understood` → `site_visit_required` → `site_inspection` → `quotation_preparation` → `quotation_sent` → `negotiation` → `converted` / `lost`.
- **Sales Pipeline (Opportunities):** `new_lead` → `contacted` → `qualified` → `site_visit` → `requirement_confirmed` → `quotation_preparation` → `quotation_sent` → `negotiation` → `won` / `lost`.

## 3. Critical Business Rules

1. **Duplicate Protection:** Creating a lead checks phone (normalized), email, or company name against open/non-lost leads and warns/blocks duplicate leads without silent auto-merging. Converting a lead checks existing customers by phone/email and supports linking to an existing customer or creating a new one transactionally without duplicate customer rows.
2. **Mandatory Lost Reason:** Marking a lead, enquiry, opportunity, or AMC opportunity as `lost` / `not_interested` requires a structured `lostReason` category + remarks; converted records cannot be marked `lost` or deleted.
3. **Order Confirmation Guard on `Won`:** Creating a quotation (`estimate`) never marks an opportunity won. Moving an opportunity to `won` requires an accepted/approved quotation or explicit order confirmation reference, and prevents duplicate customer/contract conversion.
4. **Follow-up Chaining & Overdue Protection:** Completing a follow-up prompts/supports scheduling the next follow-up automatically; overdue follow-ups stay surfaced with warnings and are never silently marked completed.
5. **AMC Renewal Pipeline:** Upcoming/expiring/expired AMC contracts feed `crm_amc_opportunities`; renewing converts cleanly into the existing `amc_contracts` module via `amc.repository` without creating duplicate active contracts.
