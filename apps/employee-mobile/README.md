# Revotek Employee Mobile App (`@revotek/employee-mobile`)

**Current Stage:** Phase 3A.1 — Mobile Foundation Hardening & Cleanup  
**Monorepo Location:** `apps/employee-mobile`

---

## Overview

`Revotek Employee` is the cross-platform Android and iOS mobile client for the Revotek ERP system. It shares `@revotek/shared` API contracts and connects exclusively to the existing `@revotek/api` backend and PostgreSQL database.

### Technology Stack

- **Framework:** React Native `0.88.1` + Expo SDK `58` (`~58.1.1`)
- **Navigation:** Expo Router `~58.0.34` (5-tab bottom bar + stack routes)
- **Language:** TypeScript strict mode (`~6.0.3`)
- **Networking & Server State:** Axios `^1.9.0` + TanStack Query `^5.80.6`
- **Credential Storage Foundation:** `expo-secure-store` `~58.0.3`
- **Icons:** `lucide-react-native` `^1.89.0`

---

## Prerequisites

- **Node.js:** `>= 22.0.0`
- **pnpm:** `>= 10.0.0` (monorepo uses `pnpm@11.17.0`)
- **Android Development (when running Android Emulator):** Android Studio, Android SDK Platform (API 34/35), Platform-Tools (`adb`), Android Emulator, JDK 17
- **iOS Development (macOS only):** Xcode + CocoaPods (or Expo Go for preview)

---

## Installation (Monorepo Root)

```powershell
pnpm.cmd install
pnpm.cmd --filter @revotek/shared build
```

---

## Environment Configuration

Copy the environment template inside `apps/employee-mobile/`:

```powershell
Copy-Item apps\employee-mobile\.env.example apps\employee-mobile\.env
```

Set `EXPO_PUBLIC_API_BASE_URL` for your target runtime:

- **Android Emulator:** `http://10.0.2.2:4000/api/v1`
- **iOS Simulator:** `http://localhost:4000/api/v1`
- **Physical Device:** `http://<HOST_LAN_IP>:4000/api/v1` (`localhost` does not resolve from a physical phone)
- **Staging / Production (`eas.json` `preview` / `production`):** Must supply an explicit **`https://`** URL via EAS environment variables (`EXPO_PUBLIC_API_BASE_URL`); HTTP is rejected in staging and production builds.

> Never place database credentials, Cloudinary secrets, SMTP passwords, or private signing keys in any `EXPO_PUBLIC_*` variable.

---

## Running & Validating

Run all commands from the monorepo root:

```powershell
# Start Metro dev server
pnpm.cmd --filter @revotek/employee-mobile start

# Launch Android emulator / connected USB device
pnpm.cmd --filter @revotek/employee-mobile android

# Launch iOS simulator (macOS only)
pnpm.cmd --filter @revotek/employee-mobile ios

# Run mobile tests, typecheck, lint & Expo checks
pnpm.cmd --config.verify-deps-before-run=false --filter @revotek/employee-mobile test
pnpm.cmd --config.verify-deps-before-run=false typecheck
pnpm.cmd --config.verify-deps-before-run=false lint
pnpm.cmd --filter @revotek/employee-mobile exec expo install --check
pnpm.cmd --filter @revotek/employee-mobile config:check
```

---

## Documentation

- Architecture & Integration Rules: [docs/PHASE_3A_ARCHITECTURE.md](./docs/PHASE_3A_ARCHITECTURE.md)
- Detailed Setup & Android SDK/EAS Guide: [docs/PHASE_3A_SETUP.md](./docs/PHASE_3A_SETUP.md)

---

## Current Phase Limitations (Phase 3A.1)

- Employee authentication, refresh-token rotation, and route protection are **not** connected yet (`/(auth)/login` is a disabled preview screen).
- Employee ERP modules (Attendance, Tasks, AMC, GPS, Push Notifications, Leave, Payroll, Expenses, Offline Sync) are **not** connected yet.
- Temporary development identifiers (`com.revotek.employeemobile.dev`) are active in `app.json` and require production confirmation before release.
- Theme selection (Light/Dark) resets on cold restart; persistent non-credential preference storage is planned for a future phase.
- Phase 3B requires explicit owner approval before implementation begins.
