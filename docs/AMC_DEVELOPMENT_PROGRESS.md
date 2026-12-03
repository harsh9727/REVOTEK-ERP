# Revotek Elevators ERP — AMC Management Module Development Progress

## Completed Phases
- **Phase 1 — Documentation & Shared Contracts (`@revotek/shared`)**:
  - Authored `docs/AMC_MODULE_AUDIT.md` and `docs/AMC_MODULE_ARCHITECTURE.md`.
  - Split AMC contracts into `packages/shared/src/amc/amc.enums.ts`, `amc.validators.ts`, `amc.types.ts`, and `amc.schema.ts`.
  - Added cross-module schema support (`amcContractId` on commercial documents, DMS queries, expenses, service complaints, and `amcVisitAlerts` notification preferences).
- **Phase 2 — Database Schema, RBAC & Non-Destructive Migration**:
  - Extended `apps/api/src/db/schema/amc.ts` and created `apps/api/src/db/schema/amc-ops.ts` (`amc_packages`, `amc_contract_status_history`, `amc_contract_amendments`, `amc_renewal_followups`, `amc_billing_schedules`, `amc_reminder_logs`).
  - Added `amcContractId` columns to `commercial_documents`, `expenses`, and `service_complaints`, plus `amcVisitAlerts` to `notification_preferences`.
  - Expanded RBAC permissions (`amc.delete`, `amc.approve`, `amc.visits.assign`, `amc.billing.manage`, `amc.settings.manage`) across roles cleanly.
  - Generated additive Drizzle migration `0025_supreme_raider.sql`.
- **Phase 3 — Backend Core, Multi-Elevator Scheduling, Lifecycle & Amendments**:
  - Built `amc.utils.ts` (pricing/GST math, holiday-aware date scheduler, per-elevator visit plan, billing milestone splitter, complaint coverage evaluator), `amc.scope.ts` (IDOR protection for technicians & sales executives), and `amc-seed.helper.ts`.
  - Upgraded `amc.repository.ts`, `amc-ops.repository.ts`, `amc.service.ts`, `amc.controller.ts`, and `amc.routes.ts` with `pg_advisory_xact_lock` concurrency-safe numbering, Customer->Site->Elevator ownership checks, multi-elevator visits (`uq_amc_visit_contract_elevator_date_type`), status lifecycle transitions, amendments with future visit reconciliation, and CRM renewal sync.
- **Phase 4 — Cross-Module ERP Integrations**:
  - Built `amc-analytics.repository.ts` (executive dashboard, calendar feed, 20 AMC reports + PDF export).
  - Integrated commercial invoice generation & automatic payment milestone sync in `finance.repository.ts`, AMC coverage evaluation on `serviceComplaints` in `tasks-field.repository.ts`, soft-deleted/cancelled filtering in `tasks-analytics.repository.ts`, `amcContractId` filtering in `dms.repository.ts`, and configurable/deduplicated AMC reminders in `notifications.repository.ts`.
- **Phase 5 — Enterprise AMC Frontend UI**:
  - Delivered `AmcDashboardPage`, `AmcContractsPage` (upgraded wizard + lifecycle filters), `AmcContractDetailModal` (8-tab 360° workspace), `AmcVisitsPage` (dispatch + verification), `AmcCalendarPage`, `AmcRenewalsPage`, `AmcBillingPage`, `AmcPackagesPage`, `AmcReportsPage`, `AmcSettingsPage`, and cross-links in `DmsUploadModal` & `ExpensesPage`.
- **Phase 6 — Verification**:
  - Authored pure Vitest backend suite (`apps/api/src/__tests__/amc-enterprise.test.ts`) and React Testing Library UI suite additions in `apps/admin/src/__tests__/App.test.tsx`.
