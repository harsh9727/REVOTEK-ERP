# Revotek ERP — Guidance & Knowledge Center Implementation Plan

**Design Phase:** Phase 1 Complete (Awaiting Approval Before Phase 2 Code Execution)  
**Date:** 2026-12-06  
**Scope:** End-to-end delivery of the Guidance & Knowledge Center across `@revotek/shared`, `@revotek/api`, PostgreSQL (Drizzle migration), and `@revotek/admin`.

---

## 1. Execution Principles

1. **Zero Architecture Drift:** Use existing Tailwind + shadcn/ui + DataTable + FilterDrawer + React Query + React Hook Form + Express 5 + Drizzle + Cloudinary (`media_assets`) + Pino + RBAC.
2. **Database Safety:** Create only **additive** Drizzle migration(s) (`drizzle-kit generate`) — never edit or remove existing `0000`–`0032` SQL files.
3. **Code-Grounded Seed Content:** All seeded Module Guides, Fields, Features, Workflows, Relationships, Impact Rules, FAQs, Troubleshooting items, and Glossary entries must link to verified Revotek ERP files, routes, Zod schemas, permissions, and DB tables, carrying explicit verification badges (`verified_implemented`, `partially_implemented`, `planned`, `requires_confirmation`).
4. **Incremental Build & Test Gate:** After every phase, run `pnpm --filter @revotek/shared build`, sequential `typecheck`, `pnpm lint`, Vitest unit/API tests, and Vite build checks before proceeding.

---

## 2. Detailed Phased Roadmap (Phases 2–8)

### Phase 2 — Guidance Core (Schema, Shared Contracts, RBAC, Dashboard, Modules, Articles & Search)
- **Shared Package (`packages/shared/src/guidance/`):**
  - `guidance.enums.ts`, `guidance.types.ts`, `guidance.validators.ts`, `guidance.schema.ts`; export via `packages/shared/src/index.ts`.
  - Extend `MEDIA_CATEGORIES` in `media.schema.ts` with `'guidance_attachment'`.
- **Database (`apps/api/src/db/`):**
  - Add `apps/api/src/db/schema/guidance.ts` (15 tables + 4 enums), export from `schema/index.ts`, generate additive Drizzle migration (`0033_*`), verify with `pre-migrate-enums.ts` & `db:migrate` across PG 18/19.
- **RBAC (`rbac-catalog.ts` & `rbac-seed.ts`):**
  - Add `guidance.read`, `guidance.manage`, `guidance.publish`, `guidance.delete`, `guidance.settings.manage`; assign `guidance.read` to all active roles cleanly.
- **Backend Core (`apps/api/src/modules/guidance/`):**
  - Implement `guidance.routes.ts`, `guidance.controller.ts`, `guidance.service.ts`, `guidance.repository.ts`, `guidance.scope.ts`, and initial `guidance-seed.helper.ts` covering all **21 ERP domains** (marking Complaint & Service clearly as *Partially Implemented* and Settings as *Distributed*).
  - Endpoints: `/dashboard`, `/modules`, `/modules/:slug`, `/articles`, `/articles/:slug`, `/search`, `/favorites/:articleId/toggle`.
- **Frontend Core (`apps/admin/src/`):**
  - Add `Guidance Center` sidebar group (`NAV_MODULES` in `navigation.ts`) and lazy routes in `App.tsx`.
  - Build `GuidanceDashboardPage`, `GuidanceModulesDirectoryPage`, `GuidanceArticleViewerPage` (3-pane doc viewer + safe `GuidanceBlockRenderer`), `GuidanceArticlesFeedPage` (`recent` / `favorites`), and unified debounced `GuidanceSearchBar`.

### Phase 3 — Field Dictionary
- **Backend & Seed:**
  - Implement `GET /guidance/fields` & `GET /guidance/fields/:id` with multi-facet search/filter (`moduleSlug`, `pageName`, `fieldType`, `isRequired`, `search`).
  - Seed verified Form & Field Dictionary entries across key modules: Employees, Attendance/Leave, Tasks, Service Complaints, CRM Leads/Opportunities, Customers/Sites/Elevators, AMC Contracts (verified against `createAmcContractSchema`), Inventory Items/GRN/Issues, Purchase Requests/POs, Payroll Structures/Runs, Expenses/Sales Invoices/Payments, DMS Documents, Users/Roles.
- **Frontend (`GuidanceFieldDictionaryPage.tsx`):**
  - Reuse `DataTable` + `DataTableFilterDrawer` (filters: Module, Field Type, Required/Optional, Editable, Auto-Generated) + `RecordDetailDialog` / detail drawer showing all 20+ documented attributes, copy-field-name button, and cross-links to related module guide, workflow, and DB table name (without exposing credentials).

### Phase 4 — Feature & Function Catalog, Workflows & User Tutorials
- **Backend & Seed:**
  - Implement `GET /guidance/features` & `GET /guidance/workflows` + seed comprehensive Features, Functions, Business Rules, and Step-by-Step User Tutorials (Create Employee, Mark Attendance, Apply Leave, Create/Assign Task, Add Customer/Site/Elevator, Register Complaint, Create AMC Contract & Schedule Visits, Add Inventory Items, PR -> PO -> GRN -> Supplier Bill Flow, Payroll Run, Record Customer Payment, Financial Reports, Manage User Permissions).
- **Frontend:**
  - `GuidanceFeaturesPage.tsx` (DataTable + searchable Feature/Function detail cards with API/Service/Permission/Error metadata).
  - `GuidanceWorkflowsPage.tsx` (visual multi-step process cards + business rules + common mistakes).
  - `GuidanceTutorialsPage.tsx` (role-tagged step-by-step interactive walkthroughs supporting optional Cloudinary screenshot/video attachments).

### Phase 5 — Module Connections & Operation-Wise Impact Analysis
- **Backend & Seed:**
  - Implement `GET /guidance/relationships` & `GET /guidance/impact-analysis`.
  - Seed code-verified connections (including bidirectional `AMC <-> Tasks`, `Customers -> AMC -> Finance`, `Purchases -> Inventory -> Finance`, `HR -> Attendance -> Payroll -> Finance`, `Tasks Materials -> Inventory`, `CRM Leads -> Customers`, and domain events -> `Notifications`).
  - Seed operation impact rules across Create, Edit, Status Update, Approve, Reject, Cancel, Archive, Delete, Restore, Renew, Assign, Reassign, Export — strictly classifying `Direct`, `Indirect`, `Potential`, and `No Verified Impact` based on verified code paths (e.g., AMC Create does NOT auto-create Finance invoices).
- **Frontend:**
  - `GuidanceConnectionsPage.tsx` with interactive SVG `GuidanceModuleGraph` (select module, inspect incoming/outgoing cards, trigger click-through to guides & impact analysis).
  - `GuidanceImpactAnalysisPage.tsx` with module + operation filter matrix (`DataTableFilterDrawer` + structured impact breakdown cards showing affected tables, notifications, KPIs, reversibility, and failure behavior).

### Phase 6 — FAQ, Troubleshooting & Bilingual Glossary
- **Backend & Seed:**
  - Implement `GET /guidance/faqs`, `GET /guidance/glossary`, `POST /guidance/feedback` (helpful/not helpful vote counters).
  - Seed verified FAQs, practical Troubleshooting entries (e.g. "Why Inventory material issue fails", "Why an AMC contract cannot be deleted", "Why Payroll button is disabled", "Why employee profile masks Aadhaar/PAN"), and ERP Glossary with English + Gujarati terms & explanations (`AMC`, `Preventive Maintenance`, `Breakdown`, `GRN`, `Purchase Order`, `Supplier Invoice`, `Receivable`, `Payable`, `Payroll`, `Half Day`, `Unpaid Leave`, `RBAC`, etc.).
- **Frontend:**
  - `GuidanceFaqsPage.tsx`, `GuidanceTroubleshootingPage.tsx`, and `GuidanceGlossaryPage.tsx` (with A–Z quick filter, English/Gujarati toggle/display, feedback buttons).

### Phase 7 — Guidance Administration, Workflow & Publishing
- **Backend (`guidance-admin.service.ts`):**
  - Full admin CRUD for articles, fields, features, workflows, relationships, impact rules, FAQs, troubleshooting, glossary, categories, and dashboard announcements.
  - Immutable `guidance_article_versions` snapshot creation on save/publish/restore + review & publishing workflow (`draft -> in_review -> approved -> published -> archived`) + `guidance.delete` safety guard + `audit_logs` integration + optional Cloudinary `guidance_attachment` uploads.
- **Frontend (`GuidanceAdminPage.tsx` & `GuidanceSettingsPage.tsx`):**
  - Admin workspace with `DataTable`, structured block editor (supporting Headings, Paragraphs, Lists, Tables, Callouts, Code, Steps, Links, and Cloudinary Media picker), Version History diff/restore modal, Review/Publish actions, Role Visibility tagger, and `GuidanceSettingsPage`.

### Phase 8 — Security, Search Optimization, Tests & Final Verification
- **Security Hardening:**
  - Verify strict draft isolation (`status !== 'published'` blocked for non-managers), role-based visibility intersection, XSS-safe block serialization (URL protocol allowlist, zero `dangerouslySetInnerHTML`), Cloudinary attachment scoping, and zero sensitive secret exposure.
- **Automated Test Suites (`apps/api` & `apps/admin` & `packages/shared`):**
  - Shared Zod validation tests for `guidance/*`.
  - API Supertest/Vitest suite (`guidance.test.ts`): dashboard counts, published-only draft isolation, RBAC gating (`guidance.read` vs `guidance.manage` vs `guidance.publish`), structured XSS URL rejection, search & Field Dictionary filters, workflow status transitions, version snapshot & restore, favorites & feedback, audit logging.
  - Admin Testing Library tests (`App.test.tsx`): Guidance routes render, navigation permission gating, unified debounced search, Field Dictionary filter drawer, interactive SVG connections selection, Glossary EN/GU rendering, and Admin workflow modals.
- **Final Verification Gate:** Full sequential `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test`, `pnpm build`, plus verification of existing ERP modules remaining unbroken.
