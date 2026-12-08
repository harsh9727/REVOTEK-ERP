# Revotek ERP — Phase 3A Independent Code Review & Android Device Preview Audit Report

**Audit Date:** 2026-12-08  
**Reviewer Scope:** Independent Read-Only Code, Security, Architecture & Android Readiness Audit of `apps/employee-mobile` (`@revotek/employee-mobile`)  
**Overall Audit Result:** **PASS WITH CONDITIONS**  
**Phase 3B Readiness Verdict:** **READY WITH CONDITIONS**

---

## A. Executive Summary

Independent inspection of `apps/employee-mobile` confirms that the Phase 3A Mobile App Foundation was implemented cleanly on top of Expo SDK `58` (`~58.1.1`), React Native `0.88.1`, Expo Router `~58.0.34`, TypeScript strict mode (`~6.0.3`), TanStack Query `^5.80.6`, Axios `^1.9.0`, Expo SecureStore `~58.0.3`, and Lucide React Native `^1.89.0`, while keeping `@revotek/api`, `@revotek/admin`, and `@revotek/shared` functionally intact.

- **Critical / High Findings:** **0** (`CRITICAL`: 0, `HIGH`: 0).
- **Medium / Low / Info Findings:** `4` Medium, `4` Low, `1` Info (detailed in Section J).
- **Zero Auth Leakage Confirmed:** `app/(auth)/login.tsx` is strictly a non-functional UI preview with a disabled submit button, zero network auth calls, zero SecureStore token writes, zero hardcoded credentials, and zero fake authenticated state.
- **Validation & Metro Compilation Confirmed:** `expo install --check`, `expo config --type public`, workspace `typecheck` (4 packages), workspace `lint`, mobile tests (`5/5`), shared tests (`5/5`), admin web tests (`58/58`), API regression suite (`208` pass, `9` gated live-DB skipped, `0` failed), and Android Hermes Metro export (`3,513` modules -> `5.5MB` `.hbc`) all exited with code `0`.
- **Condition Summary:** Native Android Gradle/APK compilation and live Android Emulator/device runtime testing remain unexecuted because Android Studio/SDK (`ANDROID_HOME`, `adb`, `emulator`) and macOS Xcode are unavailable on this Windows workstation. Additionally, two small Axios cancellation/interceptor edge cases (`AUD-01`, `AUD-02`) and HTTPS URL validation (`AUD-03`) should be addressed early in Phase 3B before live API traffic begins.

---

## B. File-by-File Review

| File Path | Reviewed Area | Result | Findings & Exact Evidence |
|---|---|---|---|
| [package.json](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/package.json) | Workspace name, dependencies, scripts | **PASS** | Uses `@revotek/shared: "workspace:*"`, Expo SDK `~58.1.1`, `expo-router: ~58.0.34`, `expo-secure-store: ~58.0.3`, `@tanstack/react-query: ^5.80.6`, `axios: ^1.9.0`, `lucide-react-native: ^1.89.0`, `react-native-svg: 15.16.0`, `typescript: ~6.0.3`. Zero bloat/unused native packages. |
| [app.json](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/app.json) | Expo manifest, identifiers, plugins | **PASS WITH NOTE** | `name: "Revotek Employee"`, `slug: "revotek-employee"`, `version: "1.0.0"`, `orientation: "portrait"`, `userInterfaceStyle: "light"` (`L6-9`), plugins `expo-router`, `expo-splash-screen`, `expo-secure-store` (`L31-42`). Dev ID `com.revotek.employeemobile.dev` (`L12`, `L17`) must be confirmed before release (`AUD-06`). |
| [eas.json](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/eas.json) | EAS Build profiles | **PASS WITH NOTE** | Defines `development` (APK dev client), `preview` (`staging`), `production` (`app-bundle`). `EXPO_PUBLIC_API_BASE_URL` is omitted from `preview`/`production` env blocks (`L17-33`), requiring EAS Secrets/dashboard env vars (`AUD-03`). |
| [babel.config.js](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/babel.config.js) | Babel preset | **PASS** | Clean `babel-preset-expo` config (`L1-6`). |
| [metro.config.js](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/metro.config.js) | Monorepo Metro resolver | **PASS** | Watches workspace root (`L6, L11`) and resolves `nodeModulesPaths` from app & workspace root (`L12-15`); verified bundling `@revotek/shared`. |
| [tsconfig.json](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/tsconfig.json) | TypeScript strict config | **PASS** | Extends `expo/tsconfig.base` with `strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `noImplicitReturns`, `noFallthroughCasesInSwitch` (`L2-9`). |
| [.env.example](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/.env.example) | Env var template | **PASS** | Documents `EXPO_PUBLIC_API_BASE_URL=http://10.0.2.2:4000/api/v1` and warns against secrets in `EXPO_PUBLIC_*` (`L1-8`). |
| [app/_layout.tsx](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/app/_layout.tsx) | Root providers & stack | **PASS** | `SafeAreaProvider` -> `ThemeProvider(initialMode="light")` -> `QueryClientProvider` -> `StatusBar` -> `Stack` (`L20-48`). `SplashScreen` handled defensively (`L11, L16-18`). |
| [app/index.tsx](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/app/index.tsx) | Entry redirect | **PASS** | `<Redirect href="/(tabs)" />` (`L5`); Phase 3B will gate behind auth check. |
| [app/(tabs)/_layout.tsx](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/app/%28tabs%29/_layout.tsx) | 5-tab bottom navigator | **PASS** | Dynamic `useSafeAreaInsets().bottom` (`L9-10, L23-25`), `tabBarHideOnKeyboard: true` (`L18`), 5 tabs (`Home`, `Tasks`, `Attendance`, `Alerts`, `Profile`) with accessibility labels (`L34-83`). |
| `app/(tabs)/*.tsx` | 5 placeholder tab screens | **PASS** | Pure Phase 3A placeholders (`Home`, `Tasks`, `Attendance`, `Alerts`, `Profile`). Zero fake employee data, metrics, or API queries. |
| [app/(auth)/_layout.tsx](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/app/%28auth%29/_layout.tsx) & [login.tsx](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/app/%28auth%29/login.tsx) | Auth stack & Login preview | **PASS WITH NOTE** | Strictly UI preview (`L49-55` disabled submit button, zero auth calls/storage). Inputs remain editable locally (`L34-48`, `AUD-05`). |
| [app/settings/index.tsx](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/app/settings/index.tsx) | Settings & theme toggle | **PASS WITH NOTE** | Functional Light/Dark switcher + metadata display (`L17` calls `getMobileEnv()` in render without ErrorBoundary guard, `AUD-03`). |
| [src/config/env.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/src/config/env.ts) | Environment resolver | **PASS WITH NOTE** | Android (`10.0.2.2`) vs iOS/Web (`localhost`) dev defaults (`L22-28`); throws on missing non-dev URL (`L45-47`), missing `https://` / `URL` parse validation (`AUD-03`). |
| [src/services/api/api-client.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/src/services/api/api-client.ts) | Axios client & Bearer hook | **PASS WITH NOTE** | Per-request `X-Request-Id` (`L53`), Bearer injection (`L55-60`), normalized response interceptor (`L65-68`). Needs `try/catch` + `.trim()` around `registeredTokenProvider()` (`AUD-02`). |
| [src/services/api/api-errors.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/src/services/api/api-errors.ts) | Error classifier | **PASS WITH NOTE** | Maps `400/401/403/404/409/422/429/5xx`, strips 5xx internal error messages (`L130-133`), handles timeout & no-response. Misses `axios.isCancel` (`ERR_CANCELED`) distinction (`AUD-01`). |
| [src/services/storage/secure-storage.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/src/services/storage/secure-storage.ts) | Credential keystore wrapper | **PASS** | Uses `expo-secure-store` (`AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`), web uses ephemeral `Map`, catches errors cleanly, never logs keys/values, no AsyncStorage fallback (`L1-80`). |
| [src/components/ui/*](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/src/components/ui/AppButton.tsx) | 9 reusable UI primitives | **PASS** | Theme-token driven, `>= 44px` touch targets on `md`/`lg` buttons, inputs & back icon (`layout.ts:4`), `accessibilityRole` & labels present. |
| [README.md](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/README.md) & `assets/images/` | Package docs & sample assets | **LOW ISSUES** | `README.md` still carries template `npm install` / `src/app` instructions (`AUD-07`), and `assets/images/` keeps unused `create-expo-app` sample icons (`AUD-08`). |

---

## C. Login Route Verification (`app/(auth)/login.tsx`)

Independent inspection of [login.tsx](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/app/%28auth%29/login.tsx) (`L1-76`), [_layout.tsx](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/app/%28auth%29/_layout.tsx), and [app/index.tsx](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/app/index.tsx) confirms:
- **Placeholder Status:** Strictly a non-submitting UI layout preview (`StatusBadge label="Phase 3B Preview"` on `L25`).
- **Backend Auth Calls:** **None.** Neither `apiClient`, `axios`, nor any `/auth/*` endpoint is imported or called anywhere in `app/` or `src/`.
- **Fake Authentication / Hardcoded Credentials:** **None.** Uses blank initial strings (`useState('')`, `L16-17`) and renders a `disabled` `AppButton` (`title="Sign In Connected in Phase 3B"`, `L49-55`) with no `onPress` callback.
- **Token Creation or Persistence:** **None.** `secureStorage` is not imported outside unit tests (`src/__tests__/foundation.test.ts`).
- **Unexpected Redirects:** `app/index.tsx` (`L5`) redirects directly to `/(tabs)` cleanly so placeholder tabs can be previewed in Phase 3A without pretending a user session exists (`Profile` explicitly shows `StatusBadge label="Not Signed In"` at `profile.tsx:22`).

---

## D. API Client Review (`src/services/api/*` & `src/config/env.ts`)

### 1. `setAccessTokenProvider()` Evaluation ([api-client.ts:25-62](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/src/services/api/api-client.ts#L25-L62))
1. **Registration & Replacement:** Stored in module variable `registeredTokenProvider`; `setAccessTokenProvider(null)` cleanly clears it (`L20, L25-29`).
2. **Invocation Timing:** Called asynchronously inside the Axios request interceptor on every outbound request (`L55-60`) unless `config.headers.has('Authorization')` is already true.
3. **Empty / Null Handling:** `if (token)` skips `null` and `''`, though a whitespace-only string (`"   "`) is not trimmed (`AUD-02`).
4. **Stale Default Header Prevention:** Writes strictly to per-request `config.headers.set('Authorization', ...)`, **never** mutating `instance.defaults.headers`, preventing cross-session header leakage. *(Phase 3B retry logic must clear/overwrite `originalRequest.headers` on 401 replay so `!has('Authorization')` does not retain an expired token.)*
5. **Provider Error Safety:** `await registeredTokenProvider()` (`L56`) lacks a `try/catch`; in Axios, request-interceptor rejections bypass `interceptors.response` if 1-arg `.use` is registered, risking un-normalized rejection errors (`AUD-02`).
6. **Token Logging:** **None.** Zero `console.*` logging of tokens or request headers exists.

### 2. Headers, Timeout, Interceptors & Cancellation
- **Headers ([api-config.ts:12-20](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/src/services/api/api-config.ts#L12-L20)):** `Accept: application/json`, `Content-Type: application/json`, `X-Client-Platform`, `X-Client-App`, `X-App-Version`, plus unique per-request `X-Request-Id` (`mob-...`, <= 24 chars, compatible with `audit_logs.request_id` `varchar(64)`). Note: if future Phase 3D file uploads send `FormData`, Axios per-instance `'Content-Type': 'application/json'` default should be overridden per-request or deleted automatically for `FormData`.
- **Instance Reuse:** Singleton `sharedClient` (`getApiHttpClient()`, `L75-80`) registers one request and one response interceptor cleanly without duplication.
- **Timeout & Cancellation:** `15,000 ms` default (`API_DEFAULT_TIMEOUT_MS`), overridable via `ApiRequestOptions.timeoutMs`, with `AbortSignal` support (`L38-39`).

### 3. Error & Environment Handling ([api-errors.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/src/services/api/api-errors.ts), [env.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/src/config/env.ts))
- Correctly maps `400`, `401`, `403`, `404`, `409`, `422`, `429`, `500+`, `ECONNABORTED`/`ETIMEDOUT`, and `!error.response` network failures.
- Line `130-133` guarantees `5xx` responses never reveal backend messages/SQL traces to employees.
- **Defect Noted (`AUD-01`):** `ERR_CANCELED` (`axios.isCancel(error)`) currently falls into `!error.response` (`L111`) and reports `network_error` (`"Unable to reach Revotek server..."`).
- **Environment Security:** No secrets appear in `EXPO_PUBLIC_*`; staging/production enforce explicit `EXPO_PUBLIC_API_BASE_URL` (`L44-48`), though HTTPS enforcement & URL parsing should be added (`AUD-03`).

---

## E. Secure Storage Review ([secure-storage.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/src/services/storage/secure-storage.ts))

1. Wraps `expo-secure-store` (`AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`, `L21-23`) cleanly behind async typed `getItem`, `setItem`, and `deleteItem`.
2. **AsyncStorage is NOT installed or imported.** Web preview uses ephemeral in-memory `Map` (`L19, L37-39, L55-58, L71-73`) rather than browser `localStorage`.
3. Centralized keys (`SECURE_STORAGE_KEYS`: `accessToken`, `refreshToken`, `deviceId`) exclude passwords entirely (`L9-13`).
4. Errors are caught cleanly (`L41-44`, `L61-63`, `L76-78`) without logging keys or credential values.
5. **Ready for Phase 3B integration.**

---

## F. Navigation & Access Control Review

- **Structure Verified:** Root `Stack` (`app/_layout.tsx`) -> `/(tabs)` (5 fixed tabs: `index`, `tasks`, `attendance`, `alerts`, `profile`), `/(auth)` (`login`), `settings/index`. No duplicate or conflicting route paths exist.
- **Safe Area & Android Back Navigation:** `TabsLayout` dynamically adds `insets.bottom` (`L9-25`), avoiding Android navigation bar or iOS Home Indicator overlap. Stack navigation (`animation: 'slide_from_right'`) pushes `/(auth)/login` and `/settings` above tabs and exposes `onBack={() => router.back()}` (`44x44` hit target) cleanly for hardware/gesture back navigation.
- **Access Control Readiness (Explicitly Pending Phase 3B):** As required for Phase 3A, route protection and RBAC gating are **not yet implemented** (`app/index.tsx` routes unconditionally to `/(tabs)`). Phase 3B must introduce an auth bootstrap splash/session check gating `(tabs)` behind valid authentication and filtering role/permission modules (`AuthContext` / `authenticatedUser.permissions`).

---

## G. Android Device Preview Report

### Verification Classification Matrix

| Verification Layer | Status | Environment Evidence & Scope |
|---|---|---|
| **Static Source Inspection** | **PASSED** | All routes, config, UI components, services, and `@revotek/shared` contracts inspected line-by-line. |
| **Expo Config & SDK Compatibility** | **PASSED** | `expo config --type public` & `expo install --check` passed (`sdkVersion: '58.0.0'`, `Dependencies are up to date`). |
| **Metro / Hermes Android Bundle** | **PASSED** | `expo export --platform android` compiled `3,513` modules into Hermes `.hbc` (`5.5MB`) in `34.90s` into isolated scratch output. |
| **Native Android APK Build (Gradle)** | **NOT EXECUTED** | Unavailable locally (`ANDROID_HOME=`, `ANDROID_SDK_ROOT=`, `JAVA_HOME=`, `adb`/`emulator`/Android Studio absent). |
| **Android Emulator Runtime** | **NOT EXECUTED** | Blocked by missing local Android SDK/AVD emulator (`adb` unavailable; **no screenshots captured**). |
| **Physical Android Device Runtime** | **NOT EXECUTED** | Blocked by missing local `adb` platform-tools (alternatively runnable via Expo Go when Metro LAN server is started). |

### Recommended Android Setup & Emulator Verification Steps
1. **Install Prerequisites:** Install Android Studio (SDK Platform Android 15 / API 35, Android SDK Platform-Tools, Android Emulator, OpenJDK 17), set `ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk` and append `platform-tools` + `emulator` to `PATH`.
2. **Recommended Emulator Profile:** `Pixel 7` or `Pixel 8` AVD, API 34/35 (Google Play system image), x86_64/arm64 matching host, Gesture Navigation **enabled** (and test once with 3-button navigation for `useSafeAreaInsets().bottom` check).
3. **Preview Commands (From Monorepo Root):**
   ```powershell
   pnpm.cmd --filter @revotek/employee-mobile android
   ```
4. **Required Screenshots for Final Visual Sign-Off:**
   - All 5 bottom tabs (`Home`, `Tasks`, `Attendance`, `Alerts`, `Profile`) on light theme
   - `Sign In (Phase 3B Preview)` screen with keyboard open
   - `Settings` screen in both **Light Mode** and **Dark Mode**
   - Gesture-bar & 3-button bottom safe-area clearance crop.

---

## H. UI / UX Code Review

- **Confirmed Visual / Code Bugs:** **0** confirmed runtime bugs (`AppButton`, `AppCard`, `AppHeader`, `AppInput`, `AppLoader`, `EmptyState`, `ErrorState`, `ScreenContainer`, `StatusBadge`, and `TabIcon` consistently read from `useTheme().theme` tokens matching `#1769AA`, `#102A43`, `#0B3C68`, `#3B82C4`, `#F5F7FA`, `#FFFFFF`, `#172B4D`, `#64748B`, `#E2E8F0`, `#16A34A`, `#D97706`, `#DC2626`).
- **Risks:**
  - Because emulator runtime did not execute, real-device font scaling (`allowFontScaling`), `ScrollView` edge bouncing, and Android 3-button inset clearance remain visually unverified (`pending runtime check`).
  - Rendering `getMobileEnv()` directly inside `SettingsScreen` without an enclosing ErrorBoundary could crash on misconfigured staging/production builds (`AUD-03`).
- **Recommendations (Non-Blocking):**
  - Add password visibility toggle (`Eye` / `EyeOff`) to `AppInput` when `secureTextEntry` is enabled before Phase 3B login work (`AUD-05`).
  - Persist user light/dark preference cleanly in Phase 3C/Settings (`AUD-09`), keeping preferences strictly separate from SecureStore credential keys.

---

## I. Validation & Regression Test Results

All validation commands were executed independently during this audit without modifying any code:

| Command | Exit Code | Observed Result |
|---|---:|---|
| `pnpm.cmd --config.verify-deps-before-run=false typecheck` | `0` | Passed across all 4 workspace projects (`@revotek/shared`, `@revotek/admin`, `@revotek/api`, `@revotek/employee-mobile`) |
| `pnpm.cmd --config.verify-deps-before-run=false lint` | `0` | `eslint .` passed cleanly across the entire monorepo |
| `pnpm.cmd --config.verify-deps-before-run=false --filter @revotek/employee-mobile test` | `0` | `1/1` test file (`foundation.test.ts`), `5/5` tests passed (`17ms` test runtime) |
| `pnpm.cmd --config.verify-deps-before-run=false --filter @revotek/shared test` | `0` | `1/1` test file, `5/5` tests passed (`28ms` test runtime) |
| `pnpm.cmd --config.verify-deps-before-run=false --filter @revotek/admin test` | `0` | `1/1` test file (`App.test.tsx`), `58/58` tests passed (`57.02s` test / `68.98s` run) |
| `pnpm.cmd --config.verify-deps-before-run=false --filter @revotek/api test` | `0` | `51` passed, `1` skipped (`52` files); `208` passed, `9` gated live-DB tests skipped (`217` tests) in `66.02s` |
| `pnpm.cmd --filter @revotek/employee-mobile exec expo install --check` | `0` | `Dependencies are up to date` |
| `pnpm.cmd --filter @revotek/employee-mobile config:check` | `0` | Public manifest validated (`sdkVersion: '58.0.0'`) |
| `pnpm.cmd --filter @revotek/employee-mobile exec expo export --platform android --output-dir <scratch>` | `0` | `3,513` modules bundled to `5.5MB` Hermes `.hbc` in `34.90s` |

---

## J. Audit Findings Table

| ID | Severity | File | Finding | Evidence | Recommendation |
|---|---|---|---|---|---|
| **AUD-01** | **MEDIUM** | `src/services/api/api-errors.ts` | Aborted requests (`ERR_CANCELED` / `AbortSignal`) are classified as `network_error` | `L111-118`: checks `!error.response` without checking `axios.isCancel(error)` first | Return dedicated `'cancelled'` kind (`retryable: false`) before `!error.response` in Phase 3B. |
| **AUD-02** | **MEDIUM** | `src/services/api/api-client.ts` | `registeredTokenProvider()` lacks `try/catch` and `.trim()` guard | `L51-62`: uncaught provider rejection bypasses normalized response interceptor error mapper | Wrap `registeredTokenProvider()` in `try/catch`, trim non-empty tokens, and clear stale `Authorization` on Phase 3B refresh retries. |
| **AUD-03** | **MEDIUM** | `src/config/env.ts`, `eas.json`, `app/settings/index.tsx` | Missing HTTPS URL validation for staging/prod & unguarded render call | `env.ts:40-48` allows `http://` or invalid URLs in non-dev; `eas.json:17-33` omits API URL; `settings/index.tsx:17` calls `getMobileEnv()` directly | Validate `new URL(...)` and require `https:` in `staging`/`production`; wrap Settings/Root with an ErrorBoundary. |
| **AUD-04** | **MEDIUM** | Workspace Environment | Native Android SDK / Emulator / Xcode unavailable locally | `ANDROID_HOME=`, `adb`/`emulator`/`JAVA_HOME` absent; only Hermes Metro bundle ran | Capture emulator & device screenshots once Android Studio AVD or physical Expo Go device is attached. |
| **AUD-05** | **LOW** | `app/(auth)/login.tsx` | Preview inputs accept typing next to disabled Phase 3B button | `login.tsx:34-55`: `AppInput` has `editable=true` while `AppButton` is `disabled` | Set `disabled` on preview inputs (optional) and add password eye toggle inside `AppInput` during Phase 3B. |
| **AUD-06** | **LOW** | `app.json` | Development app ID placeholder in use | `app.json:12,17`: `com.revotek.employeemobile.dev` | Confirm final production Android package & iOS bundle ID with Revotek before store release. |
| **AUD-07** | **LOW** | `apps/employee-mobile/README.md` | Boilerplate `create-expo-app` README still present | `README.md:10,26,33`: references `npm install`, `src/app`, `reset-project` | Replace with concise `pnpm` pointer to `docs/PHASE_3A_SETUP.md`. |
| **AUD-08** | **LOW** | `apps/employee-mobile/assets/images/` | Unused template demo PNGs remain in folder | Contains `react-logo*.png`, `expo-badge*.png`, `logo-glow.png`, `tabIcons/` | Prune unused template assets prior to store packaging. |
| **AUD-09** | **INFO** | `src/theme/ThemeProvider.tsx`, `app/(auth)/_layout.tsx` | Non-persistent theme state & pending auth routes | `ThemeProvider.tsx:23` uses ephemeral `useState`; forgot/OTP routes deferred to Phase 3B | Expected for Phase 3A; wire auth routes & preference persistence in Phase 3B+. |

---

## K. Phase 3B Readiness Assessment

### **Verdict: READY WITH CONDITIONS**

Phase 3A's foundation is structurally clean, strictly typed, security-aligned (`expo-secure-store`, zero fake auth), and verified compatible with `@revotek/shared` (`loginInputSchema`, `refreshTokenInputSchema`, `AuthenticatedUserSummary`, `ApiSuccessResponse`, `ApiErrorResponse`) and backend endpoints (`/api/v1/auth/login`, `/api/v1/auth/refresh`, `/api/v1/auth/logout`, `/api/v1/auth/sessions`, `/api/v1/auth/forgot-password`, `/api/v1/auth/verify-reset-otp`, `/api/v1/auth/reset-password`).

### Recommended Phase 3B Single-Flight Refresh Pattern (Mandatory Security Constraint)
Because Phase 2B.1 enforces single-use atomic refresh-token rotation (`user_refresh_tokens`) and revokes the entire session family on any concurrent/replayed consumption of an already rotated token:

1. Maintain a single module-level in-flight refresh promise (`let activeRefreshPromise: Promise<string | null> | null = null`) inside the Phase 3B Auth/Session service.
2. When an Axios response returns `401 Unauthorized`:
   - Skip refresh recursion for `/auth/login`, `/auth/refresh`, and `/auth/forgot-password` / OTP routes.
   - Guard each `InternalAxiosRequestConfig` with a `_retried?: boolean` flag so a retried call never loops infinitely.
   - If `activeRefreshPromise` is already non-null, `await activeRefreshPromise` cleanly to obtain the newly rotated `accessToken` from the winner call.
   - Otherwise, create `activeRefreshPromise = performRefreshRotation().finally(() => { activeRefreshPromise = null; })`, call `POST /api/v1/auth/refresh` once with `{ refreshToken, deviceId }`, atomically persist the new `{ accessToken, refreshToken }` into `secureStorage`, overwrite `originalConfig.headers.set('Authorization', \`Bearer \${newToken}\`)`, and replay the queued requests.
   - If `performRefreshRotation()` fails (`401`), clear `secureStorage` credentials (`accessToken`, `refreshToken`), reset TanStack Query cache (`queryClient.clear()`), and redirect to `/(auth)/login`.

### Blocking vs Non-Blocking Conditions for Phase 3B Start
- **Non-blocking (resolve as initial housekeeping before Phase 3B auth wiring):** Address `AUD-01` (`ERR_CANCELED` handling), `AUD-02` (`registeredTokenProvider` `try/catch` + `.trim()`), `AUD-03` (`https://` URL validation + ErrorBoundary), and `AUD-07`/`AUD-08` (README/template asset cleanup).
- **Environment condition before QA sign-off (`AUD-04`):** Connect an Android Emulator / physical Android device (`adb` + Android Studio or Expo Go) to verify UI layout and capture visual sign-off screenshots.
