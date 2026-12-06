# Revotek ERP — Engineering & Code Standards

**Audit Phase:** Phase 1 Deliverable (Standards aligned to existing repo toolchain)  
**Date:** 2026-12-06  
**Stack:** TypeScript + React 19 + Vite + Tailwind/shadcn/ui + Node 22 + Express 5 + PostgreSQL + Drizzle ORM + Zod + `pnpm`

---

## 1. Repository & Configuration Standards

- **Formatting:** Governed by root [`.prettierrc`](file:///D:/Revotek-ERP/.prettierrc) (`semi: true`, `singleQuote: true`, `trailingComma: 'all'`, `printWidth: 100`, `tabWidth: 2`).
- **Linting:** Governed by root [`eslint.config.mjs`](file:///D:/Revotek-ERP/eslint.config.mjs) (`@eslint/js`, `typescript-eslint`, `react-hooks`, `react-refresh`). Zero errors required before committing (`pnpm lint`).
- **Type Safety:** Strict TypeScript (`pnpm typecheck`). Never introduce `as any` or `: any` in non-test code (current backend count: **0** — keep at 0).
- **Logging Hygiene:**
  - Frontend (`apps/admin/src`): **Zero** `console.*` calls in committed code (current count: **0**).
  - Backend (`apps/api/src`): Use structured `pino` logger (`getLogger()`), never `console.log`. Exceptions: standalone CLI seed/migration scripts executed outside the HTTP server if documented.

---

## 2. Frontend Architecture & Component Standards (`apps/admin`)

1. **Routing & Code Splitting:**
   - Top-level pages MUST use `React.lazy()` in `src/App.tsx` (except tiny login/shell routes) wrapped with a shared `<Suspense>` loader and [`ErrorBoundary`](file:///D:/Revotek-ERP/apps/admin/src/components/shared/ErrorBoundary.tsx).
2. **File & Component Size Guidelines:**
   - Keep pages under **400 lines** where practical; extract complex modals/drawers, form tabs, and table column definitions into colocated feature sub-files (`*Columns.tsx`, `*Modal.tsx`, `*Form.tsx`).
   - Do not duplicate helper files (`*-helpers.ts`) across modules for cross-cutting concerns.
3. **Centralized Formatting & Exports:**
   - Currency (INR) and localized `en-IN` / `Asia/Kolkata` date formatting MUST use `apps/admin/src/lib/formatters.ts` (once consolidated in Phase 6). Do not instantiate new `new Intl.NumberFormat('en-IN', ...)` in feature files.
   - File/CSV downloads MUST use `apps/admin/src/lib/export/table-export.ts` (`saveBlobDownload` / `exportRowsToCsv`) rather than writing manual `URL.createObjectURL` + `a.click()` boilerplate.
4. **DataTable & React Query Best Practices:**
   - Static `filterConfig`, `statusOptions`, and non-dependent `columns` arrays SHOULD be hoisted outside component render bodies or wrapped in `React.useMemo`.
   - When a resource uses SSE live updates (`useNotificationStream`), avoid aggressive duplicate background `refetchInterval` polling.
5. **Frontend Security Rules:**
   - **Never** store auth tokens or secrets in `localStorage` / `sessionStorage`.
   - **Always** construct API URLs with `clientEnv.VITE_API_BASE_URL` (never hardcode `/api/v1/...`).
   - **Always** pass `'noopener,noreferrer'` on `window.open(..., '_blank', 'noopener,noreferrer')`.
   - **Never** use `dangerouslySetInnerHTML`, `innerHTML`, or `eval`.

---

## 3. Backend Architecture & API Standards (`apps/api`)

1. **Controller / Service / Repository Boundaries:**
   - **Routes/Controllers**: Validate inputs with Zod schemas from `@revotek/shared`, extract actor metadata via shared `getActorMeta(req)`, enforce middleware permissions, call services, return via `sendSuccess`. Never write raw DB queries inside route handlers.
   - **Services**: Business rules, RBAC scope guards, audit logging, transaction orchestration.
   - **Repositories**: Parameterized Drizzle ORM queries only. Never use `db.select().from(table)` without explicit column projection (except narrow config tables) or bounded `.where()`/`.limit()` clauses on growing transactional/log tables.
2. **HTTP & Security Guardrails:**
   - Rate limiter middleware MUST execute before `express.json()`/`urlencoded()`.
   - Configure `trust proxy` explicitly from environment config when behind reverse proxies.
   - All write/decision endpoints MUST verify RBAC permissions **and** stage/record-level ownership/approver authorization cleanly (throwing `ForbiddenError` 403 for permission failures, `UnauthorizedError` 401 only for missing/invalid session).
   - Never interpolate raw user/DB strings into `Content-Disposition`, CSV cells, or HTML emails — always run `sanitizeDownloadFilename`, unified `escapeCsvCell` (neutralizing `=`, `+`, `-`, `@`, `\t`, `\r`), and `escapeHtml`.
   - Secrets comparisons (webhooks/tokens) MUST use `crypto.timingSafeEqual`.
   - Admin user password creation/reset flows MUST enforce `adminSecurityService.assertPasswordMeetsPolicy`.
3. **Database & Drizzle Migrations:**
   - **NEVER delete or rewrite** existing files in `apps/api/src/db/migrations/`. All schema fixes/indexes MUST be created as **new additive migrations** generated via `drizzle-kit generate` and verified across PostgreSQL 18 & 19 compatibility.
   - Always include an `error` handler on `pg.Pool` and memoize the Drizzle instance.

---

## 4. Pull Request / Change Verification Checklist

Every cleanup or feature PR must pass sequentially:
1. `pnpm --filter @revotek/shared build`
2. `pnpm typecheck`
3. `pnpm lint`
4. `pnpm format:check`
5. `pnpm test` (`@revotek/shared`, `@revotek/api`, `@revotek/admin`)
6. `pnpm build` (verify Vite chunk sizes & clean output)
7. Zero leftover debug files, temporary scripts, or dead exports.
