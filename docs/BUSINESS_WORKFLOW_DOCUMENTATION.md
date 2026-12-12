# Business Workflow Documentation

Audit date: 2026-12-12. Code audited: commit `015d58a`.

Workflows are described as the code behaves today, including where they stop. "Reproduced" means the step was run over HTTP on a scratch system; everything else was traced in code.

## 1. How the pieces connect

```mermaid
flowchart LR
  A[Admin web - React] -->|HTTPS, HttpOnly cookie + CSRF header| API[Express API /api/v1]
  M[Employee mobile - Expo] -->|HTTPS, bearer + refresh token| API
  API --> DB[(PostgreSQL)]
  API --> C[Cloudinary: private files]
  API --> S[SMTP e-mail]
  API --> N[SMS and WhatsApp providers, if configured]
  T[60 s timer inside the API process] --> API
  A -->|signed direct upload| C
  M -->|signed direct upload| C
```

Neither client talks to the database. Business rules live in the API services and repositories.

## 2. User roles

| Role | Main work in the workflows |
|---|---|
| ceo_super_admin | Passes every permission check; final approvals |
| system_admin | Users, roles, settings, customers, DMS |
| hr_manager, hr_executive | Employees, attendance, leave, recruitment, exit. Only hr_manager approves leave |
| accountant, finance_manager | Invoices, payments, expenses, ledger, payroll approval. Only accountant (and CEO) creates payroll |
| sales_manager, sales_executive, customer_care | Leads, customers, estimates, complaint intake |
| service_manager, service_coordinator | AMC, dispatch, complaints, task review |
| technician, employee | Own tasks, attendance, leave, documents |
| inventory_manager, store_manager | Stock, receipts, issues |
| purchase_manager, purchase_executive | Requests, quotations, orders |
| department_manager | Department tasks, leave, purchase requests |
| readonly_user | Read only |

Exact permissions: [SECURITY_AND_RBAC_AUDIT.md](SECURITY_AND_RBAC_AUDIT.md).

## 3. The twelve requested workflows at a glance

| # | Workflow | Starts with | Who | Module | Main tables | What happens next | Works end to end today? |
|---|---|---|---|---|---|---|---|
| 1 | Employee creation and onboarding | `POST /hr/employees` or candidate conversion | HR | hr, users | `employees`, `employee_onboardings`, `onboarding_checklist_items`, `users` | Admin creates the login, accountant sets salary | Partly. Login and salary are separate manual steps; an e-mailed invitation does not work (AD-02) |
| 2 | Attendance | `POST /attendance/me/check-in` | Employee; HR corrects | attendance | `attendance_records`, `attendance_correction_requests`, `action_location_events` | Monthly review, then payroll | Yes for normal punches. Employees can also post past and future dates (HR-04) |
| 3 | Task assignment and completion | `POST /tasks` | Service manager or coordinator | tasks | `tasks`, `task_assignments`, `task_status_history` | Field work, completion, review | Mostly. Completion is verified; the status machine can be bypassed (TA-07, TA-08) |
| 4 | Field visits | `POST /tasks/:id/schedule` or `/dispatch` | Coordinator, then technician | tasks | `task_schedules`, `task_site_visits`, `task_material_requests` | Site check-in, work, sign-off, check-out | Admin web only. Nothing on mobile (CL-20) |
| 5 | Customer creation | `POST /customers` or lead conversion | Sales, customer care | customers, crm | `customers`, `customer_contacts`, `sites`, `elevators` | Sites and lifts, then estimate or AMC | Yes. Editing by customer_care can overwrite GSTIN and PAN (CD-07) |
| 6 | AMC creation and renewal | `POST /amc/contracts`, `/contracts/:id/renew` | Sales or service manager | amc | `amc_contracts`, `amc_contract_elevators`, `amc_visits`, `amc_billing_schedules` | Visits and billing milestones are generated | Mostly. Approval can be skipped (TA-03); early renewal ends the current term (TA-11) |
| 7 | AMC visit scheduling and completion | 15-minute job or `POST /amc/visits/:id/assign` | System or coordinator | amc, tasks | `amc_visits`, `tasks`, `elevator_service_history` | Task completed, visit completed, report | Partly. Visits created with a technician get no task automatically (TA-02) |
| 8 | Complaint or breakdown | `POST /tasks/complaints` | Customer care, service | tasks | `service_complaints`, `tasks` | Emergency task, then `resolved` | Partly. No screen of its own, no escalation (RN-06) |
| 9 | Inventory purchase and stock | `POST /purchases/requests` | Technician, managers, purchase staff | purchases, inventory, finance | `purchase_requests`, `purchase_orders`, `goods_receipts`, `stock_movements`, `stock_balances`, `supplier_invoices` | Quotation, order, receipt, bill, payment | No. Several broken links (SF-08, SF-10, SF-23) and controls (SF-01, SF-04) |
| 10 | Expense recording and approval | `POST /finance/expenses` | Accountant, finance manager | finance | `expenses`, `finance_approval_requests` | Approval, then nothing | No. There is no payment step and no ledger entry (SF-16) |
| 11 | Payroll | Attendance review, then `POST /payroll/runs` | Accountant | payroll, finance | `payroll_attendance_reviews`, `payroll_runs`, `payroll_items`, `expenses` | Approve, pay, payslip | Runs, but pays leavers and late joiners a full month (HR-02, reproduced) |
| 12 | Management reports | `POST /reports/:id/execute`, schedules | Any report role | reports | `report_executions`, `report_exports`, `report_schedules` | Export, download, e-mail | Runs, but several figures and filters are wrong (RN-04, RN-05) and access is too wide (RN-01 to RN-03) |

### Failure, notification and approval summary

| # | On failure | Who approves | Who is notified | Missing link |
|---|---|---|---|---|
| 1 | Transaction rolls back; re-using an archived e-mail gives 500 (HR-15) | Nobody | Nobody | Checklist does not create the login, shift, salary structure or assets |
| 2 | Second punch gives 409; out-of-range capture time gives 422 after the punch is saved (HR-22) | HR or manager for corrections, not self | Daily count to managers; employee never told the result | No automatic absence marking |
| 3 | Stale or repeated completion gives 409; open required checklist gives 400 | tasks.approve holder, self-approval possible (TA-21) | Assignee, service manager | `/status` route skips the sync with AMC and complaints |
| 4 | Start-work needs an open check-in | Materials: tasks.materials.approve | Coordinators at check-in | Check-out never required; open materials do not block completion |
| 5 | Duplicate phone refused, rollback | Nobody | Nobody (lead assignment only) | Status does not restrict new invoices, AMCs or tasks |
| 6 | Rollback | amc.approve for high discount | Expiry reminders to service roles; nobody told of a pending approval | Nothing links a won opportunity to a contract |
| 7 | One failure stops the whole generator run (TA-27) | amc.update holder verifies | Technician when assigned by hand; nobody for auto-created tasks (TA-26) | Task approval does not verify the visit |
| 8 | Standard error | None | Managers and assignee for urgent or emergency only | No closing step, no callout quota use, no billing |
| 9 | Each posting is one transaction | One approver closes every level (SF-11) | Purchase and store roles; not the requester | Quotation to order; return to payables; ledger |
| 10 | Cancelled expense leaves the approval open | Another expenses.approve holder | Finance roles; not the claimant | Payment, ledger, staff claims |
| 11 | Rolls back; no reversal after approval | Same person may do every step (HR-25) | HR and finance; not employees | Statutory liabilities, joiner and leaver proration |
| 12 | Export marked failed; schedules are not retried | None | None | Recipient permission check, failure alert |

## 4. Module dependencies

```mermaid
flowchart TD
  CRM --> Customers --> Sites[Sites and elevators]
  Customers --> Documents[Commercial documents]
  Sites --> AMC
  AMC -->|visits| Tasks
  AMC -->|milestones| Documents
  Complaints --> Tasks
  Tasks -->|materials| Inventory
  Tasks -->|completion| AMC
  Purchases -->|goods receipt| Inventory
  Purchases -->|supplier bill| Finance
  Documents -->|invoices| Finance
  HR --> Attendance --> Payroll
  Leave --> Attendance
  Payroll -->|net pay expense| Finance
  HR -->|employee link| Users[Users and roles]
  Media --> DMS
  Media --> HR
  Media --> Customers
  Media --> Tasks
```

Two links that look present are not: **nothing posts to the general ledger automatically** except contra transfers (payroll only through a separate API call, SF-16), and **AMC milestone invoices skip the finance tax split and approval** (TA-16).

## 5. Approval flows

| Approval | Where enforced | Self-approval blocked? | Weakness |
|---|---|---|---|
| Leave (manager, then HR) | attendance | Yes | Balance not rechecked (HR-14) |
| Attendance correction, shift change | attendance | Yes | Can point at another person's record (HR-11) |
| Payroll run | payroll | **No** | HR-25 |
| Exit | hr | Yes | Creation fails (HR-01) |
| Task review | tasks | **No** | TA-21 |
| AMC contract | amc | No rule found | Can be skipped (TA-03) |
| Purchase request and order | purchases | Yes by default | One approval closes all levels (SF-11, SF-12) |
| Material issue and return | inventory | **No** (reproduced) | SF-04 |
| Stock adjustment | inventory | **No** | SF-28 |
| Expense, income, notes | finance | Yes by default | Expense stays editable while pending (SF-17) |
| Sales invoice | finance, documents | In finance yes; in documents **no** | Can be skipped (SF-29, CD-05) |
| DMS document | dms | **No** | CD-11 |
| Access request | admin | Yes | AD-03, AD-04 |

The workflow editor under Admin > Workflows (`approval_workflows`) does not drive any of these (AD-07).

---

# Detailed workflows

## A. HR, attendance, payroll and self-service

### 1. Employee creation and onboarding
Trigger: HR executive/manager, or converting a candidate.
1. Direct: `POST /hr/employees` -> employees (code under an advisory lock) + audit. Or `POST /hr/recruitment/candidates/:id/convert` -> employees, recruitment_candidates, employee_onboardings, onboarding_checklist_items in one transaction.
2. Direct creation does not start a checklist; HR must `POST /hr/onboarding`.
3. `PATCH /hr/onboarding/items/:id` ticks items; header becomes completed at 100%.
4. **Login is a separate manual job:** an admin opens Users, creates the user and picks the employee (`apps/api/src/modules/users/users.repository.ts:471-523`). Until then the self-service endpoints answer "not linked".
5. Salary structure is another manual step by the accountant. If forgotten, payroll leaves the person out with no warning.

Approvals: none. Notifications: none (IT, finance, manager are not told).
Missing links: user creation, shift, structure and asset issue are not driven by the checklist.

### 2. Attendance marking, tracking, correction
1. `POST /attendance/me/check-in` (idempotency key optional) -> attendance_records; status present/late/wfh from the IST shift.
2. Location event is written afterwards, outside that write.
3. `POST /attendance/me/check-out` -> work/OT minutes.
4. Missed punch: `POST /attendance/me/correction-requests` -> pending; reviewer with attendance.update -> record updated/inserted in a transaction.
5. HR can correct directly and approve OT: `PATCH /attendance/records/:id/correct`.

Approvals: self-approval blocked. Notifications: only a daily summary of pending corrections; the employee is not told the result.
Failure: duplicate day returns 409 (tested on a real DB); an out-of-range `capturedAt` returns 422 after the punch was saved (HR-22).
Missing links: no absence marking, so unmarked days are treated as present by default policy.

### 3. Leave: request -> approval -> balance -> payroll
1. `POST /attendance/leave-requests` -> overlap check, balance row created if missing, leave_requests pending. `leave.submitted` relies on the seeded rule for hr_manager/department_manager.
2. Manager `review` -> stage manager_approved (still pending). HR `review` -> approved: balance, ledger and attendance rows in one transaction.
3. Payroll reads approved leave + attendance.
4. `cancel` refunds and deletes the leave attendance rows.

Failure: double review blocked by conditional update. Notifications: the employee is told, but a manager's first-stage approval arrives as "Leave Request PENDING".
Broken or missing links: half-day paid leave is deducted as loss of pay (HR-03); leave already taken can be cancelled (HR-06); balance not re-checked at approval (HR-14).

### 4. Payroll calculation -> approval -> payment -> finance
1. Accountant sets structures, advances, loans, policy.
2. Review attendance: `POST /payroll/attendance-review` or `/attendance-approve-all` -> payroll_attendance_reviews snapshot.
3. `POST /payroll/runs` -> payroll_runs (unique month) + payroll_items, one transaction, draft.
4. `PATCH /payroll/runs/:id/status` approved -> locks run, settles advances and loans, same transaction.
5. `status: paid` -> one `expenses` row for net pay (approved), run marked paid, same transaction.
6. Optional, separate: `POST /finance/payroll-summary/:runId/post-journal` -> one journal (idempotent).

Approvals: one person can do 1-5 (accountant holds create and approve). Notifications: HR/finance roles only; employees are never told that a payslip exists.
Failure: transactions roll back; there is no reversal after approval.
Missing: leavers/joiners (HR-02), statutory liabilities (HR-08), money paid out as advances/loans never reaches finance.

### 5. Employee exit
1. `POST /hr/exits` -> **fails with 500 (HR-01)**.
2. Intended: HR moves stages with `PATCH /hr/exits/:id`; hr_approved/completed need exit.approve and are blocked for self.
3. Completion checks no allocated assets, no open tasks (or confirmed), all boxes ticked; then in one transaction sets employee `resigned`, exit date, user inactive, sessions revoked.

**Does exit disable login? By design yes, and well built, but unreachable today.** Working substitutes: editing the employee status to resigned/terminated, or archiving; both deactivate the user and revoke sessions in the same transaction (`hr.repository.ts:1113-1129`). The crud-ops `DELETE /hr/employees/:id` does not (HR-23).
Approvals: HR only. Notifications: none.
Missing: salary structure stays active (HR-02), reporting staff are not reassigned, settlement is not linked to payroll or finance, outstanding loan figure is a snapshot.

### 6. ESS request handling
1. Employee `POST /hr/requests` -> employee_requests.
2. HR `POST /hr/requests/:id/review`, comments from both sides.
3. Employee sees the status on next refresh.

Approvals: HR, self-review blocked. Failure: cancel is conditional on pending/in_review (409 otherwise).
**Dead end in practice:** no screen lets HR see or answer requests, and nobody is notified (HR-18).

## B. Tasks, field service, complaints and AMC

### 1. Task: assign, complete, review
1. Service manager or coordinator (or any tasks.create holder): `POST /tasks` writes tasks, task_assignments, task_status_history, checklist. Assignees are notified.
2. Optional `POST /:id/assign` replaces task_assignments and adds history.
3. Employee `POST /:id/respond` records acceptance on their own assignment. Managers are notified on rejection; task status does not change.
4. `POST /:id/start-work`, `/progress`, then `/complete-work` writes tasks, task_progress_updates, task_status_history, elevator_service_history, amc_visits, service_complaints.
5. complete-work with submitForReview notifies service_manager. Without it nobody is told.
6. `POST /:id/review` approved or reopened writes task_approvals and history; the assignee is notified.
- Failure handling: stale or repeated completion gives 409; pending required checklist items give 400.
- Missing links: `/status` skips step 4's sync (TA-08); self-approval (TA-21); a manager from another department can approve (TA-05).

### 2. Field site visit
1. Coordinator: `POST /:id/schedule` (optionally dispatchNow) or `/dispatch` writes task_schedules, tasks.
2. Technician: `/site-check-in` with optional GPS and photo writes task_site_visits, then the location event after the main transaction. Status becomes `dispatched`. Coordinators are notified.
3. `/start-work` requires an open check-in for field and installation tasks, or a supervisor exception.
4. Checklist: `PATCH /checklist-items/:id`.
5. Materials: request, review, issue (stock out), consume-return (stock in).
6. `/complete-work`, `/customer-confirmation`, `/site-check-out` (duration).
- Missing links: none of this exists on mobile, so technicians must use the admin web. Check-out is never required. Completion does not need check-in. Open materials do not block completion.

### 3. AMC contract: create, activate, schedule
1. sales_manager or service_manager: `POST /amc/contracts` writes amc_contracts, amc_contract_elevators, amc_visits, amc_billing_schedules and history in one transaction. Status defaults to `active`.
2. A percent discount above the threshold without amc.approve becomes `pending_approval`. Nobody is notified.
3. amc.approve holder: `POST /contracts/:id/status` active records the approver; visits are generated if none exist. Milestones are not generated here.
- Missing links: approval bypass (TA-03).

### 4. AMC renewal
1. Reminder at the configured lead days (`notifications.repository.ts:917-980`).
2. `GET /renewals/queue`, `PUT /renewal-followup`.
3. `POST /contracts/:id/renew` creates a new active contract, visits and milestones; the old contract becomes `renewed`; the follow-up is updated.
- No approval. The old contract's remaining visits stop immediately (TA-11).

### 5. AMC visit: schedule, dispatch, complete, sync, report
1. Every 15 minutes `server.ts:42-44` runs the generator: unassigned visits within 7 days get a task. Visits with a technician are skipped (TA-02).
2. Or by hand: `POST /visits/:id/assign` writes task, assignment, schedule, visit. The technician is notified.
3. Technician completes the task: visit becomes `completed` with a checklist summary; elevator history row added.
4. Verify from the visits page (`PATCH /visits/:id` verified), which sets the task to `approved`; or set the task to `verified`, which verifies the visit.
5. PDF: `GET /visits/:id/service-report/pdf`.
- Missing links: task `approved` does not verify the visit; cancel, reopen and archive do not flow back (TA-09).

### 6. Complaint / breakdown
1. customer_care or service: `POST /tasks/complaints` runs the coverage check, writes service_complaints and an emergency task.
2. Managers and the assignee are notified only for urgent or emergency severity.
3. Task completion sets the complaint to `resolved`.
- Missing links: not closed on approval, not reopened on task reopen, no callout visit (TA-14), coverage result does not trigger billing.

### 7. AMC billing to invoice
1. Milestones are created at contract creation or by hand.
2. accountant or finance_manager: `POST /billing/milestones/:id/generate-invoice` writes commercial_documents(+items) as `issued`; milestone becomes `invoiced`.
3. Finance records payment; invoice and milestone become `partially_paid` or `paid`.
- No approval, no notification to the customer or sales. Defects TA-15, TA-16.

## C. CRM, customers, documents

### Lead to opportunity to customer to site and elevator

Initiator: sales_executive, customer_care or sales_manager.

1. Create lead: POST /crm/leads. Writes leads, crm_activity_logs. Duplicate check on phone and site, optionally email and company. Assignee notified.
2. Assign: POST /crm/leads/:id/assign (sales_manager). Writes leads and activity; notifies.
3. Optional enquiry: POST /crm/enquiries (crm_enquiries), then POST /crm/opportunities (crm_opportunities, crm_opportunity_history).
4. Follow-ups, site visits, communications, tasks. Writes lead_follow_ups, crm_site_visits, crm_communications, tasks.
5. Estimate: created separately under Documents. The UI cannot link it to a lead or opportunity.
6. Won: POST /crm/opportunities/:id/stage. Needs manager level plus an order ref or a linked approved quote. Since the UI never sets the link, an order ref is needed in practice. Sales managers and CEO are notified.
7. Convert: POST /customers/convert-lead/:id (`customers.create`). One transaction writes customers (or links an existing one), customer_contacts, customer_status_history, sites, optional crm_opportunities (stage won) with history, leads, and activity logs.
8. Elevators: POST /customers/elevators by hand. The site is created with a hardcoded 5 floors and "City pending" where data is missing (`apps/api/src/modules/customers/customers.repository.ts:561-566`).

Failure handling: a duplicate phone, an already converted, lost or missing lead is refused and the transaction rolls back. The lead row is not locked, so a double submit is stopped only by the phone check or a unique code (500).

Approvals: the won gate only, and it can be bypassed (CD-19). Notifications: assignment, won, and overdue follow-ups (CD-25).

Missing links: winning does not convert the lead or create a contract, project or AMC; the lead's elevator count is not carried over; the lead's enquiries, site visits and open opportunities are not re-pointed to the customer.

### Customer creation and management

Initiator: sales_manager, sales_executive, customer_care, system_admin.

1. POST /customers. Duplicate phone is always blocked; GSTIN and company per settings with override. One transaction writes customers, address, contact, status history, activity.
2. Sites, elevators, contacts, addresses and documents through their own POST endpoints.
3. Edit: PATCH /customers/:id (crud-ops). Audit and activity written.
4. Status: POST /customers/:id/status, with history, mandatory remarks and blacklist gate. The edit form also changes status without any of these (CD-27).
5. Archive and restore: POST /:id/archive, /:id/restore. DELETE /:id is refused when sites, AMCs or commercial documents exist; it does not check leads, opportunities, tasks or payments.

Approvals: none. Notifications: customer document expiry. Missing: status has no effect on new invoices, AMCs or tasks.

### Estimate to contract to invoice to receipt

Initiator: sales_executive or sales_manager (estimate), finance_manager (invoice).

1. Estimate: POST /documents. Writes commercial_documents and items as draft.
2. Approve: POST /documents/:id/status `approved` (estimates.approve). No self-approval check, no notification.
3. Sent, accepted, revised: API supports them; the UI has no buttons.
4. Contract: retyped as a new document. No link to the estimate, no approval gate, no UI button to issue, so it stays draft.
5. Invoice: retyped here, made in Finance, or generated from an AMC milestone.
6. Issue: `issued` needs invoices.approve. `sent` needs nothing (CD-05).
7. Payment: the correct path is Finance > record payment. It locks the invoice, writes customer_payments and allocations, and updates paid_amount and the AMC milestone. "Mark Paid" on this screen skips all of that (CD-02).
8. Receipt: Finance assigns a receipt number to the payment. Documents > Receipts is an unrelated document.

Failure handling: an invalid transition returns 409; paid and cancelled are terminal. Missing: conversion actions, customer acceptance capture, sending by email.

### DMS upload to approval to share to expiry

Initiator: any role with dms.create.

1. POST /media/signature, browser uploads to Cloudinary, POST /media, then POST /dms/documents. If the last call fails the asset is an orphan until cleanup.
2. Status is `approved` at once unless the category needs approval or the user ticks submit. Writes dms_documents, dms_document_versions, activity.
3. Approve, reject or request changes. Writes dms_document_approvals and the document status. Levels are a count of approvals, not distinct people (CD-11).
4. A new version or a restore keeps the approved state (CD-10).
5. Share: POST shares, internal, optional expiry; the recipient is notified. External links cannot be opened.
6. Expiry: the scheduled notification sync marks documents expired and sends reminders, with an idempotency log.
7. Archive, restore, legal hold, delete. Hold and retention are checked on DMS delete only.

Missing links: the UI never selects an approver, so no specific person is told there is something to approve.

## D. Purchasing, stock and finance

### 1. Purchase request to supplier payment
Trigger: material needed. Initiator: technician, service_manager, department_manager, hr_manager or purchase staff.

1. `POST /purchases/requests` writes purchase_requests, purchase_request_items and purchase_approvals rows. A draft is submitted with `POST /requests/:id/submit`.
2. `PATCH /requests/:id/decision`. One approval closes every level (SF-11). "Sent back" returns it to draft, where the requester gets 403 on edit (SF-22). Notifies purchase roles, not the requester.
3. `POST /purchases/rfqs`, `/:id/send` writes RFQ tables and e-mails suppliers.
4. `POST /purchases/quotations`, `POST /quotation-comparisons`. **Missing link:** nothing turns the chosen quote into a PO.
5. `POST /purchases/orders` writes purchase_orders and items, updates PR lines only when `prItemId` is sent (UI does not, SF-23), checks budget, creates approval rows.
6. `PATCH /orders/:id/approve`. Notifies purchase roles and store_manager.
7. Optional `/send` and `/acknowledge`. **Either one blocks the store GRN** (SF-10).
8. Receipt by one of two routes: (a) `POST /inventory/grn` then `/grn/:id/verify`; (b) `POST /purchases/receipts`, purchases.approve only, no QA. Both write goods_receipts, items, stock_movements, stock_balances and PO line quantities.
9. `POST /purchases/invoices` computes the match result; `/:id/verify` overrides it by hand.
10. `POST /finance/supplier-payments` writes supplier_payments and raises the bill's paid amount. It ignores step 9 (SF-14) and posts no journal (SF-16).

Failure handling: each posting step runs in one transaction; a failed supplier e-mail still marks the PO sent, with a warning. Missing links: quote to PO, PO cancel to PR, return to payables, GRN/bill/payment to ledger.

### 2. Stock management
Initiator: technician or service staff request; store_manager or inventory_manager handles.

1. **Issue, path A (inventory).** `POST /inventory/material-issues`, then `/:id/decision` (approve, issue), then `/:id/acknowledge`. Writes the issue tables, stock_movements, stock_balances. The requester can do every step (SF-04).
2. **Issue, path B (tasks).** `/tasks/:taskId/materials/request`, review, issue, consume-return. Writes the task material request and the same stock ledger. The two paths do not know about each other, so one job can be issued the same part twice. Path B returns go straight to good stock (SF-27).
3. **Return.** `POST /inventory/material-returns`, then `/:id/verify`. Good stock returns; damaged goes to a counter only (SF-42).
4. **Transfer.** `POST /transfers` (pending_approval), `/dispatch` (out of source), `/receive` (into destination, partial allowed). There is no approval action (SF-28).
5. **Adjustment.** `POST /adjustments`, then `/:id/decision` approve, reject or reverse (SF-03).
6. **Reservation.** Create, release, or convert to issue (SF-30).

Notifications: GRN verified and issue decision. Reservation reminders come from the notification job.

### 3. Expense recording to ledger
Initiator: accountant or finance_manager only.

1. `POST /finance/expenses` writes expenses and, if approval is on, an approval request with a role label by amount. Drafts use `PATCH /:id/submit`.
2. `PATCH /:id/decision` by another holder of expenses.approve. Updates both records, notifies finance roles.
3. **Payment: missing.** No endpoint settles an expense; partially_paid and fully_paid are never set.
4. **Ledger: missing.** No journal is created (SF-16). The expense counts only in dashboard and P&L sums.

Failure handling: cancelling an expense leaves its approval request open.

### 4. Customer invoice to receipt, ledger and GST
Initiator: accountant or finance_manager; also AMC billing and the documents module.

1. Invoice row created by one of three writers with three number series (SF-34).
2. `PATCH /finance/invoices/:id/transition` to approved, issued or sent; PDF and e-mail optional. Approval can be skipped (SF-29).
3. `POST /finance/customer-payments` locks the invoice, updates paid amount and status, updates the AMC billing schedule, inserts the receipt. Notifies finance roles.
4. `PATCH /customer-payments/:id/reverse` restores the invoice but not the AMC schedule (SF-33).
5. `GET /finance/gst/summary` reads documents and bills directly. **Ledger posting is missing** (SF-16); credit notes do not affect GST (SF-21).

## E. Reports, notifications and exports

### Management report: run, export, schedule

Trigger: any `reports.read` or `reports.list.view` holder.
1. Open library: GET /reports/library, filtered by `canAccessReportDefinition` (`apps/api/src/modules/reports/report-scope.guard.ts:16-76`).
2. Run: POST /reports/:id/execute. The adapter loads tables, filters in memory, masks confidential columns. Writes `report_executions` and an audit event.
3. Export: POST /reports/:id/export. Synchronous or `setImmediate`. Writes `report_exports` and a file in Cloudinary or `.data/report-exports`.
4. Download: GET /reports/exports/:id/download. Increments the count and writes audit.
5. Schedule: POST /reports/schedules. Writes `report_schedules` and `report_schedule_recipients`.
6. Tick every 60 s: run with the owner's current permissions, render, email each recipient, move `nextRunAt`.

**Failure handling** A failed export marks the job failed. A restart leaves background jobs pending for ever. A failed schedule stores `lastError` and waits for the next cycle: no retry, nobody alerted. Missing SMTP ends as `completed_smtp_skipped`.
**Approvals** none. **Notifications** none for export ready or schedule failed.
**Missing links** recipient permission check, export expiry, failure alert, truncation notice, schedule editing in the UI.

### Notification lifecycle

Two separate senders behave differently:
- `dispatchDomainEvent`: settings, rule, recipients, preferences and quiet hours, template, then `notifications` and `notification_recipients`, SSE, external channel, `notification_delivery_logs`, retry on tick.
- `notificationsRepository.emitForUsers`: in-app rows and SSE only. No rule, template, global switch, module/event preference, DND, email or push.

**Every `dispatchDomainEvent` caller**

| Caller (under `apps/api/src/modules/`) | Event type | Reaches |
|---|---|---|
| admin/access-requests.service.ts:259 | access_request.submitted | **nobody** (RN-06) |
| amc/amc.service.ts:251 | amc.visit_assigned | assigned technician |
| amc/amc.service.ts:301 | amc.visit_missed / completed / verified | service manager, coordinator |
| attendance/attendance.service.ts:693 | leave.submitted | every hr_manager and every department_manager (via rule) |
| attendance/attendance.service.ts:756 | leave.decision | the employee |
| auth/auth.service.ts:208 | security.account_locked | system_admin, CEO (in-app, email) |
| finance/finance.service.ts:148 | finance.expense_{status} | finance_manager, accountant; **not the claimant** |
| finance/finance.service.ts:324 | finance.customer_payment_received | finance roles; the link is a dead route (RN-30) |
| inventory/inventory.service.ts:308 | inventory.grn_verified | inventory, store and purchase managers |
| inventory/inventory.service.ts:375 | inventory.material_issue_{decision} | store and service managers; not the requester |
| payroll/payroll.service.ts:210 | payroll.approved / payroll.paid | HR and finance; **not employees** |
| purchases/purchases.service.ts:122 | purchases.pr_{status} | purchase roles; **not the requester** |
| purchases/purchases.service.ts:294 | purchases.po_approved | purchase roles, store manager |
| tasks/tasks.scope.ts:223 | always `task.event` (12 call sites in tasks.service.ts, none passes a type) | the named assignees or service roles; channels in_app and mobile_push |
| notifications/notification-scheduler.service.ts:58, 198, 350 | schedule, escalation, run-now | configured roles |

**`emitForUsers` callers** CRM (`crm/crm.scope.ts:163`: lead or enquiry assigned, opportunity won/lost, site visit scheduled), DMS (`dms/dms.service.ts:133, 343, 378, 420, 565`; `dms/dms-ops.repository.ts:746` for expiry), the daily sync (AMC, tasks, finance, inventory, HR, payroll, CRM, customers, purchases), and template test-send.

**Business events that notify nobody when they happen**

| Event | Note |
|---|---|
| Expense submitted for approval | no event and no daily reminder |
| Purchase request submitted, PO awaiting approval | only the next daily sync |
| Access request submitted, decided, expired | RN-06 |
| Attendance correction and shift change, submitted or decided | only a daily count for corrections; the employee is never told |
| Leave cancelled | - |
| Payslip ready | an email template exists, but employees are not recipients |
| ESS employee request raised or reviewed; announcement published | no sender in `modules/ess` |
| Exit, onboarding, performance review | - |
| Income, sales invoice and journal decisions; payment reversal; supplier payment; budget decision | - |
| Purchase order cancelled, stock adjustment decided, tool assigned | - |
| Backup restore request and approval | - |
| Report export ready, scheduled report failed | - |

**Failure handling** callers use `void ... .catch(() => {})`, so a failed dispatch leaves no trace. Rows left in `processing` after a crash are never picked up.
**Approvals** none.

### Record PDF / data export

Trigger: row action on an admin list or detail page, any role with the module's read permission.
1. GET /exports/records/:type/:id/pdf or /data.
2. Permission check, then object scope where implemented.
3. Document built from live tables. No business table is written.
4. Audit event `record.export_pdf` or `record.export_xlsx` in audit_logs.
5. PDF is streamed, or Excel is built in the browser.

**Failure handling** 403, 404 or 429. **Approvals / notifications** none. **Missing links** scope on seven entities; RFQ and comparison exports.

## F. Mobile session, mobile attendance, client comparison

### Employee mobile login and session lifecycle

Trigger: employee opens the app. Role: any active user.

1. App reads tokens from SecureStore. None found: show login.
2. `POST /auth/login` with identifier, password, clientType, deviceId, deviceLabel. Reads `users`, roles and permissions; writes `user_sessions` (hashed access and refresh tokens) and the login event.
3. Tokens are saved to SecureStore. If the write fails they are cleared and login is reported as failed.
4. `GET /auth/me` and `GET /hr/me` load permissions and the employee link. A failure of `/hr/me` is swallowed and looks like "no linked employee".
5. If `mustChangePassword` is set, only Change Password is reachable. The API blocks everything else too.
6. Requests carry the bearer token. On 401, one shared `POST /auth/refresh` runs, the refresh token rotates, and waiting requests retry once.
7. Refresh rejected: tokens cleared, back to login. Network failure at startup: error screen, tokens kept.
8. Logout: `POST /auth/logout`, then local tokens and query cache are cleared whatever the server answered.
9. Password reset: email, OTP, reset token (memory only), new password, sign in.

Approvals: none. Notifications: the API raises security events; the device gets no push. Missing links: logout with an expired token does not revoke on the server (CL-08); a lost refresh response logs the user out (CL-09).

### Mobile attendance marking

Trigger: employee taps Check In. Role: any user linked to an employee.

1. `GET /attendance/me/today` decides which button shows.
2. The app takes a foreground GPS fix. If denied or unavailable it continues without coordinates, unless it is a field visit and the HR setting `fieldVisitGpsRequired` is on (default off, `hr.service.ts:54-63`).
3. `POST /attendance/me/check-in` with `Idempotency-Key`. Writes `mobile_idempotency_keys`, `attendance_records`, and `action_location_events` when coordinates exist.
4. The server computes lateness against the assigned shift. The geofence result and mock-location flag are recorded only; nothing is blocked (`modules/mobile/location.service.ts`).
5. `POST /attendance/me/check-out` closes the open record and computes work and overtime minutes.
6. Missed punch: `POST /attendance/me/correction-requests`, reviewed in admin at `/hr/attendance`, tab Correction Requests (`attendance.update`).
7. Payroll later reads `attendance_records`.

Missing links: the employee can set the punch time (CL-01); UTC "today" and broken retry (CL-10); the correction request cannot carry times (CL-17).

### How Admin, Mobile, API and DB connect

Both clients call one Express API (`/api/v1`) over one PostgreSQL database. Neither client touches the DB. Business rules sit in the API services, so they are shared wherever both clients use the same service.

| Area | Admin endpoint | Mobile endpoint | Same logic? |
|---|---|---|---|
| Login, reset, profile | /auth/* | /auth/* | Yes. Cookie + CSRF versus bearer + refresh |
| Check-in | /attendance/records/check-in | /attendance/me/check-in | Yes: `checkInMe` calls `checkIn` (`attendance.service.ts:305`). Mobile adds idempotency |
| Corrections | /attendance/correction-requests | /attendance/me/correction-requests | Same table |
| Leave | /attendance/leave-* | identical | Yes, so role scope widens the self-service view (CL-11) |
| Payslips, HR documents, DMS | identical | identical | Yes, same consequence |
| Notifications | PATCH :id/read | POST :id/read | Same handler on both verbs |
| Employee requests | none | /hr/requests | Mobile only (CL-04) |
| Announcements | none | read only | No author (CL-05) |
| Tasks, AMC visits, site check-in | /tasks/*, /amc/* | none | Field staff must use the web panel |
| Dashboard | /dashboard/overview | /dashboard/my | Separate queries |

23 endpoints are called by both clients. The rest of the mobile calls (22 plus the five `/hr/requests` ones) are mobile only.
