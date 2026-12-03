# Document Management Module — Project Audit & Implementation Plan

**System:** Revotek Elevators ERP (`packages/shared`, `apps/api`, `apps/admin`)  
**Audit Date:** 2026-12-03

---

## 1. Existing Functionality Audit Report

| Capability Area | Current State | Classification | Key Files & Observations |
| :--- | :--- | :--- | :--- |
| **Cloudinary Media Upload & Storage** | Signed 3-step upload (`POST /media/signature` -> Cloudinary -> `POST /media`), `media_assets` table, confidential `authenticated` signed URLs | **Partially Implemented** | [media.service.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/api/src/modules/media/media.service.ts), [cloudinary-upload.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/admin/src/lib/media/cloudinary-upload.ts). Missing `.xls`/`.xlsx`/`.csv` MIME support, progress/multi-upload, folder-prefix validation on registration, orphan/ref check on delete, and site/elevator/task confidential IDOR scoping. |
| **Commercial Documents** | Create/List/View/PDF/Status transitions for Estimate, Contract, Invoice, Receipt, Work Order, Service Report | **Partially Implemented** | [documents.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/api/src/db/schema/documents.ts), [CommercialDocumentsPage.tsx](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/admin/src/features/documents/CommercialDocumentsPage.tsx). Missing draft edit UI/API, revision workflow (`revisionOfDocumentId`), live GST preview, and accountant approval route fix (`POST /documents/:id/status` requires `documents.create`). |
| **Document Library Page (`/documents/library`)** | Only queries Commercial Documents with fixed pageSize and client search | **Partially Implemented / Stub** | [DocumentLibraryPage.tsx](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/admin/src/features/documents/DocumentLibraryPage.tsx). No centralized DMS documents, categories, folders, uploads, versions, approvals, or filters. |
| **HR / Employee Documents** | `employee_documents` table + HR Vault UI + verify/reject + expiring reminders | **Partially Implemented** | [hr.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/api/src/db/schema/hr.ts), [EmployeeDocumentsPage.tsx](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/admin/src/features/hr/EmployeeDocumentsPage.tsx). Critical RBAC bug: routes check `'employee_documents.verify'` while catalog defines `'employee_documents.update'`; soft-deleted docs leak into list/expiry/reports. |
| **Customer Documents** | `customer_documents` table + Vault UI + archive + expiring alerts | **Partially Implemented** | [customers-ops.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/api/src/db/schema/customers-ops.ts), [CustomerDocumentsPage.tsx](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/admin/src/features/customers/CustomerDocumentsPage.tsx). Missing view/edit/download wrapper route, preview modal, site/elevator selectors, and atomic sequence generation. |
| **Enterprise DMS Core (Dashboard, Categories, Folders, Versions, Approvals, Sharing, Retention, Bulk ZIP, Preview)** | No schema, API, or UI | **Not Implemented** | No unified `dms_*` tables, version history, approval workflow, ACL sharing, folder tree, legal hold/retention, inline PDF/Image viewer, or ZIP bundle export. |
| **Notifications & Expiry Scheduler** | Manual `/notifications/sync-reminders` endpoint | **Partially Implemented** | [notifications.repository.ts](file:///c:/Users/Infinity/Desktop/Harsh/Revotek%20IT%20Projects/Revotek-ERP/apps/api/src/modules/notifications/notifications.repository.ts). Missing `'documents'` category, legacy role-code bug (`super_admin` instead of `ceo_super_admin`), no automatic scheduled runner, and broadcast notification read bug. |

---

## 2. Missing Functionality & Fixes List

1. **Centralized DMS Database & Domain:** Configurable categories & subcategories (14 default categories), nested folders with permissions & archival, unified `dms_documents` master with module/record ownership links, immutable `dms_document_versions`, multi-step `dms_document_approvals`, granular `dms_document_permissions` & revocable/expiring `dms_document_shares`, `dms_document_favorites`, deduplicated `dms_document_expiry_logs`, and immutable `dms_activity_logs`.
2. **Secure Upload & Cloudinary Enhancements:** Add CSV/XLS/XLSX support (`application/vnd.ms-excel`, `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, `text/csv`, `application/csv`), XHR multi-file drag-and-drop uploader with progress, cancel & retry, SHA-256 checksum & duplicate warning, Cloudinary folder-prefix & ref-integrity validation before asset delete, storage usage tracking, and orphan cleanup diagnostics.
3. **Document Preview, Versioning & Approvals:** Inline authenticated modal viewer (PDF iframe/blob, Image zoom/rotate, Office/CSV clear preview/download guidance, print when authorized, fullscreen toggle), non-destructive version upload/compare metadata/restore, and configurable approval workflow (`draft` -> `pending_approval` -> `approved` / `rejected` / `changes_requested`).
4. **Expiry Reminders & Scheduled Runner:** Configurable intervals (30, 15, 7, 1, 0 days) with duplicate prevention (`dms_document_expiry_logs`), renewal workflow, non-auto-delete of expired files, and periodic Node background scheduler in `server.ts`.
5. **Downloads, Bulk ZIP & Reports:** Individual secure download & version download (logged to `dms_activity_logs` and `audit_logs`), bulk multi-document ZIP download (streaming PKZIP using Node `zlib`), PDF & Excel Document Register exports, and 6 DMS operational reports (`document_register`, `category_wise`, `employee_wise`, `customer_wise`, `expiry_report`, `approval_report`, `storage_report`).
6. **Security & Bug Fixes in Existing ERP Modules:** Fix `employee_documents.verify` vs `employee_documents.update` mismatch, filter soft-deleted `employee_documents` in lists/notifications/reports, fix accountant approval permission check on `/documents/:documentId/status`, fix notification role codes & add `'documents'` category, and add confidential `site`/`elevator`/`task` scoping to `media.service.ts`.

---

## 3. Database Changes Required (Additive Drizzle Migration)

- **Extensions to Existing Schemas:**
  - `notification_category` enum: add `'documents'`.
  - `notification_preferences` table: add `document_alerts boolean NOT NULL DEFAULT true`.
  - `media.schema.ts`: extend `MEDIA_CATEGORIES` with `'company_document'`, `'legal_document'`, `'finance_document'`, `'purchase_document'`, `'inventory_document'`, `'amc_document'`, `'sales_document'`, `'general_document'`, `'hr_policy_document'`.
- **New `apps/api/src/db/schema/dms.ts` Tables (10 tables + enums):**
  - `dms_categories`
  - `dms_folders`
  - `dms_documents`
  - `dms_document_versions`
  - `dms_document_approvals`
  - `dms_document_permissions`
  - `dms_document_shares`
  - `dms_document_favorites`
  - `dms_document_expiry_logs`
  - `dms_activity_logs`

---

## 4. API Changes Required

Mounted cleanly at `/api/v1/dms` (preserving all `/api/v1/documents` Commercial Docs routes unchanged, while upgrading Commercial Docs with `PATCH /:documentId` draft editing & accountant status gate fix):
- Dashboard & Storage: `GET /dms/dashboard`, `GET /dms/storage/summary`, `GET /dms/storage/orphans`, `POST /dms/storage/cleanup`
- Categories & Settings: `GET/POST /dms/categories`, `PATCH /dms/categories/:categoryId`, `GET/PUT /dms/settings`
- Folders: `GET/POST /dms/folders`, `PATCH /dms/folders/:folderId`, `POST /dms/folders/:folderId/archive`
- Documents CRUD & Quick Lists: `GET/POST /dms/documents`, `GET/PATCH/DELETE /dms/documents/:docId`, `POST /dms/documents/:docId/archive`, `POST /dms/documents/:docId/restore`, `POST /dms/documents/:docId/legal-hold`, `POST /dms/documents/:docId/favorite`, `POST /dms/documents/:docId/move`
- Preview, Download & Bulk ZIP: `GET /dms/documents/:docId/download-url`, `GET /dms/documents/:docId/preview`, `POST /dms/documents/bulk-zip`, `GET /dms/export/excel`, `GET /dms/export/pdf`
- Version Control: `GET/POST /dms/documents/:docId/versions`, `GET /dms/documents/:docId/versions/:versionId/download-url`, `POST /dms/documents/:docId/versions/:versionId/restore`
- Approval Workflow: `POST /dms/documents/:docId/submit-approval`, `POST /dms/documents/:docId/approve`, `POST /dms/documents/:docId/reject`, `POST /dms/documents/:docId/request-changes`
- Permissions & Sharing: `GET/POST /dms/documents/:docId/permissions`, `DELETE /dms/permissions/:permId`, `GET/POST /dms/documents/:docId/shares`, `POST /dms/shares/:shareId/revoke`, `GET /dms/shared-links/:token/download-url` (authenticated internal/signed token verification)
- Expiry, Activity & Reports: `POST /dms/expiry/sync`, `GET /dms/activity`, `GET /dms/reports`

---

## 5. Frontend Pages & Components Required (`apps/admin`)

- **Shared Reusable Components:**
  - `apps/admin/src/components/shared/DocumentPreviewDialog.tsx` (PDF iframe/blob preview, Image viewer with zoom & rotate, Office fallback card, Version & Metadata panel, authorized Download & Print controls)
  - Enhanced `apps/admin/src/lib/media/cloudinary-upload.ts` (progress callbacks, AbortSignal cancellation, XLS/XLSX/CSV validation, SHA-256 file hash computation)
- **DMS Feature Modules (`apps/admin/src/features/documents/`):**
  - `DmsDashboardPage.tsx` (`/documents/dashboard`)
  - `DocumentLibraryPage.tsx` (rebuilt Enterprise Vault supporting modes: `'all'`, `'my'`, `'recent'`, `'shared'`, `'approvals'`, `'expiring'`, `'expired'`, `'archived'` — Dark Navy `#0F2744` table header, checkboxes, 14-field FilterDrawer w/ chips, bulk ZIP & approval toolbar)
  - `DmsUploadModal.tsx` (single & multi-file drag-and-drop uploader, progress, retry/cancel, duplicate warning, linkable to Employee/Customer/Site/Elevator/AMC/Commercial Doc)
  - `DmsDocumentDetailModal.tsx` (Preview, Overview, Versions Upload/Compare/Restore, Approvals History & Actions, Permissions & Shares, Retention & Legal Hold, Activity Audit Log)
  - `DmsFoldersCategoriesPage.tsx` (`/documents/folders`)
  - `DmsReportsPage.tsx` (`/documents/reports`)
  - `DmsSettingsPage.tsx` (`/documents/settings`)
  - Cross-module panels: inline document upload/preview hooks inside `EmployeeDocumentsPage`, `EmployeesPage`, `CustomerDocumentsPage`, `Customer360Modal`, and `CommercialDocumentsPage`.

---

## 6. Security & Integration Plan

- **Record-Level Scoping & IDOR (`dms.scope.ts`):** Every document view, preview, download, version restore, share, archive, and delete validates `assertCanAccessDmsDocument(scope, doc, action)` checking admin overrides, owner, department match, explicit active `dms_document_permissions` / internal `dms_document_shares`, and role-based links (`technician` restricted to assigned customer/site/elevator/task records; `accountant` to finance/invoice/AMC; `hr_manager`/`hr_executive` to HR/employee; `employee` to own + shared + authorized department).
- **Private Storage Guarantee:** Confidential documents default to Cloudinary `type: 'authenticated'` with short-lived signed URLs (300s), never public permanent URLs; Downloads always log to `dms_activity_logs` and `audit_logs`.
- **Retention & Legal Hold:** Documents under `legalHold === true` or active `retentionUntil > today` block permanent deletion (`409 Conflict`). Deletion is restricted to authorized roles, soft-deletes first, and checks references before touching `media_assets`.

---

## 7. Phase-Wise Implementation Plan

1. Audit & Architecture Docs (`DOCUMENT_MODULE_AUDIT.md`, `DOCUMENT_MODULE_ARCHITECTURE.md`)
2. Shared Contracts (`@revotek/shared` DMS enums, validators, types, media & notification extensions)
3. Database Schema & Non-Destructive Migration + RBAC Catalog Seed
4. Backend DMS Modules (`dms.scope.ts`, `dms.repository.ts`, `dms-ops.repository.ts`, `dms-analytics.repository.ts`, `dms.service.ts`, `dms.controller.ts`, `dms.routes.ts`, ZIP builder)
5. Existing Module Security/Bug Fixes & Scheduled Expiry Job (`media.service.ts`, `documents.routes/service.ts`, `hr.*`, `notifications.*`, `crud-ops.*`, `reports.*`, `server.ts`)
6. Frontend Reusable Viewer + Multi-Upload + DMS Admin Pages & Sidebar Navigation
7. Automated Vitest Backend Security/Validation Suite, Admin UI Integration Tests, Typecheck, Lint & Build Verification + Final Reports
