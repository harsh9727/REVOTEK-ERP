# Phase 1 — Project Foundation

## Delivered Scope

- **pnpm Monorepo**: `apps/admin`, `apps/api`, `packages/shared`, shared root `tsconfig.base.json`, ESLint 9 + Prettier, `.gitignore`, and `.env.example`.
- **Shared Contracts (`@revotek/shared`)**: Brand color tokens, pagination query Zod schema (`pageSize`: 10, 25, 50, 100), standard `ApiSuccessResponse` / `ApiErrorResponse` envelopes, and `/api/v1/health` contract.
- **Backend API (`@revotek/api`)**:
  - Zod startup environment validation (`src/config/env.ts`).
  - Request ID correlation (`X-Request-Id`), structured JSON logging via Pino (`src/shared/logger/logger.ts`) with sensitive field redaction.
  - Security middleware: Helmet, strict CORS, JSON body size limit (`1mb`), API rate limiting.
  - Centralized `AppError` hierarchy, 404 handler, and `errorHandler` handling Zod, JSON syntax, and operational errors without leaking internals.
  - PostgreSQL connection pool and Drizzle ORM setup (`src/db/index.ts`), Drizzle Kit configuration (`drizzle.config.ts`), base timestamp/actor column helpers, and initial `system_settings` schema + generated SQL migration.
  - `GET /api/v1/health` endpoint and OpenAPI/Swagger docs at `/api/v1/docs`.
- **Admin Web Panel (`@revotek/admin`)**:
  - React 19 + Vite + strict TypeScript.
  - Tailwind CSS + shadcn/ui setup (`components.json`, `Button`, `Card`, `Badge`) themed with Revotek Elevators brand palette (`#123B70`, `#64748B`, `#111827`, `#FFFFFF`, `#F8FAFC`, `#E2E8F0`).
  - Centralized Axios API client and TanStack Query provider.
  - Live Phase 1 Foundation Readiness page querying `/api/v1/health`.
