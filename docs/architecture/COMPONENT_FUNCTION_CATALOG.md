# Revotek ERP — Component & Function Responsibility Catalog

**Audit Phase:** Phase 1 (Read-Only Component & Function Audit — No Source Files Modified)  
**Date:** 2026-12-06  
**Scope:** Detailed structured catalog of core Frontend components/hooks/utilities and core Backend services/engines/repositories grounded in actual source files.

---

## 1. Core Frontend Components Catalog

### 1.1 `DataTable`
| Field | Details |
|---|---|
| **Component** | `DataTable<T extends { id: string }>` |
| **File Path** | [DataTable.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/shared/DataTable.tsx) (`643` lines) |
| **Purpose** | Standardized ERP data grid supporting server-side or client-side pagination, search, drawer filters, sorting, column toggling, bulk selection, and CSV/Excel exports |
| **Functions** | `matchesFilterValue(raw, filterValue, fieldType)`, `handleExportCsv()`, `handleExportExcel()`, `toolbarColumns`, `toolbarBulkActions` |
| **Inputs** | `data`, `columns`, `query`, `onQueryChange`, `totalItems`, `filterConfig`, `statusOptions`, `enableDateRange`, `rowActions`, `bulkActions`, `onExportAll`, `syncUrlParams`, loading/error props |
| **Outputs** | Rendered responsive `<Table>`, pagination bar, filter drawer, active filter chips, exported `.csv`/`.xlsx` files |
| **State** | Local `internalQuery`, `internalModuleFilters`, `filterDrawerOpen`, `visibleColumns`, `selectedIds`; `hasLoadedOnceRef` |
| **Hooks** | `useToast()`, `useDataTableFilters()`, `useState`, `useMemo`, `useCallback`, `useRef` |
| **API Calls** | None directly (receives `data` from caller `useQuery` and optional `onExportAll` async callback) |
| **Permissions** | Optional `canExport?: boolean` prop controlled by caller `hasPermission(...)` |
| **Dependencies** | `DataTableToolbar`, `DataTableFilterDrawer`, `DataTablePagination`, `DataTableActions`, `StateViews`, `exportRowsToCsv`, `exportRowsToExcel`, `ui/table`, `ui/checkbox` |
| **Events** | Search debounce, sort toggle, filter apply/reset/remove chip, row checkbox toggle, row/bulk action clicks, CSV/Excel export |
| **Error Handling** | Renders `<ErrorState>` on `isError`; catches export errors via `toast.error` |
| **Testing** | Covered across 30+ tests in `apps/admin/src/__tests__/App.test.tsx` |
| **Improvement** | Break type cycle with `DataTableActions`, move `hasLoadedOnceRef` update into `useEffect`, split client-side filtering/sorting into custom hook |

### 1.2 `PermissionProvider` & Auth Hooks (`useAuth` / `usePermissions`)
| Field | Details |
|---|---|
| **Component** | `PermissionProvider` |
| **File Path** | [permissions.tsx](file:///D:/Revotek-ERP/apps/admin/src/lib/auth/permissions.tsx) (`109` lines) |
| **Purpose** | Central authentication session store, CSRF memory bridge, login/logout orchestration, and client-side RBAC check provider |
| **Functions** | `applyUser(nextUser)`, `refreshSession()`, `login(input)`, `logout()`, `hasPermission(permission?)` |
| **Inputs** | `children`, optional test overrides `initialUser`, `skipInitialFetch` |
| **Outputs** | `AuthContext.Provider` value (`user`, `isLoading`, `isAuthenticated`, `login`, `logout`, `refreshSession`, `hasPermission`) |
| **State** | `user: AuthenticatedUserSummary \| null`, `isLoading: boolean` |
| **Hooks** | `useState`, `useCallback`, `useEffect`, `useMemo`, `useContext` |
| **API Calls** | `GET /auth/me`, `POST /auth/login`, `POST /auth/logout` via `lib/api/client.ts` |
| **Permissions** | Grants `true` when role code includes `ceo_super_admin` or `user.permissions` contains requested code |
| **Dependencies** | `@revotek/shared`, `lib/api/client.ts` (`setCsrfToken`) |
| **Events** | Initial mount session probe, form login submit, header logout click |
| **Error Handling** | Resets `user` to `null` on `/auth/me` error; propagates `ApiClientError` from `login()` to caller form |
| **Testing** | Core provider used in `renderWithProviders` across all 55 tests in `App.test.tsx` |
| **Improvement** | Collapse redundant `if/else` in `refreshSession` catch block; connect with a global 401 Axios response interceptor |

### 1.3 `Header`
| Field | Details |
|---|---|
| **Component** | `Header` |
| **File Path** | [Header.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/layout/Header.tsx) (`397` lines) |
| **Purpose** | Global application top bar providing breadcrumbs, sidebar toggle, global search launcher, real-time notification feed popover, and user menu |
| **Functions** | Mutation handlers (`markReadMutation`, `markAllMutation`, `archiveMutation`), `handleLogout` |
| **Inputs** | `collapsed`, `onToggleCollapse`, `onOpenMobileMenu`, `onOpenGlobalSearch` |
| **Outputs** | Rendered header bar, notification popover (`top 8 unread`), profile dropdown |
| **State** | `popoverOpen: boolean`, React Query cache `['notifications', 'header']` |
| **Hooks** | `useLocation`, `useNavigate`, `useQueryClient`, `useAuth`, `useToast`, `useNotificationStream`, `useQuery`, `useEffect`, 3× `useMutation` |
| **API Calls** | `GET /notifications?unreadOnly=true&pageSize=8`, `PATCH /notifications/:id/(read\|unread\|archive)`, `PATCH /notifications/read-all`, `GET /notifications/stream` (SSE via hook) |
| **Permissions** | `users.read` / `settings.read` gate admin shortcut items inside profile dropdown |
| **Dependencies** | `Breadcrumbs`, `Popover`, `DropdownMenu`, `features/notifications/useNotificationStream`, `features/notifications/notification-helpers` |
| **Events** | Collapse toggle, mobile drawer open, `Ctrl+K` trigger, mark read/unread/archive, cross-tab `BroadcastChannel` sync, logout |
| **Error Handling** | Displays toast on mutation failure; SSE silently reconnects after 5s on error |
| **Testing** | Verified in Bell Notification & Admin Shell tests in `App.test.tsx` |
| **Improvement** | Decouple from `features/notifications/` by relocating `useNotificationStream` & `notification-helpers` into `src/hooks/` & `src/lib/` |

### 1.4 `FormFields` (`TextInputField`, `SelectField`, `FileUploadField`, `useUnsavedChangesWarning`)
| Field | Details |
|---|---|
| **Component** | Controlled Form Field Suite |
| **File Path** | [FormFields.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/shared/FormFields.tsx) (`316` lines) |
| **Purpose** | Wraps React Hook Form `<Controller>` with accessible labels, required markers, validation error messages, and file size/type validation |
| **Functions** | `useUnsavedChangesWarning`, `FormSection`, `TextInputField`, `TextareaField`, `SelectField`, `DatePickerField`, `CheckboxField`, `FileUploadField` |
| **Inputs** | `control`, `name`, `label`, `required`, `disabled`, options / `accept` / `onFileSelected` |
| **Outputs** | Controlled UI inputs bound to Zod-validated RHF state |
| **State** | Local `sizeError` in `FileUploadField` |
| **Hooks** | `useController` (via `<Controller>`), `useEffect` (`beforeunload` listener), `useState` |
| **API Calls** | None directly (`FileUploadField` hands valid `File` to parent uploader) |
| **Dependencies** | `react-hook-form`, `lib/media/cloudinary-upload.ts` (`validateUploadFile`), `ui/*` |
| **Error Handling** | Displays inline field validation error from `fieldState.error` and pre-upload validation messages |
| **Testing** | Directly unit-tested in `App.test.tsx` + consumed by 82 feature files |
| **Improvement** | Extract `useUnsavedChangesWarning` into `src/hooks/` |

### 1.5 `TaskDetailDrawerModal` *(Oversized Component Example)*
| Field | Details |
|---|---|
| **Component** | `TaskDetailDrawerModal` |
| **File Path** | [TaskDetailDrawerModal.tsx](file:///D:/Revotek-ERP/apps/admin/src/features/tasks/TaskDetailDrawerModal.tsx) (`1,174` lines) |
| **Purpose** | Complete task execution workspace handling workflow transitions, team assignment, scheduling/dispatch, GPS check-in/out, checklists, materials, customer confirmation, comments, dependencies, and attachments |
| **Functions** | `20` inline `useMutation` workflows + status/checklist/material/signature handlers |
| **Inputs** | `taskId`, `open`, `onOpenChange`, lookup lists (`employees`, `items`, `warehouses`) |
| **Outputs** | Full multi-tab drawer UI with action controls and download/export triggers |
| **State** | Active tab, form inputs for progress/material/checklist/signature/comment/dependency |
| **API Calls** | `GET /tasks/:id`, `POST /tasks/:id/(status\|assign\|respond\|schedule\|dispatch\|site-check-in\|start-work\|progress\|complete-work\|customer-confirmation\|site-check-out\|checklists\|materials/request\|comments\|review\|escalate\|attachments\|dependencies)`, `/tasks/materials/:id/(review\|issue\|consume-return)` |
| **Permissions** | `tasks.assign`, `tasks.dispatch`, `tasks.field_execute`, `tasks.approve`, `tasks.materials.request`, `tasks.materials.approve`, `media.upload`, `tasks.update` |
| **Testing** | Covered by Tasks workflow tests in `App.test.tsx` |
| **Improvement** | Split into per-tab components + `useTaskDetailMutations.ts` hook (High priority refactor candidate in Phase 3C) |

---

## 2. Key Frontend Utility & Backend Function Breakdowns

### 2.1 Frontend Client & Upload Functions
| Function & File | Responsibility | Parameters | Return Type | Side Effects / Error Handling | Reusable? |
|---|---|---|---|---|---|
| `apiGet / apiPost / apiPatch / apiPut / apiDelete / apiGetBlob` ([client.ts](file:///D:/Revotek-ERP/apps/admin/src/lib/api/client.ts)) | Typed HTTP client methods attaching CSRF header & session cookies | `(url, body/params?)` | `Promise<ApiSuccessResponse<T>>` or `{ blob, filename }` | Sets `X-CSRF-Token` on non-safe methods; converts errors into `ApiClientError` (`statusCode`, `code`, `requestId`) | Yes (164 consumers) |
| `uploadFileViaSignedCloudinaryWithProgress` ([cloudinary-upload.ts](file:///D:/Revotek-ERP/apps/admin/src/lib/media/cloudinary-upload.ts)) | Executes signed 3-step file upload (`validate -> /media/signature -> Cloudinary XHR -> /media`) | `{ file, category, relatedEntityType, relatedEntityId, onProgress?, signal? }` | `Promise<MediaAssetItem>` | Direct network XHR to Cloudinary (`allowed_formats` enforced); supports `AbortSignal`; throws `Error` | Yes (14 consumers) |
| `exportRowsToCsv` & `exportRowsToExcel` ([table-export.ts](file:///D:/Revotek-ERP/apps/admin/src/lib/export/table-export.ts)) | Generates formula-safe CSV or dynamic-imported ExcelJS `.xlsx` download | `(filename, [sheetName], columns, rows)` | `void` / `Promise<void>` | Creates & clicks temporary Blob `<a download>`; lazy-loads `exceljs` | Yes (shared by `DataTable` & helpers) |

### 2.2 Backend Core Middleware, Security & Domain Functions
| Function & File | Responsibility | Parameters | Return Type | Side Effects / DB Tables | Reusable? |
|---|---|---|---|---|---|
| `requireAuth` ([auth.ts](file:///D:/Revotek-ERP/apps/api/src/middleware/auth.ts)) | Validates Bearer/Cookie session, CSRF token (`timingSafeEqual`), idle timeout against 30s-cached security policy, and `mustChangePassword` lock | `(req, _res, next)` | `Promise<void>` | Queries `user_sessions`, `users`, `user_roles`, `roles`, `role_permissions`, `system_settings`; throttled `touchSessionLastSeen`; sets `AuthContext` | Global middleware |
| `recordAuditEvent` ([audit.service.ts](file:///D:/Revotek-ERP/apps/api/src/modules/audit/audit.service.ts)) | Persists immutable before/after audit trails while redacting sensitive keys (`password`, `token`, `otp`, `secret`, `apiKey`, `bankAccountNumber`, `aadharNumber`, `panNumber`) | `AuditEventInput` | `Promise<void>` | Inserts into `audit_logs`; logs warning & suppresses DB errors in mocked tests | Yes (20 modules) |
| `accessRequestsService.decideRequest` ([access-requests.service.ts](file:///D:/Revotek-ERP/apps/api/src/modules/admin/access-requests.service.ts)) | Executes 3-stage access approval (`manager -> admin -> ceo`), blocks self-approval, enforces manager/approver RBAC on `manager` stage, and activates roles/permissions | `(id, stage, input, meta)` | `Promise<AccessRequestItem>` | Updates `access_requests`, inserts `access_request_grants` / `user_roles`, emits notification & audit log | Domain service |
| `mediaService.createUploadSignature` & `registerUploadedAsset` ([media.service.ts](file:///D:/Revotek-ERP/apps/api/src/modules/media/media.service.ts)) | Validates file extensions/MIME/bytes, signs Cloudinary SHA-1 params including `allowed_formats`, and confirms `res.cloudinary.com` asset registration | `MediaSignatureRequest` / `ConfirmMediaUploadInput` | `MediaSignatureResponse` / `Promise<MediaAssetItem>` | Inserts `media_assets` & `audit_logs`; throws `BadRequestError` on blocked types or invalid origin URL | Yes (shared media service) |
| `applyStockMovementInTx` ([inventory.repository.ts](file:///D:/Revotek-ERP/apps/api/src/modules/inventory/inventory.repository.ts)) | Atomically updates warehouse stock balances with row lock (`lockOrCreateBalance`), computes weighted average cost, enforces non-negative stock, and writes immutable ledger rows | `(tx, params)` | `Promise<StockMovementRecord>` | Locks `stock_balances`, inserts `stock_movements`; throws `ConflictError` on insufficient stock | Yes (called by GRN, Issues, Returns, Transfers, Adjustments) |
| `dispatchDomainEvent` ([notification-dispatcher.service.ts](file:///D:/Revotek-ERP/apps/api/src/modules/notifications/notification-dispatcher.service.ts)) | Evaluates notification rules, resolves recipients & quiet hours, persists `notifications` + delivery logs, pushes live SSE via `notificationStreamHub`, dispatches email/WhatsApp/SMS/push | `DispatchDomainEventInput` | `Promise<DispatchResult>` | Writes `notifications`, `notification_recipients`, `notification_delivery_logs`; pushes SSE | Yes (cross-module dispatcher) |
| `executeCustomReportDefinition` ([custom-builder.compiler.ts](file:///D:/Revotek-ERP/apps/api/src/modules/reports/custom-builder.compiler.ts)) | Compiles user-built report definitions from strictly allowlisted `ALLOWED_BUILDER_SOURCES`, validates fields/filters in memory without raw dynamic SQL | `(params)` | `Promise<ReportDataset>` | Executes Drizzle queries scoped by `auth`, computes group/aggregate transforms | Reporting engine |
| `financeAccountingRepository.createJournalEntry` & `postJournalEntry` ([finance-accounting.repository.ts](file:///D:/Revotek-ERP/apps/api/src/modules/finance/finance-accounting.repository.ts)) | Enforces balanced double-entry (`sum(debit) === sum(credit)`), idempotency keys, and updates account balances transactionally | `(input, actorUserId)` / `(id, actorUserId)` | `Promise<JournalEntryItem>` | Transaction on `finance_journal_entries`, `finance_journal_lines`, `finance_accounts` | Finance core |
