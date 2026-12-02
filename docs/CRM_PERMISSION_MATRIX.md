# Revotek Elevators ERP — CRM Permission Matrix

**Last Updated:** 2026-12-02

---

## 1. CRM & Customer Permission Keys

| Permission Code | Purpose |
|---|---|
| `crm.read` | Access CRM module & CRM dashboard |
| `leads.read` / `leads.create` / `leads.update` / `leads.delete` / `leads.assign` | Manage leads, enquiries, opportunities, follow-ups, communications, and site visits |
| `crm.export` | Export CRM reports and analytics |
| `crm.settings.manage` | Configure custom lead sources, service catalogue, duplicate rules, lost reasons |
| `customers.read` / `customers.create` / `customers.update` / `customers.delete` / `customers.export` | View 360° profiles, create/edit/archive customers, contacts, and convert leads |
| `sites.read` / `sites.create` / `sites.update` | Manage customer building sites and inspections |
| `elevators.read` / `elevators.create` / `elevators.update` | Manage elevator requirements and assets |
| `estimates.read` / `estimates.approve` | View and approve CRM-linked quotations |

## 2. Role Access Matrix

| Role | Scope | Leads / Enquiries / Pipeline | Follow-ups & Comms | Site Visits | Customers & 360° | AMC Renewals | Export / Reports |
|---|---|---|---|---|---|---|---|
| `ceo_super_admin` | Company-wide | Full + Settings | Full | Full | Full | Full | Full |
| `sales_manager` | Company-wide | Create, Edit, Assign, Approve Won | Full | Full | Full + Convert | Full | Full |
| `sales_executive` | Assigned / Created | Own Leads, Enquiries, Opps | Own + Customer Linked | Assigned / Own | Read/Create Permitted + Contacts/Sites | Own Assigned | Own / No Bulk Dump |
| `customer_care` | Enquiries / Complaints / Contacts | Enquiries + Complaints | Follow-ups + Comms | Schedule View | Contacts + Read Permitted | Renewal Follow-ups | Restricted |
| `service_manager` | Technical / AMC / Sites | Read Linked + Tech Tasks | View Site Notes | Technical Inspection + Report | Sites + Elevators + Service | Read + Create/Update | Ops Reports |
| `accountant` | Billing & Payments | Read Invoices/Orders Ref | Payment Follow-ups | No | Customer Billing/Payments Ref | Read Contract Ref | Finance Export |
