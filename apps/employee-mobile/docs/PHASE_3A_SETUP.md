# Revotek Employee Mobile App — Developer Setup Guide (Phase 3A)

**Package:** `@revotek/employee-mobile`  
**Path:** `apps/employee-mobile`

---

## 1. Prerequisites

- **Node.js:** `>= 22.0.0` (verified on `v26.13.0`)
- **pnpm:** `>= 10.0.0` (workspace uses `pnpm@11.17.0`)
- **Backend API Server (Optional for Phase 3A UI, required from Phase 3B+):** PostgreSQL + `@revotek/api` running on port `4000`
- **For Android Emulator / Native Builds:** Android Studio + Android SDK Platform Tools (`adb` in `PATH`) + JDK 17
- **For iOS Simulator / Native Builds:** macOS with Xcode & CocoaPods (or Expo Go on a physical iPhone during development)
- **For Cloud / Preview APK & IPA Builds:** Expo account + EAS CLI (`npm install -g eas-cli`)

---

## 2. Installation (From Monorepo Root)

```powershell
pnpm.cmd install
```

Build shared contracts (`@revotek/shared`) if not built yet:

```powershell
pnpm.cmd --filter @revotek/shared build
```

Verify Expo dependency compatibility:

```powershell
pnpm.cmd --filter @revotek/employee-mobile exec expo install --check
```

---

## 3. Environment Configuration

Copy `.env.example` to `.env` inside `apps/employee-mobile/`:

```powershell
Copy-Item apps\employee-mobile\.env.example apps\employee-mobile\.env
```

Set `EXPO_PUBLIC_API_BASE_URL` according to your target runtime:

| Target Device / Simulator | Recommended `EXPO_PUBLIC_API_BASE_URL` | Notes |
|---|---|---|
| **Android Emulator** | `http://10.0.2.2:4000/api/v1` | `10.0.2.2` routes to the host Windows/Mac `localhost` |
| **iOS Simulator (macOS)** | `http://localhost:4000/api/v1` | Shares loopback interface with host macOS |
| **Physical Phone (Android/iOS)** | `http://<HOST_LAN_IP>:4000/api/v1` | e.g., `http://192.168.1.45:4000/api/v1`; phone and PC must share the same Wi-Fi LAN and firewall port `4000` must allow inbound local traffic |
| **Staging / Production** | `https://api.revotek.example/api/v1` | Required when `EXPO_PUBLIC_APP_ENV` is `staging` or `production` |

> [!CAUTION]
> Never put secrets (database passwords, Cloudinary API secret, SMTP credentials, JWT/signing keys) into `EXPO_PUBLIC_*` variables. Everything prefixed with `EXPO_PUBLIC_` is embedded in plaintext inside the compiled JS bundle.

---

## 4. Development Commands (From Monorepo Root)

Start Metro bundler for interactive development:

```powershell
pnpm.cmd --filter @revotek/employee-mobile start
```

Platform-specific launch shortcuts:

```powershell
# Android emulator / connected Android device
pnpm.cmd --filter @revotek/employee-mobile android

# iOS simulator (macOS only)
pnpm.cmd --filter @revotek/employee-mobile ios

# Web preview (for layout checks only; SecureStore falls back to memory)
pnpm.cmd --filter @revotek/employee-mobile web
```

> **Development App Identifiers:** Currently configured as `com.revotek.employeemobile.dev` in `app.json` for both Android (`android.package`) and iOS (`ios.bundleIdentifier`). Confirm the final production reverse-DNS identifier with the organization before App Store / Play Store release.

---

## 5. Verification & Validation Commands

```powershell
# Workspace-wide TypeScript check (includes @revotek/employee-mobile)
pnpm.cmd typecheck

# Workspace-wide ESLint check
pnpm.cmd lint

# Existing web/api/shared production build
pnpm.cmd build

# Mobile unit tests (theme, env, API errors, SecureStore, client)
pnpm.cmd --filter @revotek/employee-mobile test

# Validate Expo public app manifest & plugins
pnpm.cmd --filter @revotek/employee-mobile config:check

# Validate Android / iOS JS bundle & Expo Router tree compilation via Metro
pnpm.cmd --filter @revotek/employee-mobile exec expo export --platform android --output-dir .expo/check-bundle-android
pnpm.cmd --filter @revotek/employee-mobile exec expo export --platform ios --output-dir .expo/check-bundle-ios
```

---

## 6. EAS Build Prerequisites (`eas.json`)

Configured build profiles in `apps/employee-mobile/eas.json`:
- `development` — internal APK with Expo Dev Client (`developmentClient: true`)
- `preview` — internal QA APK (`staging` env)
- `production` — Play Store App Bundle (`app-bundle`) and App Store IPA

To trigger cloud builds once authenticated:

```powershell
cd apps/employee-mobile
eas login
eas build --platform android --profile preview
```

---

## 7. Common Troubleshooting

1. **Physical device cannot connect to API on `localhost`:** `localhost` inside a phone refers to the phone itself. Set `EXPO_PUBLIC_API_BASE_URL` in `apps/employee-mobile/.env` to your machine's LAN IPv4 address (`ipconfig`) and allow TCP port `4000` through Windows Firewall.
2. **Metro fails to resolve `@revotek/shared`:** Ensure `pnpm.cmd --filter @revotek/shared build` has generated `packages/shared/dist/` and `apps/employee-mobile/metro.config.js` includes the monorepo `workspaceRoot` in `watchFolders` and `nodeModulesPaths`.
3. **Changes in `.env` do not appear:** Restart Expo with cache cleared: `pnpm.cmd --filter @revotek/employee-mobile start -- --clear`.
4. **`pnpm` sandbox SQLite error on Windows sandboxed shells:** Use `pnpm.cmd --config.verify-deps-before-run=false ...` if `runDepsStatusCheck` cannot open global pnpm store index in a restricted environment, or run in an unsandboxed shell.
