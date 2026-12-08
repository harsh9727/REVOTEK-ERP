# Revotek ERP — Phase 3B Backend Authentication Contract Audit
**Milestone 1 Verification Deliverable**

**Date:** 2026-12-08  
**Audited Packages:** `apps/api`, `packages/shared`, `apps/employee-mobile`  
**Backend Modification Required:** **NONE** — All required endpoints, validation schemas, Bearer + refresh rotation contracts, reuse detection, OTP password recovery, and employee self-service profile APIs exist and are ready for mobile integration.

---

## 1. Verified Authentication Endpoints & Contracts

All routes are mounted under `/api/v1/auth` (`apps/api/src/modules/auth/auth.routes.ts`) and `/api/v1/hr` (`apps/api/src/modules/hr/hr.routes.ts`), wrapped in standard `ApiSuccessResponse<T>` (`{ success: true, data: T, meta: { requestId } }`) or `ApiErrorResponse` (`{ success: false, error: { code, message, details? }, meta: { requestId } }`).

| Purpose | Method & Path | Auth Required | Request Schema (`@revotek/shared`) | Success Response (`data`) |
|---|---|---|---|---|
| **Mobile Login** | `POST /api/v1/auth/login` | No | `loginInputSchema`: `{ identifier?: string; email?: string; password: string; clientType?: 'mobile_android' \| 'mobile_ios'; deviceId?: string; deviceLabel?: string }` | `AuthenticatedUserSummary` (`user`, `roles`, `permissions`, `employee: AuthEmployeeSummary \| null`, `session: MobileAuthSessionTokens`) |
| **Refresh Token** | `POST /api/v1/auth/refresh` | No | `refreshTokenInputSchema`: `{ refreshToken: string; deviceId?: string; deviceLabel?: string }` | Rotated `AuthenticatedUserSummary` with new `session.accessToken` & `session.refreshToken` |
| **Current Session** | `GET /api/v1/auth/me` | Bearer `accessToken` | — | `AuthenticatedUserSummary` (without `session` block) |
| **Employee Self-Profile** | `GET /api/v1/hr/me` | Bearer `accessToken` | — | `{ linked: true, employee: EmployeeItem, profile: EmployeeProfileBundle }` or `{ linked: false, employee: null, profile: null }` |
| **Logout Current Device** | `POST /api/v1/auth/logout` | Bearer `accessToken` | — | `{ loggedOut: true }` |
| **Logout All Devices** | `POST /api/v1/auth/logout-all` | Bearer `accessToken` | — | `{ loggedOutAll: true }` |
| **List Device Sessions** | `GET /api/v1/auth/sessions` | Bearer `accessToken` | — | `UserDeviceSessionItem[]` |
| **Revoke Device Session** | `DELETE /api/v1/auth/sessions/:sessionId` | Bearer `accessToken` | UUID `:sessionId` param | `{ revoked: true }` |
| **Forgot Password** | `POST /api/v1/auth/forgot-password` | No | `forgotPasswordInputSchema`: `{ email: string }` | `ForgotPasswordResponse`: `{ message: string; expiresInMinutes: number }` |
| **Resend Reset OTP** | `POST /api/v1/auth/resend-reset-otp` | No | `forgotPasswordInputSchema`: `{ email: string }` | `ForgotPasswordResponse`: `{ message: string; expiresInMinutes: number }` |
| **Verify Reset OTP** | `POST /api/v1/auth/verify-reset-otp` | No | `verifyResetOtpInputSchema`: `{ email: string; otp: string }` (`^\d{6}$`) | `VerifyResetOtpResponse`: `{ message: string; resetToken: string }` |
| **Reset Password** | `POST /api/v1/auth/reset-password` | No | `resetPasswordInputSchema`: `{ resetToken: string; newPassword: string; confirmPassword: string }` | `ResetPasswordResponse`: `{ message: string }` |
| **Change Password** | `POST /api/v1/auth/change-password` | Bearer `accessToken` | `changePasswordInputSchema`: `{ currentPassword: string; newPassword: string }` | `{ passwordChanged: true }` |

---

## 2. Detailed Contract Findings (Items 1–11 Verified From Source)

1. **Access Token Lifetime & Enforcement (`apps/api/src/config/env.ts`, `middleware/auth.ts`):**
   - Mobile `accessToken` default TTL is `MOBILE_ACCESS_TOKEN_TTL_MINUTES = 120` (configurable on backend).
   - `requireAuth` inspects `Authorization: Bearer <token>`, skips CSRF checks when `authScheme === 'bearer'`, validates SHA-256 hash against active non-revoked `user_sessions`, checks `user.status === 'active'`, and verifies `sessionLastSeenAt` against `policy.sessionTimeoutMinutes` (`480` min default).
   - Per Phase 2B.1 (`HIGH-01`), if `expires_at` or `idleTimeout` trips while `refresh_expires_at` is still valid, backend returns `401 Unauthorized` **without revoking the session family**, letting mobile cleanly recover via `/api/v1/auth/refresh`.
   - If `user.mustChangePassword && policy.enforceMustChangePassword`, backend returns `403` (`'Password change required before accessing ERP modules'`) for all paths except `/api/v1/auth/me`, `/logout`, `/logout-all`, `/sessions`, `/change-password`, and `/admin/public-config`.

2. **Refresh Token Rotation & Single-Flight Security (`auth.service.ts`, `auth.repository.ts`):**
   - Mobile `refreshToken` default TTL is `MOBILE_REFRESH_TOKEN_TTL_DAYS = 30`.
   - Each `/auth/refresh` consumes the presented token row atomically (`user_refresh_tokens.consumed_at`), issues a fresh `accessToken` + `refreshToken` pair, updates `user_sessions`, and returns the complete refreshed `AuthenticatedUserSummary` including up-to-date `roles`, `permissions`, and `employee`.
   - **Critical Integration Constraint:** If two parallel calls submit the same `refreshToken`, the second request triggers `refresh_token_reuse_detected`, revoking the entire session family (`user_sessions.revokedAt` + all `user_refresh_tokens.revokedAt`) and returning `401`. Therefore, the mobile Axios response interceptor **must enforce a single-flight refresh mutex**.

3. **Device / Session Identification (`loginInputSchema`, `auth.service.ts`):**
   - Mobile sends `clientType: 'mobile_android' | 'mobile_ios'` (plus optional `X-Client-Type` header), persistent `deviceId`, and `deviceLabel` (`Platform.OS` / model label).
   - If `session.deviceId` was recorded at login, `/auth/refresh` verifies `input.deviceId === session.deviceId` when `deviceId` is sent (`device_mismatch` otherwise -> `401`). Therefore mobile must consistently supply the same persisted `deviceId` across login and refresh calls.

4. **Logout & Revocation Semantics (`auth.controller.ts:129-152`):**
   - `POST /auth/logout` and `POST /auth/logout-all` use Bearer `accessToken` authentication (no request body required) and revoke both `user_sessions` and `user_refresh_tokens` in a DB transaction.
   - Because `/auth/logout` requires `requireAuth`, calling it after access-token expiration or offline fails with `401`/network error; mobile must still wipe local SecureStore tokens, in-memory state, and QueryCache without claiming server revocation succeeded when the request failed.

5. **Forgot Password & OTP Semantics (`auth.schema.ts`, `auth.service.ts:41-111, 559-685`):**
   - Unlike `/auth/login` (which accepts Email, Phone, or Employee Code via `identifier`), **Forgot Password, Resend OTP, and Verify OTP strictly require registered `email`** (`forgotPasswordInputSchema`), because OTPs are emailed (`6`-digit numeric OTP, default `RESET_OTP_EXPIRY_MINUTES = 5`, max `5` attempts, reset grant TTL `15` mins).
   - Password policy (`strongPasswordSchema`): min `8` chars, max `128`, >= 1 uppercase, >= 1 lowercase, >= 1 digit, >= 1 special character.
   - Resetting password revokes all active user sessions & refresh tokens (`completePasswordReset`).

6. **Rate Limits (`auth.routes.ts`):**
   - `/login`: `15 req / 15m` per normalized SHA-256 `(identifier ?? email)` (`LOGIN_RATE_LIMIT`, `429`) + `60 req / 15m` IP burst.
   - `/refresh`: `60 req / 15m` per `deviceId:ip` (`REFRESH_RATE_LIMIT`, `429`).
   - `/forgot-password` & `/resend-reset-otp`: `5 req / 15m` per email + `15 req / 15m` per IP (`429`).

7. **Employee Profile & Role/Permission Contract:**
   - `/auth/me` and `/auth/login` / `/auth/refresh` already include `roles: Array<{ id, code, name }>`, `permissions: string[]`, and `employee: AuthEmployeeSummary | null`.
   - `/hr/me` returns rich profile data (`EmployeeProfileBundle` with department, designation, employmentType, status, joiningDate, workLocation, phone, email, etc., when linked). Note: Admin/superusers without a linked employee record receive `{ linked: false, employee: null, profile: null }`, which mobile must render gracefully!

8. **Backend Compatibility Conclusion:**
   - Zero backend changes or migrations are needed for Phase 3B. Implementation proceeds strictly inside `apps/employee-mobile`.

---

## 3. Mobile-Only Phase 3B Implementation Plan

1. **Milestone 2 — Authentication Service, Validation, Storage & State Provider:**
   - `src/services/storage/secure-storage.ts`: Add typed helpers `saveTokens()`, `getAccessToken()`, `getRefreshToken()`, `clearTokens()`, `hasStoredSession()`, `getOrCreateDeviceId()` with atomic/rollback write semantics (if saving refresh fails after saving access, clear both immediately!).
   - `src/services/auth/auth.types.ts`, `auth.validation.ts`, `auth.service.ts`: Re-use `@revotek/shared` schemas & types (`loginInputSchema`, `forgotPasswordInputSchema`, `verifyResetOtpInputSchema`, `resetPasswordInputSchema`, `AuthenticatedUserSummary`, `UserDeviceSessionItem`, `MyHrProfileResponse`).
   - `src/providers/AuthProvider.tsx` & `src/hooks/useAuth.ts`: Reducer-driven state machine (`initializing`, `unauthenticated`, `authenticating`, `authenticated`, `refreshing`, `loggingOut`, `error`) + permission helper `hasPermission(perm)` / `hasAnyPermission(perms)`.
2. **Milestone 3 — Axios Auth & Single-Flight Refresh Interceptors:**
   - Extend `src/services/api/api-client.ts` (keeping one single Axios client!) with `setAuthHandlers` / response 401 single-flight refresh mutex (`let activeRefreshPromise`), exclusion list (`/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/logout-all`, `/auth/forgot-password`, `/auth/resend-reset-otp`, `/auth/verify-reset-otp`, `/auth/reset-password`), `_retried` loop guard, aborted/cancelled check, explicit `originalRequest.headers.set('Authorization', 'Bearer ' + newToken)` overwrite on replay, and session-expired invalidation callback.
   - Implement startup session restoration inside `AuthProvider` (`initializing` -> check stored tokens -> `GET /auth/me` or `/auth/refresh` on `401` -> load permissions + `GET /hr/me` -> `authenticated` or clean wipe & `unauthenticated`).
3. **Milestone 4 — Login, Logout & Password Recovery Screens:**
   - Wire `app/(auth)/login.tsx` to real login (identifier + password with show/hide toggle, field validation, loading state, rate-limit/account-status errors, Forgot Password link).
   - Add `app/(auth)/forgot-password.tsx`, `app/(auth)/verify-otp.tsx`, `app/(auth)/reset-password.tsx` (6-digit numeric OTP, resend timer cooldown, strong password validation matching backend policy, navigation params sanitized — zero secrets persisted outside short-lived flow state).
   - Add Logout confirmation modal, active session info / logout-all support, and clear server-revocation status handling on `app/(tabs)/profile.tsx` & `app/settings/index.tsx`.
4. **Milestone 5 — Employee Profile & Protected Expo Router Navigation:**
   - Enforce route guard inside root/tabs/auth layouts using `AuthProvider` status (`initializing` splash/loader screen -> no login flash & no protected tab flash -> deep-link safe redirects -> role/permission-aware UI badges/tabs without client-side authorization bypass).
   - Wire `app/(tabs)/profile.tsx` to real `/hr/me` & `/auth/me` user + employee summary + active role/permissions card + active device sessions preview/logout. Keep Home/Tasks/Attendance/Alerts business modules scoped cleanly for Phases 3C/3D without inventing fake metrics!
5. **Milestone 6 — Automated Tests, Regression Suite & Phase 3B Docs:**
   - Add comprehensive Vitest tests covering Auth service, Token storage (including partial write rollback), Axios 401 single-flight mutex (5 parallel 401s -> 1 refresh -> 5 retries with new header), Session restoration, Logout (success + offline fallback), Forgot/OTP/Reset flows, and Navigation/Permission guards.
   - Write `PHASE_3B_AUTH_ARCHITECTURE.md`, `PHASE_3B_SECURITY_REVIEW.md`, and `PHASE_3B_FINAL_REPORT.md` cleanly.
