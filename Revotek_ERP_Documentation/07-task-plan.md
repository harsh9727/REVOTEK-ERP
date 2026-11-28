# 7. Implementation Plan and Task Breakdown

## Phase 0 — Discovery and sign-off
- Confirm workflows with CEO and department owners.
- Approve module scope and priority.
- Confirm user roles and approval matrix.
- Confirm payroll and statutory requirements with accountant/HR advisor.
- Confirm Tally system-of-record decision.
- Confirm hosting, Cloudinary and privacy requirements.
- Produce screen list, ERD, API contract and acceptance criteria.

**Deliverables:** signed SRS, process maps, wireframes, ERD, delivery plan.

## Phase 1 — Foundation
- Create pnpm workspace and repository.
- Configure TypeScript, linting, formatting and environment validation.
- Bootstrap React/Vite app and Express API.
- Configure PostgreSQL and Drizzle ORM/Drizzle Kit.
- Add health endpoint, logging and centralized errors.
- Implement authentication, users, roles and permissions.
- Set up CI checks and staging environment.

**Exit criteria:** secure login, role-aware navigation, migration workflow and deployable foundation.

## Phase 2 — Organization and HR
- Departments and designations.
- Employee CRUD and profiles.
- Employee document metadata and media upload.
- Leave types, holidays and requests.
- Attendance check-in/out and manager correction workflow.

## Phase 3 — Tasks and field operations
- Task types, priorities and statuses.
- Assignment and team allocation.
- Employee task experience.
- Work reports, checklists and photo evidence.
- Location capture for approved attendance/task events.
- Task verification and SLA reporting.

## Phase 4 — CRM and customer assets
- Lead capture, assignment and follow-up.
- Customer and contact records.
- Sites and elevator asset register.
- Lead conversion and duplicate checks.

## Phase 5 — Commercial documents and AMC
- Estimate templates and numbering.
- Approval and PDF generation.
- Contracts and invoices.
- Payment tracking.
- AMC contracts, visit schedules and renewal alerts.

## Phase 6 — Inventory and procurement
- Item and supplier masters.
- Warehouse and stock ledger.
- Purchase request and purchase order.
- Goods receipt and stock update.
- Task material issue, usage and return.
- Low-stock alerts.

## Phase 7 — Payroll, expenses and reporting
- Salary structures and payroll run.
- Approval, payslip and payroll reports.
- Expense claims and approvals.
- Management dashboards and exports.
- Tally integration/export if approved.

## Phase 8 — Hardening and launch
- Security review and permission testing.
- Data migration and reconciliation.
- Performance testing.
- Backup restore test.
- UAT by each department.
- Training, SOPs and production rollout.
- Hypercare and issue triage.

## Delivery management
For every feature create:
- User story and acceptance criteria.
- UI task.
- API task.
- Database/migration task.
- Permission matrix update.
- Unit/integration/E2E tests.
- Documentation update.
- QA and UAT sign-off.

## Definition of done
A feature is done only when:
- Requirements and acceptance criteria are met.
- UI handles loading, empty, success and error states.
- Server validation and authorization are implemented.
- Database migration is reviewed.
- Tests pass.
- Audit requirements are met.
- Documentation is updated.
- Code review is approved.
- QA verifies the workflow in staging.
