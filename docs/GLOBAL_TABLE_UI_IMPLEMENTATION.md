# Global ERP Table UI, Advanced Filter Drawer & Search Debouncing

Implemented across **Revotek Elevators ERP** (`apps/admin`, `apps/api`, `packages/shared`) using React + Vite + TypeScript, Tailwind CSS, shadcn/ui, Lucide React, Node.js/Express, Drizzle ORM, and PostgreSQL.

---

## 1. Dark Navy Table Header (`apps/admin/src/components/ui/table.tsx`, `DataTable.tsx`)

- **Color Consistency**: Uses exact Revotek primary brand token (`--primary: 214 72% 25%` / `#123B70` with `--primary-foreground: 0 0% 100%` `#FFFFFF`) matching the primary action buttons (`Add Employee`, `Apply Filters`).
- **Header Styling**:
  - Background `bg-primary`, text `text-primary-foreground/95`.
  - Font weight `font-semibold`, size `text-[12px]`, `uppercase`, `tracking-wider`.
  - Header hover background locked (`[&_tr:hover]:bg-primary`) with subtle white sort-hover affordances (`hover:bg-primary-foreground/10`).
  - Header bulk-select checkbox uses `border-primary-foreground/70` so checkboxes stay clearly visible against `#123B70`.
  - Clean `overflow-x-auto` horizontal scrolling and subtle body row hover (`hover:bg-accent/40`).

---

## 2. Reusable Components & Hooks

| File | Responsibility |
|---|---|
| `apps/admin/src/hooks/useDebounce.ts` | Generic `useDebounce<T>(value, delayMs = 400)` hook with timer cleanup. |
| `apps/admin/src/hooks/useDataTableFilters.ts` | Manages applied filter state, removable chip derivation, Chip/Clear All synchronization, and optional URL query-string sync (`f_<key>`). |
| `apps/admin/src/components/ui/sheet.tsx` | Accessible slide-over right Drawer built on `@radix-ui/react-dialog` with darkened backdrop, Escape/backdrop/Close `X` closing, and responsive `w-full sm:max-w-md` sizing. |
| `apps/admin/src/components/shared/filter-types.ts` | Typed `FilterFieldConfig` (`select`, `multi_select`, `date_range`, `text`, `boolean`), `ActiveFilterChipItem`, chip builders, and `validateFilterValues`. |
| `apps/admin/src/components/shared/DataTableSearch.tsx` | Immediate input state + `400ms` default debouncing, inline Clear (`X`) button (resets immediately), `Enter` flush, and live fetching `Loader2` indicator without unmounting/losing focus. |
| `apps/admin/src/components/shared/DataTableFilterDrawer.tsx` | Dynamic right-side Sheet drawer maintaining **separate pending vs applied state**; `Reset All` clears pending selections, `Apply Filters` validates (e.g. `from <= to`), commits filters, resets pagination to page 1, and closes. |
| `apps/admin/src/components/shared/ActiveFilterChips.tsx` | Compact removable pills (`[ Label: Value × ]`) + `Clear All` shown only when > 0 filters are applied; synchronizes drawer state on chip removal. |
| `apps/admin/src/components/shared/DataTableToolbar.tsx` | Standardized toolbar: Left (`Search`, `Filters` + active count badge), Right (`Refresh`, `Columns`, `Export`, `toolbarActions`), plus `ActiveFilterChips` & bulk actions strip. |
| `apps/admin/src/components/shared/DataTablePagination.tsx` | Reusable pagination & rows-per-page bar. |
| `apps/admin/src/components/shared/DataTable.tsx` | Unified reusable table orchestrating all components cleanly while auto-converting legacy `statusOptions`/`enableDateRange` into Filter Drawer controls and supporting client-side AND logic when uncontrolled. |
| `apps/admin/src/lib/api/client.ts` | `apiGet` accepts optional `{ signal?: AbortSignal }` for automatic React Query cancellation of superseded search/filter requests. |

---

## 3. Backend Validation, Search & Multi-Filter APIs (`packages/shared`, `apps/api`)

- **Employee Directory (`GET /api/v1/hr/employees`, `GET /api/v1/hr/employees/work-locations`)**:
  - Schema (`listEmployeesQuerySchema` in `packages/shared/src/hr/hr.schema.ts`): validates single/multi `departmentIds`, `designationIds`, `employmentTypes`, `statuses`, `shiftIds`, `joiningFrom`/`joiningTo` (`joiningFrom <= joiningTo`), `gender`, `probationStatus`, and `workLocation`.
  - Repository (`hr.repository.ts`): combines filters with SQL `AND`, searches across `fullName`, `employeeCode`, `email`, `phone`, `departments.name`, and `designations.name`, respects HR access scope (`resolveHrAccessScope`), and enforces safe pagination.
  - Indexes added in `apps/api/src/db/schema/hr.ts`: `idx_employees_employment_type`, `idx_employees_joining_date`, `idx_employees_assigned_shift_id`.
- **Additional Server-Side Filters Upgraded**:
  - **Attendance** (`listAttendanceQuerySchema` + `attendance.repository.ts`): `departmentId`, `shiftId`, `isFieldVisit`, `status`, `fromDate`/`toDate`.
  - **Tasks** (`listTasksQuerySchema` + `tasks.repository.ts`): `status`, `priority`, `taskType`, `dueFrom`/`dueTo`, `overdueOnly`.
  - **CRM Leads** (`listLeadsQuerySchema` + `crm.repository.ts`): `stage`, `requirementType`, `sourceId`, `assignedEmployeeId`, expanded search (lead #, contact, company, phone, email, city, building).
  - **Customers** (`listCustomersQuerySchema` + `customers.repository.ts`): `customerType`, `isActive`, `city`, expanded search (code, name, phone, email, GSTIN, city).
  - **AMC Contracts** (`listAmcContractsQuerySchema` + `amc.repository.ts`): `filter`, `planType`, `billingFrequency`, expanded search (AMC #, customer, site).
  - **Inventory Items** (`listInventoryItemsQuerySchema` + `inventory.repository.ts`): `categoryId`, `isActive`, `lowStockOnly`.
  - **Purchase Orders** (`listPurchaseOrdersQuerySchema` + `purchases.repository.ts`): `status`, `supplierId`, `orderFrom`/`orderTo`.
  - **Commercial Documents** (`listCommercialDocumentsQuerySchema` + `documents.repository.ts`): `documentType`, `status`, `customerId`, `issueFrom`/`issueTo`, customer name search.

---

## 4. ERP Module Rollout Coverage

- **Global Dark Navy Header, 400ms Debounced Search, & Unified Toolbar**: Applied across all **46+ `<DataTable>` listing pages** globally via `DataTable.tsx` + `table.tsx`.
- **Module-Specific Right-Side Filter Drawers & Active Filter Chips**:
  - **Employee Directory** (`EmployeesPage`): Dynamic DB-loaded Department, Designation, Shift, Work Location + Employment Type, Employment Status, Joining Date range (+ presets), Gender, Probation Status.
  - **HR & Attendance**: `AttendancePage`, `LeaveManagementPage`, `DepartmentsPage`, `DesignationsPage`, `HolidaysPage`, `ShiftsPage`, `EmployeeDocumentsPage`, `EmployeeAssetsPage`, `EmployeeExitPage`, `RecruitmentPage`, `PerformanceManagementPage`.
  - **Operations, CRM, & Service**: `TasksPage`, `CrmLeadsPage`, `CustomersPage`, `SitesPage`, `ElevatorsPage`, `AmcContractsPage`, `AmcVisitsPage`, `CommercialDocumentsPage`.
  - **Inventory, Purchases, Finance, Payroll & Admin**: `InventoryItemsPage`, `PurchaseOrdersPage`, `ExpensesPage`, `PaymentsPage`, `MonthlyPayrollPage`, `NotificationsPage`, `UsersManagementPage`, `AuditLogsPage`.
