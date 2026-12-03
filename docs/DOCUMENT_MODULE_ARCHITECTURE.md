# Document Management Module — Architecture & Security Design

## 1. Architecture Boundaries

- **Commercial Transaction Documents (`/api/v1/documents` -> `commercial_documents`):** Preserves itemized financial/commercial records (Estimates, Contracts, Invoices, Receipts, Work Orders, Service Reports) with server-calculated GST totals and PDFKit rendering.
- **Centralized Document Management System (`/api/v1/dms` -> `dms_*` tables + `media_assets`):** Manages controlled company files, uploaded scans, contracts, certificates, SOPs, drawings, approvals, multi-version files, folder trees, granular access control, expiry tracking, retention rules, and bulk ZIP exports.
- **Cross-Module Integration Without Duplication:** `dms_documents` links to `customer_id`, `employee_id`, `site_id`, `elevator_id`, `amc_contract_id`, `commercial_document_id`, and `department_id` via verified FK references and existence checks rather than duplicating customer, employee, or invoice data.

## 2. File Lifecycle & Storage Architecture

1. Browser validates file size (`< 500 KB` for image-only categories, `<= 10 MB` for DMS/document categories) and allowed extension/MIME (`pdf`, `doc`, `docx`, `xls`, `xlsx`, `csv`, `jpg`, `jpeg`, `png`, `webp`), computes optional client SHA-256 digest for duplicate detection.
2. Client requests signed Cloudinary upload params from `POST /api/v1/media/signature` (`requireAuth`, `media.upload`). Server assigns `deliveryType = 'authenticated'` for confidential categories and deterministic `folder` prefix.
3. Client uploads binary directly to Cloudinary via XMLHttpRequest (supporting real progress percentage, retry, and abort).
4. Client confirms metadata via `POST /api/v1/media` (server verifies `publicId` belongs to allowed upload root folder and enforces MIME/size rules) and creates either a new DMS document (`POST /api/v1/dms/documents`) or immutable version (`POST /api/v1/dms/documents/:docId/versions`).
5. On every view/preview/download, backend authorizes the caller (`assertCanAccessDmsDocument`), generates a 5-minute signed URL via `cloudinary.utils.private_download_url(...)`, and records an immutable row in `dms_activity_logs` and `audit_logs`.

## 3. Immutable Versioning & Retention State Machine

- `dms_document_versions` rows are append-only (`versionNumber = max + 1`). Restoring version `k` creates version `max + 1` pointing to version `k`'s `mediaAssetId` (`restoredFromVersionId = k.id`), never mutating or deleting past versions.
- Expiry transitions never delete files; `dms_document_expiry_logs` deduplicates `(documentId, reminderIntervalDays, expiryDate)` across both scheduled jobs and manual `sync-reminders`.
- Legal Hold (`legalHold = true`) and active retention (`retentionUntil > CURRENT_DATE`) block deletion until released by an authorized retention administrator.
