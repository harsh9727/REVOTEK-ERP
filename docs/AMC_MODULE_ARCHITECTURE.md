# Revotek Elevators ERP — AMC Module Target Architecture

## 1. Domain & Contract Lifecycle State Machine
Supported statuses: `draft`, `pending_approval`, `active`, `on_hold`, `expired`, `renewed`, `terminated`, `cancelled` (plus derived UI bucket `expiring_soon`).
- `draft` -> `pending_approval`, `active`, `cancelled`
- `pending_approval` -> `active`, `draft`, `cancelled`
- `active` -> `on_hold`, `expired`, `renewed`, `terminated`, `cancelled`
- `on_hold` -> `active`, `terminated`, `cancelled`
- `expired` -> `renewed`, `cancelled`
Every transition logs an immutable row in `amc_contract_status_history`.

## 2. Multi-Elevator Visit Scheduling Engine
- Visits are generated per `(contract, elevator, cycleDate, visitType)` with a shared `visitGroupCode` per cycle so coordinators can either dispatch individually per elevator or bulk-assign the site's elevator group.
- Concurrency-safe `visitNumber` (`AMCV-YYYY-XXXX`) and `contractNumber` (`AMC-YYYY-XXXX`) use PostgreSQL `pg_advisory_xact_lock`.
- Holiday & weekly off-day shifting skips `company_holidays` and configured weekend days (configurable in `amc_settings`).
- Amendments add/remove elevators or extend end dates while strictly preserving `completed` / `verified` visits and preventing duplicate scheduled cycles via unique partial/composite indexing.

## 3. Cross-Module ERP Integrations
- **Billing & Profitability**: Auto-generated milestones in `amc_billing_schedules` create draft/issued invoices in `commercial_documents` (`amcContractId`) idempotently using GST split logic (`CGST/SGST` vs `IGST`) and aggregate collected payments (`customer_payments`) vs linked `expenses` (`amcContractId`) + spare part costs.
- **Breakdown & Complaint Coverage**: `service_complaints` links to `amcContractId` and records `amcCoverageOutcome` (`covered_comprehensive`, `covered_semi_comprehensive`, `labour_only_non_comprehensive`, `out_of_scope`, `expired_or_inactive`, `no_contract`).
- **Field Tasks & Elevator History**: PM visits generate/link field `tasks` (`amcVisitId`), checklists, GPS check-ins, before/after photos, and customer signatures. Verification updates `amc_visits`, linked `tasks`, and `elevator_service_history`.
- **CRM Renewals**: Renewing a contract preserves history (`previousContractId` / `renewedFromContractId`), marks the old contract `renewed`, closes `amc_renewal_followups`, and updates matching `crm_amc_opportunities` to `won`.
- **DMS & Notifications**: DMS supports `amcContractId` filtering and signed contract / PM report attachment; notifications respect configurable lead days (`[30, 15, 7, 1]`) and deduplicate alerts via `amc_reminder_logs`.

## 4. Security & RBAC
- Permissions: `amc.read`, `amc.create`, `amc.update`, `amc.delete`, `amc.approve`, `amc.visits.assign`, `amc.billing.manage`, `amc.settings.manage`, `amc.export`.
- Row-level scope (`amc.scope.ts`): Technicians access only contracts/visits where they are the assigned primary/backup/visit technician or assigned via a task; Sales Executives access contracts they own (`salesOwnerId`) or linked to their CRM accounts; Managers/Admins/Accountants have full visibility appropriate to their role.
