# Revotek Elevators ERP — CRM Security & Anti-IDOR Controls

**Last Updated:** 2026-12-02

---

## 1. Record-Level Scoping & IDOR Prevention

- `resolveCrmAccessScope(auth)` (`apps/api/src/modules/crm/crm.scope.ts`) evaluates whether the caller has company-wide CRM authority (`ceo_super_admin`, `system_admin`, `sales_manager`, `service_manager` where applicable, or `leads.assign` / `crm.settings.manage`) vs executive/team scope.
- `sales_executive` and `customer_care` callers only read/update leads, enquiries, opportunities, follow-ups, site visits, and communications assigned to `ownEmployeeId` or created by `userId`.
- Individual record downloads (`record-export.service.ts` for `lead`, `customer`, `site_visit`, `commercial_document`) enforce the same scope and mask confidential IDs (PAN/GSTIN/phone where restricted).

## 2. Document Workflow & Privilege Escalation Fixes

- Fixed `POST /api/v1/documents/:documentId/status` to require write/approve authorization (`documents.create`, `estimates.approve`, `invoices.approve`, or `leads.update` only for CRM quotation draft/sent progression — never `documents.read`!).
- Enforced strict commercial document state-machine transitions (`draft -> pending_approval -> approved -> issued/sent -> negotiation -> accepted/rejected/paid/cancelled`).
- Blocked `PATCH /crm/leads/:leadId` in `crud-ops.service.ts` from bypassing `lostReason` validation or altering converted lead stage arbitrarily.

## 3. Immutable Audit & Honest External Comms

- All critical CRM operations write immutable entries into both `crm_activity_logs` and global `audit_logs` (`recordAuditEvent`). No user edit/delete routes exist for activity logs.
- Communication logs (`WhatsApp`, `Email`, `Phone Call`) explicitly track manual log status vs verified SMTP delivery (`mailer.ts`) — never falsely claiming an automated WhatsApp/email was sent without confirmed provider delivery.
