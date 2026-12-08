# Revotek Employee Mobile — Phase 3C Android Physical-Device QA Checklist

**Target Package:** `@revotek/employee-mobile` (`com.revotek.employeemobile.dev`)  
**SDK / Runtime:** Expo SDK `58.0.0`, React Native `0.88.1`, Hermes Engine  
**Prerequisites:** Physical Android device (Android 11+ / API 30+ recommended), USB debugging / EAS Dev Client or Preview APK installed, reachable Revotek ERP API URL configured (`EXPO_PUBLIC_API_URL`), and test Employee + HR Manager accounts.

---

## 1. Permissions & Manifest Verification

| ID | Check | Expected Result | Status |
| --- | --- | --- | --- |
| AND-PERM-01 | Inspect installed APK/App Info permissions | `ACCESS_COARSE_LOCATION`, `ACCESS_FINE_LOCATION` present; **no** `ACCESS_BACKGROUND_LOCATION`. Confirm whether `RECORD_AUDIO` (inherited by default from `expo-image-picker`) should be blocked via `blockedPermissions` before Play Store release. | `[ ] NOT EXECUTED` |
| AND-PERM-02 | First-time Location prompt during Attendance Check-In | OS shows **While using the app / Only this time** foreground prompt using message from `app.json`. Choosing **Allow** captures coordinates without crash. | `[ ] NOT EXECUTED` |
| AND-PERM-03 | Location permission denied fallback | Deny Location permission -> Attendance screen displays friendly fallback banner (`locationNotice`) and **still allows** server-timestamp check-in/out without crash. | `[ ] NOT EXECUTED` |
| AND-PERM-04 | Media Library / Camera prompt (`Profile` photo & `Leave` / `Requests` attachment) | OS shows native photo/camera permission dialog; canceling picker does not throw an unhandled rejection. | `[ ] NOT EXECUTED` |

---

## 2. Authentication, Session Lifecycle & Deep Links (Regression Continuity)

| ID | Scenario | Steps & Expected Result | Status |
| --- | --- | --- | --- |
| AND-AUTH-01 | Login & SecureStore persistence | Sign in with mobile Bearer credentials (`mobile_android`), force-close app from Recents, reopen -> session restores cleanly via `expo-secure-store` (`AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`). | `[ ] NOT EXECUTED` |
| AND-AUTH-02 | Single-flight token refresh under concurrent load | Wait for/expire access token, open Dashboard (`index.tsx`), tap `Refresh` -> single `/auth/refresh` succeeds without logging out or UI flicker. | `[ ] NOT EXECUTED` |
| AND-AUTH-03 | Offline error & Logout revocation | Toggle Airplane Mode -> clean network error banner (no stack trace). Reconnect -> Logout revokes session and clears SecureStore. | `[ ] NOT EXECUTED` |

---

## 3. All 9 Phase 3C ESS Modules & Hardware File/UI Flows

| ID | Module / Scenario | Steps & Expected Result | Status |
| --- | --- | --- | --- |
| AND-MOD-01 | **Home Dashboard (`/(tabs)/index`)** | Verify employee photo/initials, ID, dept/designation, today's punch status, monthly counts, leave summary, holidays, pending requests badge, announcements preview, pull-to-refresh. | `[ ] NOT EXECUTED` |
| AND-MOD-02 | **Profile (`/(tabs)/profile`) & Cloudinary Photo Upload** | Edit permitted fields (`bloodGroup`, emergency contact) -> persists after reload. Pick image `>= 500 KB` (confirm Android `fileSize` / `File.size` rejection **BUG-3C-02**). Pick valid PNG/JPG `< 500 KB` -> uploads to Cloudinary & renders avatar cleanly. | `[ ] NOT EXECUTED` |
| AND-MOD-03 | **Attendance Check-In / Check-Out (`/(tabs)/attendance`)** | Submit Check-In -> server timestamp updates UI immediately. Simulate momentary network drop before response and retry Check-In -> reuses **same `Idempotency-Key`** (**BUG-3C-04**) without duplicate row. Verify monthly calendar & correction modal. | `[ ] NOT EXECUTED` |
| AND-MOD-04 | **Shift & Schedule (`/ess/schedule`)** | Verify shift start/end, grace/break rules, weekly offs (`weeklyOffDays`), holidays, and shift change request history. | `[ ] NOT EXECUTED` |
| AND-MOD-05 | **Leave Management (`/ess/leave`)** | Validate invalid date ranges, half-day single-date constraint, optional Document Picker (`expo-document-picker`) upload (`SAF` content URI), submit leave, view HR remarks, cancel pending leave. | `[ ] NOT EXECUTED` |
| AND-MOD-06 | **Salary & Payslips (`/ess/payslips`)** | Open masked structure & published payslip modal. Tap **Download PDF** -> downloads via `Authorization: Bearer` (`expo-file-system`) and opens native Android share sheet / PDF viewer (`expo-sharing`). | `[ ] NOT EXECUTED` |
| AND-MOD-07 | **Documents Center (`/ess/documents`)** | Open personal HR document & DMS company policy via short-lived signed URL -> share/view works on Android cleanly. Tap "Document Request" shortcut. | `[ ] NOT EXECUTED` |
| AND-MOD-08 | **Employee Requests (`/ess/requests`) & Param Sync** | From Payslips tap "Salary Query" -> Requests opens filtered to `salary_query` with modal open. Return without killing app; from Documents tap "Document Request" -> route updates to `document_request` cleanly (**BUG-3C-03**). Add comment & cancel request. | `[ ] NOT EXECUTED` |
| AND-MOD-09 | **Announcements & Alerts (`/ess/announcements`, `/(tabs)/alerts`)** | Publish targeted HR notice -> unread indicator appears, opening notice triggers read receipt (`POST /:id/read`), pull-to-refresh persists read state. | `[ ] NOT EXECUTED` |

---

## 4. Android Specific Edge Cases & Visual QA

| ID | Check | Expected Result | Status |
| --- | --- | --- | --- |
| AND-UX-01 | System Back Button & Gesture Navigation | Android hardware/gesture Back cleanly pops `/ess/*` sub-routes back to previous tab without exiting app unintentionally. | `[ ] NOT EXECUTED` |
| AND-UX-02 | Keyboard Avoidance (`KeyboardAvoidingView` / modals) | Long forms in Requests, Leave Application, Profile Edit, and Attendance Correction scroll cleanly above soft keyboard on small Android viewports. | `[ ] NOT EXECUTED` |
| AND-UX-03 | Low-memory background restore | Background app for 5+ minutes with Chrome/Camera open, resume app -> zero white-screen crash; React Query refetches stale data cleanly. | `[ ] NOT EXECUTED` |
