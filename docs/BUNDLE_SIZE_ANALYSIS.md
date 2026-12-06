# Revotek ERP — Bundle Size & Frontend Payload Analysis

**Audit Phase:** Phase 1 Baseline Telemetry  
**Date:** 2026-12-06  
**Build Tool:** Vite `6.4.1` (`pnpm --filter @revotek/admin build`)

---

## 1. Baseline Build Telemetry (Observed)

| Metric | Observed Baseline Value | Notes |
|---|---|---|
| `@revotek/shared` build (`tsc -p tsconfig.json`) | `3.66s` | `packages/shared/dist`: `1.47 MB` |
| `@revotek/api` build (`tsc -p tsconfig.json`) | `33.24s` | `apps/api/dist`: `6.59 MB` |
| `@revotek/admin` Vite production build | `23.95s` (`2,730` modules transformed) | `apps/admin/dist`: `3.66 MB` total |
| Main JS entry chunk (`index-xbI-PQo4.js`) | `2,845,439` bytes (`2,778.75 kB` raw / **`707.61 kB` gzip**) | Contains entire app + React + Radix + Recharts + TanStack Query |
| Lazy ExcelJS chunk (`exceljs.min-Y8FZ_b2D.js`) | `940,194` bytes (`918.16 kB` raw / **`271.33 kB` gzip**) | Loaded dynamically on Excel export only |
| CSS bundle (`index-BrELw2_w.css`) | `48,136` bytes (`47.01 kB` raw / **`8.87 kB` gzip**) | Tailwind CSS output — very lean |
| Route-level `React.lazy()` usage | **0 / 138 pages** | 100% of page modules eagerly imported in `App.tsx` |
| `manualChunks` in `vite.config.ts` | **Not configured** | Rollup bundles everything except `exceljs` into `index-*.js` |
| `lucide-react` namespace imports (`import *`) | **0 occurrences** | Tree-shaking effective across all 185 files |

---

## 2. Root Causes of Monolithic `index-*.js` (`2.78 MB` / `707.61 kB` gzip)

1. **All 138 Pages Eagerly Imported in [App.tsx](file:///D:/Revotek-ERP/apps/admin/src/App.tsx#L5-L142)**:
   - Even a user opening `/login` downloads and parses code for Finance, Payroll, HR, AMC, Tasks, DMS, CRM, Administration, Custom Report Builder, and all Recharts/D3 visualizations upfront.
2. **Charting Stack (`recharts` + `d3-*`) Bundled Into Main Chunk**:
   - Imported by 9 dashboard/report pages (`AdminDashboardPage`, `AmcDashboardPage`, `DashboardCharts`, `FinanceDashboardPage`, `InventoryDashboardPage`, `NotificationDashboardPage`, `PurchaseDashboardPage`, `CeoReportsPage`, `ReportDashboardPage`). Because these pages are statically imported in `App.tsx`, Vite merges `recharts` into `index-*.js`.
3. **Zero Vendor Chunk Separation in [vite.config.ts](file:///D:/Revotek-ERP/apps/admin/vite.config.ts)**:
   - Every code push invalidates the browser cache for stable libraries (`react`, `react-dom`, `react-router-dom`, `@tanstack/react-query`, `@radix-ui/*`, `axios`, `zod`, `lucide-react`) alongside application code.

---

## 3. Target Bundle Optimization Plan (Phase 5 & Phase 7)

1. **Route-Level Code Splitting (`React.lazy` + `<Suspense>`) in `apps/admin/src/App.tsx`**:
   - Keep `LoginPage`, `AdminLayout`, and lightweight auth screens eager (or small shell).
   - Lazy-load domain feature modules (Reports, Admin, HR, Payroll, AMC, Tasks, DMS, Finance, Inventory, Purchases, CRM).
   - Wrap `<Routes>` in a shared `<Suspense fallback={<PageLoader />}>` + wire the existing unused [`ErrorBoundary`](file:///D:/Revotek-ERP/apps/admin/src/components/shared/ErrorBoundary.tsx) with a chunk-reload guard for smooth updates.
2. **Manual Vendor Chunking in `apps/admin/vite.config.ts`** *(conservative, circular-safe split)*:
   - `vendor-react`: `react`, `react-dom`, `react-router-dom`
   - `vendor-query-form`: `@tanstack/react-query`, `react-hook-form`, `@hookform/resolvers`, `zod`, `axios`
   - `vendor-radix`: `@radix-ui/*`
   - `vendor-charts`: `recharts` (plus `d3-*` naturally stays out of initial route chunks once dashboards are lazy-loaded)
3. **Keep `exceljs` Dynamic Import Intact**:
   - Already separated cleanly (`271.33 kB` gzip loaded strictly on demand).

### Estimated Expected Impact *(Pre-Execution Estimates)*
- Initial route (`/login` / initial load) parsed JS reduction: **~55%–70%** (dropping initial JS from `~708 kB` gzip into a lean shell + vendor chunks).
- Improved browser long-term caching on deployments because `vendor-*` hashes change only when dependencies change.
- Elimination of Vite's `> 500 kB` chunk size build warning cleanly without suppressing warnings blindly.
