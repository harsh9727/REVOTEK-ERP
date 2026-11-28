# 11. Testing and Quality Assurance

## 11.1 Test levels
- Unit tests: utility functions, validation, calculations and business rules.
- Integration tests: Express routes, authorization and PostgreSQL repositories.
- Component tests: important React components and forms.
- End-to-end tests: critical user journeys in a browser.
- Security tests: authorization boundaries, upload controls and common web risks.
- Performance tests: high-volume list endpoints and critical reports.
- User acceptance testing: real department workflows.

## 11.2 Critical scenarios
### Authentication and permissions
- Unauthenticated user cannot access protected endpoints.
- Technician cannot view another employee's salary.
- HR cannot access system-level secrets.
- Unauthorized user cannot export restricted records.
- Deactivated user sessions are revoked.

### HR and attendance
- Duplicate check-in is prevented.
- Check-out before check-in is rejected.
- Attendance correction requires approval and audit.
- Leave balance is updated consistently.

### Tasks
- Only authorized users can assign or reassign tasks.
- Invalid status transitions are rejected.
- Completion requires configured checklist/report fields.
- Offline retry does not create duplicate work reports.

### CRM and documents
- Lead conversion does not create duplicate customer records.
- Estimate totals are calculated on the server.
- Only approved users can issue an invoice.
- Document access checks related-record permission.

### Inventory and finance
- Stock cannot become negative unless an approved policy explicitly permits it.
- Stock movement and task material usage commit atomically.
- Reversal creates a traceable entry.
- Paid invoice and payroll records cannot be silently overwritten.

### Cloudinary
- Unsigned/unapproved upload is rejected.
- File type and size limits are enforced.
- User cannot attach media to a record they cannot access.
- Private asset access requires authorization.

## 11.3 Release gates
- TypeScript build passes.
- Lint and formatting checks pass.
- Unit and integration tests pass.
- Critical E2E tests pass.
- Migrations tested on staging.
- No unresolved critical/high security findings.
- Backup restore test is current.
- UAT sign-off recorded.
