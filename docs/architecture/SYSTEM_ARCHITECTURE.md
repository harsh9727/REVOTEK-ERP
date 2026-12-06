# Revotek ERP — Complete Application System Architecture

**Audit Phase:** Phase 1 (Read-Only Architecture Audit — No Source Files Modified)  
**Date:** 2026-12-06  
**Workspace:** `d:\Revotek-ERP` (`pnpm` monorepo)  
**Scope:** Root workspace, `apps/admin`, `apps/api`, `packages/shared`, PostgreSQL (Drizzle ORM), Cloudinary, and runtime infrastructure

---

## 1. Technology Stack & Monorepo Layout

```text
Revotek-ERP/
├── apps/
│   ├── admin/                  # React 19 + Vite 6 + TypeScript + Tailwind + shadcn/ui + TanStack Query Admin Panel (229 src files)
│   └── api/                    # Node.js + Express 5 + TypeScript Modular Monolith API + PostgreSQL/Drizzle (24 modules, 198 tables)
├── packages/
│   └── shared/                 # @revotek/shared Zod schemas, enums, transition maps, & TypeScript contracts (23 folders, 1,183 exports)
├── docs/                       # Module audits, cleanup/security/perf reports, and docs/architecture/*
├── Revotek_ERP_Documentation/  # Legacy reference documentation (17 files)
├── package.json                # Root pnpm scripts (dev, build, typecheck, lint, format, test, db:*)
├── pnpm-workspace.yaml         # Workspace globs: apps/*, packages/*
├── tsconfig.base.json          # Strict TS baseline inherited by all workspaces
├── eslint.config.mjs           # ESLint flat config (@eslint/js, typescript-eslint, react-hooks, react-refresh)
├── .prettierrc                 # Semi, singleQuote, trailingComma: all, printWidth: 100
└── cspell.json                 # Workspace spell-check dictionary
```

| Layer | Technologies | Notes |
|---|---|---|
| **Frontend (`@revotek/admin`)** | React 19, Vite 6 (`vite.config.ts`), TypeScript, Tailwind CSS, shadcn/ui (16 primitives), Lucide React, TanStack Query v5, React Hook Form + `@hookform/resolvers`, Axios, Recharts, ExcelJS (dynamic import) | Route-level `React.lazy()` code splitting + manual vendor chunking (`vendor-react`, `vendor-data`, `vendor-radix`, `vendor-charts`, `vendor-icons`) |
| **Backend (`@revotek/api`)** | Node.js, Express 5, TypeScript, Drizzle ORM (`0.45.2`) + `pg.Pool`, Zod, Helmet, CORS, `cookie-parser`, `express-rate-limit`, Pino + `pino-http`, PDFKit, ExcelJS, Nodemailer, `swagger-ui-express` | Modular monolith with 675 HTTP route handlers, SSE hub, and 60s background scheduler loop |
| **Database & Migrations** | PostgreSQL (v18/v19 compatible), Drizzle Kit (`0.31.10`) | 198 tables, 118 `pgEnum`s, 33 sequential SQL migrations (`0000`–`0032`), plus [pre-migrate-enums.ts](file:///D:/Revotek-ERP/apps/api/src/db/pre-migrate-enums.ts) |
| **Shared Contracts (`@revotek/shared`)** | Zod (`^3.25.0`), TypeScript (`composite: true`, NodeNext ESM) | Single contract boundary imported by both `apps/admin` and `apps/api` |
| **File / Binary Storage** | Cloudinary (direct signed browser upload via XHR + server-signed authenticated delivery URLs) | Confidential documents use `deliveryType: 'authenticated'`; PDFs & Excel files streamed directly by API or generated via lazy ExcelJS |

---

## 2. High-Level System Architecture & Communication Diagram

```mermaid
flowchart TB
  subgraph Client["Browser — @revotek/admin (React 19 + Vite)"]
    UI["Pages, Modals & DataTable"]
    Form["React Hook Form + zodResolver"]
    Query["TanStack React Query Cache"]
    AuthCtx["PermissionProvider (CSRF in memory)"]
    Axios["lib/api/client.ts (withCredentials + X-CSRF-Token)"]
    SSEClient["EventSource (/notifications/stream)"]
  end

  subgraph Shared["@revotek/shared"]
    Contracts["Zod Schemas, Enums, State Maps, DTO Types"]
  end

  subgraph Server["Node.js — @revotek/api (Express 5 Modular Monolith)"]
    MW["Middleware: requestId -> pino-http -> helmet -> cors -> cookieParser -> rateLimit -> json -> requireAuth -> requirePermission"]
    Routers["23 Route Modules + crud-ops (675 handlers)"]
    Services["Domain Services & Scope Guards"]
    Repos["Drizzle Repositories & Analytics"]
    Jobs["60s Scheduler Loop (server.ts)"]
    SSEHub["NotificationStreamHub (SSE)"]
    Audit["audit.service.ts"]
  end

  subgraph External["External & Persistence Infrastructure"]
    PG[("PostgreSQL (198 tables)")]
    Cloud["Cloudinary Signed Storage"]
    SMTP["Nodemailer / SMTP + Optional WebPush/WhatsApp/SMS"]
  end

  Contracts --> Form
  Contracts --> Routers
  UI --> Form
  UI --> Query
  Query --> Axios
  AuthCtx --> Axios
  Axios -->|HTTPS Cookie + JSON + CSRF| MW
  SSEHub -->|text/event-stream| SSEClient
  MW --> Routers --> Services --> Repos --> PG
  Services --> Audit --> PG
  Services -->|Notifications / Alerts| SSEHub
  Jobs --> Services
  UI -->|Direct Signed XHR Upload| Cloud
  Services -->|Sign Upload Params & Private Read URLs| Cloud
  Services --> SMTP
```

---

## 3. Core Architectural Subsystems (20-Area Blueprint)

1. **Root Application Structure:** Managed by root [package.json](file:///D:/Revotek-ERP/package.json) (`pnpm` workspaces) enforcing strict TS ([tsconfig.base.json](file:///D:/Revotek-ERP/tsconfig.base.json)), Prettier, and ESLint (`pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`).
2. **Frontend Application Structure:** React 19 SPA rooted in [main.tsx](file:///D:/Revotek-ERP/apps/admin/src/main.tsx) → [AppProviders.tsx](file:///D:/Revotek-ERP/apps/admin/src/app/providers/AppProviders.tsx) → [App.tsx](file:///D:/Revotek-ERP/apps/admin/src/App.tsx) (`2,297` lines) → [ProtectedRoute.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/auth/ProtectedRoute.tsx) → [AdminLayout.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/layout/AdminLayout.tsx) → `17` feature folders under `apps/admin/src/features/`.
3. **Backend Application Structure:** Express 5 factory in [app.ts](file:///D:/Revotek-ERP/apps/api/src/app.ts) launched by [server.ts](file:///D:/Revotek-ERP/apps/api/src/server.ts), organized into `24` domain folders under `apps/api/src/modules/` plus `config/`, `middleware/`, `shared/`, `docs/`, and `db/`.
4. **Shared Packages:** `@revotek/shared` (`packages/shared/src/`) exports `1,183` pure TypeScript/Zod symbols across `23` domain subfolders with `zod`-only dependency.
5. **Module Structure:** Frontend modules group pages, modals, and `*-helpers.ts` inside `features/<module>/`. Backend modules consistently split `*.routes.ts`, `*.controller.ts`, `*.service.ts`, `*.repository.ts`, `*.scope.ts`, plus `*-ops.repository.ts` / `*-analytics.repository.ts` for larger domains. Cross-cutting `DELETE`/`PATCH` endpoints live in [crud-ops.routes.ts](file:///D:/Revotek-ERP/apps/api/src/modules/crud-ops/crud-ops.routes.ts).
6. **Component Structure:** `16` Tailwind/Radix primitives in `components/ui/`, `18` shared composite files in `components/shared/` (centered on `DataTable`, `FormFields`, `RecordDetailDialog`, `ConfirmDeleteDialog`, `StateViews`, `ToastProvider`, `ErrorBoundary`), `5` layout shell files, and `171` feature files.
7. **API Architecture:** REST JSON under `APP_CONSTANTS.apiBasePath` (`/api/v1`), uniform response envelopes (`ApiSuccessResponse<T>` / `ApiErrorResponse` via [response.ts](file:///D:/Revotek-ERP/apps/api/src/shared/http/response.ts)) containing `{ success, data|error, meta: { requestId, pagination? } }`. Binary PDFs, CSVs, ZIPs, and SSE streams bypass JSON envelopes. Swagger/OpenAPI spec is served at `/api/v1/openapi.json` and `/api/v1/docs` (authenticated in production).
8. **Database Architecture:** Single PostgreSQL database via `pg.Pool` (`max: 10`, `statement_timeout: 30_000`) and memoized Drizzle instance ([db/index.ts](file:///D:/Revotek-ERP/apps/api/src/db/index.ts)), `198` tables, `118` enums, `28` soft-deleted (`deletedAt`) tables, advisory locks (`pg_advisory_xact_lock`) and `db.transaction` (`140+` transactional blocks) ensuring atomic sequence numbering, stock movements, payroll runs, and double-entry finance journals.
9. **Authentication Architecture:** Opaque 32-byte random session tokens hashed with SHA-256 stored in `user_sessions`, delivered via HttpOnly cookie (`SESSION_COOKIE_NAME`, default `revotek_session`) or `Authorization: Bearer <token>` (mobile-ready). Passwords use Node `crypto.scrypt` + `timingSafeEqual`; password reset uses 6-digit SMTP OTP (`crypto.randomInt`) + single-use grant tokens + login lockout tracking (`adminSecurityService`).
10. **Authorization & RBAC Architecture:** Database-backed RBAC (`users` ↔ `user_roles` ↔ `roles` ↔ `role_permissions` ↔ `permissions`: `252` seeded permission codes across `19` default system roles in [rbac-catalog.ts](file:///D:/Revotek-ERP/apps/api/src/db/seed/rbac-catalog.ts), plus temporary `access_request_grants`). Both route middleware (`requirePermission`/`requireAnyPermission`) and domain `*.scope.ts` guards enforce `ceo_super_admin` wildcard + role/department/self/reporting-manager data isolation and field masking (bank accounts, statutory IDs).
11. **Frontend State Management Architecture:** No Redux/Zustand. Server state uses TanStack Query (`QueryClient` `staleTime: 30_000`); auth/RBAC & toasts use React Context (`AuthContext`, `ToastContext`); table/modal/filter state uses local React state + optional URL search param sync (`useDataTableFilters`).
12. **Form Handling Architecture:** `react-hook-form` + `zodResolver` + shared `@revotek/shared` Zod schemas rendered via controlled `<Controller>` fields in [FormFields.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/shared/FormFields.tsx).
13. **Validation Architecture:** Shared Zod schemas validate both frontend forms and backend request bodies/params/queries (throwing `ZodError` → formatted as HTTP `422 VALIDATION_ERROR` with field paths by [error-handler.ts](file:///D:/Revotek-ERP/apps/api/src/middleware/error-handler.ts)).
14. **Error Handling Architecture:** Backend operational errors extend `AppError` ([app-error.ts](file:///D:/Revotek-ERP/apps/api/src/shared/errors/app-error.ts): `400`, `401`, `403`, `404`, `409`, `422`), logged via Pino and serialized without stack traces. Frontend `lib/api/client.ts` normalizes Axios errors into `ApiClientError` (`statusCode`, `code`, `requestId`), surfaced via `ToastProvider` or `ErrorState` alongside root/layout `ErrorBoundary`.
15. **Notification Architecture:** Hybrid event-driven + scheduled system: domain services call `dispatchDomainEvent()` -> resolves rule + dynamic recipients -> writes `notifications` & `notification_delivery_logs` -> pushes real-time SSE via `NotificationStreamHub` (`/api/v1/notifications/stream`) -> triggers email/WhatsApp/SMS/push relay providers (`notification-providers.ts`). Frontend `Header` combines SSE with `BroadcastChannel` multi-tab sync + 180s fallback poll.
16. **File Upload & Document Architecture:** Direct client-to-Cloudinary uploads authorized by `POST /api/v1/media/signature` (server signs folder, `public_id`, `type`, `allowed_formats`), confirmed via `POST /api/v1/media` (`media_assets`), and read via time-limited authenticated Cloudinary URLs (`GET /media/:id/signed-url` or DMS/HR/Customer download endpoints). Enterprise DMS adds folder hierarchy, versioning (`dms_document_versions`), SHA-256 deduplication checks, legal holds, external token shares, and in-memory ZIP streaming.
17. **Logging & Audit Architecture:** `requestIdMiddleware` stamps `X-Request-Id` (`WeakMap` via `request-context.ts`); `pino-http` logs structured HTTP traffic; `audit.service.ts` records `beforeData`/`afterData` JSON diffs in `audit_logs` with recursive redaction of `SENSITIVE_KEYS` (`password`, `token`, `otp`, `secret`, `bankAccountNumber`, `aadharNumber`, `panNumber`, etc.). Modules like CRM, Customers, DMS, and Tasks also maintain module-specific activity tables.
18. **Background Jobs & Scheduler Architecture:** `server.ts` runs an in-process 60-second `setInterval` (`schedulerTimer.unref()`) invoking 4 sweepers cleanly: `notificationSchedulerService.runTick()`, `reportSchedulerService.runTick()`, `adminSecurityService.cleanupExpiredAuthRecords()`, and `accessRequestsService.expireTemporaryAccessGrants()`. Note: multi-instance horizontal scaling would duplicate cron ticks unless guarded by a distributed DB lock.
19. **Testing Architecture:** Vitest across all 3 packages: `@revotek/shared` (`src/__tests__/shared.test.ts`, 5 tests), `@revotek/api` (48 Vitest files using `supertest` + spy mocks in `--pool=forks --poolOptions.forks.singleFork`, 181 tests), and `@revotek/admin` (`jsdom` + Testing Library in `App.test.tsx`, 55 tests). No E2E Playwright/Cypress suite exists.
20. **Deployment & Configuration Architecture:** Strict Zod env validation at startup ([apps/api/src/config/env.ts](file:///D:/Revotek-ERP/apps/api/src/config/env.ts), [apps/admin/src/config/env.ts](file:///D:/Revotek-ERP/apps/admin/src/config/env.ts)); `TRUST_PROXY` support; production gate requiring auth on Swagger `/docs` & `/openapi.json`; graceful `SIGINT`/`SIGTERM` shutdown closing HTTP server + PostgreSQL pool in `server.ts`. Vite dev server proxies `/api -> localhost:4000`.
