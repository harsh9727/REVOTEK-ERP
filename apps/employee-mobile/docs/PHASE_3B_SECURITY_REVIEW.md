# Revotek Employee Mobile App — Phase 3B Security Review

**Package:** `@revotek/employee-mobile` (`apps/employee-mobile`)  
**Date:** 2026-12-08  
**Reviewer Posture:** Defensive Mobile Application Security Review (Code + Unit Test Evidence)

---

## 1. Security Controls Verification Matrix

| Control Area | Implementation Evidence | Verification Status |
| --- | --- | --- |
| **Token Storage Boundary** | Access and refresh tokens stored exclusively in `expo-secure-store` using `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`; web fallback strictly ephemeral in-memory `Map` (never `AsyncStorage` or `localStorage`). | Verified via static review & Vitest (`secure-storage.ts`, `auth.test.ts` Group B). |
| **Atomic-Style Save Rollback** | `saveTokens()` deletes persisted `accessToken` if saving `refreshToken` returns false or throws, preventing orphaned partial sessions. | Verified via Vitest rollback test (`auth.test.ts`). |
| **Bearer-Only Mobile Auth** | `authService.login` passes explicit `clientType` and `X-Client-Type` headers; no browser cookies or web CSRF headers used. | Verified via static review & adapter payload assertions (`auth.test.ts` Group A). |
| **Single-Flight Refresh Rotation** | `runSingleFlightRefresh()` shares one in-flight refresh promise across simultaneous `401` responses and stores rotated `accessToken` + `refreshToken` before retrying. | Verified via 5-way concurrent 401 Vitest simulation (`auth.test.ts` Group D). |
| **Retry Loop & Header Spoof Guard** | `_retried` boolean prevents repeated retry on a single request; `originalRequest.headers.set('Authorization', 'Bearer ' + token)` explicitly overwrites stale Bearer headers before retry. | Verified via Vitest assertions (`auth.test.ts` Group D). |
| **Auth Path & Cancel Exclusions** | `isAuthRefreshExcludedPath` prevents refresh loops on `/auth/login`, `/auth/refresh`, `/auth/logout*`, and reset endpoints; `ERR_CANCELED` / `AbortSignal.aborted` skips refresh cleanly. | Verified via Vitest (`auth.test.ts` Groups C & D). |
| **Transient Outage Session Preservation** | `onSessionInvalidated` clears tokens ONLY when `/auth/refresh` fails with `unauthorized` (401) or `forbidden` (403), preserving stored refresh tokens on offline/network/5xx outages. | Verified via Vitest (`auth.test.ts` Group D). |
| **Sensitive Secret Non-Logging** | Zero `console.log`/`console.debug`/`console.error` calls logging credentials, tokens, OTPs, or reset grants; Axios error normalizer strips raw 5xx payloads. | Verified via ESLint (`no-console: warn` — 0 violations) & static inspection. |
| **Password Recovery Secret Hygiene** | Verified `resetToken` lives only in `password-reset-session.ts` module memory, cleared after reset or exit; never serialized into Expo Router route query parameters. | Verified via code inspection & Vitest (`auth.test.ts` Group G). |
| **Anti-Enumeration Recovery Messaging** | Forgot password & resend OTP present generic confirmation guidance regardless of account existence; login surfaces safe normalized backend messages (`401`, `423`, `429`). | Verified via `forgot-password.tsx` inspection & Vitest (`auth.test.ts` Group A). |
| **`mustChangePassword` Enforcement** | `resolveAuthNavigationDecision` forces authenticated users flagged `mustChangePassword` onto `/settings/change-password`; successful update calls `resetToLogin` after backend revokes all sessions. | Verified via Vitest (`auth.test.ts` Group H). |
| **Local Logout Guarantee & Cache Wipe** | Both `logout` and `logoutAll` execute `clearTokens()` and `mobileQueryClient.clear()` in `finally` blocks so offline sign-out never leaves cached user data or tokens behind. | Verified via Vitest (`auth.test.ts` Group F). |
| **Client Production Guardrail** | `src/config/env.ts` rejects plain `http://` and embedded credentials in staging/production URLs. | Verified via `foundation.test.ts` Test 2. |

---

## 2. Residual Limitations & Operational Controls Required Before Production Release

1. **Android/iOS Device & Runtime Testing Pending:** Native Keystore (Android `EncryptedSharedPreferences`/Keystore) and iOS Keychain entitlements require physical device or emulator execution in a native build environment before release.
2. **Certificate Pinning / TLS Enforcement:** Transport encryption relies on OS TLS validation of HTTPS endpoints (`https://` enforced in non-development builds). Certificate pinning can be layered in native distribution hardening if required by Revotek infosec policy.
3. **Device Biometric Unlock (Optional Future Scope):** Biometric/PIN prompt prior to reading tokens is outside Phase 3B scope; Keychain/Keystore hardware encryption already protects tokens at rest after first device unlock.
