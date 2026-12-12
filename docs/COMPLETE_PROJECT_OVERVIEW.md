# Complete Project Overview

Audit date: 2026-12-12. Code audited: commit `015d58a` on `main`. No application code was changed.

## 1. What the project is

Revotek ERP is an internal system for an elevator company. It covers staff, payroll, sales, customers and their lifts, AMC contracts, field service, stock, purchasing, finance, documents and reports. Three applications share one repository:

| Application | Users | State |
|---|---|---|
| Admin web (`apps/admin`) | Office staff and managers | All 14 modules have screens; 199 sidebar items, all routed |
| Employee mobile (`apps/employee-mobile`) | All employees | Attendance, leave, payslips, documents, requests and profile. No field work yet |
| API (`apps/api`) | Serves both | About 755 routes |

`README.md` still says the mobile application is deferred. That is out of date.

## 2. Report set

| Report | Content |
|---|---|
| [COMPLETE_PROJECT_AUDIT_SUMMARY.md](COMPLETE_PROJECT_AUDIT_SUMMARY.md) | Health, top findings, roadmap. Read this first |
| [MODULE_FEATURE_AUDIT.md](MODULE_FEATURE_AUDIT.md) | Every module and feature with its status |
| [BUSINESS_WORKFLOW_DOCUMENTATION.md](BUSINESS_WORKFLOW_DOCUMENTATION.md) | How each business process runs |
| [DATABASE_ARCHITECTURE_REVIEW.md](DATABASE_ARCHITECTURE_REVIEW.md) | Tables, keys, migrations, integrity |
| [SECURITY_AND_RBAC_AUDIT.md](SECURITY_AND_RBAC_AUDIT.md) | Sign-in, roles, vulnerabilities, fixes |
| [BUGS_ISSUES_AND_TECHNICAL_DEBT.md](BUGS_ISSUES_AND_TECHNICAL_DEBT.md) | All 243 findings with evidence |

Older documents in `docs/` and `Revotek_ERP_Documentation/` were left untouched. Where they disagree with these reports, these describe the code at the commit above.

## 3. Technology

| Layer | Technology |
|---|---|
| Monorepo | pnpm workspaces, Node 22 or later, TypeScript |
| API | Express 5, Drizzle ORM 0.45, `pg`, Zod 3, pino, helmet, express-rate-limit |
| Files and documents | Cloudinary, pdfkit (PDF), exceljs (Excel), nodemailer (e-mail), Swagger UI |
| Admin web | React 19, Vite 6, Tailwind 3, Radix UI, TanStack Query 5, React Hook Form, Recharts, React Router 7 |
| Mobile | Expo SDK 58, React Native 0.88, expo-router, SecureStore, expo-location, TanStack Query 5 |
| Shared | `@revotek/shared`: Zod schemas, types, enums, guidance content |
| Database | PostgreSQL, 37 SQL migrations |
| Tests | Vitest, Supertest, Testing Library |

About 215,000 lines of TypeScript. 925 files are tracked in git.

## 4. Folder architecture

```text
apps/
  api/src/
    app.ts, server.ts       app assembly; HTTP server and 60 s scheduler
    config/env.ts           validated environment variables
    db/schema, db/migrations, db/seed
    middleware/             auth, CSRF, rate limit, idempotency, errors, logging
    modules/<module>/       routes, controller, service, repository, scope
    shared/                 errors, HTTP helpers, mail, media, utilities
  admin/src/
    App.tsx                 routes with permission guards
    config/navigation.ts    sidebar
    features/<module>/      pages and dialogs
    components/, lib/       shared UI, API client, permission context
  employee-mobile/
    app/(auth), app/(tabs), app/ess, app/settings
    src/services, src/providers, src/components
packages/shared/src/<module>/   schemas, enums and types used by all three
docs/                       module documents and this audit
Revotek_ERP_Documentation/  original product and design specification
```

Output folders (`dist`) are git-ignored. On this machine they contain code that is not in the source (EN-01).

## 5. Backend architecture

A modular monolith. A request passes through:

1. Request ID, logging, helmet, CORS, cookie parser (`apps/api/src/app.ts`).
2. Rate limit, then JSON body up to 1 MB.
3. `requireAuth`: session lookup, CSRF check for cookie sessions, idle timeout, forced password change (`apps/api/src/middleware/auth.ts`).
4. `requirePermission` or `requireAnyPermission` on the route.
5. Controller parses input with a shared Zod schema.
6. Service applies business rules and record scope (`*.scope.ts`).
7. Repository runs Drizzle queries, with transactions and advisory locks for numbering and posting.
8. One response format: `success`, `data`, `error`, `meta.requestId`.

Most modules follow these layers. The main exception is `modules/crud-ops`, a second, generic edit and delete path that skips some module rules (SF-17, CD-07, CD-27). 11 of its handlers are unreachable because module routes match first (CL-31).

**Background work** runs inside the API process every 60 seconds (`apps/api/src/server.ts:26-50`): notifications and report schedules, expired session cleanup, temporary access expiry. Every 15 minutes it creates recurring and AMC tasks. There is no leader election, so two API instances could send reports and retries twice (RN-10, RN-18).

## 6. Application structure

- **Admin web.** Pages are lazy loaded and wrapped by a permission guard. Server state is held in TanStack Query. The API client adds the CSRF header. It does not handle an expired session after the first load (CL-07).
- **Mobile.** A session provider restores tokens from SecureStore. The API client refreshes an expired access token once and retries. Punches carry idempotency keys.
- **Both** use the same API, schemas and database. 23 endpoints are called by both clients. All 50 endpoints the mobile app calls exist.

## 7. Database architecture

220 tables built by migrations, 205 used by the code, 524 foreign keys. Money is stored as `numeric`. 30 tables are soft-deleted. Details: [DATABASE_ARCHITECTURE_REVIEW.md](DATABASE_ARCHITECTURE_REVIEW.md).

## 8. External services

| Service | Use | Checked? |
|---|---|---|
| Cloudinary | All uploads; private files served by signed URL | Signed link creation ran with dummy keys. Real upload and download not tested |
| SMTP | Password reset codes, notifications, reports, supplier and invoice e-mail | Not tested; left blank during the audit |
| SMS and WhatsApp (including Twilio settings) | Notification channels, if configured | Not tested |
| Browser and mobile push | Offered in settings | Cannot work today: the sender is a stub and the app registers no token (RN-29) |
| Microsoft Office viewer | Preview of Word and Excel files | Receives the signed link of the document (CL-24) |

No payment gateway, map or government e-invoice integration was found in the code.

## 9. Configuration

Settings are read and validated in `apps/api/src/config/env.ts`; templates are `apps/api/.env.example` and `apps/admin/.env.example`. The real `.env` files are git-ignored and have never been committed. The API template does not list the SMS, WhatsApp and Twilio settings that `env.ts` accepts.

## 10. How this audit was done

Code was read module by module. Typecheck and lint ran in the repository. Builds, tests and probes ran on a clean copy of the commit with a throwaway PostgreSQL 19 database, blank SMTP and dummy Cloudinary keys. The development database was not read or changed.

| Check | Result |
|---|---|
| Typecheck, 4 packages | Pass |
| ESLint | Pass |
| Prettier check | **Fails** on 789 files (670 ignoring line endings) |
| Production build of shared, API and admin | Pass |
| Tests | Pass: shared 5, API 212 (11 skipped), admin 58, mobile 45 |
| Live-database suites on the scratch database | Pass: 10, with 1 skipped (real Cloudinary) |
| 37 migrations and seed on an empty database | Pass |
| Code schema against migrated database | Every table and column present; 15 unused `guidance_*` tables extra |
| Migration snapshot against code schema | **Out of date** (EN-02) |
| Android bundle export | Pass |
| HTTP probes of suspected defects | 23 defects reproduced |

**Not checked:** admin screens in a browser, the mobile app on a device or emulator, an iOS build, real Cloudinary, SMTP, SMS or WhatsApp, load, the content of the development database, and any production server.
