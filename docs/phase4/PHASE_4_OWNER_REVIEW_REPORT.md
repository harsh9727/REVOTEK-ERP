# Revotek ERP — Phase 4 Audit & Development Plan: Owner Review Report

**Date:** 2026-12-08  
**Baseline Audited:** Branch `main` at commit `bd7a6bf` (`Phase 3C Done`), clean working tree  
**Execution Status:** **AUDIT & PLANNING ONLY — ZERO CODE/DB/DEPENDENCY CHANGES MADE; PHASE 4 IMPLEMENTATION REMAINS LOCKED**

---

## 1. Verified Baseline Summary *(Observed Facts)*

1. **Strong Existing Backend & Admin Foundation:**
   - Modules A (`tasks`), B (`task_site_visits`, `task_schedules`, `action_location_events`), C (`amc_contracts`, `amc_visits`, `amc_billing_schedules`), and Inventory/Media/Customers already have extensive PostgreSQL tables (`31` schema files across `0000`–`0036`), shared Zod contracts (`packages/shared`), Admin Web pages (`features/tasks`, `features/amc`, `features/customers`, `features/inventory`, `features/notifications`, `features/reports`), and automated suites (`212/212` API non-live, `11/11` live DB + Cloudinary, `58/58` Admin Web, `45/45` Employee Mobile, `5/5` Shared).
2. **Confirmed Codebase Gaps & Defects Uncovered During This Audit:**
   - **Mobile Field & AMC & Complaints UI (`apps/employee-mobile`):** [tasks.tsx](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/employee-mobile/app/(tabs)/tasks.tsx) is still a static Phase 3A placeholder; `expo-notifications`, `expo-device`, camera capture/compression (`< 500 KB`), signature pad, and deep-linked notification routing are absent.
   - **Complaints & Breakdowns UI (`apps/admin` & Backend):** Zero dedicated `/complaints` Admin register routes (`features/complaints` absent — only `ServiceComplaintModal` exists). `service_complaints` lacks SLA breach tracking, complaint source/category, `reopened` state, escalation fields, scope check/audit log on `PATCH`, and AMC callout linkage (`amc_visits` counter never incremented by complaints).
   - **Critical RBAC & Security Bugs:** `technician` can self-approve `inventory/material-issues/:id/decision` and self-verify `material-returns/:id/verify`; `canAccessCustomerRecord` fails open (`true`) for unrecognized roles; `addAttachment` & visit endpoints accept arbitrary `mediaAssetId`s without verifying `relatedEntityId === taskId`; `technician` lacks permission for self-assigned AMC visit updates (`amc.update`); `tasks.field_execute` is seeded but never checked.
   - **Concurrency & Idempotency Bugs:** `task_material_requests` issue/consume bypass `FOR UPDATE` and stock `idempotencyKey`; `TASK-XXXX` and `CMP-XXXX` generators lack advisory locks; `startWork`/`dispatchTask`/`scheduleTask` bypass `ALLOWED_TASK_TRANSITIONS`; `idempotency.ts` stores `completed` keys asynchronously after response.
   - **AMC & Notification Bugs:** 15-minute `generateDueRecurringAndAmcTasks` skips `'assigned'` AMC visits, hardcodes 7 days instead of `autoDispatchTaskDaysBefore`, and drops `checklistTemplateId`; `grouped_site` scheduling mode is unimplemented; `tasks.service.ts` sends generic `'task.event'` instead of specific event types; `retryDeliveryLog` ignores `mobile_push`.

---

## 2. Proposed Changes Summary *(Recommendations — Not Applied)*

- **Proposed Database Extensions (Additive):** Partial unique indexes (open site visit, active schedule, grouped AMC visit, active push device token, attachments/dependencies dedup), missing FKs (`tasks.complaint_id`, `amc_visits.linked_task_id`, `service_complaints.amc_contract_id`), `elevator_service_history` task/visit dedup FKs, `service_complaints` SLA/source/category/`reopened`/escalation/closure columns, `task_site_visits` pause/active-duration tracking, and new `amc_defects` register table ([PHASE_4_DATABASE_GAP_ANALYSIS.md](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/docs/phase4/PHASE_4_DATABASE_GAP_ANALYSIS.md)).
- **Proposed RBAC Changes:** See [PHASE_4_RBAC_PERMISSION_MATRIX.md](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/docs/phase4/PHASE_4_RBAC_PERMISSION_MATRIX.md) (`RBAC-P4-01`..`05`).
- **Recommended 5-Subphase Sequence & Estimated Complexity:**

| Subphase | Primary Focus | Relative Complexity | Key Dependencies |
| --- | --- | --- | --- |
| **Phase 4A** | Backend/DB/RBAC security & concurrency closure + Mobile Tasks Hub + Admin Task Approvals/Workload | **High** *(Core security/DB foundation)* | Owner RBAC approval (`RBAC-P4-01`), DB backup |
| **Phase 4B** | Mobile & Admin Field Work, Foreground GPS Visits, Camera/Compression, Signature Pad, Material Reconciliation | **High** | Phase 4A + `expo-image-manipulator` |
| **Phase 4C** | AMC Auto-Dispatch fixes, `grouped_site` mode, `amc_defects`, Mobile PM execution & Visit Report PDF | **Medium–High** | Phase 4B |
| **Phase 4D** | Dedicated Admin `/complaints` SLA Register + Breakdown Lifecycle + AMC Quota Sync + Mobile Breakdown UI | **Medium–High** | Phase 4A/4C |
| **Phase 4E** | Expo Push (`expo-notifications`), Notification Retry/EventType fixes, Analytics Reports & **Physical Android/iOS QA Gate** | **Medium** *(Hardware-gated)* | Physical devices, FCM + APNs keys |

---

## 3. Verification & Acceptance Strategy Overview

- Every subphase must pass **Typecheck + ESLint + Unit Suites + Isolated Live PostgreSQL Concurrency/Integration (`revotek_erp_phase2b1_test`) + Expo Android/iOS Bundle Exports** (`PHASE_4_TESTING_STRATEGY.md`).
- Live physical device testing (foreground GPS prompts, camera compression, signature pad, PDF sharing, Expo Push delivery on Android & iOS) is explicitly separated and required before production rollout.

---

## 4. Open Owner Decisions Required Before Authorizing Phase 4A

1. **RBAC Approvals (`RBAC-P4-01`..`05`):**
   - Approve stripping self-approval `inventory.material.issue` / `inventory.material.return` from `technician` (`RBAC-P4-01`)?
   - Approve adding `amc.visits.execute` (`RBAC-P4-02`) and granular `complaints.*` (`assign`, `close`, `reopen`, `escalate`, `export` — `RBAC-P4-04`)?
   - Should standard `employee` (non-technician office staff) be able to create tasks and view `/(tabs)/tasks`, or should `/(tabs)/tasks` only render for roles with `tasks.read`?
2. **Material Workflow Consolidation:** Approve unifying `task_material_requests` directly with `inventory_material_issues` ledger via nullable FKs rather than keeping two unlinked stock-deduction tables?
3. **Foreground GPS Strictness (`requireCoordinates`):** Should site check-in/check-out continue allowing punch submission with a logged fallback when device GPS is denied/unavailable indoors, or require GPS strictly on field-service tasks?
4. **Notification & Push Credentials:** Confirm whether Firebase (FCM) and Apple (APNs) credentials are ready for `expo-notifications` production builds in Phase 4E, and whether `notification_settings.mobilePushEnabled` should be enabled by default for task/emergency complaint alerts.
5. **Scope Confirmation:** Confirm offline local-DB sync queue remains **excluded** from Phase 4 (relying cleanly on `Idempotency-Key` + retry guards), and whether Phase 4A implementation is authorized next.

---

## 5. Complete Phase 4 Documentation Suite (`docs/phase4/`)

1. [PHASE_4_REPOSITORY_AUDIT.md](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/docs/phase4/PHASE_4_REPOSITORY_AUDIT.md)
2. [PHASE_4_API_READINESS_MATRIX.md](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/docs/phase4/PHASE_4_API_READINESS_MATRIX.md)
3. [PHASE_4_DATABASE_GAP_ANALYSIS.md](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/docs/phase4/PHASE_4_DATABASE_GAP_ANALYSIS.md)
4. [PHASE_4_FUNCTIONAL_REQUIREMENTS.md](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/docs/phase4/PHASE_4_FUNCTIONAL_REQUIREMENTS.md)
5. [PHASE_4_RBAC_PERMISSION_MATRIX.md](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/docs/phase4/PHASE_4_RBAC_PERMISSION_MATRIX.md)
6. [PHASE_4_ADMIN_MOBILE_WORKFLOWS.md](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/docs/phase4/PHASE_4_ADMIN_MOBILE_WORKFLOWS.md)
7. [PHASE_4_TESTING_STRATEGY.md](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/docs/phase4/PHASE_4_TESTING_STRATEGY.md)
8. [PHASE_4_DEVELOPMENT_ROADMAP.md](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/docs/phase4/PHASE_4_DEVELOPMENT_ROADMAP.md)
9. [PHASE_4_RISK_REGISTER.md](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/docs/phase4/PHASE_4_RISK_REGISTER.md)
10. [PHASE_4_OWNER_REVIEW_REPORT.md](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/docs/phase4/PHASE_4_OWNER_REVIEW_REPORT.md)
