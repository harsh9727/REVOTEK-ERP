# 2. Functional and Non-Functional Requirements

## 2.1 Global module behaviour
Every applicable list module should support:
- Search, filters, sorting, pagination and date-range selection.
- Configurable page sizes (10, 25, 50, 100).
- Column visibility where useful.
- Row actions and bulk actions where safe.
- Create, view, edit, archive and delete according to permissions.
- Detail pages with related records and activity history.
- Form validation, required-field indicators and helpful error messages.
- Success, error, warning and information toast messages.
- Confirmation before destructive or irreversible actions.
- Loading, empty, error and retry states.
- Export to CSV/XLSX/PDF where appropriate.
- Print or download for business documents.
- Responsive behaviour for desktop, tablet and mobile.
- Audit history for important changes.

Deletion must be restricted for records referenced by financial, payroll, inventory or service transactions. Prefer archive, cancel, reverse or deactivate actions instead of hard deletion.

## 2.2 Dashboard
- Show KPIs based on the viewer's permissions.
- Filters: date range, department, branch (if enabled) and status.
- Employee headcount and attendance summary.
- Open, overdue and completed tasks.
- New leads, follow-ups due and conversion.
- Active, expiring and expired AMC contracts.
- Sales, invoices, collections, expenses and outstanding amounts.
- Low-stock and pending purchase indicators.
- Charts must show their date range, units and data source.
- Clicking a KPI should open the corresponding filtered list.

## 2.3 User and access management
- Create, invite, activate, deactivate and lock user accounts.
- Link a login account to an employee record where applicable.
- Assign one or more roles and scoped permissions.
- Reset credentials and revoke active sessions.
- View login and security events.
- Prevent users from granting permissions they do not possess.

## 2.4 HR and employee management
Employee profile fields should include:
- Employee code, full name, photograph, contact details and address.
- Department, designation, reporting manager and employment status.
- Joining date, employment type and work location.
- Emergency contact.
- Bank and statutory details only for authorized HR/payroll users.
- Uploaded identity, qualification, joining and employment documents.
- Skills, certifications and training records.

Features:
- Employee onboarding checklist.
- Department and designation setup.
- Leave types, balances, requests and approvals.
- Holiday calendar and shift configuration.
- Attendance correction requests.
- Resignation, exit checklist and final settlement records.
- Performance review and warning/disciplinary records with restricted access.
- Employee ID card generation.

## 2.5 Attendance and location
- Check-in and check-out with timestamp.
- Capture location only for a clearly disclosed, approved business purpose.
- Store coordinates, accuracy, timestamp and capture context where enabled.
- Calculate working hours, late arrival, early departure and overtime according to configurable policy.
- Break records if required.
- Employee correction request and manager approval.
- Daily, monthly and employee-wise attendance reports.
- Map view and location history only for authorized users.
- Track attendance/task-related location events; do not implement covert or continuous off-duty tracking.
- Handle unavailable GPS, denied permission and poor accuracy gracefully.
- Prevent duplicate check-in/out events and flag suspicious records for review.

## 2.6 Payroll and salary
- Salary structures with effective dates.
- Earnings, allowances, deductions, advances, loans and overtime.
- Attendance and approved leave integration.
- Monthly payroll draft, review, approval and locked payment run.
- Payslip generation and employee access according to permissions.
- Payroll register, deduction and payment reports.
- Maintain a change history for salary structures.
- Paid payroll must not be silently edited; use an approved adjustment or reversal process.
- Configure Indian statutory components only after professional review of applicability and current rules.

## 2.7 Task and field-service management
Task categories:
- AMC visit
- Repair and maintenance
- Emergency breakdown
- New installation
- Modernization
- Inspection
- Customer visit
- Material delivery
- Internal task

Task fields:
- Task number, title, category, priority and description.
- Customer, site and elevator (where relevant).
- Assigned employee/team and supervisor.
- Scheduled date/time, due date and SLA.
- Required skills, checklist and materials.
- Attachments, photos and customer contact.
- Status, completion notes and verification.

Suggested workflow:
`Draft → Assigned → Accepted → In Progress → On Hold → Completed → Verified → Closed`

Also support `Rejected`, `Cancelled` and `Reopened` with mandatory reason and audit trail.

Employee actions:
- View assigned tasks.
- Accept or reject with reason.
- Start, pause and resume work.
- Add notes, checklist results and photos.
- Record used/returned materials.
- Capture customer acknowledgement/signature if approved.
- Submit work report.
- Work offline as a draft where feasible, then sync safely.

## 2.8 CRM and leads
- Capture leads from website, phone, WhatsApp, Facebook/Instagram, Justdial, referrals and manual entry.
- Store contact, source, requirement, location, building type and elevator details.
- Assign owner and follow-up date.
- Record calls, meetings, notes, reminders and status history.
- Create estimate from a qualified lead.
- Convert won lead to customer/site/elevator records without duplicate entry.
- Record lost reason and competitor information where appropriate.
- Dashboard for lead ageing, overdue follow-ups and conversion.

## 2.9 Customers, sites and elevators
- One customer may have multiple sites.
- One site may contain multiple elevators.
- Customer profile: contacts, billing details, addresses, documents, leads, estimates, contracts, invoices and payment history.
- Site profile: site address, site contacts, access instructions and service history.
- Elevator profile: unique asset code, type, capacity, floors/stops, manufacturer, model, controller, installation/commissioning date, serial number, warranty and technical notes.
- Maintain service history and linked documents for each elevator.

## 2.10 Estimates, contracts and invoices
- Configurable document numbering.
- Customer/site/elevator association.
- Line items, quantity, unit, rate, discount, tax and totals.
- Terms, validity, payment milestones and notes.
- Draft, submitted, approved, sent, accepted, rejected, expired and cancelled states as applicable.
- PDF preview, download and print.
- Version history and approval trail.
- Convert accepted estimate to contract or work order without retyping.
- Invoice payment status and outstanding balance.
- GST and tax configuration must be reviewed by Revotek's accountant.

## 2.11 Document management
- Store employee, customer, site, elevator, AMC, purchase and service documents.
- Categories, tags, owner, related record, issue date, expiry date and access level.
- Preview supported files, download originals and replace with version history.
- Expiry reminders for certificates, contracts and other configured documents.
- Secure sharing only through authorized, expiring links where required.
- Record upload, view, download and deletion events for sensitive documents.

## 2.12 AMC management
- Contract number, customer, site and covered elevators.
- Start/end dates, value, tax, payment schedule and service frequency.
- Coverage, exclusions, response time and service terms.
- Visit schedule generation.
- Visit completion and service report.
- Renewal reminders and expiry dashboard.
- Status: draft, active, on hold, expired, renewed, cancelled.
- Link invoices, receipts and outstanding amounts.

## 2.13 Inventory and warehouse
- Item code, name, category, description, unit, reorder level and active status.
- Supplier, purchase price and tax information.
- Warehouse/location and bin (if required).
- Goods receipt, issue, transfer, allocation, consumption, return, adjustment and damaged stock.
- Link material issue/consumption to task, employee, site or elevator.
- Stock ledger with user, date, quantity, reason and reference.
- Low-stock and negative-stock alerts.
- Restrict stock adjustments to authorized roles and require reason.
- Stock equation: opening + receipts + returns in + transfers in - issues - consumption - returns out - transfers out ± approved adjustments = closing stock.

## 2.14 Purchase and suppliers
- Supplier master and contacts.
- Purchase request and approval.
- Purchase order.
- Goods receipt note and quantity verification.
- Supplier invoice and payment status.
- Purchase return and supplier ledger.
- Link received quantities to inventory automatically after approval.

## 2.15 Expenses and finance tracking
- Expense categories, date, amount, tax, payment method and related task/employee.
- Receipt attachment and claimant.
- Submission, approval, rejection and reimbursement.
- Customer receipts, invoice collections and outstanding tracking.
- Supplier payable tracking.
- Tally integration/export subject to accounting-system decision.

## 2.16 Notifications
- In-app notifications for assignments, approvals, due dates, leave, AMC expiry, low stock and payroll availability.
- Optional email, push and WhatsApp channels.
- Read/unread state, preferences and notification history.
- Avoid exposing sensitive salary or personal data in message previews.

## 2.17 Settings and audit
- Company profile, logo, address and contact details.
- Numbering, tax, currency, timezone and date formats.
- Departments, designations, leave policies, shifts, task types and approval workflows.
- Audit events for authentication, permission changes, approvals, financial changes, exports and sensitive document access.
- Audit entries should be append-only for normal application users.

## 2.18 Non-functional requirements
- Security: secure authentication, backend authorization, validation and audit.
- Performance: define measurable response-time targets during technical design.
- Availability: agree uptime and recovery objectives with hosting provider.
- Scalability: support growth in staff, customers, sites, elevators and transactions.
- Reliability: idempotent operations for sync, payments and stock movements.
- Usability: consistent navigation and accessible forms.
- Localization: English initially; Gujarati support can be added with translation files.
- Timezone: Asia/Kolkata; store timestamps consistently (UTC recommended) and display local time.
- Currency: INR by default; tax rules configurable.
- Maintainability: typed code, automated tests, migrations and API documentation.
- Compatibility: current supported Chrome, Edge and mobile browsers.
