# 9. Security, Privacy and Data Protection

## 9.1 Security objectives
Protect employee, customer, financial, payroll, operational and company data against unauthorized access, alteration, disclosure and loss.

## 9.2 Authentication
- Use a mature authentication approach with secure password hashing (Argon2id or bcrypt with reviewed parameters).
- Prefer secure, HttpOnly, SameSite cookies for browser sessions when architecture supports it.
- Enforce HTTPS.
- Apply login rate limits and progressive abuse controls.
- Provide secure password reset and session revocation.
- Consider MFA for CEO, administrators and finance roles.
- Never store plaintext passwords or log credentials.

## 9.3 Authorization
- Use role-based permissions with optional record/department scope.
- Check permissions on every protected backend endpoint.
- Check ownership/scope for employee self-service records.
- Restrict payroll, bank details, identity documents, audit logs and exports.
- Prevent privilege escalation and self-approval where policy prohibits it.
- Test both allowed and denied access paths.

## 9.4 Input and API security
- Validate and normalize all inputs.
- Use parameterized database queries through Drizzle.
- Apply request body size limits.
- Configure CORS to known origins.
- Use security headers.
- Rate-limit login, upload and sensitive endpoints.
- Protect cookie-authenticated requests against CSRF.
- Prevent mass assignment by allowlisting writable fields.
- Validate uploaded file type, size and content where feasible.

## 9.5 File and Cloudinary security
- Keep Cloudinary API secret only on the backend.
- Use short-lived signed upload parameters.
- Allowlist permitted formats and maximum file sizes.
- Use authenticated/private delivery for confidential documents where supported.
- Do not treat an unguessable URL as sufficient authorization.
- Verify the user may attach a file to the selected employee/customer/task.
- Delete or invalidate remote media when the authorized deletion workflow requires it.
- Store asset metadata and audit events.

## 9.6 GPS and employee privacy
- Tell employees what location data is collected, when, why, who can access it and how long it is retained.
- Capture location only for disclosed work purposes, such as attendance verification or a field task event.
- Do not implement covert or off-duty continuous tracking.
- Provide a fallback when location permission is denied or GPS is inaccurate.
- Restrict map/history access to authorized managers.
- Log access to sensitive location history.
- Set a documented retention schedule and delete/anonymize data when no longer needed.
- Obtain legal/HR review of notices, consent and applicable Indian privacy/employment obligations before launch.

## 9.7 Sensitive information
- Collect only information needed for business operations.
- Restrict bank, identity, salary and emergency-contact data.
- Avoid displaying sensitive information in notifications, logs and exports by default.
- Encrypt traffic in transit and use managed encryption at rest.
- Define access and retention for employee documents.

## 9.8 Audit and accountability
Audit:
- Login failures and successful logins.
- Role/permission changes.
- Employee and salary changes.
- Attendance corrections.
- Payroll approval and posting.
- Estimate/contract/invoice approval.
- Stock movements and adjustments.
- Payment and expense approvals.
- Sensitive document and report exports.
Audit entries should capture actor, action, entity, timestamp, request ID and appropriate before/after values while avoiding unnecessary sensitive payloads.

## 9.9 Backup and recovery
- Automated PostgreSQL backups.
- Separate backup storage and access controls.
- Define RPO and RTO with management.
- Test restore regularly.
- Back up application configuration and required metadata.
- Cloudinary assets require a separate retention/export strategy; do not assume database backup includes media binaries.

## 9.10 Compliance note
This document is an engineering baseline, not legal advice. Revotek should obtain qualified Indian legal, HR and accounting advice for applicable data protection, labour, payroll, tax and record-retention obligations before production use.
