# Customer 360° Management Module — Architecture Specification

## 1. Monorepo Placement
- **`packages/shared/src/customers/`**: Split cleanly into:
  - `customers.enums.ts` — Customer types, statuses, address types, document categories, bulk actions, report types
  - `customers.validators.ts` — Zod schemas for Customers, Multi-Address, Status Transitions, Archive/Restore, Contacts, Sites, Elevators, Documents, Bulk Operations, Reports, Dashboard/List Queries, Settings
  - `customers.types.ts` — Strongly typed response models (`CustomerDashboardResponse`, `Customer360Profile` w/ all 19 datasets, `CustomerDocumentItem`, `CustomerStatusHistoryItem`, `CustomerActivityItem`, `CustomerBulkResult`)
  - `customers.schema.ts` — Barrel re-export preserving existing imports across API and Admin UI
- **`apps/api/src/modules/customers/`**:
  - `customers.scope.ts` — Role resolution, IDOR record visibility checks (`sales_executive`, `technician`), financial/tax PII masking
  - `customers.repository.ts` — Core Customer/Contact/Site/Elevator/Service-History transactional repositories + pagination
  - `customers-ops.repository.ts` — Addresses, Status History, Customer Documents (Media/Cloudinary), Activity Logs, Archive/Restore, Bulk operations
  - `customers-analytics.repository.ts` — Live PostgreSQL Dashboard aggregations & 28 Customer/Site/Elevator/AMC/Finance/Service reports
  - `customers.service.ts`, `customers.controller.ts`, `customers.routes.ts`
- **`apps/admin/src/features/customers/`**:
  - `CustomerDashboardPage.tsx`, `CustomersPage.tsx`, `Customer360Modal.tsx`, `CustomerContactsPage.tsx`, `SitesPage.tsx`, `ElevatorsPage.tsx`, `ServiceHistoryPage.tsx`, `CustomerDocumentsPage.tsx`, `CustomerActivityPage.tsx`, `CustomerReportsPage.tsx`, `CustomerSettingsPage.tsx`

## 2. Mobile API Readiness
Every endpoint uses stateless bearer/session auth (`requireAuth` + `requirePermission`), deterministic Zod request validation, server-side pagination, and clean JSON envelopes (`sendSuccess`) so future Employee Mobile App clients can consume Customer 360, Sites, Elevators, Contacts, and Service History APIs identically.
