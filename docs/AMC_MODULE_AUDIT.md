# Revotek Elevators ERP — AMC Management Module Audit Report

## 1. Existing Module Inventory
- **Database (`apps/api/src/db/schema/amc.ts`)**: `amc_contracts`, `amc_contract_elevators`, `amc_visits`, enums (`amc_plan_type`, `amc_billing_frequency`, `amc_visit_frequency`, `amc_status`, `amc_visit_status`).
- **Backend (`apps/api/src/modules/amc/`)**: `amc.repository.ts`, `amc.service.ts`, `amc.controller.ts`, `amc.routes.ts`, plus `createAmcCrudRouter` mounted on `/api/v1/amc`.
- **Shared Contracts (`packages/shared/src/amc/amc.schema.ts`)**: Basic contract/visit Zod schemas and DTOs.
- **Frontend (`apps/admin/src/pages/amc/`)**: `AmcContractsPage.tsx`, `AmcVisitsPage.tsx`, plus `/amc/*` and `/reports/amc` routes.
- **Cross-Module Touchpoints**: `crm_amc_opportunities`, `tasks` (`amcContractId`, `amcVisitId`), `tasksFieldRepository.generateDueRecurringAndAmcTasks`, `tasksFieldRepository.completeWork`, `elevator_service_history`, `commercial_documents`, `service_complaints`, `dms_documents`, `reports.repository.ts`, `record-export.service.ts`, `notifications.repository.ts`.

## 2. Critical Bugs & Integration Gaps Identified
1. **Contract Number Concurrency Race**: `generateContractNumber()` uses `COUNT(*) + 1` without a transaction advisory lock (`pg_advisory_xact_lock`).
2. **Missing Cross-Module Ownership Validation**: `createContract()` and `renewContract()` do not verify that `siteId` belongs to `customerId`, nor that every `elevatorId` belongs to `customerId` (and `siteId` when scoped). Empty `elevatorIds` can also cause invalid inserts.
3. **Single-Elevator Visit Limitation**: Visit generation assigns `elevatorId: input.elevatorIds[0] ?? null` instead of scheduling independently trackable visits for all covered elevators.
4. **Incomplete Lifecycle & Amendment Handling**: `PATCH /amc/contracts/:contractId` lacks state-machine transitions, amendment tracking, and future visit reconciliation (while preserving completed visits).
5. **RBAC & Scope Gaps**: Missing `amc.scope.ts` (row-level filtering for technicians and sales executives), missing `amc.delete` / `amc.approve` / `amc.visits.assign` / `amc.billing.manage` / `amc.settings.manage`, `accountant` missing `amc.read`, `amc.export` unenforced.
6. **Visit Filtering, Pagination & Reverse Sync**: `listVisits()` lacks pagination/filters; `dueAmc` analytics can surface visits from soft-deleted/cancelled contracts; `PATCH /amc/visits/:id` does not sync back to linked `tasks` or `elevator_service_history`.
7. **Billing, Expenses, Complaints, DMS & Notifications**: Invoices/expenses/complaints lack direct `amcContractId` FKs; DMS queries cannot filter by `amcContractId`; CRM renewal opportunities are not automatically marked renewed on AMC renewal; `amcReminderLeadDays` in settings is ignored by notification syncing (`limit(10)`, no deduplication).

## 3. Architectural Resolution
- **Multi-Elevator Service Visit Model**: Adopt **one independently trackable `amc_visits` row per covered elevator per scheduled cycle**, grouped visually/operationally via a shared `visitGroupCode` and protected against duplicates by `UNIQUE (amc_contract_id, elevator_id, scheduled_date, visit_type)`. Every elevator retains independent checklists, technician reports, before/after photos, spares, customer signatures, and `elevator_service_history` entries via `tasks.amcVisitId`.
- **Single Source of Truth**: Reuse Customers, Sites, Buildings, Elevators, Commercial Documents (Invoices/Quotations), Expenses, Service Complaints, Tasks, DMS Documents, and Notifications using FK references rather than duplicating master records.
