# Revotek ERP — Frontend Component-Wise Architecture

**Audit Phase:** Phase 1 (Read-Only Architecture Audit — No Source Files Modified)  
**Date:** 2026-12-06  
**Application Root:** `apps/admin/src/` (`229` source/test files across `app/`, `components/`, `config/`, `features/`, `hooks/`, `lib/`, `styles/`, `test/`, `__tests__/`)  
**Stack:** React 19 + Vite 6 + TypeScript + Tailwind CSS + shadcn/ui (Radix UI) + Lucide React + TanStack React Query + React Hook Form + Zod + Axios + Recharts

---

## 1. Directory Structure Overview

```text
apps/admin/src/
├── main.tsx                     # React 19 root mount + ErrorBoundary + AppProviders
├── App.tsx                      # 2,297 lines: 142+ React.lazy imports + 216 <Route> definitions
├── app/providers/
│   └── AppProviders.tsx         # QueryClientProvider -> PermissionProvider -> TooltipProvider -> ToastProvider -> BrowserRouter
├── components/
│   ├── auth/ProtectedRoute.tsx  # Session & permission route guards (ProtectedRoute, RequirePermission)
│   ├── layout/                  # Shell: AdminLayout, Header, Sidebar, Breadcrumbs, GlobalSearchModal
│   ├── shared/                  # Reusable ERP widgets: DataTable ecosystem (8 files), FormFields, Dialogs, StateViews, ToastProvider, ErrorBoundary, useCrudHelpers
│   └── ui/                      # 16 shadcn/ui Radix/Tailwind primitives
├── config/
│   ├── env.ts                   # Zod-validated clientEnv (VITE_API_BASE_URL, VITE_APP_NAME)
│   └── navigation.ts            # NAV_MODULES (14 modules, 198 unique nav items) + breadcrumb/permission helpers
├── features/                    # 17 ERP feature directories (171 files)
├── hooks/                       # useDataTableFilters, useDebounce
├── lib/                         # api/client.ts, auth/permissions.tsx, export/*, formatters.ts, locations/locations.ts, media/cloudinary-upload.ts, utils.ts
├── styles/globals.css           # Tailwind base + CSS custom tokens (no .dark theme block defined)
├── test/setup.ts                # Testing Library asyncUtilTimeout config (5000ms)
└── __tests__/App.test.tsx       # Comprehensive integration tests (55 test cases)
```

---

## 2. A. Application-Level Components

| Component | File Path | Purpose & Responsibilities | State / Hooks / Contexts | Parents / Children | API / Permissions |
|---|---|---|---|---|---|
| Root Entry (`createRoot`) | [main.tsx](file:///D:/Revotek-ERP/apps/admin/src/main.tsx) | Mounts app into `#root` under `StrictMode` | None | Wraps `ErrorBoundary` → `AppProviders` → `App` | None |
| `AppProviders` | [AppProviders.tsx](file:///D:/Revotek-ERP/apps/admin/src/app/providers/AppProviders.tsx) | Composes global client providers; creates singleton `QueryClient` (`retry: 1`, `refetchOnWindowFocus: false`, `staleTime: 30_000`) | Module-level `queryClient` | Wraps `QueryClientProvider`, `PermissionProvider`, `TooltipProvider`, `ToastProvider`, `BrowserRouter` | None |
| `App` | [App.tsx](file:///D:/Revotek-ERP/apps/admin/src/App.tsx) | Defines public routes (`/login`, `/forgot-password`, `/reset-password`), authenticated route shell (`ProtectedRoute` → `AdminLayout`), 209 `IMPLEMENTED_PATHS`, `ModuleRoutePage` fallback (`placeholderRoutes`, currently `[]`), and `*` redirect | Lazy module definitions (`142+` `lazy()`); `<Suspense fallback={<PageLoadingState rows={6} />}>` | Child of `AppProviders`; mounts `ProtectedRoute`, `AdminLayout`, `RequirePermission`, and all pages | Delegates route permissions via `<RequirePermission permission="...">` |
| `PermissionProvider` / `useAuth` (`usePermissions`) | [permissions.tsx](file:///D:/Revotek-ERP/apps/admin/src/lib/auth/permissions.tsx) | Manages authenticated user session, CSRF memory token, login/logout lifecycle, and permission checks (`ceo_super_admin` wildcard or explicit code match) | `user`, `isLoading`; `useState`, `useCallback`, `useEffect`, `useMemo` | Child of `QueryClientProvider`; consumed by `110` files | `GET /auth/me`, `POST /auth/login`, `POST /auth/logout` |
| `ProtectedRoute` | [ProtectedRoute.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/auth/ProtectedRoute.tsx#L6-L24) | Blocks unauthenticated access; redirects to `/login` preserving `state.from` | `useAuth()`, `useLocation()` | Child of `<Routes>`; parent of `<AdminLayout />` | Auth session check |
| `RequirePermission` | [ProtectedRoute.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/auth/ProtectedRoute.tsx#L26-L62) | Gatekeeps individual routes; displays `EmptyState` (`ShieldAlert`) with dynamic permitted home link on denial | `useAuth()` | Wraps ~209 routes inside `App.tsx` | Checks optional `permission?: string` |
| `AdminLayout` | [AdminLayout.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/layout/AdminLayout.tsx) | Main ERP frame: collapsible desktop sidebar, mobile drawer, header, maintenance banner, `<ErrorBoundary>` + `<Suspense>` around `<Outlet />`, global search modal | `useState` (`collapsed`, `mobileOpen`, `searchOpen`), `useQuery`, `useMemo`, `usePermissions` | Parent: `ProtectedRoute`; Children: `Sidebar`, `Header`, `ErrorBoundary`, `PageLoadingState`, `Outlet`, `GlobalSearchModal` | `GET /admin/public-config` (`staleTime: 60_000`) |
| `Sidebar` | [Sidebar.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/layout/Sidebar.tsx) | Renders collapsible desktop `<aside>` & mobile `role="dialog"` drawer from permission-filtered `NAV_MODULES`, with live menu search and accordion group expansion | `useLocation`, `useNavigate`, `useState` (`menuSearch`, `expandedGroups`), `useMemo`, `useEffect` | Parent: `AdminLayout` | Receives pre-filtered `modules` |
| `Header` | [Header.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/layout/Header.tsx) | Top bar with sidebar toggles, `Breadcrumbs`, global search trigger (`Ctrl/Cmd+K`), real-time SSE + 180s fallback notification popover, and user profile menu | `useLocation`, `useNavigate`, `useQueryClient`, `useState`, `useNotificationStream`, `useQuery`, `useEffect`, 3× `useMutation`, `useAuth`, `useToast` | Parent: `AdminLayout`; Children: `Breadcrumbs`, `Popover`, `DropdownMenu` | `GET /notifications`, `PATCH /notifications/:id/(read\|unread\|archive)`, `/notifications/read-all`; `users.read`, `settings.read` |
| `Breadcrumbs` | [Breadcrumbs.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/layout/Breadcrumbs.tsx) | Renders `<nav aria-label="Breadcrumb">` trail built by `findBreadcrumbTrail` | None (stateless) | Parent: `Header` | None |
| `GlobalSearchModal` | [GlobalSearchModal.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/layout/GlobalSearchModal.tsx) | Command-palette navigation search modal bound to `Ctrl+K` / `Cmd+K` returning up to 12 nav matches | `useState` (`query`), `useNavigate`, `useEffect`, `useMemo` | Parent: `AdminLayout` | Filters `modules` client-side |
| `ErrorBoundary` | [ErrorBoundary.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/shared/ErrorBoundary.tsx) | React class error boundary catching runtime render errors with reload CTA (`window.location.reload()`) | `state = { error: Error \| null }` | Mounted at root (`main.tsx`) and outlet (`AdminLayout.tsx`) | None |
| `ToastProvider` / `useToast` | [ToastProvider.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/shared/ToastProvider.tsx) | Floating toast queue (`default`, `success`, `warning`, `error`; max 5 toasts, auto-dismiss timers) | `useState` (`toasts`), `useCallback`, `useMemo`, `window.setTimeout` | Global provider in `AppProviders`; consumed in `127` files | None |

### Missing Application-Level Components (Recommended)
1. **Dedicated `404 NotFoundPage`**: Unknown URLs currently hit `<Route path="*" element={<Navigate to="/" replace />} />` ([App.tsx](file:///D:/Revotek-ERP/apps/admin/src/App.tsx)), silently redirecting typos instead of showing a 404 screen.
2. **Global `401` Session Expiry Interceptor**: [client.ts](file:///D:/Revotek-ERP/apps/admin/src/lib/api/client.ts) has a request interceptor for `X-CSRF-Token` but no response interceptor to redirect cleanly or open a re-auth dialog on HTTP `401`.
3. **Standalone `AuthLayout`**: `LoginPage` and `ForgotPasswordPage` share `AuthShell` inside `features/auth/`, which works cleanly but is colocated inside `features/auth/` rather than `components/layout/`.
4. **Shared Query/Mutation Hooks Directory (`src/hooks/api/`)**: `156` files call `apiGet`/`useQuery` and `115` files call `useMutation` inline with string endpoints.

---

## 3. B. Reusable UI Primitives & Shared Components

### 3.1 UI Primitives (`apps/admin/src/components/ui/*`)

| Component File | Exported Symbols | Underlying Base | Variant / Styling | Importing Files |
|---|---|---|---|---|
| [badge.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/ui/badge.tsx) | `Badge`, `BadgeProps` | Native `div` + `cva` | `default`, `secondary`, `success`, `warning`, `destructive`, `outline` | **138** |
| [button.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/ui/button.tsx) | `Button`, `ButtonProps` | `@radix-ui/react-slot` + `cva` | Variants: `default`, `destructive`, `outline`, `secondary`, `ghost`, `link`; Sizes: `default`, `sm`, `lg`, `icon` | **163** |
| [card.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/ui/card.tsx) | `Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardContent` | Styled semantic wrappers *(missing `CardFooter`)* | Bordered surface cards | **67** |
| [checkbox.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/ui/checkbox.tsx) | `Checkbox` | `@radix-ui/react-checkbox` | Accessible checkbox w/ `Check` icon | **22** |
| [dialog.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/ui/dialog.tsx) | `Dialog`, `DialogTrigger`, `DialogPortal`, `DialogClose`, `DialogOverlay`, `DialogContent`, `DialogHeader`, `DialogFooter`, `DialogTitle`, `DialogDescription` | `@radix-ui/react-dialog` | Modal backdrop + centered dialog | **101** |
| [dropdown-menu.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/ui/dropdown-menu.tsx) | `DropdownMenu`, `DropdownMenuTrigger`, `DropdownMenuGroup`, `DropdownMenuSub`, `DropdownMenuContent`, `DropdownMenuItem`, `DropdownMenuCheckboxItem`, `DropdownMenuLabel`, `DropdownMenuSeparator`, `DropdownMenuSubTrigger` | `@radix-ui/react-dropdown-menu` | Popover action & visibility menus | **4** (`Header`, `DataTable*`) |
| [input.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/ui/input.tsx) | `Input` | `<input>` forwardRef | Height `h-9` Tailwind input | **48** |
| [label.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/ui/label.tsx) | `Label` | `@radix-ui/react-label` | Accessible form label | **36** |
| [popover.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/ui/popover.tsx) | `Popover`, `PopoverTrigger`, `PopoverContent` | `@radix-ui/react-popover` | Header notification popover | **1** (`Header`) |
| [select.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/ui/select.tsx) | `Select`, `SelectGroup`, `SelectValue`, `SelectTrigger`, `SelectContent`, `SelectItem` | `@radix-ui/react-select` | Styled accessible select (underutilized vs 42 raw `<select>` files) | **16** |
| [sheet.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/ui/sheet.tsx) | `Sheet`, `SheetTrigger`, `SheetClose`, `SheetPortal`, `SheetOverlay`, `SheetContent`, `SheetHeader`, `SheetFooter`, `SheetTitle`, `SheetDescription` | `@radix-ui/react-dialog` + `cva` | Slide-over drawer (`right`, `left`, `top`, `bottom`) | **1** (`DataTableFilterDrawer`) |
| [skeleton.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/ui/skeleton.tsx) | `Skeleton` | `<div className="animate-pulse ...">` | Placeholder shimmer blocks | **18** |
| [table.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/ui/table.tsx) | `Table`, `TableHeader`, `TableBody`, `TableRow`, `TableHead`, `TableCell` | Styled HTML `<table>` | Responsive `overflow-auto` wrapper | **1** (`DataTable`) |
| [tabs.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/ui/tabs.tsx) | `Tabs`, `TabsList`, `TabsTrigger`, `TabsContent` | `@radix-ui/react-tabs` | Tabbed detail drawers/pages | **10** |
| [textarea.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/ui/textarea.tsx) | `Textarea` | `<textarea>` forwardRef | Multi-line text field | **9** |
| [tooltip.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/ui/tooltip.tsx) | `TooltipProvider`, `Tooltip`, `TooltipTrigger`, `TooltipContent` | `@radix-ui/react-tooltip` | Icon hover tooltips | **3** |

*(Missing recommended shadcn/ui primitives: `Alert`, `AlertDialog`, `Avatar`, `DatePicker`/`Calendar`, `Combobox`/`Command`, `RadioGroup`, `Switch`, `Progress`, `ScrollArea`, `Accordion`, `CardFooter`.)*

### 3.2 Reusable Business & DataTable Components (`components/shared/*` & `hooks/*`)

| Component / Module | Purpose & Problem Solved | Props / Key API | Internal State & Functions | Used By |
|---|---|---|---|---|
| [DataTable.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/shared/DataTable.tsx) (643 lines) | Unified server/client table with search, FilterDrawer, sorting, pagination, column toggle, multi-select bulk actions, row actions, CSV/Excel export | `DataTableProps<T>`: `data`, `columns`, `query`, `onQueryChange`, `totalItems`, `filterConfig`, `statusOptions`, `enableDateRange`, `rowActions`, `bulkActions`, `onExportAll`, `syncUrlParams`, loading/error states | `matchesFilterValue`, `handleExportCsv`, `handleExportExcel`, `toolbarColumns`, `toolbarBulkActions`; uses `useDataTableFilters`, `useToast`, `useRef` | **101** files |
| [DataTableToolbar.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/shared/DataTableToolbar.tsx) | Top toolbar housing search, filter drawer button, active chips, refresh, column toggle, CSV/Excel menu, bulk action bar | Search, filter, export, column, bulk-action callbacks | Stateless *(creates redundant `TooltipProvider`)* | `DataTable.tsx` |
| [DataTableSearch.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/shared/DataTableSearch.tsx) | Debounced search input syncing external controlled query resets without stale overwrites | `value`, `onDebouncedChange`, `debounceMs` | `useDebounce`, `localValue`, 3 refs (`lastEmittedRef`, `prevValuePropRef`, `onDebouncedChangeRef`), `handleClear`, `handleKeyDown` | `DataTableToolbar.tsx` |
| [DataTableFilterDrawer.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/shared/DataTableFilterDrawer.tsx) | Slide-over multi-field filter sheet (`select`, `multi_select`, `boolean`, `date`, `date_range` w/ presets, `text`, `number`) | `fields: FilterFieldConfig[]`, `appliedValues`, `onApply`, `onClearAll` | `pending`, `validationError`, `setPresetRange`, `handleApply`, `handleResetAll` | `DataTable.tsx` |
| [ActiveFilterChips.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/shared/ActiveFilterChips.tsx) | Renders removable badge pills for applied filters | `chips`, `onRemoveChip`, `onClearAll` | Stateless | `DataTableToolbar.tsx` |
| [DataTablePagination.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/shared/DataTablePagination.tsx) | Server/client page size selector (`10, 25, 50, 100`) & prev/next pagination | `page`, `pageSize`, `totalItems`, `onPageChange`, `onPageSizeChange` | Stateless | `DataTable.tsx` |
| [DataTableActions.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/shared/DataTableActions.tsx) | Standardized View / Edit / Delete / Download action buttons + overflow `...` `DropdownMenu` | `row`, `config: DataTableActionsConfig<T>`, `extraActions?: DataTableRowAction<T>[]` | `ActionTooltipButton`, `DownloadAction` (`downloading` state) *(redundant per-row `TooltipProvider`)* | `DataTable.tsx` |
| [filter-types.ts](file:///D:/Revotek-ERP/apps/admin/src/components/shared/filter-types.ts) & [useDataTableFilters.ts](file:///D:/Revotek-ERP/apps/admin/src/hooks/useDataTableFilters.ts) | Declarative filter schema, active chip builder, date validation (`from <= to`), and optional URL query-string sync | `FilterFieldConfig`, `useDataTableFilters(options)` | Pure filter builders + `history.replaceState` URL sync | **11** files |
| [FormFields.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/shared/FormFields.tsx) | React Hook Form `<Controller>` wrappers: `TextInputField`, `TextareaField`, `SelectField`, `DatePickerField`, `CheckboxField`, `FileUploadField`, plus `FormSection` and `useUnsavedChangesWarning` | `control`, `name`, `label`, `error` / RHF validation | `beforeunload` guard; `validateUploadFile` check inside `FileUploadField` | **82** feature files |
| [StateViews.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/shared/StateViews.tsx) | Standardized page header & async state feedback (`PageHeader`, `PageLoadingState`, `EmptyState`, `ErrorState`) | `title`, `description`, `actions`, `requestId`, `onRetry` | Stateless | **148** files |
| [ConfirmDialog.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/shared/ConfirmDialog.tsx) & [ConfirmDeleteDialog.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/shared/ConfirmDeleteDialog.tsx) | Reusable confirmation modal and destructive delete preset (`isDeleting` loading lock) | `open`, `title`, `description`, `onConfirm`, `isConfirming` | Stateless `Dialog` wrappers | **8** (`ConfirmDialog`), **27** (`ConfirmDeleteDialog`) |
| [RecordDetailDialog.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/shared/RecordDetailDialog.tsx) | Multi-section key/value modal viewer for record inspections | `title`, `subtitle`, `sections: RecordDetailSection[]`, `footerActions` | Stateless | **48** feature files |
| [DocumentPreviewDialog.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/shared/DocumentPreviewDialog.tsx) | In-app viewer for PDFs (iframe), Images (zoom + rotation), and Office files (`view.officeapps.live.com` embed for Word/Excel, download button, print) | `open`, `fileName`, `mimeType`, `signedUrl`, `canPrint`, `onDownload` | `fullscreen`, `zoom`, `rotation`, `officeViewerUrl` | **3** files |
| [DownloadFormatDialog.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/shared/DownloadFormatDialog.tsx) & [useCrudHelpers.ts](file:///D:/Revotek-ERP/apps/admin/src/components/shared/useCrudHelpers.ts) | Single-record PDF/Excel export picker (`DownloadFormatDialog`), `useRecordDownload()` hook, and `useConfirmDeleteState<T>()` hook | `entityType`, `recordId`, `endpointBuilder` | `useMutation` + `downloadRecordReport` + toast feedback | **47** files (`useCrudHelpers`) |

---

## 4. Frontend Data Flow & Component Communication

### 4.1 Communication Mechanisms Observed

1. **Global Context Providers (`AppProviders.tsx`)**:
   - `@tanstack/react-query` manages all server cache & background refetching (`staleTime: 30_000`, `retry: 1`).
   - `PermissionProvider` (`AuthContext`) holds authenticated `AuthenticatedUserSummary`, coordinates HTTP-only cookie login/logout, keeps `X-CSRF-Token` in module memory (`lib/api/client.ts`), and exposes `hasPermission()`.
   - `ToastProvider` (`ToastContext`) manages transient notification banners.
2. **Realtime & Cross-Tab Notification Flow**:
   - `Header.tsx` mounts `useNotificationStream()` which opens an `EventSource` to `${VITE_API_BASE_URL}/notifications/stream`, plays an optional Web Audio chime, fires toasts for high/critical alerts, invalidates `['notifications']` in React Query, and broadcasts a `BroadcastChannel` + `localStorage` ping (`revotek_notifications_sync_ts`) to synchronize other open browser tabs.
3. **Standard Module Page Data Flow**:
   - Feature page declares local `DataTableQueryState` + `FilterValuesMap` → calls `useQuery({ queryKey: [...], queryFn: () => apiGet(...) })` → passes rows + pagination + filter config to `<DataTable>` → triggers `useMutation` + `apiPost/apiPatch/apiDelete` from modals/drawers → invalidates relevant `queryKey` prefixes on success + displays toast via `useToast()`.
4. **File Upload Data Flow**:
   - Modal/Form validates file locally (`validateUploadFile`) → `POST /api/v1/media/signature` (`uploadFileViaSignedCloudinaryWithProgress`) → direct XHR upload to Cloudinary with signed params & `allowed_formats` → `POST /api/v1/media` to register asset metadata → entity form submits returned `mediaAssetId`.

```mermaid
flowchart LR
  User([Admin User]) --> Router[BrowserRouter + App.tsx]
  Router --> Guard[ProtectedRoute & RequirePermission]
  Guard --> Layout[AdminLayout + Header + Sidebar]
  Layout --> Page[Lazy Feature Page]

  Page -->|useQuery / useMutation| Axios[lib/api/client.ts + CSRF Token]
  Axios -->|HTTP Cookie + X-CSRF-Token| API[Express /api/v1/*]
  Page -->|Form State + zodResolver| RHF[React Hook Form + FormFields]
  RHF -->|Contracts| Shared[@revotek/shared Zod Schemas]
  Page -->|Search / Filters / Sort / Export| DT[DataTable + FilterDrawer]
  DT -->|Client Excel Export| ExcelJS[Lazy ExcelJS Chunk]

  API -->|SSE Events| SSE[useNotificationStream]
  SSE -->|Invalidate Query + BroadcastChannel| Header
  Page -->|Signed Upload| Sig[POST /media/signature]
  Sig --> Cloud[Direct XHR to Cloudinary]
  Cloud --> Confirm[POST /media Asset Registration]
```

### 4.2 Identified Communication & Coupling Issues

| Issue Category | Verified Location(s) | Impact |
|---|---|---|
| **Type-Level Circular Import** | `components/shared/DataTable.tsx` ↔ `DataTableActions.tsx` | Tight bi-directional coupling; `DataTableRowAction` should move into shared `table-types.ts`. |
| **Upward Layer Dependency (`layout → features`)** | `components/layout/Header.tsx` imports `useNotificationStream` & `notification-helpers` from `features/notifications/` | Layout shell depends directly on a feature directory instead of `hooks/` & `lib/`. |
| **Upward Layer Dependency (`lib → components`)** | `lib/export/record-download.ts` imports `RecordDownloadFormat` from `components/shared/DownloadFormatDialog.tsx` | Utility layer imports UI component type; type belongs in `@revotek/shared` or `lib/export/`. |
| **Cross-Feature UI Coupling (`customers → crm`)** | 6 files in `features/customers/` import `{ formatLabel, INR_FORMATTER }` from `features/crm/CrmBadges.tsx` | Should import `INR_FORMATTER` / `formatStatusTitle` from `@/lib/formatters`. |
| **Ad-Hoc Query Keys & Lookups** | `inventory/` calls `GET /employees` instead of `GET /hr/employees`; foreign lookup keys like `'cust-dash'`, `'crm-dash'`, `'dms-lookup'` | Prevents React Query cache sharing across modules for the same master datasets (`employees`, `customers`, `sites`). |
| **Direct Axios Call Bypassing Error Wrapper** | `features/documents/DocumentLibraryPage.tsx:204` (`apiClient.post` with `responseType: 'blob'`) | Bypasses `extractApiError` JSON blob parsing. |
| **Render-Time Ref Mutation** | `DataTable.tsx` (`hasLoadedOnceRef.current = true`), `DataTableSearch.tsx` (`onDebouncedChangeRef.current = ...`) | Non-idiomatic React 19 concurrent rendering pattern; move ref updates into `useEffect`. |
| **Per-Row `TooltipProvider` Allocation** | `DataTableActions.tsx` wraps every row's action cell in `<TooltipProvider>` despite `AppProviders` already providing one | Extra React context providers per table row. |
| **Route without `<RequirePermission>`** | `App.tsx`: `/admin/access-requests` route omits `<RequirePermission>` (relies only on sidebar & page UI) | Direct URL navigation bypasses route-level UI gate before backend 403/filtered response. |
