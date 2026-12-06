# Revotek ERP — Security Audit Report

**Audit Phase:** Phase 1 (Static Code & Configuration Security Audit — No Changes Applied)  
**Date:** 2026-12-06  
**Scope:** Authentication, RBAC/IDOR, Input Validation, File Upload/Download, CSV/HTML Export Security, HTTP Headers/CORS/Rate Limiting, Secrets/Env Handling, Frontend XSS/Storage, and Dependencies.

---

## 1. Security Posture Highlights (Verified Strengths)

- **Zero hardcoded credentials or API keys** observed in source files; `.env` is excluded via [`.gitignore`](file:///D:/Revotek-ERP/.gitignore) and env vars are Zod-validated at startup ([apps/api/src/config/env.ts](file:///D:/Revotek-ERP/apps/api/src/config/env.ts), [apps/admin/src/config/env.ts](file:///D:/Revotek-ERP/apps/admin/src/config/env.ts)).
- **Authentication tokens use HTTP-only cookies**, CSRF token held in memory (zero auth tokens in `localStorage` / `sessionStorage`).
- **Password hashing & OTPs**: Uses `crypto.scrypt` + `crypto.timingSafeEqual` in `auth/password.ts`, and `crypto.randomInt` for OTPs.
- **No XSS sinks in frontend**: **0** occurrences of `dangerouslySetInnerHTML`, `innerHTML`, `eval`, or `document.write` in `apps/admin/src`.
- **Custom Report Builder safe**: Strictly allowlisted columns/operators/joins in `custom-builder.compiler.ts` without raw dynamic SQL string interpolation.
- **Central error handler safe**: Does not expose stack traces in HTTP JSON responses.

---

## 2. Vulnerabilities & Gaps Found (Prioritized)

### HIGH SEVERITY

| # | Issue | Location | Observed Behavior & Risk | Recommended Fix (Phase 8) |
|---|---|---|---|---|
| **H1** | **Broken Access Control on Access Request Manager Approval** | [admin.routes.ts#L476-L498](file:///D:/Revotek-ERP/apps/api/src/modules/admin/admin.routes.ts#L476-L498)<br>[access-requests.service.ts#L335-L358](file:///D:/Revotek-ERP/apps/api/src/modules/admin/access-requests.service.ts#L335-L358) | `POST /api/v1/admin/access-requests/:id/decide/:stage` checks RBAC permissions ONLY for `stage === 'admin' \|\| stage === 'ceo'`. For `stage === 'manager'`, **no route permission or role check runs**, and `decideRequest` only checks `requesterUserId !== actorUserId` and `status === 'pending_manager'`. Any authenticated employee can approve another employee's `pending_manager` access request! (Line 490 also throws `UnauthorizedError` 401 instead of `ForbiddenError` 403.) | Enforce manager role / `access_requests.approve` (or reporting-manager match / assigned `managerApproverUserId`) for `stage === 'manager'`; return `ForbiddenError` (403) when unauthorized. |
| **H2** | **Cloudinary Signed Upload Policy Bypass & Spoofable Asset Registration** | [media.service.ts#L191-L231](file:///D:/Revotek-ERP/apps/api/src/modules/media/media.service.ts#L191-L231)<br>[media.routes.ts](file:///D:/Revotek-ERP/apps/api/src/modules/media/media.routes.ts) | 1. `createUploadSignature` signs only `folder, public_id, timestamp, type` — **not** `allowed_formats` or `max_bytes`. A holder of `media.upload` can upload `.html`/`.svg`/oversized files directly to Cloudinary.<br>2. `registerUploadedAsset` trusts client-supplied `mimeType`/`bytes`/`originalFilename` without verifying Cloudinary's asset record, and skips the `res.cloudinary.com/${CLOUDINARY_CLOUD_NAME}/` prefix check if `CLOUDINARY_CLOUD_NAME` is unset (enabling arbitrary external `secureUrl` storage, which could trigger server-side fetch SSRF via `fetchImageBufferSafely`).<br>3. `GET /api/v1/media` has no route-level permission guard and lists non-confidential assets across categories; `site`/`elevator` confidential checks omit customer/site scope filters (`assertCanAccessCustomerId`). | Add permission guard to `GET /api/v1/media`, enforce customer/site scope on confidential site/elevator media, validate/bind upload constraints or verify asset metadata via Cloudinary API on confirm, and strictly require configured Cloudinary HTTPS origin when `secureUrl` is provided. |
| **H3** | **Production SQL Identifier Escaping Advisory (`drizzle-orm`)** | `apps/api/package.json` (`drizzle-orm@0.44.7`) | `pnpm audit` Advisory `1116251` (`high`, CWE-89, `<0.45.2`): SQL injection risk in improperly escaped SQL identifiers. *(Codebase primarily uses Drizzle query builders/parameterized SQL, reducing direct exposure, but upgrade is required.)* | Upgrade `drizzle-orm` `0.44.7 -> >=0.45.2` in Phase 3 and run full API tests & Drizzle smoke checks. |
| **H4** | **Production `zod` DoS Advisory** | `packages/shared`, `apps/admin`, `apps/api` (`zod@3.25.76`) | `pnpm audit` Advisory `1243066` (`high`, CWE-770, fixed only in major `>=4.6.6`): unbounded memory usage validating massive collections. | Enforce `.max()` limits on array/string/record schemas (Interim mitigation) and plan a dedicated Zod v4 migration separately so no ERP schemas break silently. |

### MEDIUM SEVERITY

| # | Issue | Location | Observed Behavior & Risk | Recommended Fix |
|---|---|---|---|---|
| **M1** | **CSV Formula Injection** | [csv-exporter.ts#L3-L10](file:///D:/Revotek-ERP/apps/api/src/modules/reports/exporters/csv-exporter.ts#L3-L10)<br>[users.service.ts#L482-L485](file:///D:/Revotek-ERP/apps/api/src/modules/users/users.service.ts#L482-L485) | Report CSV exporter and Users CSV exporter do not neutralize cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r`. (`admin.routes.ts:175` handles `[=+\-@]` but misses `\t`, `\r`.) | Consolidate into a single `escapeCsvCell` helper prefixing `' ` before `=`, `+`, `-`, `@`, `\t`, `\r`. |
| **M2** | **Unsanitized `Content-Disposition` Filenames** | `reports.routes.ts:424,702,749`, `inventory.controller.ts:386`, `purchases.controller.ts:107,259,291`, `users.controller.ts:68` | Raw query param (`req.query.subType`) or DB string (`fileName`, `issueNumber`) interpolated into `attachment; filename="..."` without stripping quotes/CR/LF/path separators. | Sanitize filenames centrally (`sanitizeDownloadFilename`) before setting headers. |
| **M3** | **HTML Injection in User Invitation Email** | [users.service.ts#L389](file:///D:/Revotek-ERP/apps/api/src/modules/users/users.service.ts#L389) | `fullName` and `email` interpolated unescaped into HTML email template. | Escape via shared `escapeHtml()` helper before rendering HTML emails. |
| **M4** | **Password Complexity Policy Bypass in Admin User Creation / Reset** | [users.service.ts#L131,L354](file:///D:/Revotek-ERP/apps/api/src/modules/users/users.service.ts#L131) | `createUser` and `resetUserPassword` bypass `adminSecurityService.assertPasswordMeetsPolicy(...)` enforced in `authService.changePassword`. | Enforce `assertPasswordMeetsPolicy` consistently on create/reset flows (matching configured security policy). |
| **M5** | **Non-Constant-Time Webhook Secret Comparison** | [notifications.routes.ts#L67](file:///D:/Revotek-ERP/apps/api/src/modules/notifications/notifications.routes.ts#L67) | Uses `providedSecret !== configuredSecret` instead of `crypto.timingSafeEqual`. | Replace with length-safe `timingSafeEqual`. |
| **M6** | **Audit Log Redaction & Role Code Consistency** | `audit.service.ts:5`<br>`hr.scope.ts:7-8`<br>`record-export.service.ts:140-144` | `SENSITIVE_KEYS` misses `otp`, `otpHash`, `secret`, `resetToken`, `apiKey`, `bankAccountNumber`, `aadharNumber`, `panNumber`; `hr.scope.ts` lists `'super_admin'`/`'admin'` instead of `'ceo_super_admin'`; `record-export.service.ts` `assertPerm()` omits `'ceo_super_admin'` bypass. | Expand redaction keys list and align super-admin constant (`ceo_super_admin`) consistently. |
| **M7** | **External Office Viewer Exposure of Signed Internal URLs** | [DocumentPreviewDialog.tsx#L78](file:///D:/Revotek-ERP/apps/admin/src/components/shared/DocumentPreviewDialog.tsx#L78) | Sends signed internal Word/Excel download URLs to third-party `https://view.officeapps.live.com/op/embed.aspx`. | Document/confirm with stakeholders (confidential files leave private boundary when previewed via Microsoft Office viewer); offer direct download-only toggle for strict confidentiality. |
| **M8** | **Reverse Proxy Trust & Rate Limiter Ordering** | [app.ts#L50-L68](file:///D:/Revotek-ERP/apps/api/src/app.ts#L50-L68) | `express.json`/`urlencoded` execute before `createApiRateLimiter()`, and `app.set('trust proxy', ...)` is absent — behind Nginx/Cloudflare/ALB, all clients share one IP rate-limit bucket and `audit_logs.ipAddress` logs proxy IP. | Configure `trust proxy` explicitly via env (e.g., `1` / reverse proxy count) and place rate limiter before JSON body parsing. |

### LOW SEVERITY

| # | Issue | Location | Observation & Recommendation |
|---|---|---|---|
| **L1** | Unauthenticated `/api/v1/docs` & `/api/v1/openapi.json` | [app.ts#L105-L108](file:///D:/Revotek-ERP/apps/api/src/app.ts#L105-L108) | Publicly exposed in all environments; restrict behind `NODE_ENV !== 'production'` or require authentication. |
| **L2** | Missing `noopener,noreferrer` on 1 `window.open` | [CommercialDocumentsPage.tsx#L272](file:///D:/Revotek-ERP/apps/admin/src/features/documents/CommercialDocumentsPage.tsx#L272) | Add `'noopener,noreferrer'` (matching the other 14 `window.open` calls). |
| **L3** | Hardcoded `/api/v1/...` frontend URLs | `useNotificationStream.ts:51`, `DmsReportsPage.tsx:61`, `DocumentLibraryPage.tsx:402` | Use `clientEnv.VITE_API_BASE_URL` so cross-origin API deployments work cleanly. |
| **L4** | Uncapped SSE streams per user | `notification-stream.hub.ts:18-51` | Add per-user / global connection cap on `/api/v1/notifications/stream` to prevent tab/file-descriptor exhaustion. |
| **L5** | `Math.random()` in non-crypto reference suffixes | `access-requests.service.ts:227`, `admin-operations.service.ts:165`, `code-gen.ts:37` | Replace with `crypto.randomInt` for cleanliness/uniformity. |

---

## 3. Recommended Phased Security Remediation

- **Immediate (Phase 8 High Priority)**: H1 (manager approval RBAC check), H2 (Cloudinary signed constraints & URL/media listing guard), M1 (CSV formula injection), M2 (`Content-Disposition` sanitization), M3 (HTML invite escaping), M4 (user password policy), M5 (`timingSafeEqual`), M8 (`trust proxy` + rate limiter placement), H3 (`drizzle-orm` `0.45.2` upgrade in Phase 3).
- **Hardening / Configuration**: M6 (audit redaction keys & `ceo_super_admin` alignment), L1–L5, M7 product confirmation.
