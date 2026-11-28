# 10. File and Image Storage — Cloudinary

## 10.1 Purpose
Use Cloudinary for company logo, employee profile photos, task photos, service evidence and other approved media. Decide separately whether confidential identity, payroll and contract documents are suitable for Cloudinary under the selected account configuration and contractual terms.

## 10.2 Storage design
PostgreSQL `media_assets` records should include:
- `id`
- `provider` (for example `cloudinary`)
- `public_id`
- `resource_type`
- `delivery_type` (upload/private/authenticated as configured)
- `secure_url` (only where safe and useful)
- `format`
- `width`, `height`
- `bytes`
- `original_filename` (sanitized)
- `mime_type`
- `owner_user_id`
- `related_entity_type` and `related_entity_id`, or explicit relation tables
- `created_at`, `deleted_at`

Do not store binary image data in PostgreSQL.

## 10.3 Upload flow
Recommended signed-upload flow:
1. Authenticated frontend requests an upload signature from Express.
2. API checks user permission, allowed media category, file size and related record access.
3. Backend creates a short-lived Cloudinary signature using server-side credentials.
4. Frontend uploads directly to Cloudinary using the signature.
5. Frontend sends the resulting public ID and metadata to the API.
6. Backend verifies the asset details with Cloudinary before saving the database record.
7. Backend associates the media asset with the relevant record and writes an audit event.

For high-risk or restricted uploads, use server-side upload or a private storage workflow.

## 10.4 Upload restrictions
- Allowlist formats such as JPG, PNG and WebP for images.
- Set maximum size per upload category.
- Validate actual content, not only filename extension.
- Generate safe unique public IDs; do not use user-provided paths directly.
- Apply transformations and thumbnails for display.
- Do not allow executable files.
- Add malware scanning or a secure document pipeline if general document uploads are enabled.

## 10.5 Delivery
- Use `secure_url` for public assets only.
- Use authenticated/private delivery and short-lived access where confidentiality is required.
- Check record permission before issuing access to private media.
- Do not expose Cloudinary secrets in frontend environment variables.

## 10.6 Deletion and replacement
- Use soft deletion/retention policy for metadata where required.
- Invalidate/delete Cloudinary assets only after permission and retention checks.
- Keep version history for important business documents.
- Avoid deleting an asset still referenced by another record.
- Log replacement and deletion actions.

## 10.7 Environment variables
Example names only; values belong in secret management:
```env
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
CLOUDINARY_UPLOAD_FOLDER=revotek-erp
```

Only public configuration may be sent to the browser. `CLOUDINARY_API_SECRET` must remain on the backend.
