# Customer Management Security Controls

1. **Record-Level IDOR Enforcement (`customers.scope.ts`):**
   - `GET /customers`, `GET /customers/:id`, `GET /customers/:id/profile`, `GET /customers/sites`, `GET /customers/elevators`, `GET /customers/contacts`, `GET /customers/documents`, and `/exports/record/customer/:id` enforce `resolveCustomerAccessScope(auth)` and `assertCanAccessCustomer(scope, customerId)`.
   - `technician` access is restricted strictly to customers linked to active/historical `tasks` (`task_assignees`), `amc_visits`, or `task_site_visits` assigned to their `employeeId`.
   - `sales_executive` access is restricted to customers where they are `accountManagerEmployeeId`, `createdBy`, or owner of the source lead.
2. **Strict Route Authorization (`crud-ops.routes.ts` & `customers.routes.ts`):**
   - `PATCH` and `DELETE` endpoints require explicit `.update` / `.delete` / `.restore` permissions (removing the prior `customers.create` bypass).
   - Bulk operations (`POST /customers/bulk`) require `customers.bulk` (or explicit update/delete permission per action) and validate access for every customer ID before committing.
3. **Confidential Field & Tab Masking:**
   - Users without `customer_finance.read` / `finance.read` receive empty/redacted financial summaries and no `invoices`/`payments` tabs in `getCustomer360Profile` and Customer PDF exports.
   - Confidential Tax IDs (`gstin`, `pan`, `businessRegDetails`) are masked (`MASKED`) for roles without tax authorization (`technician`, `customer_care`, `service_manager`).
4. **Confidential Document Security (`media.service.ts` + `customer_documents`):**
   - Cloudinary signed upload/download validates MIME type and size (10 MB docs, 500 KB images) and gates `relatedEntityType === 'customer' | 'site' | 'elevator'` download URLs using `assertCanAccessCustomer` + confidential document ACL checks (`customer_documents.manage`).
5. **Immutable Audit & Status Logs:**
   - `customer_status_history` and `customer_activity_logs` are append-only (`INSERT` only; no `UPDATE`/`DELETE` endpoints exposed).
