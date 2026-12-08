# Revotek Employee Mobile App — Phase 3A Architecture

**Application:** `@revotek/employee-mobile` (`apps/employee-mobile`)  
**Stack:** React Native (`0.88.1`) + Expo SDK `58` (`~58.1.1`) + Expo Router (`~58.0.34`) + TypeScript (`~6.0.3`) + TanStack Query (`^5.80.6`) + Axios (`^1.9.0`) + `@revotek/shared` (`workspace:*`)

---

## 1. High-Level System Architecture

`apps/employee-mobile` connects exclusively to the existing **Revotek ERP API** (`apps/api` + PostgreSQL). No mobile-specific database or duplicate business logic exists.

```text
               REVOTEK ERP SYSTEM

           ┌────────────────────────┐
           │     PostgreSQL DB      │
           └───────────┬────────────┘
                       │
           ┌───────────▼────────────┐
           │  Existing Express API  │
           │    (/api/v1/* routes)  │
           └───────────┬────────────┘
                       │
        ┌──────────────┴──────────────┐
        │                             │
┌───────▼────────┐          ┌─────────▼──────────┐
│   Admin Web    │          │   Employee App     │
│  apps/admin    │          │ apps/employee-mobile│
│ (HttpOnly+CSRF)│          │ (Bearer+SecureStore)│
└────────────────┘          └────────────────────┘
```

---

## 2. Folder Structure (`apps/employee-mobile`)

```text
apps/employee-mobile/
├── app/                         # Expo Router file-based navigation (lightweight route entries)
│   ├── _layout.tsx              # SafeAreaProvider -> ThemeProvider -> QueryClientProvider -> Root Stack
│   ├── index.tsx                # Root redirect into /(tabs)
│   ├── (tabs)/
│   │   ├── _layout.tsx          # Fixed 5-tab bottom bar with dynamic safe-area bottom insets
│   │   ├── index.tsx            # Home placeholder & Phase 3A quick navigation
│   │   ├── tasks.tsx            # Tasks placeholder (upcoming Phase 3D)
│   │   ├── attendance.tsx       # Attendance placeholder (upcoming Phase 3C)
│   │   ├── alerts.tsx           # Alerts placeholder (upcoming Phase 4)
│   │   └── profile.tsx          # Profile foundation & Settings/Auth navigation
│   ├── (auth)/
│   │   ├── _layout.tsx          # Auth stack layout
│   │   └── login.tsx            # UI-only Sign-In layout preview (no API integration yet)
│   └── settings/
│       └── index.tsx            # App info + Light/Dark theme switcher
├── src/
│   ├── components/
│   │   ├── navigation/
│   │   │   └── TabIcon.tsx      # Consistent Lucide React Native tab icons
│   │   └── ui/                  # Theme-driven reusable UI components
│   │       ├── AppButton.tsx
│   │       ├── AppCard.tsx
│   │       ├── AppHeader.tsx
│   │       ├── AppInput.tsx
│   │       ├── AppLoader.tsx
│   │       ├── EmptyState.tsx
│   │       ├── ErrorState.tsx
│   │       ├── ScreenContainer.tsx
│   │       └── StatusBadge.tsx
│   ├── config/
│   │   └── env.ts               # Safe environment resolution (Android/iOS/Staging/Prod)
│   ├── constants/
│   │   ├── colors.ts            # Revotek Brand Palette + Light & Dark token maps
│   │   ├── layout.ts            # Touch target (>= 44px), spacing, max-width metrics
│   │   ├── spacing.ts           # 4-pt spacing & radius scale
│   │   └── typography.ts        # Consistent heading/body/caption type scale
│   ├── hooks/
│   │   └── useTheme.ts          # Typed ThemeContext hook
│   ├── services/
│   │   ├── api/
│   │   │   ├── api-client.ts    # Centralized Axios instance, request IDs & Bearer token hook
│   │   │   ├── api-config.ts    # Default timeout (15s), platform headers & request ID helper
│   │   │   ├── api-errors.ts    # ApiClientError normalizer (400-500+, timeout, network error)
│   │   │   └── api-types.ts     # Shared @revotek/shared API response envelope & error types
│   │   ├── query/
│   │   │   └── query-client.ts  # TanStack QueryClient with 4xx retry suppression
│   │   └── storage/
│   │       └── secure-storage.ts# Hardware-backed Expo SecureStore abstraction
│   ├── theme/
│   │   ├── index.ts             # Light & Dark AppTheme objects
│   │   └── ThemeProvider.tsx    # React Context theme state (default: light)
│   ├── types/
│   │   ├── common.ts            # Shared UI & env types
│   │   └── navigation.ts        # Main tab definitions & accessibility metadata
│   ├── utils/
│   │   ├── error-handler.ts     # Maps ApiClientError into safe UI messages & retry flags
│   │   └── formatters.ts        # Environment labels, URL host formatting & text helpers
│   └── __tests__/
│       └── foundation.test.ts   # Unit tests for tokens, env, API errors, SecureStore & client
├── assets/
│   ├── expo.icon/               # iOS icon asset bundle
│   ├── fonts/                   # Placeholder custom fonts directory
│   ├── icons/                   # Placeholder icons directory
│   └── images/                  # App icon, splash icon, Android adaptive icons & favicon
├── docs/
│   ├── PHASE_3A_ARCHITECTURE.md
│   └── PHASE_3A_SETUP.md
├── app.json                     # Expo app manifest (Revotek Employee, portrait, light default)
├── babel.config.js              # babel-preset-expo configuration
├── eas.json                     # EAS Build profiles (development, preview, production)
├── metro.config.js              # pnpm monorepo watchFolders + nodeModulesPaths resolution
├── package.json
├── tsconfig.json
└── vitest.config.ts
```

---

## 3. Navigation Architecture

1. Root stack (`app/_layout.tsx`) wraps `SafeAreaProvider` -> `ThemeProvider` -> `QueryClientProvider`.
2. Initial `/` route (`app/index.tsx`) redirects cleanly to `/(tabs)`.
3. Fixed bottom navigation (`app/(tabs)/_layout.tsx`) hosts 5 tabs: **Home**, **Tasks**, **Attendance**, **Alerts**, **Profile**.
   - Bottom padding adapts dynamically via `useSafeAreaInsets().bottom` so neither Android system navigation bars nor the iOS Home Indicator overlap tab labels.
4. `/(auth)/login` and `/settings` push cleanly onto the root Stack above the bottom tab bar with explicit back buttons (`AppHeader`).

---

## 4. Theme & Design System Architecture

- **Primary Corporate Identity (`BRAND_COLORS`):** `#1769AA` (Primary Blue), `#102A43` (Deep Navy), `#0B3C68` (Dark Blue), `#3B82C4` (Secondary Blue), `#F5F7FA` (Light Canvas), `#FFFFFF` (Surface), `#172B4D` / `#64748B` (Text), `#E2E8F0` (Border), `#16A34A` / `#D97706` / `#DC2626` (Semantic statuses).
- **Theme Tokens (`src/theme/index.ts`):** All UI primitives read strictly from `useTheme().theme`. Light mode (`lightTheme`) is the initial default; dark mode (`darkTheme`) is switchable via `Settings -> Appearance`.
- **Theme Persistence (`AUD-09` Future Work):** In Phase 3A/3A.1, theme mode lives purely in React state (`ThemeProvider`) and resets to `'light'` on cold restart. Persistent theme preference storage will be implemented cleanly in a future phase using a non-credential user-preference mechanism, strictly separate from `SecureStore` authentication keys.
- **Root ErrorBoundary (`AUD-03`):** `AppErrorBoundary` wraps root app navigation inside `ThemeProvider` (`app/_layout.tsx`) to catch unexpected React render errors, hide raw stack traces/tokens, and provide a recovery reload button cleanly.

---

## 5. API Client, Error Handling & Secure Storage

- **API Client (`src/services/api/api-client.ts`):**
  - Resolves `EXPO_PUBLIC_API_BASE_URL` via `src/config/env.ts` (`http://10.0.2.2:4000/api/v1` dev fallback on Android emulator, `http://localhost:4000/api/v1` on iOS/Web, mandatory explicit URL in staging/production).
  - Attaches per-request `X-Request-Id`, `X-Client-Platform`, `X-Client-App`, `X-App-Version`.
  - Exposes `setAccessTokenProvider()` hook so Phase 3B injects Bearer tokens cleanly without modifying API consumer code.
  - Shared envelope contracts (`ApiSuccessResponse<T>`, `ApiErrorResponse`) are imported directly from `@revotek/shared`.
- **Error Model (`src/services/api/api-errors.ts`):**
  - Maps `400`, `401`, `403`, `404`, `409`, `422`, `429`, `5xx`, network errors, and request timeouts into `ApiClientError`.
  - Automatically replaces raw `5xx` messages with generic user-safe messages so internal SQL/stack details are never surfaced to employees.
- **Secure Storage (`src/services/storage/secure-storage.ts`):**
  - Wraps `expo-secure-store` (`AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`) behind `getItem`, `setItem`, and `deleteItem`.
  - Web preview uses ephemeral in-memory storage instead of `localStorage`; AsyncStorage is never used for credentials.

---

## 6. State Management Strategy

- **Server State:** `@tanstack/react-query` (`mobileQueryClient`) configured with `staleTime: 30_000`, automatic retries disabled for non-429 `4xx` errors, and reconnect refresh enabled. No fake queries are executed in Phase 3A.
- **Global UI State:** Light `ThemeProvider` context for Light/Dark appearance.
- **Local Screen State:** Standard React `useState` inside individual routes/inputs.

---

## 7. Security Rules & Future Integration Roadmap

1. **No Secrets in Client Code:** `EXPO_PUBLIC_*` contains only public API base URL and environment name. Staging and production builds strictly validate `EXPO_PUBLIC_API_BASE_URL` via `URL` parsing and enforce `https://` without embedded credentials, query strings, or silent HTTP upgrades.
2. **Application Identifiers (`AUD-06`):** `app.json` currently uses temporary development identifiers (`com.revotek.employeemobile.dev`) for both Android `package` and iOS `bundleIdentifier`. Confirm the finalized production organization identifiers with the owner prior to Play Store / App Store release.
3. **Phase 3B (Authentication):** Connect `/(auth)/login` and upcoming `forgot-password` / `verify-otp` / `reset-password` routes to `/api/v1/auth/*`, wire `setAccessTokenProvider()` + a single-flight refresh mutex (`401` retry handler must explicitly overwrite stale `Authorization` headers with the rotated token) to `secureStorage`, and gate `(tabs)` behind authenticated session state.
3. **Phase 3C (Attendance & GPS):** Connect `/(tabs)/attendance` to `/api/v1/attendance/me/*` using on-action foreground GPS capture (`Idempotency-Key` header support).
4. **Phase 3D+ (Tasks, AMC, Notifications & Profile):** Connect field task execution, photo compression (`expo-image-manipulator` `< 500 KB`), opt-in push registration, and employee self-service endpoints.
