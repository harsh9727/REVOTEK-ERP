# Revotek Elevators ERP — Production Readiness & Deployment Guide

## 1. Stage 1 Completion Summary

Stage 1 delivers the complete **Revotek Elevators ERP Admin Web Panel** (`apps/admin`), Modular Monolith API (`apps/api`), Shared Validation & Types (`packages/shared`), and PostgreSQL Drizzle ORM schemas & SQL migrations (`0000` through `0014`, covering 65 relational tables).

> **Stage 2 Scope Notice:** Employee Mobile Application development is intentionally deferred to Stage 2. All `/api/v1` endpoints, authentication flows, and RBAC permission checks are built cleanly to serve both the Stage 1 Admin Panel and future Stage 2 mobile clients.

---

## 2. Production Architecture & Build Artifacts

- **Frontend (`apps/admin`)**: Static Vite + React 19 bundle (`apps/admin/dist/`), served via Nginx, Cloudflare Pages, Vercel, or any reverse-proxy CDN routing `/api/*` to `@revotek/api`.
- **Backend (`apps/api`)**: Compiled Node.js 22 + Express 5 JavaScript server (`apps/api/dist/server.js`) using Drizzle ORM over PostgreSQL (`pg` pool) and Pino structured JSON logging.
- **Media Storage**: Cloudinary signed direct uploads (`POST /api/v1/media/sign-upload` + `POST /api/v1/media/assets`), keeping `CLOUDINARY_API_SECRET` strictly on the backend.

---

## 3. Environment Variable Inventory

### Backend (`apps/api/.env`)
| Variable | Required | Purpose |
|---|---|---|
| `NODE_ENV` | Yes | `production` |
| `PORT` | Yes | API listening port (default `4000`) |
| `CORS_ORIGIN` | Yes | Exact Admin Web Panel origin(s) |
| `DATABASE_URL` | Yes | PostgreSQL connection URI |
| `LOG_LEVEL` | No | `info` or `warn` |
| `API_RATE_LIMIT_WINDOW_MS` | No | Rate-limit window (default `900000`) |
| `API_RATE_LIMIT_MAX` | No | Max requests per signed-in session (or per IP when signed out) per window (default `1000`) |
| `CLOUDINARY_CLOUD_NAME` | For media | Cloudinary cloud identifier |
| `CLOUDINARY_API_KEY` | For media | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | For media | Backend-only secret for upload signatures |
| `CLOUDINARY_UPLOAD_FOLDER` | No | Folder prefix (default `revotek-erp`) |

### Frontend (`apps/admin/.env`)
| Variable | Required | Purpose |
|---|---|---|
| `VITE_API_BASE_URL` | Yes | Public API URL (e.g., `https://api.revotek.in/api/v1`) |
| `VITE_APP_NAME` | No | `Revotek Elevators ERP` |

---

## 4. Database Migration, Seed & Backup Runbook

1. **Apply Drizzle SQL migrations** against the target PostgreSQL instance:
   ```bash
   pnpm --filter @revotek/api db:migrate
   ```
   *(15 generated SQL migrations exist in `apps/api/src/db/migrations/0000_*.sql` .. `0014_*.sql`.)*
2. **Seed initial RBAC catalog & super-admin bootstrap**:
   ```bash
   pnpm --filter @revotek/api db:seed
   ```
3. **Backup & Restore Strategy**:
   - **Automated Daily Logical Backups**: Schedule `pg_dump --format=custom --no-owner --file=revotek_erp_$(date +%F).dump "$DATABASE_URL"` into encrypted off-host object storage with 30-day retention.
   - **Point-in-Time Recovery (PITR)**: Enable PostgreSQL WAL archiving / managed PostgreSQL PITR in production.
   - **Restore Drill**: Verify quarterly restores into staging using `pg_restore --clean --if-exists --dbname="$STAGING_DB_URL" revotek_erp_YYYY-MM-DD.dump` followed by `GET /api/v1/health?strict=true`.

---

## 5. Security Controls Implemented

- `scrypt` password hashing with random per-user salts and timing-safe verification.
- `HttpOnly`, `SameSite=Lax` session cookies + `X-CSRF-Token` validation on cookie-authenticated mutations, plus Bearer token support.
- Granular RBAC middleware (`requireAuth`, `requirePermission`) across 12 predefined enterprise roles (`ceo_super_admin`, `system_admin`, `hr_manager`, `accountant`, `sales_manager`, `sales_executive`, `service_manager`, `service_coordinator`, `inventory_manager`, `technician`, `employee`, `readonly_user`).
- Server-side GST/subtotal/grand-total calculation, overpayment rejection, negative-stock guards, paid payroll/invoice immutability, self-service payslip isolation, and immutable `audit_logs`.
- Helmet HTTP security headers, `X-Request-Id` tracing, strict Zod validation, and rate limiting.
