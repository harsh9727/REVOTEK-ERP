# Revotek Employee Mobile App — Phase 3B Authentication Architecture

**Package:** `@revotek/employee-mobile` (`apps/employee-mobile`)  
**Scope:** Employee Authentication, Refresh Rotation, Single-Flight Mutex, Session Restoration, Password Recovery & Protected Navigation  
**Date:** 2026-12-08

---

## 1. Architectural Principles

1. **Backend Single Source of Truth:** Zero parallel authentication services or duplicate validation schemas. All password policies and authentication contracts align directly with `apps/api` and `@revotek/shared`.
2. **Explicit Mobile Client Context:** Login sends `clientType: 'mobile_android' | 'mobile_ios'`, `X-Client-Type`, `deviceId`, and `deviceLabel` so the backend issues and audits rotating Bearer JWTs + refresh tokens without web cookies or CSRF headers.
3. **Hardware-Backed Credential Isolation:** Access and refresh tokens reside exclusively inside `expo-secure-store` (`AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY` Keychain on iOS / Encrypted Keystore on Android), with an atomic-style rollback helper (`saveTokens`) that deletes `accessToken` if saving `refreshToken` fails. Non-persistent web previews keep tokens only in memory (`webEphemeralMemoryStore`), never `localStorage`.
4. **Zero-Flash Protected Routing:** `RootNavigator` inside `app/_layout.tsx` evaluates `resolveAuthNavigationDecision` synchronously before rendering protected `(tabs)` or `settings` routes underneath an opaque loading veil overlay.

---

## 2. Authentication Lifecycle State Machine

`AuthProvider` (`src/providers/AuthProvider.tsx`) coordinates session state via a typed finite-state reducer:

```mermaid
stateDiagram-v2
    [*] --> initializing: App Launch / Bootstrap
    initializing --> unauthenticated: No Stored Tokens OR 401/403 Session Invalid
    initializing --> authenticated: Valid Access Token OR Silent Refresh Succeeds
    initializing --> error: Network/Server Timeout Preserving Tokens

    error --> initializing: Retry Connection
    error --> unauthenticated: Clear Local Session & Return to Sign In

    unauthenticated --> authenticating: User Submits Credentials
    authenticating --> authenticated: POST /auth/login 200 OK & Tokens Saved
    authenticating --> unauthenticated: Invalid Credentials / Locked / Storage Failure

    authenticated --> refreshing: Concurrent 401 Mutex Refresh
    refreshing --> authenticated: Rotated Tokens Saved & Identity Updated
    refreshing --> unauthenticated: Refresh Rejected (401/403)

    authenticated --> loggingOut: User Sign Out / Sign Out All
    loggingOut --> unauthenticated: Tokens Cleared & QueryCache Wiped
```

---

## 3. Sign-In Flow & Identity Hydration

```mermaid
sequenceDiagram
    actor Emp as Employee
    participant Login as app/(auth)/login.tsx
    participant Provider as AuthProvider
    participant AuthSvc as auth.service.ts
    participant Store as secure-storage.ts
    participant API as POST /api/v1/auth/login
    participant HR as GET /api/v1/hr/me

    Emp->>Login: Enter identifier + password, tap Sign In
    Login->>Login: validateLoginForm (Zod + min-length checks)
    Login->>Provider: login(identifier, password)
    Provider->>AuthSvc: login({ identifier, password })
    AuthSvc->>Store: getOrCreateDeviceId()
    AuthSvc->>API: POST /auth/login (clientType, deviceId, deviceLabel)
    API-->>AuthSvc: AuthenticatedUserSummary + session tokens
    AuthSvc->>AuthSvc: validateAuthenticatedSummary(..., requireMobileSession=true)
    AuthSvc->>Store: saveTokens(accessToken, refreshToken)
    Note over AuthSvc,Store: Rollback accessToken if refreshToken write fails
    AuthSvc-->>Provider: Validated AuthenticatedUserSummary
    Provider->>HR: GET /hr/me (non-fatal if unlinked or mustChangePassword)
    Provider->>Provider: dispatch(SET_AUTHENTICATED, user, hrProfile)
    Provider-->>Login: Complete
    Note over Provider: RootNavigator replaces stack to /(tabs) or /settings/change-password
```

---

## 4. Single-Flight 401 Token Refresh Mutex

A single shared Axios instance (`getApiHttpClient()` in `src/services/api/api-client.ts`) prevents token-rotation race conditions when multiple requests fail with `401 Unauthorized` simultaneously:

```mermaid
sequenceDiagram
    participant C1 as Call 1 (/hr/me)
    participant C2 as Call 2 (/auth/me)
    participant C3 as Call 3 (/auth/sessions)
    participant Axios as Shared Axios Interceptor
    participant Mutex as runSingleFlightRefresh()
    participant API as POST /api/v1/auth/refresh

    par Simultaneous Expired Access Token Requests
        C1->>Axios: GET /hr/me
        C2->>Axios: GET /auth/me
        C3->>Axios: GET /auth/sessions
    end
    Axios-->>Axios: All 3 receive HTTP 401 (_retried undefined)
    Note over Axios,Mutex: Calls mark _retried=true and await activeRefreshPromise
    C1->>Mutex: Create single shared promise
    C2->>Mutex: Attach to existing activeRefreshPromise
    C3->>Mutex: Attach to existing activeRefreshPromise
    Mutex->>API: Single POST /auth/refresh (rotated refreshToken)
    API-->>Mutex: 200 OK (new accessToken + rotated refreshToken saved)
    Mutex-->>Axios: Resolve new accessToken
    Note over Axios: Explicitly call headers.set('Authorization', 'Bearer ' + nextToken)
    par Single Retry With Fresh Bearer Token
        Axios->>C1: Retry GET /hr/me -> 200 OK
        Axios->>C2: Retry GET /auth/me -> 200 OK
        Axios->>C3: Retry GET /auth/sessions -> 200 OK
    end
```

### Guardrails Preventing False Invalidation & Infinite Loops
- **No Loop (`_retried` flag):** A replayed request that still returns `401` fails immediately without invoking `onRefreshSession` a second time.
- **Excluded Auth Endpoints (`isAuthRefreshExcludedPath`):** Requests to `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/logout-all`, `/auth/forgot-password`, `/auth/resend-reset-otp`, `/auth/verify-reset-otp`, and `/auth/reset-password` (normalized without query string or trailing slash) never trigger refresh.
- **Cancellation Exclusion:** `axios.isCancel`, `ERR_CANCELED`, and `AbortSignal.aborted` reject cleanly as `'cancelled'` without invoking refresh or logging the user out.
- **Transient Outage Tolerance:** If `/auth/refresh` fails due to `'network_error'`, `'timeout'`, or `'server_error'`, stored tokens are **not** wiped; only `401`/`403` (`'unauthorized'` / `'forbidden'`) triggers `onSessionInvalidated`.

---

## 5. Secure Logout & Session Revocation Lifecycle

```mermaid
flowchart TD
    A[User Confirms Sign Out or Sign Out All] --> B[dispatch LOGOUT_START]
    B --> C{Network Reaches Server?}
    C -- Yes --> D[POST /auth/logout or /auth/logout-all]
    D --> E[serverRevoked = true]
    C -- No / Error --> F[serverRevoked = false + Warning Message]
    E --> G[finally: clearTokens from SecureStore]
    F --> G
    G --> H[finally: mobileQueryClient.clear]
    H --> I[dispatch SET_UNAUTHENTICATED]
    I --> J[RootNavigator Replaces Stack to /(auth)/login]
```

---

## 6. Key Modules Delivered in Phase 3B

| Module | Responsibility |
| --- | --- |
| `src/services/storage/secure-storage.ts` | Hardware-backed token & `deviceId` storage, partial write rollback |
| `src/services/auth/auth.types.ts` | Shared & mobile auth lifecycle contracts (`AuthUserState`, `MyHrProfileResponse`, `LogoutResult`) |
| `src/services/auth/auth.validation.ts` | Shared Zod form validators (`validateLoginForm`, schema re-exports, structural error mapping) |
| `src/services/auth/password-reset-session.ts` | Ephemeral in-memory `resetToken` store between OTP verification and password reset |
| `src/services/auth/auth.service.ts` | Centralized auth, session management, OTP recovery, password change & `/hr/me` integration |
| `src/services/auth/navigation-guard.ts` | Pure deterministic route guard for auth, dashboard, bootstrap, and `mustChangePassword` |
| `src/services/api/api-client.ts` | Shared Axios client with request ID, Bearer attachment, and single-flight 401 refresh mutex |
| `src/providers/AuthProvider.tsx` | Lifecycle reducer, startup session restore, token refresh wiring, RBAC helpers |
| `app/_layout.tsx`, `app/index.tsx` | Protected Expo Router boundary and zero-flash loading overlay |
| `app/(auth)/*`, `app/settings/change-password.tsx` | Login, Email OTP Forgot Password, Verify OTP, Reset Password, and Authenticated Change Password |
| `app/(tabs)/profile.tsx`, `app/(tabs)/index.tsx` | Real employee identity, `/hr/me` details, device session revocation, and permission-aware workspace |
