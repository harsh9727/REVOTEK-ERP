# Authentication & Session Mobile Readiness Audit — Revotek Employee App

**Audit Scope:** Existing authentication, session lifecycle, token handling, password recovery, and Android/iOS Expo mobile readiness.  
**Verification Basis:** Direct inspection of source files in `apps/api` and `packages/shared`, plus live PostgreSQL schema inspection (`revotek_erp`).

---

## 1. Actual Implementation & Relevant Source Files

| Area | Verified Source File | Key Symbols & Behavior |
|---|---|---|
| Router Mount | `apps/api/src/app.ts` (L81, L124) | Mounts `/api/v1/auth` -> `createAuthRouter()` |
| Auth Routes & Rate Limits | `apps/api/src/modules/auth/auth.routes.ts` (L37–L94) | Configures `LOGIN_RATE_LIMIT`, `PASSWORD_RESET_RATE_LIMIT`, `PASSWORD_RESET_EMAIL_RATE_LIMIT` |
| Auth Controller | `apps/api/src/modules/auth/auth.controller.ts` (L29–L82) | Sets `HttpOnly` cookie `revotek_session`; omits `rawSessionToken` from JSON response |
| Auth Service | `apps/api/src/modules/auth/auth.service.ts` (L33, L47–L93, L137–L420) | Login lockout, session creation, logout, change-password, 6-digit OTP reset flow |
| Auth Repository | `apps/api/src/modules/auth/auth.repository.ts` (L16–L448) | Queries `users`, `user_roles`, `roles`, `role_permissions`, `permissions`, `user_sessions`, `password_reset_tokens` |
| Password & Token Crypto | `apps/api/src/modules/auth/password.ts` (L44–L90) | `scrypt` password hashing, `generateOpaqueToken`, `hashSessionToken` (SHA-256), `generateOtpCode`, `hashOtpCode` |
| Auth & RBAC Middleware | `apps/api/src/middleware/auth.ts` (L13–L127) | `requireAuth`, `requirePermission`, `requireAnyPermission` |
| Security Policy | `apps/api/src/modules/admin/admin-security.service.ts` (L26–L30, L407–L468) | Lockout thresholds (`5` failures / `30` min), idle timeout (`480` min), session revocation |
| Identity Schema | `apps/api/src/db/schema/identity.ts` (L15–L198) | `users`, `user_sessions`, `password_reset_tokens`, `roles`, `permissions` |
| Shared Contracts | `packages/shared/src/auth/auth.schema.ts` (L3–L84) | `loginInputSchema`, `AuthenticatedUserSummary`, OTP/reset schemas |
| HR Employee Link | `apps/api/src/modules/hr/hr.routes.ts` (L72), `hr.service.ts` (L92–L100) | `GET /api/v1/hr/me` resolves `employees` by `auth.user.id` |

---

## 2. Existing API Endpoints

| Method & Endpoint | Auth / Rate Limit | Request Body / Schema | Response Data (`meta.requestId` included) |
|---|---|---|---|
| `POST /api/v1/auth/login` | Public / `15` req per `15m` per IP | `loginInputSchema`: `{ email, password }` | Sets `Set-Cookie: revotek_session=<64-hex>; HttpOnly; SameSite=Lax`; JSON body returns `AuthenticatedUserSummary` (`id, email, fullName, phone, status, mustChangePassword, lastLoginAt, roles, permissions, csrfToken`) |
| `POST /api/v1/auth/logout` | `requireAuth` | `{}` (+ `x-csrf-token` if cookie auth) | `{ loggedOut: true }` and clears cookie |
| `GET /api/v1/auth/me` | `requireAuth` | — | `{ ...auth.user, roles, permissions, csrfToken }` |
| `POST /api/v1/auth/change-password` | `requireAuth` | `{ currentPassword, newPassword, confirmPassword }` | `{ changed: true }` + revokes all `user_sessions` |
| `POST /api/v1/auth/forgot-password` | Public / `15/15m` IP + `5/15m` email | `{ email }` | `{ message, expiresInMinutes }` |
| `POST /api/v1/auth/resend-reset-otp` | Public / `15/15m` IP + `5/15m` email | `{ email }` | `{ message, expiresInMinutes }` |
| `POST /api/v1/auth/verify-reset-otp` | Public / `15/15m` IP | `{ email, otp }` (6 digits) | `{ message, resetToken }` |
| `POST /api/v1/auth/reset-password` | Public / `15/15m` IP | `{ resetToken, newPassword, confirmPassword }` | `{ message }` + revokes all `user_sessions` |
| `GET /api/v1/hr/me` | `requireAuth` (separate HR call) | — | `{ linked: boolean, employee, profile }` |

---

## 3. Existing Authentication & Request Flow Diagram

```mermaid
sequenceDiagram
    participant Client as Client (Web / Planned Mobile)
    participant API as Express Auth & Middleware
    participant DB as PostgreSQL (users, user_sessions)

    Client->>API: POST /api/v1/auth/login { email, password }
    API->>DB: findUserByEmail(email, deletedAt IS NULL)
    API->>API: verifyPassword (scrypt + timingSafeEqual)
    API->>DB: Insert user_sessions (token_hash=SHA256, csrf_token, expires_at=+24h, device_type='web')
    API-->>Client: Set-Cookie: revotek_session (HttpOnly) + JSON AuthenticatedUserSummary (NO rawSessionToken)

    Note over Client,API: Subsequent API Requests
    Client->>API: Request with Authorization: Bearer <token> OR Cookie: revotek_session
    API->>API: requireAuth checks Bearer header first, else Cookie
    alt authScheme == 'cookie' & non-GET/HEAD/OPTIONS
        API->>API: Require x-csrf-token == session.csrfToken
    else authScheme == 'bearer'
        API->>API: Skip CSRF check
    end
    API->>DB: Validate token_hash, revokedAt IS NULL, expiresAt > now, idleTimeout (480m)
    API-->>Client: Authorized response (or 403 if mustChangePassword == true)
```

---

## 4. Detailed Audit Findings

### 4.1 Login & Employee Relationship
- **Identifier restriction:** `loginInputSchema` (`packages/shared/src/auth/auth.schema.ts:3-6`) accepts **only `email`**. Mobile number (`users.phone`) and employee ID (`employees.employee_code`) are not accepted on `/auth/login`, even though `users.phone` and `users.username` exist in `identity.ts`.
- **Password & Lockout:** Passwords use Node `crypto.scrypt` (`N=16384, r=8, p=1, keylen=64`). Account must have `status === 'active'` (`'invited'`, `'locked'`, `'suspended'`, `'inactive'` are rejected). Failed attempts increment `users.failed_login_attempts`; reaching `5` attempts locks the account for `30` minutes and triggers `login_events` + `security_events` + `security.account_locked`.
- **User -> Employee gap:** `/auth/login` and `/auth/me` do **not** join `employees`. Mobile apps must call `GET /api/v1/hr/me` after login to obtain `employeeId`, `employeeCode`, `departmentId`, and `assignedShiftId`.
- **Status enum mismatch:** `AuthenticatedUserSummary` (`packages/shared/src/auth/auth.schema.ts:74`) types `status` as `'active' | 'inactive' | 'locked'`, omitting `'suspended' | 'invited'` from `USER_STATUSES`.

### 4.2 Token / Session Architecture
- **Opaque Token (Not JWT):** `generateOpaqueToken(32)` generates a 64-char random hex token stored as a SHA-256 hash (`user_sessions.token_hash`).
- **Dual Middleware Support:** `requireAuth` (`apps/api/src/middleware/auth.ts:37-47`) already prioritizes `Authorization: Bearer <token>` and skips `x-csrf-token` validation when `authScheme === 'bearer'`.
- **Expiration & Idle Timeout:** Absolute TTL defaults to `24h` (`SESSION_TTL_HOURS=24`, range `1–720`). Idle timeout defaults to `480m` (`8h`) via `session_last_seen_at` (`admin-security.service.ts:28`), throttled to update DB once per 60 seconds.
- **No Refresh Token / Rotation:** There is no refresh token, `/auth/refresh` endpoint, or token rotation. After 24h absolute TTL or 8h idle inactivity, the user must re-enter email and password.
- **Multi-Device Support:** `user_sessions` permits unlimited concurrent sessions per user. However, `auth.service.ts:221-228` does **not** set `deviceType` or `deviceLabel`, causing every session to default to `'web'`.
- **Session Revocation:** Works across `/auth/logout`, `/auth/change-password`, `/auth/reset-password`, admin session revocation (`/admin/sessions/:sessionId/revoke`, `/users/:userId/revoke-sessions`), and employee deactivation/archival (`hr.repository.ts:1120-1127`).

### 4.3 Password Recovery
- Uses a solid two-step OTP flow (`password_reset_tokens`):
  1. `POST /auth/forgot-password` or `/resend-reset-otp`: 6-digit OTP (`crypto.randomInt`), hashed with email (`SHA-256("otp:email:otp")`), `5` min TTL (`RESET_OTP_EXPIRY_MINUTES`), invalidates previous unused OTPs.
  2. `POST /auth/verify-reset-otp`: max `5` attempts (`RESET_OTP_MAX_ATTEMPTS`), timing-safe hash compare, atomically burns OTP and issues 32-byte single-use `resetToken` valid for `15` min.
  3. `POST /auth/reset-password`: validates `strongPasswordSchema`, updates password, clears lockouts, revokes all `user_sessions`.

---

## 5. Mobile Compatibility Matrix

| Capability | Current Status | Technical Evidence |
|---|---|---|
| 1. Android client support | **PARTIALLY READY** | `requireAuth` accepts Bearer tokens, but `/auth/login` never returns the token in JSON. |
| 2. iOS client support | **PARTIALLY READY** | Same blocker as Android (`httpOnly` cookie cannot be read cleanly into `expo-secure-store`). |
| 3. Secure token storage | **BLOCKED BY LOGIN RESPONSE** | Native apps need `accessToken` in JSON body to persist inside iOS Keychain / Android Keystore (`expo-secure-store`). |
| 4. Bearer token auth | **READY (Middleware)** | `apps/api/src/middleware/auth.ts:41-43, 63-68` natively supports `Authorization: Bearer` without CSRF. |
| 5. Refresh token rotation | **MISSING** | No refresh token table/column, no `/auth/refresh`, and no rotation. 24h TTL forces frequent re-login on mobile. |
| 6. Device-specific sessions | **PARTIALLY READY** | `user_sessions.device_type` & `device_label` columns exist (`identity.ts:142-143`), but login leaves them hardcoded as `'web' / null`. |
| 7. Device logout / revocation | **READY** | `POST /auth/logout` revokes only the active `sessionId`; `/users/:id/revoke-sessions` & `/admin/sessions/:id/revoke` support targeted revocation. |
| 8. Multiple employee devices | **READY** | Multiple concurrent `user_sessions` rows are supported per `userId`. |
| 9. App restart & restoration | **PARTIALLY READY** | `GET /auth/me` restores user + roles + permissions if client possesses the Bearer token; otherwise fails. |
| 10. Secure logout | **READY** | Revokes session DB row + clears cookie; needs mobile device push token deactivation (`DELETE /notifications/devices/:id`) orchestrated on logout. |

---

## 6. Security Weaknesses Observed

1. **Email Enumeration Side-Channel on Password Reset (`auth.service.ts:47-93`):** Returns `200` for unknown/inactive emails, but throws `503` if SMTP fails or isn't configured for an active user.
2. **Reset Password Bypasses Dynamic Admin Password Policy (`auth.service.ts:401-420`):** `changePassword` invokes `adminSecurityService.assertPasswordMeetsPolicy`, whereas `resetPassword` only validates `strongPasswordSchema` (`min 8`), ignoring admin-configured `minPasswordLength > 8`.
3. **`passwordChangedAt` Not Updated (`auth.repository.ts:181-191, 399-448`):** Neither `changePassword` nor `resetPassword` updates `users.passwordChangedAt`.
4. **Role Active Query Missing `deletedAt` Check (`auth.repository.ts:42-48`):** `getUserRolesAndPermissions` filters `roles.isActive = true` without `isNull(roles.deletedAt)`.
5. **Global IP Rate Limit Too Tight for Mobile CGNAT (`middleware/rate-limit.ts`, `env.ts`):** `API_RATE_LIMIT_MAX=100` per `15m` per IP in memory will trigger false `429` lockouts when multiple field staff share mobile carrier IPs.

---

## 7. Required Modifications & Recommended Mobile Auth Architecture

### Smallest Backward-Compatible Backend Changes
1. **Opt-In Mobile Token Response on `/api/v1/auth/login`:**
   - Accept optional `clientType?: 'web' | 'mobile_android' | 'mobile_ios'`, `deviceLabel?: string`, `deviceId?: string` (or `X-Client-Type: mobile` header).
   - When `clientType` is mobile: return `{ ...summary, accessToken: result.rawSessionToken, expiresAt, refreshToken, refreshExpiresAt, employee: { id, employeeCode, departmentId, assignedShiftId } }` in JSON while skipping browser cookie setting (so Admin Web continues using `HttpOnly` cookies unchanged!).
   - Persist actual `deviceType` (`'android' | 'ios' | 'web'`) and `deviceLabel` into `user_sessions`.
2. **Add Refresh Token + Rotation (`POST /api/v1/auth/refresh`):**
   - Extend `user_sessions` (or add `refresh_token_hash`, `refresh_expires_at`, `device_id`) with short-lived access session (`1h–4h` or existing `24h` sliding) and rotating 30-day `refreshToken` stored hashed (SHA-256) in PostgreSQL. Detect replay reuse and revoke the compromised session chain.
3. **Optional Identifier Support (`email` or `phone` or `employeeCode`):**
   - Extend `loginInputSchema` with `identifier` (backward-compatible fallback to `email`) resolving normalized email, phone, or active `employees.employee_code` -> `users.id`.
4. **Fix Security Gaps:** Apply `assertPasswordMeetsPolicy` in `resetPassword`, update `users.passwordChangedAt`, add `isNull(roles.deletedAt)`, and scope API rate limiting by `userId` (post-auth) + IP.

### Recommended Expo Mobile Architecture
- **Storage:** Store `accessToken` + `refreshToken` exclusively in `expo-secure-store` (never `AsyncStorage`). Clear tokens + unregister push device (`DELETE /notifications/devices/:id`) on logout.
- **HTTP Transport:** Attach `Authorization: Bearer <accessToken>` on every request; intercept `401` once to call `POST /auth/refresh` atomically (single in-flight refresh promise); redirect to Login if refresh fails.
- **Must-Change-Password & Bootstrap:** On app launch, check stored token -> call `GET /auth/me` + `GET /hr/me`; if `mustChangePassword === true`, lock navigation to the Force Change Password screen before allowing ERP access.
