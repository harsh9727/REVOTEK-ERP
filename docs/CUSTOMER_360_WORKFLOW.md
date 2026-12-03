# Customer 360° Workflows

## 1. Lead Conversion & Customer Creation
1. Intake via `POST /api/v1/customers` or `POST /api/v1/customers/convert-lead/:leadId`.
2. Duplicate guard checks primary phone, alternate phone, GSTIN, PAN, and normalized company name according to `customer_settings` (`409 Conflict` with warning unless duplicate override is authorized).
3. Inside a DB transaction:
   - Generates next sequential `CUST-XXXX` code and creates `customers` row (`customerStatus` default `active`).
   - Populates `customer_addresses` (billing + optional communication address respecting `sameAsBillingAddress`).
   - Creates primary `customer_contacts` row (and unsets prior `isPrimary` when needed).
   - Records initial `customer_status_history` & immutable `customer_activity_logs` entries.

## 2. Customer Status Lifecycle
- States: `potential`, `active`, `inactive`, `on_hold`, `blacklisted`.
- Changing status to `inactive`, `on_hold`, or `blacklisted` requires a mandatory `reason` (>= 3 chars).
- Moving to `blacklisted` requires elevated `customers.delete` or `customers.settings.manage` permission.
- Operational customer status stays decoupled from AMC expiry or invoice overdue states.
- Every transition writes `customer_status_history` and `customer_activity_logs`.

## 3. Non-Destructive Archive & Restore
- Customers, Sites, and Contacts support `archive` & `restore` instead of cascading hard deletes when linked records exist.
- `POST /customers/:customerId/archive` sets `isArchived = true`, `isActive = false`, `archivedAt = now()`, `archivedBy = actorUserId`, `archiveReason`, and preserves all linked sites, elevators, AMCs, invoices, payments, complaints, documents, and service logs.
- `POST /customers/:customerId/restore` requires `customers.restore` (or `customers.update`), restores `isArchived = false`, `isActive = true`, and logs audit + activity history.
