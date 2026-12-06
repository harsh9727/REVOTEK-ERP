# Revotek ERP — Guidance & Knowledge Center Architecture

**Design Phase:** Phase 1 Architecture Specification (Pre-Implementation)  
**Date:** 2026-12-06  
**Target Stack:** React 19 + Vite + TypeScript + Tailwind/shadcn/ui + Express 5 + Drizzle ORM + PostgreSQL + `@revotek/shared` + Cloudinary (`media_assets`)

---

## 1. High-Level Architectural Blueprint

The Guidance & Knowledge Center is designed as a **full-stack knowledge engine** combining:
1. **Curated Business & Operational Documentation** stored in PostgreSQL (`guidance_*` tables), versioned and workflow-governed (`draft -> in_review -> approved -> published -> archived`), supporting bilingual English + Gujarati glossary/callout explanations.
2. **Code-Grounded Technical References** linking each documented module, field, feature, workflow, and impact rule to verified Revotek ERP routes, Zod schemas, permissions, services, and database tables (`Verified Implemented` / `Partially Implemented` / `Planned` / `Requires Business Confirmation`).
3. **Reuse-First Integration** with existing Auth/RBAC (`permissions`), Media (`media_assets` Cloudinary signed upload), Audit (`audit_logs`), Notifications (`dispatchDomainEvent`), System Settings (`system_settings`), and Admin UI primitives (`DataTable`, `DataTableFilterDrawer`, `FormFields`, `RecordDetailDialog`, `ToastProvider`).

```mermaid
flowchart TB
  subgraph Client["@revotek/admin — features/guidance/"]
    Dash["GuidanceDashboardPage"]
    Search["UnifiedGuidanceSearchBar (Debounced)"]
    ModGuide["ModuleGuideViewerPage (3-Pane Docs Layout)"]
    FieldDict["FieldDictionaryPage (DataTable + FilterDrawer)"]
    FeatWF["FeaturesAndWorkflowsPages"]
    ConnGraph["ModuleConnections & ImpactAnalysis (Interactive SVG Graph)"]
    Learn["Tutorials, FAQs, Troubleshooting & EN/GU Glossary"]
    AdminCMS["GuidanceAdminPage (Structured Block Editor + Versioning)"]
  end

  subgraph Shared["@revotek/shared — guidance/"]
    Schemas["Zod Validators, Enums, Content Block Schemas & DTOs"]
  end

  subgraph API["@revotek/api — modules/guidance/"]
    Router["guidance.routes.ts (requireAuth + requirePermission)"]
    Ctrl["guidance.controller.ts (getActorMeta, sendSuccess)"]
    Svc["guidance.service.ts (RBAC Scope + Draft Filter + Audit)"]
    AdminSvc["guidance-admin.service.ts (Versioning, Approval Workflow)"]
    Repo["guidance.repository.ts + guidance-seed.helper.ts"]
  end

  subgraph Existing["Existing ERP Infrastructure (Reused)"]
    RBAC["permissions / roles"]
    Media["media.service.ts -> media_assets (Cloudinary)"]
    Audit["audit.service.ts -> audit_logs"]
    Notif["notification-dispatcher.service.ts"]
    Settings["system_settings ('guidance_settings')"]
  end

  Schemas --> Client
  Schemas --> Router
  Client -->|apiGet / apiPost / apiPatch / apiDelete| Router
  Router --> Ctrl --> Svc
  Ctrl --> AdminSvc
  Svc --> Repo --> PG[("PostgreSQL (guidance_* tables)")]
  AdminSvc --> Repo
  AdminSvc --> Media
  AdminSvc --> Audit
  AdminSvc --> Notif
  Svc --> Settings
  RBAC --> Svc
```

---

## 2. Frontend Architecture (`apps/admin/src/features/guidance/`)

### 2.1 Sidebar Navigation (`apps/admin/src/config/navigation.ts`)
Add one top-level `NavModule` (`id: 'guidance'`, `label: 'Guidance Center'`, `icon: BookOpen`, `permission: 'guidance.read'`):

| Item ID | Sidebar Label | Route Path | Permission Required | Primary Page Component |
|---|---|---|---|---|
| `guidance-dashboard` | Guidance Dashboard | `/guidance/dashboard` | `guidance.read` | `GuidanceDashboardPage` |
| `guidance-modules` | All Modules | `/guidance/modules` | `guidance.read` | `GuidanceModulesDirectoryPage` |
| `guidance-guides` | Module Guides | `/guidance/guides` *(+ `/guidance/guides/:slug`)* | `guidance.read` | `GuidanceArticleViewerPage` |
| `guidance-fields` | Field Dictionary | `/guidance/fields` | `guidance.read` | `GuidanceFieldDictionaryPage` |
| `guidance-features` | Feature & Function Guide | `/guidance/features` | `guidance.read` | `GuidanceFeaturesPage` |
| `guidance-workflows` | Workflow Guide | `/guidance/workflows` | `guidance.read` | `GuidanceWorkflowsPage` |
| `guidance-connections` | Module Connections | `/guidance/connections` | `guidance.read` | `GuidanceConnectionsPage` |
| `guidance-impact` | Impact Analysis | `/guidance/impact` | `guidance.read` | `GuidanceImpactAnalysisPage` |
| `guidance-tutorials` | User Tutorials | `/guidance/tutorials` | `guidance.read` | `GuidanceTutorialsPage` |
| `guidance-faqs` | FAQs | `/guidance/faqs` | `guidance.read` | `GuidanceFaqsPage` |
| `guidance-troubleshooting` | Troubleshooting | `/guidance/troubleshooting` | `guidance.read` | `GuidanceTroubleshootingPage` |
| `guidance-glossary` | Glossary | `/guidance/glossary` | `guidance.read` | `GuidanceGlossaryPage` |
| `guidance-recent` | Recently Updated | `/guidance/recent` | `guidance.read` | `GuidanceArticlesFeedPage` (`mode="recent"`) |
| `guidance-favorites` | Favorites | `/guidance/favorites` | `guidance.read` | `GuidanceArticlesFeedPage` (`mode="favorites"`) |
| `guidance-admin` | Guidance Administration | `/guidance/admin` | `guidance.manage` | `GuidanceAdminPage` |
| `guidance-settings` | Guidance Settings | `/guidance/settings` | `guidance.settings.manage` | `GuidanceSettingsPage` |

*(Route modules will be lazy-loaded in `App.tsx` via a clean `guidanceRoutes` array/lazy imports so main bundle size stays lean.)*

### 2.2 Safe Rich-Content & Interactive Visualization Architecture
1. **XSS-Safe Structured Content Renderer (`GuidanceBlockRenderer.tsx`):**
   - Articles & tutorials store content as an ordered JSON array of strictly typed blocks (`heading`, `paragraph`, `bullet_list`, `numbered_list`, `table`, `callout` [info/warning/tip], `code`, `steps`, `link`, `media` [referencing `mediaAssetId`]).
   - Rendering maps each block directly to React/Tailwind JSX without `dangerouslySetInnerHTML`, `eval`, or raw HTML injection. URLs in `link` blocks are validated (`https://`, `http://`, or relative `/...` ERP routes only; rejecting `javascript:`/`data:`).
   - Attachments (`media` blocks for screenshots/PDFs/short videos) resolve authenticated URLs through `fetchMediaSignedUrl(mediaAssetId)` (`lib/media/cloudinary-upload.ts`).
2. **3-Pane Reading UX (`GuidanceArticleViewerPage.tsx`):**
   - Left pane: collapsible module/category tree + role filter.
   - Center pane: breadcrumbs, verification status badge (`Verified Implemented` / `Partially Implemented`), role tags, favorite/bookmark toggle, structured block content, helpful/not-helpful feedback widget, and Previous/Next article navigation.
   - Right pane (`lg:block`): auto-generated sticky Table of Contents from `heading` blocks + Related Modules & Linked Fields panel.
3. **Interactive Module Connection Visualizer (`GuidanceModuleGraph.tsx`):**
   - Built with pure React + responsive **interactive SVG nodes & directed Bézier edges** (zero heavy external dependencies like `reactflow` or `cytoscape`).
   - Selecting any module node highlights incoming dependencies (e.g., AMC receiving from Customers/Sites/Elevators), outgoing dependencies (e.g., AMC triggering Tasks PM visits, Commercial Invoices, Notifications), relationship cardinality/mandatory badge, and clickable deep-links into that module's guide or Impact Analysis rules.
4. **Unified Search Experience (`GuidanceSearchBar.tsx`):**
   - Uses `useDebounce(searchTerm, 350)` calling `GET /api/v1/guidance/search?q=...` across guides, modules, fields, features, workflows, FAQs, troubleshooting, and glossary.
   - Groups matching results cleanly with highlight snippets and direct navigation links (e.g., searching `"endDate"` or `"AMC End Date"` surfaces the Field Dictionary entry, `createAmcContractSchema` link, Contract Workflow guide, Renewal Queue guide, and Renewal Impact rule).

---

## 3. Backend Architecture (`apps/api/src/modules/guidance/`)

### 3.1 File Structure
```text
apps/api/src/modules/guidance/
├── guidance.routes.ts          # REST routes mounted at /api/v1/guidance
├── guidance.controller.ts      # Request Zod parsing, getActorMeta(), sendSuccess(), error forwarding
├── guidance.service.ts         # Public/authenticated read queries, RBAC visibility filtering, search, feedback, favorites
├── guidance-admin.service.ts   # CMS CRUD, workflow transitions (draft->in_review->approved->published->archived), versioning, settings
├── guidance.repository.ts      # Drizzle SQL reads/writes, pagination, search queries, dashboard counters
├── guidance.scope.ts           # Role & permission filtering helper (draft gating + roleCodes intersection + CEO override)
└── guidance-seed.helper.ts     # Idempotent initial catalog seeder (21 module guides, core fields, features, workflows, connections, impact rules, FAQs, glossary EN/GU)
```

### 3.2 REST API Contract (`/api/v1/guidance/*`)

| Method | Endpoint | Permission | Responsibility |
|---|---|---|---|
| `GET` | `/guidance/dashboard` | `guidance.read` | Real DB KPI counts + recently updated, popular, FAQs, quick starts, user's favorites, announcements |
| `GET` | `/guidance/search` | `guidance.read` | Unified cross-entity search (`q`, `type`, `moduleSlug`, `categorySlug`, `page`, `pageSize`) respecting published status & RBAC |
| `GET` | `/guidance/modules` | `guidance.read` | List ERP modules with guide/field/workflow counts |
| `GET` | `/guidance/modules/:slug` | `guidance.read` | Module overview + linked guides, fields, features, workflows, incoming/outgoing connections |
| `GET` | `/guidance/articles` | `guidance.read` | Paginated list (supports `type=guide\|tutorial\|troubleshooting`, `moduleSlug`, `category`, `recent`, `favorites`, `roleCode`) |
| `GET` | `/guidance/articles/:slug` | `guidance.read` | Full article detail (increments `guidance_views` deduplicated/throttled per session) + prev/next + related articles |
| `GET` | `/guidance/fields` | `guidance.read` | Searchable, filterable Field Dictionary (`moduleSlug`, `pageName`, `fieldType`, `required`, `search`, paginated) |
| `GET` | `/guidance/fields/:id` | `guidance.read` | Full field documentation + linked module/workflow/database references |
| `GET` | `/guidance/features` | `guidance.read` | Paginated Feature & Function catalog (`moduleSlug`, `implementationStatus`, `search`) |
| `GET` | `/guidance/workflows` | `guidance.read` | Step-by-step workflow definitions & business rules |
| `GET` | `/guidance/relationships` | `guidance.read` | Graph nodes (modules) + directed edges (`sourceModuleId`, `targetModuleId`, `dependencyType`, `isMandatory`) |
| `GET` | `/guidance/impact-analysis` | `guidance.read` | Operation-wise impact rules (`moduleSlug`, `operationType`, `impactLevel`: direct/indirect/potential/none) |
| `GET` | `/guidance/faqs` | `guidance.read` | Paginated FAQs & Troubleshooting items filtered by module/category/search |
| `GET` | `/guidance/glossary` | `guidance.read` | Bilingual English + Gujarati glossary terms (`search`, `moduleSlug`, `letter`) |
| `POST` | `/guidance/favorites/:articleId/toggle` | `guidance.read` | Toggle user bookmark in `guidance_favorites` |
| `POST` | `/guidance/feedback` | `guidance.read` | Record helpful/not-helpful vote + optional comment on article/FAQ/field |
| **Admin Routes** | | | |
| `GET` | `/guidance/admin/articles` | `guidance.manage` | List all articles including `draft`, `in_review`, `approved`, `archived` |
| `POST` | `/guidance/admin/articles` | `guidance.manage` | Create article + initial version `v1` + audit log |
| `PATCH` | `/guidance/admin/articles/:id` | `guidance.manage` | Edit article + create new immutable snapshot version in `guidance_article_versions` |
| `POST` | `/guidance/admin/articles/:id/workflow` | `guidance.manage` / `guidance.publish` | Transition status (`submit_review`, `approve`, `publish`, `unpublish`, `archive`, `restore`) — only `guidance.publish` can publish |
| `GET` | `/guidance/admin/articles/:id/versions` | `guidance.manage` | List historical versions with author/reviewer/change notes |
| `POST` | `/guidance/admin/articles/:id/versions/:versionId/restore` | `guidance.manage` | Restore historical snapshot as new draft version |
| `DELETE` | `/guidance/admin/articles/:id` | `guidance.delete` | Safe delete (blocked if `isSystemGuide` or published; requires archived/draft state) |
| `POST/PATCH/DELETE` | `/guidance/admin/fields`, `/features`, `/workflows`, `/relationships`, `/impacts`, `/faqs`, `/glossary`, `/categories`, `/announcements` | `guidance.manage` | Admin CRUD for structured catalog items (with audit logging) |
| `POST` | `/guidance/admin/sync-catalog` | `guidance.manage` | Trigger idempotent refresh of verified system metadata |
| `GET/PUT` | `/guidance/settings` | `guidance.read` / `guidance.settings.manage` | Read/update `guidance_settings` in `system_settings` |

---

## 4. Security & Performance Guardrails

- **RBAC Permissions (`rbac-catalog.ts`):**
  - `guidance.read`: Assigned to **all active roles** (`employee`, `technician`, `customer_care`, `sales_*`, `hr_*`, `purchase_*`, `inventory_*`, `finance_*`, `accountant`, `department_manager`, `system_admin`, `ceo_super_admin`, `readonly_user`).
  - `guidance.manage`: Assigned to `system_admin`, `ceo_super_admin` (create/edit drafts, submit for review, manage fields/FAQs/glossary).
  - `guidance.publish`: Assigned to `ceo_super_admin`, `system_admin` (approve & publish/unpublish articles).
  - `guidance.delete`: Assigned to `ceo_super_admin` (permanent cleanup of archived custom guides only).
  - `guidance.settings.manage`: Assigned to `ceo_super_admin`, `system_admin`.
- **Draft & Role Visibility Enforcement (`guidance.scope.ts`):**
  - Non-managers NEVER receive articles/FAQs/fields with `status !== 'published'`.
  - When an article specifies `visibleRoleCodes` (non-empty) or `requiredPermissionCode`, `guidance.scope.ts` intersects against the user's `auth.roles` / `auth.permissions` (`ceo_super_admin` bypasses cleanly).
- **Sensitivity Shield:** Field Dictionary items never dump secret keys or raw credentials; `isSensitiveField` masks sensitive business metadata (e.g. session hashes, password hashes) from ordinary readers and documents business usage instead.
- **Performance:** Server pagination (`defaultPageSize: 25`, `maxPageSize: 100`) on every list/search endpoint, `ILIKE` / trigram-friendly indexed searches, lazy detail loading per article slug, and `guidance_views` tracked asynchronously without blocking response latency.
