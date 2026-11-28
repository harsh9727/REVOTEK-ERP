# Revotek Elevators ERP — Documentation Pack

This documentation pack defines the product scope, requirements, architecture, design system, delivery plan, engineering standards, security baseline, and operational guidance for the Revotek Elevators ERP.

## Technology baseline

| Layer | Technology |
|---|---|
| Frontend | React + Vite + TypeScript |
| UI | shadcn/ui + Tailwind CSS + Lucide React |
| Backend | Node.js + Express.js + TypeScript |
| Database | PostgreSQL |
| ORM / schema / migrations | Drizzle ORM + Drizzle Kit |
| Package manager | pnpm |
| Image and file media | Cloudinary |
| API style | REST, JSON |
| Validation | Zod (recommended) |
| API documentation | OpenAPI / Swagger |
| Testing | Vitest, Supertest, Playwright (recommended) |

> Drizzle ORM is the application data-access layer. Drizzle Kit is used for schema diffing, migration generation, migration execution and database introspection. Do not treat Drizzle Kit as the ORM.

## Documents

1. `01-overview.md` — product vision, objectives, scope and users.
2. `02-requirements.md` — functional and non-functional requirements.
3. `03-architecture.md` — system architecture, modules, data flow and deployment.
4. `04-database-design.md` — PostgreSQL conventions and core entities.
5. `05-ui-ux-design.md` — theme, navigation, layouts and interaction standards.
6. `06-api-standards.md` — REST API conventions and examples.
7. `07-task-plan.md` — implementation phases, milestones and definition of done.
8. `08-code-rules-and-standards.md` — coding, naming, Git and review rules.
9. `09-security-and-privacy.md` — authentication, authorization, GPS privacy and security controls.
10. `10-file-storage-cloudinary.md` — Cloudinary upload and asset handling.
11. `11-testing-and-qa.md` — testing strategy and acceptance checks.
12. `12-deployment-and-operations.md` — environments, CI/CD, backups and monitoring.
13. `13-reports-and-exports.md` — dashboards, reports, PDF and spreadsheet exports.
14. `14-integrations-and-future-scope.md` — Tally, WhatsApp and future integrations.
15. `15-acceptance-checklist.md` — sign-off checklist.

## Project principles

- Build one centralized system with a web-based admin panel and an employee-facing mobile-responsive experience. A dedicated native app can be introduced as a later project phase.
- Build for the current team size of approximately 15 employees, while supporting future growth.
- Keep business workflows configurable where practical; avoid hard-coded department names, salary rules, leave policies or approval chains.
- Enforce permissions on the backend, not only by hiding frontend controls.
- Keep financial, payroll, inventory and audit records traceable.
- Use Cloudinary for approved media assets. Store Cloudinary public IDs and metadata in PostgreSQL; do not store image binary data in PostgreSQL.
- Revotek must own and receive the source code, database, deployment configuration, documentation and required account access under the development agreement.

## Decisions requiring confirmation

Before implementation, Revotek and the development team should approve:
- Whether payroll calculations and statutory deductions are in scope for phase one.
- Whether Tally Prime remains the accounting system of record.
- Whether employee location is collected only during attendance/task activity or under another explicitly approved policy.
- Which documents require approval, e-signature or customer sharing.
- Hosting provider, Cloudinary plan, retention periods and backup retention.
