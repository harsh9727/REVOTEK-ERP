# 12. Deployment and Operations

## 12.1 Environments
Maintain separate:
- Local development
- Shared development (optional)
- Staging / UAT
- Production

Each environment must use separate database credentials, Cloudinary configuration where practical, API secrets and allowed origins.

## 12.2 Deployment components
- Frontend static build from Vite.
- Node.js Express API service.
- Managed PostgreSQL.
- Cloudinary media account.
- DNS and TLS certificate.
- Monitoring and error reporting.

## 12.3 CI/CD
Suggested pipeline:
1. Install dependencies with frozen pnpm lockfile.
2. Run lint and formatting checks.
3. Run TypeScript checks.
4. Run unit and integration tests.
5. Build frontend and backend.
6. Deploy to staging.
7. Apply reviewed migrations.
8. Run smoke tests.
9. Require approval for production deployment.
10. Deploy production and monitor.

## 12.4 Database operations
- Use automated backups.
- Monitor connection count, storage, slow queries and errors.
- Apply migrations in a controlled release.
- Avoid destructive migrations without a staged expand/migrate/contract plan.
- Test restore into a separate database.

## 12.5 Monitoring
Monitor:
- API availability and latency.
- Error rate and unhandled exceptions.
- Database availability and slow queries.
- Failed login and rate-limit events.
- Background job failures.
- Cloudinary upload errors and quota.
- Backup success/failure.
- Storage and resource usage.

## 12.6 Incident handling
- Define incident owner and escalation contacts.
- Record incident start, impact, timeline and resolution.
- Revoke compromised credentials and sessions.
- Preserve logs and audit evidence.
- Communicate material service interruptions to affected users.
- Complete a post-incident review.

## 12.7 Handover
Revotek should receive:
- Source repositories and full history.
- Database schema and migration files.
- Deployment and rollback instructions.
- Environment variable inventory (not secret values in documents).
- API and database documentation.
- Cloudinary account ownership/access.
- Hosting, DNS and monitoring ownership/access.
- Backup and restore procedure.
- Admin guide and employee guide.
