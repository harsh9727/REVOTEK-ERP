# Revotek Employee Mobile — Phase 3C iOS Physical-Device QA Checklist

**Target Package:** `@revotek/employee-mobile` (`com.revotek.employeemobile.dev`)  
**SDK / Runtime:** Expo SDK `58.0.0`, React Native `0.88.1`, Hermes Engine  
**Prerequisites:** Physical iPhone (iOS 16+ recommended) via TestFlight / EAS Ad-Hoc / Xcode dev client on macOS, reachable HTTPS/local ERP API (`EXPO_PUBLIC_API_URL`), and test Employee + HR Manager accounts.

---

## 1. iOS Privacy Strings & OS Permission Prompts

| ID | Check | Expected Result | Status |
| --- | --- | --- | --- |
| IOS-PERM-01 | Foreground Location (`NSLocationWhenInUseUsageDescription`) | On Attendance Check-In, iOS prompts **"Allow While Using App"** with Revotek ERP usage description; **no** "Always Allow" background prompt appears (`isIosBackgroundLocationEnabled: false`). | `[ ] NOT EXECUTED` |
| IOS-PERM-02 | Location Denied / Restricted Handling | Choosing **Don't Allow** displays friendly in-app notice and does not block server-timestamp check-in/out or crash. | `[ ] NOT EXECUTED` |
| IOS-PERM-03 | Photo Library & Camera (`NSPhotoLibraryUsageDescription`, `NSCameraUsageDescription`) | iOS Limited Photos / Full Access / Camera selection works cleanly in Profile Avatar & Request Attachments without crash when Limited Photos is selected. | `[ ] NOT EXECUTED` |
| IOS-PERM-04 | Files / Document Picker (`UIDocumentPicker`) | Picking a `.pdf` or `.jpg` from iCloud Drive / On My iPhone returns valid URI, file size, and uploads cleanly. | `[ ] NOT EXECUTED` |

---

## 2. Authentication, Keychain Persistence & Gestures

| ID | Scenario | Steps & Expected Result | Status |
| --- | --- | --- | --- |
| IOS-AUTH-01 | Keychain session persistence | Sign in with `mobile_ios`, swipe-kill app from App Switcher, relaunch -> restores active session from `expo-secure-store` (`AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`). | `[ ] NOT EXECUTED` |
| IOS-AUTH-02 | Swipe-back navigation (`Expo Router`) | Right-edge swipe gesture pops `/ess/leave`, `/ess/payslips`, `/ess/documents`, `/ess/requests`, `/ess/announcements`, `/ess/schedule` smoothly without flicker. | `[ ] NOT EXECUTED` |
| IOS-AUTH-03 | Logout & Token Revocation | Sign out -> clears iOS Keychain items and returns strictly to `(auth)/login`. | `[ ] NOT EXECUTED` |

---

## 3. All 9 Phase 3C ESS Modules & Native iOS Share Flows

| ID | Module / Scenario | Steps & Expected Result | Status |
| --- | --- | --- | --- |
| IOS-MOD-01 | **Home Dashboard (`/(tabs)/index`)** | Safe-area top/bottom notch/Dynamic Island insets render cleanly; pull-to-refresh (`RefreshControl`) updates cards accurately. | `[ ] NOT EXECUTED` |
| IOS-MOD-02 | **Profile (`/(tabs)/profile`) & Photo Upload** | Permitted `PATCH /hr/me` saves cleanly; HEIC/JPEG profile image (`< 500 KB`) uploads to Cloudinary (`uploadPrivateMedia`) and displays immediately; `>= 500 KB` rejects pre-upload (**BUG-3C-02**). | `[ ] NOT EXECUTED` |
| IOS-MOD-03 | **Attendance (`/(tabs)/attendance`)** | Check-in & check-out update server timestamps; transient Airplane Mode timeout before retry preserves `Idempotency-Key` (**BUG-3C-04**); monthly grid & corrections work cleanly. | `[ ] NOT EXECUTED` |
| IOS-MOD-04 | **Shift & Schedule (`/ess/schedule`)** | Shift timings, grace/break rules, weekly off days, and holiday list render cleanly without text clipping. | `[ ] NOT EXECUTED` |
| IOS-MOD-05 | **Leave Management (`/ess/leave`)** | Leave balance cards, date/half-day validation, supporting document Cloudinary upload, approval status badges, and cancel action work end-to-end. | `[ ] NOT EXECUTED` |
| IOS-MOD-06 | **Salary & Payslips (`/ess/payslips`) & iOS Share Sheet** | Masked structure & published payslips open properly. **Download PDF** downloads authenticated bytes to `Paths.cache` and opens iOS `UIActivityViewController` (`Save to Files` / `Preview`) cleanly (`expo-sharing`). | `[ ] NOT EXECUTED` |
| IOS-MOD-07 | **Documents Center (`/ess/documents`)** | HR documents & DMS company documents open via short-lived signed URLs and iOS share/QuickLook preview. | `[ ] NOT EXECUTED` |
| IOS-MOD-08 | **Employee Requests (`/ess/requests`)** | Cross-navigation shortcuts (`/ess/requests?category=salary_query` then `document_request`) update category filter and re-open create modal cleanly (**BUG-3C-03**); comment thread & cancel work cleanly. | `[ ] NOT EXECUTED` |
| IOS-MOD-09 | **Announcements & Alerts (`/ess/announcements`, `/(tabs)/alerts`)** | Category filters, priority badges, unread count decrement (`POST /:id/read`), and notification read-all work smoothly. | `[ ] NOT EXECUTED` |

---

## 4. iOS Viewport & Hardware Edge Cases

| ID | Check | Expected Result | Status |
| --- | --- | --- | --- |
| IOS-UX-01 | SafeArea & Notch / Home Indicator (`react-native-safe-area-context`) | Bottom tab bar (`Home`, `Tasks`, `Attendance`, `Alerts`, `Profile`) and modal action buttons never overlap the iOS Home Indicator. | `[ ] NOT EXECUTED` |
| IOS-UX-02 | Font Scaling (`Dynamic Type`) & Orientation Lock | Portrait lock (`orientation: portrait`) holds; moderate iOS Dynamic Type scaling does not truncate primary action buttons. | `[ ] NOT EXECUTED` |
| IOS-UX-03 | Keyboard Dismissal inside Modals | Tapping outside or submitting inside Create Request / Leave / Profile modals dismisses iOS keyboard smoothly without leaving scroll offset stuck. | `[ ] NOT EXECUTED` |
