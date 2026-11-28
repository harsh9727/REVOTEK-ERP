# Revotek Elevators ERP

Enterprise Resource Planning (ERP) Admin Web Panel and Modular Monolith API for **Revotek Elevators**.

> **Scope Note:** Stage 1 delivers the complete **Admin Web Panel** (`apps/admin`), Backend REST API (`apps/api`), Shared Validation & Contracts (`packages/shared`), and PostgreSQL + Drizzle ORM schema/migrations across all **14 ERP modules** (Phases 1–18). Stage 2 (Employee Mobile Application) is deferred as a separate stage and will consume the same `/api/v1` API.

## Monorepo Structure

```text
revotek-erp/
  apps/
    admin/                    # React 19 + Vite + TypeScript + shadcn/ui + Tailwind CSS
    api/                      # Node.js 22 + Express 5 + TypeScript + Drizzle ORM
  packages/
    shared/                   # Shared Zod schemas, constants, and API response types
  docs/                       # Development tracker & production readiness runbook
  Revotek_ERP_Documentation/  # Product, architecture, database, security & UI specs
  package.json
  pnpm-workspace.yaml
  tsconfig.base.json
  eslint.config.mjs
  .prettierrc
  .env.example
```

## Implemented Modules (Stage 1)

1. **Dashboard & Business Analytics** — Role-aware 15 KPI cards, date presets, and 7 Recharts analytics visualizations (`/` & `/analytics`).
2. **HR Management** — Employees, Departments, Designations, Employee Documents (Cloudinary), Performance Reviews.
3. **Attendance & Leave Management** — Attendance check-in/out & corrections, Leave Types/Approvals/Balances, Holidays, Shifts.
4. **Payroll Management** — Salary Structures, Monthly Payroll Runs, Salary Advances, Employee Loans, PDF Payslips, Payroll Reports.
5. **Task Management** — Installation & Service Tasks, Assignments, Status History, Comments, Attachments, Overdue tracking.
6. **CRM Management** — Leads / Inquiries, Lead Sources, Follow-ups, Sales Pipeline, Lost Lead tracking, CRM Reports.
7. **Customer & Elevator Management** — Customers, Contacts, Sites / Buildings, Elevators, Service History, Lead-to-Customer conversion.
8. **Document Management & Sales** — Estimates, Contracts, Invoices, Receipts, Work Orders, Service Reports, PDFKit Downloads, Document Library.
9. **AMC Management** — AMC Contracts, Active/Expiring/Expired views, Auto-scheduled Preventive Visit Schedules, Contract Renewals.
10. **Inventory Management** — Items / SKUs, Categories, Units, Warehouses, Stock In/Out, Inter-warehouse Transfers, Task Material Allocations, Immutable Stock Ledger, Low Stock Alerts.
11. **Purchase Management** — Suppliers, Purchase Requests, Purchase Orders, Goods Receipt (auto Stock In), Supplier Invoices, Purchase Returns.
12. **Finance Management** — Operational Expenses & Categories, Customer Receipts, Supplier Payouts, Outstanding Receivables/Payables, Financial Reports.
13. **Notifications & Reports** — Operational Alert Center, Reminder Sync, Alert Preferences, Header Notification Bell, and Unified 10-Domain Reports with Excel/CSV/Print/PDF exports.
14. **Administration & Settings** — Users, Roles & Permissions, Approval Workflows, Audit Logs, Company Settings, System Settings.

## Common Commands

```bash
# Install dependencies
pnpm install

# Build shared package first (required on fresh clone)
pnpm --filter @revotek/shared build

# Development servers
pnpm dev

# Verification checks
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test
pnpm build

# Drizzle ORM & Drizzle Kit database migrations
pnpm db:generate
pnpm db:migrate
pnpm --filter @revotek/api db:seed
```

## Key Documentation & API Endpoints

- `GET /api/v1/health` — API & PostgreSQL health check (`?strict=true` returns `503` if DB is disconnected)
- `GET /api/v1/openapi.json` — OpenAPI 3.0 JSON specification
- `GET /api/v1/docs` — Interactive Swagger UI documentation
- [Development Progress Tracker](docs/DEVELOPMENT_PROGRESS.md)
- [Production Readiness & Deployment Guide](docs/production-readiness.md)
