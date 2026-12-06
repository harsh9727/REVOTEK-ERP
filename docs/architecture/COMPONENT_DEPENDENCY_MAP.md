# Revotek ERP — Component Dependency & Coupling Map

**Audit Phase:** Phase 1 (Read-Only Dependency & Coupling Audit — No Code Modified)  
**Date:** 2026-12-06  
**Scope:** Internal imports across `apps/admin/src`, `apps/api/src/modules/*`, and `packages/shared/src`

---

## 1. Frontend Component & Layer Dependency Map

### Ideal vs Actual Flow
- **Healthy Dependencies:** `features/*` → `components/shared/*` → `components/ui/*` → `lib/*` → `@revotek/shared`.
- **Upward / Cross-Feature Coupling & Circular References Found:**

| Dependency Pair | Direction / Type | Severity | Exact Verified Location(s) |
|---|---|---|---|
| `DataTable.tsx` ↔ `DataTableActions.tsx` | **Mutual / Type Circular Import** | Medium | `DataTable.tsx` imports `DataTableActions`; `DataTableActions.tsx` imports `type { DataTableRowAction }` from `@/components/shared/DataTable`. |
| `components/layout/Header.tsx` → `features/notifications/*` | **Upward Layer Inversion (`layout → feature`)** | High | `Header.tsx` directly imports `useNotificationStream` and 7 symbols from `features/notifications/notification-helpers.ts`. |
| `lib/export/record-download.ts` → `components/shared/DownloadFormatDialog.tsx` | **Upward Layer Inversion (`lib → component`)** | Low | `record-download.ts` imports `type { RecordDownloadFormat }` from UI dialog component. |
| `features/customers/*` → `features/crm/CrmBadges.tsx` | **Cross-Feature Coupling (`6` files)** | High | `Customer360Modal`, `CustomerDashboardPage`, `CustomerDocumentsPage`, `CustomerReportsPage`, `CustomerSettingsPage`, `CustomersPage` import `{ formatLabel, INR_FORMATTER }` from `@/features/crm/CrmBadges`. |

```mermaid
flowchart LR
  Main["main.tsx"] --> Providers["AppProviders.tsx"]
  Providers --> App["App.tsx"]
  App --> Auth["ProtectedRoute / RequirePermission"]
  Auth --> Layout["AdminLayout"]
  Layout --> Sidebar["Sidebar"]
  Layout --> Header["Header"]
  Header -.->|"Upward Coupling"| NotifFeature["features/notifications/*"]
  Layout --> Pages["142+ Lazy Feature Pages"]
  Pages --> SharedCmp["components/shared (DataTable, FormFields, Dialogs)"]
  SharedCmp --> UI["components/ui (16 Radix Primitives)"]
  DataTable["DataTable.tsx"] <-->|"Type Cycle"| Actions["DataTableActions.tsx"]
  CustPages["features/customers (6 files)"] -.->|"Cross-Feature Import"| CrmBadges["features/crm/CrmBadges.tsx"]
  Pages --> ApiLib["lib/api/client.ts"]
  SharedLib["lib/export/record-download.ts"] -.->|"Upward Type Import"| SharedCmp
  ApiLib --> SharedPkg["@revotek/shared"]
```

---

## 2. Backend Module Dependency & Cycle Map (`apps/api/src/modules/*`)

Inspected across all `24` backend module directories (`from '../<other_module>/...'`):

### Verified Cross-Module Imports
- **Hub Modules (Imported Widely):**
  - `auth` (`auth.context.ts`) — imported by `21` modules for `AuthContext` / `getAuthContext`.
  - `audit` (`audit.service.ts`) — imported by `20` modules (`recordAuditEvent`).
  - `hr` (`hr.scope.ts`, `hr.repository.ts`) — imported by `11` modules (`amc`, `attendance`, `crm`, `crud-ops`, `customers`, `dms`, `exports`, `inventory`, `media`, `payroll`, `purchases`, `reports`, `tasks`).
  - `notifications` (`notification-dispatcher.service.ts`) — imported by `9` modules (`admin`, `amc`, `attendance`, `auth`, `crm`, `dms`, `finance`, `inventory`, `payroll`, `purchases`, `tasks`).

### Circular Backend Module Dependencies Found

| Cycle Pair | Files Creating Cycle | Architectural Risk |
|---|---|---|
| **`admin` ↔ `auth`** | `admin.routes.ts` / `access-requests.service.ts` imports `auth.context.ts`; `auth.service.ts` / `middleware/auth.ts` imports `admin/admin-security.service.ts` | Auth policy & RBAC lockouts live inside `admin` instead of `shared/` or `auth/`. |
| **`amc` ↔ `tasks`** | `amc.repository.ts` imports `tasks` (auto-creating PM tasks from scheduled visits); `tasks-field.repository.ts` / `tasks.repository.ts` imports `amc` | Tight bidirectional coupling between Preventive Maintenance & Field Dispatch. |
| **`notifications` ↔ `amc` / `inventory` / `purchases`** | `amc`, `inventory`, and `purchases` services import `notification-dispatcher.service.ts`; `notifications` (`notification-analytics.repository.ts` / `notifications.repository.ts` `syncSystemReminders`) imports `amc`, `inventory`, and `purchases` helpers/repos directly! | Scheduling & reminder generation inside `notifications` reaches back into domain modules rather than receiving pushed domain reminder events. |

### Multi-Module Orchestrators (High Fan-Out)
- `crud-ops`: imports `audit`, `auth`, `crm`, `customers`, `hr`.
- `exports` (`record-export.service.ts`, 117.3 KB): imports `admin`, `audit`, `auth`, `crm`, `customers`, `hr`, `tasks` (plus queries tables across 15+ domains directly).
- `reports`: imports `admin`, `audit`, `auth`, `finance`, `hr` + reads tables from all 12+ ERP modules via its 4 domain adapters.

```mermaid
flowchart TB
  subgraph Cycles["Bidirectional Module Couplings"]
    Admin["admin"] <-->|"auth.context <-> admin-security"| Auth["auth"]
    AMC["amc"] <-->|"visit tasks <-> AMC contract/visit refs"| Tasks["tasks"]
    Notif["notifications"] <-->|"syncSystemReminders <-> dispatchDomainEvent"| AMC
    Notif <-->|"syncSystemReminders <-> dispatchDomainEvent"| Inv["inventory"]
    Notif <-->|"syncSystemReminders <-> dispatchDomainEvent"| Purch["purchases"]
  end

  CoreHub["Shared Hubs: auth.context + audit.service + media.service"]
  HR["hr (hr.scope + employees)"]
  Cust["customers"]
  Fin["finance"]
  Exports["exports (46 entities)"]
  Reports["reports (4 BI adapters)"]

  AMC --> Cust
  Customers --> HR
  CRM["crm"] --> Tasks
  CRM --> Admin
  Payroll["payroll"] --> HR
  Payroll --> Admin
  Exports --> Admin
  Exports --> HR
  Exports --> Cust
  Exports --> CRM
  Exports --> Tasks
  Reports --> Admin
  Reports --> Fin
  Reports --> HR
```

---

## 3. Shared Package (`@revotek/shared`) Dependencies

- **Zero Circular Imports.** Clean bottom-up DAG (`constants -> api -> domain *.enums -> domain *.validators / *.types -> domain *.schema -> index.ts`).
- Both `apps/admin` and `apps/api` depend unidirectional onto `@revotek/shared`.

---

## 4. Modularity & Decoupling Recommendations

1. **Break `notifications ↔ amc/inventory/purchases` Cycles:** Move reminder sync ownership or domain reminder callbacks into an event registry / interface initialized in `server.ts` rather than having `notifications` import business repositories directly.
2. **Break `amc ↔ tasks` Cycle:** Route task creation from AMC visits through a narrow `TaskCreationPort` or shared domain service rather than direct cross-repository imports.
3. **Break `admin ↔ auth` Cycle:** Extract `auth.context.ts` to `apps/api/src/shared/auth/` (or keep `SecurityPolicy` provider shared) so `admin` and `auth` only depend on `shared/`.
4. **Fix Frontend `Header → notifications` & `customers → crm` Imports:** Promote `useNotificationStream` / `notification-helpers` to `src/hooks/` + `src/lib/` and `formatLabel` / `INR_FORMATTER` to `@/lib/formatters` (already built in Phase 6 cleanup — migrate remaining 6 `customers/` callers cleanly).
5. **Break `DataTable ↔ DataTableActions` Type Cycle:** Move `DataTableRowAction<T>` and `DataTableColumn<T>` into `components/shared/table-types.ts`.
