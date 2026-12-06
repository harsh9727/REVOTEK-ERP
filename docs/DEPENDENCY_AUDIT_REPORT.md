# Revotek ERP — Dependency & Vulnerability Audit Report

**Audit Phase:** Phase 1 (Read-Only Audit — No Packages Changed)  
**Date:** 2026-12-06  
**Source Data:** `package.json` across root / `apps/admin` / `apps/api` / `packages/shared`, `pnpm audit --json`, `pnpm -r outdated`, and full static import cross-checks.

---

## 1. Dependency Inventory Summary

- **Total resolved dependencies reported by `pnpm audit`**: `833` (`397` production, `435` devDependencies, `102` optionalDependencies).
- **Zero-import / dead packages**: **2** in `apps/admin`; **0** in `apps/api`; **0** in `packages/shared`; **0** in root.
- **Security advisories reported by `pnpm audit`**: **14 total** (`3` critical, `4` high, `6` moderate, `1` low).
  - **4** in **production dependency graphs** (`drizzle-orm`, `zod`, and transitive packages under `exceljs`).
  - **10** in **dev-only tooling graphs** (`eslint`/`typescript-eslint`, `vitest`, `drizzle-kit`).

---

## 2. Unused Dependencies Check

### 2.1 `apps/admin` (`apps/admin/package.json`)

| Package | Version Spec | Status | Verification Evidence | Recommendation |
|---|---|---|---|---|
| `date-fns` | `^4.1.0` | **Unused** | **0** imports in `apps/admin/src/**` or config files; native `Date`/`Intl` used instead | **Safe to uninstall** (`pnpm --filter @revotek/admin remove date-fns`) |
| `@radix-ui/react-separator` | `^1.2.0` | **Unused outside dead file** | Only imported in unused [separator.tsx](file:///D:/Revotek-ERP/apps/admin/src/components/ui/separator.tsx#L2) | **Safe to uninstall** alongside deleting `separator.tsx` |
| All other 24 `dependencies` & 14 `devDependencies` | Various | **Active** | Verified in `src/` (`react`, `recharts`, `exceljs`, `@tanstack/react-query`, `react-hook-form`, `lucide-react`, `@radix-ui/*`, `axios`, `zod`, etc.) and build/test configs | **Keep** |

### 2.2 `apps/api` (`apps/api/package.json`) & `packages/shared` (`packages/shared/package.json`)

| Package Group | Status | Evidence | Recommendation |
|---|---|---|---|
| All 17 `apps/api` `dependencies` | **Active** | Verified imports (`@revotek/shared`, `cloudinary`, `cookie-parser`, `cors`, `dotenv`, `drizzle-orm`, `exceljs`, `express`, `express-rate-limit`, `helmet`, `nodemailer`, `pdfkit`, `pg`, `pino`, `pino-http`, `swagger-ui-express`, `zod`) | **Keep** |
| All 15 `apps/api` `devDependencies` | **Active** | Used by `tsc`, `tsx` scripts, `drizzle-kit`, `vitest`, `supertest`, `@types/*` | **Keep** |
| `packages/shared` (`zod`, `typescript`, `vitest`) | **Active** | Imported across all modules and unit-tested | **Keep** |
| Root `devDependencies` (`eslint`, `prettier`, `@eslint/js`, `typescript-eslint`, `eslint-plugin-react-hooks`, `eslint-plugin-react-refresh`, `typescript`) | **Active** | Referenced in root scripts and [eslint.config.mjs](file:///D:/Revotek-ERP/eslint.config.mjs) | **Keep** |

> [!NOTE]
> Running `pnpm -r list` inside Windows sandboxed terminals failed with `ERR_SQLITE_ERROR: unable to open database file` accessing pnpm's store index; dependency usage verification was therefore conducted directly against workspace `package.json` manifests, `pnpm-lock.yaml`, `pnpm audit --json`, `pnpm -r outdated`, and exhaustive source/config import searches.

---

## 3. Security Advisories (`pnpm audit --json`)

### 3.1 Production Advisories (`dev: false`)

| Severity | Advisory ID | Package (Installed) | Vulnerable Range / Patched | Via / Scope | CWE / Vulnerability | Remediation & Risk |
|---|---|---|---|---|---|---|
| **HIGH** | `1116251` | `drizzle-orm` `0.44.7` | `<0.45.2` / `>=0.45.2` | `apps__api>drizzle-orm` | **CWE-89**: SQL injection via improperly escaped SQL identifiers | **High Priority (Low Risk)**: Patch update `0.44.7 -> >=0.45.2` within semver line; verify Drizzle query tests pass. |
| **HIGH** | `1243066` | `zod` `3.25.76` | `<4.6.6` / `>=4.6.6` | `@revotek/shared`, `apps/admin`, `apps/api` | **CWE-770**: Memory exhaustion when validating oversized constrained collections | **Evaluate Carefully (High Risk)**: Requires major v3 -> v4 upgrade (`4.6.6`). Validate strict `.max()` bounds on array/string inputs immediately as interim defense before scheduling v4 migration. |
| **MODERATE** | `1119441` | `uuid` `8.3.2` | `>=7.0.0 <11.1.1` / `>=11.1.1` | `exceljs > archiver > ... > uuid` | CWE-787 / CWE-1285 | Transitive inside `exceljs` `4.4.0` (no upstream v4 fix without overrides). Keep `exceljs` constrained to authenticated server/admin exports only. |
| **MODERATE** | `1251594` | `glob` `7.2.3` | `<=14.0.5` | `exceljs > archiver / unzipper > glob` | CWE-20 / CWE-693 | Transitive inside `exceljs` `4.4.0`. Low exploitability in fixed export usage; mitigate via strict server export boundaries. |

### 3.2 Development-Only Advisories (`dev: true`)

| Severity | Advisory IDs | Package (Installed) | Scope | Patched Range | Recommendation |
|---|---|---|---|---|---|
| **CRITICAL / HIGH** | `1250823`, `1251546`, `1251581` | `cross-spawn` `7.0.6` | Root `eslint`, `typescript-eslint` | Upstream dev tooling | Upgrade `eslint` / `typescript-eslint` or `pnpm.overrides` if needed; dev CLI exposure only. |
| **CRITICAL** | `1241260`, `1241261` | `tinypool` `1.1.1` | `vitest` `3.2.7` | Newer `vitest` (`4.x`) | Upgrade `vitest` cleanly in Phase 3 after compatibility test, or defer if breaking v4 runner changes occur. |
| **MODERATE** | `1193683`, `1193684`, `1242767` | `vitest` / `@vitest/mocker` `3.2.7` | Dev test runner | `vitest` `4.x` | Same as above (dev test suite only). |
| **MODERATE** | `1102341` | `esbuild` `0.18.20` | `apps/api` `drizzle-kit` | Newer `drizzle-kit` | Update `drizzle-kit` carefully alongside `drizzle-orm` check, keeping migrations intact. |
| **LOW** | `1251593` | `minimatch` `11.0.9` | Root `typescript-eslint` | Tooling minor update | Routine dev-tooling refresh. |

---

## 4. Outdated Packages Matrix (`pnpm -r outdated`)

### Safe Patch / Minor Upgrades (Recommended for Phase 3 Testing)

| Package | Workspace(s) | Current | Latest | Risk Level | Notes |
|---|---|---|---|---|---|
| `drizzle-orm` | `apps/api` | `0.44.7` | `0.45.2` | **Low** | Fixes High SQL identifier escaping advisory (`1116251`). |
| `drizzle-kit` | `apps/api` | `0.31.10` | Latest compatible `0.31.x` | **Low** | Check compatibility with `drizzle-orm@0.45.2`; preserve existing migrations! |
| `express-rate-limit` | `apps/api` | `7.5.1` | `8.3.2` *(major)* | **Medium** | Stay on latest 7.x or test v8 options (`keyGenerator`, headers). |
| `helmet`, `pg`, `@tanstack/react-query`, `lucide-react`, `recharts`, `vite` | Various | Latest minor/patch check | See `pnpm -r outdated` | **Low–Medium** | Apply patch updates cleanly; major jumps (`vite 6->8`, `vitest 3->4`, `zod 3->4`, `eslint 9->10`, `tailwindcss 3->4`, `recharts 2->3`) are **Deferred / Do Not Auto-Upgrade** in a cleanup sprint to avoid breaking ERP stability. |

### Major Upgrades Explicitly Excluded from Automated Cleanup

- `zod` `3.25.76 -> 4.3.6+` (used across 170+ shared schemas/frontend forms/backend validators — breaking API changes)
- `tailwindcss` `3.4.19 -> 4.2.2` (CSS engine rewrite)
- `recharts` `2.15.4 -> 3.8.1` (chart component API changes across 9 pages)
- `vite` `6.4.1 -> 8.0.5` & `@vitejs/plugin-react` `4.x -> 6.x`
- `eslint` `9.x -> 10.x` & `@types/node` `22 -> 25` (keep aligned with Node 22 LTS runtime)

---

## 5. Heavy Frontend Libraries & Alternatives

- **`exceljs` (~940 KB raw / 271.33 kB gzip)**: Already dynamically imported (`await import('exceljs')`) in [record-download.ts](file:///D:/Revotek-ERP/apps/admin/src/lib/export/record-download.ts#L41) and [table-export.ts](file:///D:/Revotek-ERP/apps/admin/src/lib/export/table-export.ts#L47). Keep package as-is; preserves rich styled `.xlsx` workbook formatting without architecture changes.
- **`recharts` + `d3`**: Actively used across 9 dashboard/report pages, but currently pulled into the main synchronous app bundle because `App.tsx` eagerly imports those pages. Route-level lazy loading resolves initial payload overhead without replacing `recharts`.
- **`pdfkit`** (`apps/api` only) & **`jspdf`**: `jspdf` is absent in `apps/admin`; PDFs are cleanly streamed from `apps/api`.
