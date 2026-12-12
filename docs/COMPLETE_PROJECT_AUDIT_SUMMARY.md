# Complete Project Audit Summary

Audit date: 2026-12-12. Code audited: commit `015d58a` on `main`. No application code, schema, permission or configuration was changed.

## 1. Overall health

**The system is broad and well structured, but not ready to run payroll, stock or finance for real.** The architecture should be kept. The problems are specific defects in business rules and access checks, and they can be fixed in place.

| Area | Health | Why |
|---|---|---|
| Architecture and code structure | Good | Clear modules, shared schemas, mostly consistent layers |
| Sign-in and sessions | Good | Mobile flow verified on a real database; some gaps on the admin web |
| HR records and attendance | Fair | Mostly complete, but exits fail and punch dates are not checked |
| Payroll | Poor | Pays leavers and late joiners in full |
| CRM, customers, documents | Fair | Broad coverage; file access and invoice status need fixing |
| Tasks and AMC | Fair | Task completion verified; automation and controls have gaps |
| Inventory and purchases | Poor | Item pickers fail, controls can be skipped, the chain is broken in places |
| Finance | Poor | Reversals are wrong; no automatic ledger |
| Reports and notifications | Fair | Wide coverage; some figures wrong, access too wide |
| Employee mobile | Fair | HR self-service built; no field work; not set up for release |
| Tests and delivery | Poor | Most tests mock the database; no CI; no backups |

## 2. Findings

| Severity | Count |
|---|---|
| Critical | 5 |
| High | 59 |
| Medium | 133 |
| Low | 46 |
| **Total** | **243** |

23 were reproduced on a running copy. The rest were traced in code or shown by a check; a few are marked suspected. Register: [BUGS_ISSUES_AND_TECHNICAL_DEBT.md](BUGS_ISSUES_AND_TECHNICAL_DEBT.md).

### Critical (all reproduced)

| ID | Problem |
|---|---|
| HR-02 | Payroll ignores joining and exit dates and pays full salary |
| CD-01 | Any employee can list confidential DMS files and get a signed link to them |
| CD-02 | "Mark Paid" closes an invoice without a payment |
| SF-01 | A technician can add or remove any stock |
| SF-02 | Reversing a journal leaves the opposite balance instead of zero |

### High, most urgent

| ID | Problem |
|---|---|
| AD-01 | The backup screen reports success and makes no backup |
| RN-01, RN-02 | Employees read settlements; payroll exports open without payroll permission |
| AD-05 | system_admin can take over finance and HR accounts |
| HR-01 | Creating an employee exit always fails |
| HR-04 | Employees can punch for any date |
| AD-02, CL-02 | Invited users cannot sign in; users with a forced password change are stuck on the admin web |
| CL-23 | 100 requests per 15 minutes locks out active users |
| SF-08 | Five inventory forms have empty item lists |
| SF-03, SF-04 | Stock reversal error; self-approved issues |
| TA-01, TA-15 | A contract edit cancels other customers' visits; double AMC invoices |
| SF-16 | Business transactions never reach the ledger |
| AD-04 | Temporary access expiry can delete the permanent role |

**Medium.** Mostly missing scope checks, lists that stop early, wrong report filters and figures, settings that do nothing, and number races.

**Low.** Mostly screen polish, time zone display, rare races and housekeeping.

## 3. Completed and verified

Only what ran correctly against a real database during this audit:

- database creation from all migrations, and the role seed;
- mobile login, token refresh, theft detection, logout and session revocation;
- password change (API);
- one check-in per day under parallel requests;
- task completion with AMC visit update, under parallel requests;
- one task per AMC visit when the generator runs twice;
- employee requests and announcements (API only);
- audit record writing.

[MODULE_FEATURE_AUDIT.md](MODULE_FEATURE_AUDIT.md) lists every feature. Its rows total 4 verified, 89 implemented but not fully verified, 113 partial, 10 placeholder, 32 not implemented, 56 broken and 1 blocked. "Not fully verified" means the flow looks connected in code but was not proved here.

## 4. Incomplete

Mobile field work; HR inbox for employee requests; ledger posting; expense payment; complaint register; quotation to order; document conversion; push notifications; TDS; real backups; feature flags and approval workflows; mobile release setup.

## 5. Dependencies and blockers

| Blocker | Blocks | Needed |
|---|---|---|
| Built files contain Phase 4 code that is not in the source (EN-01) | Any Phase 4 work | Was that work dropped on purpose, or lost? |
| Migration snapshot out of date (EN-02) | The next schema change | Approval to repair it |
| No confirmed backup (AD-01) | Any fix that touches data | How is the live database backed up? |
| SF-03 must be fixed before SF-08 | Repairing the stock forms makes the reversal bug easier to hit | - |
| Payroll rules | HR-02, HR-03, HR-25 | Proration basis; who may approve payroll |
| Role decisions | SF-01, SF-04, TA-05, AD-05 | What a technician, department manager and system_admin may do |
| Accounting rules | SF-16 | Which accounts each transaction posts to |
| SMTP, Cloudinary and device tests | Claiming those features work | Test accounts and a device |

## 6. Recommended roadmap

**Stage 1. Stop harm.** The five critical items, then AD-01, RN-01, RN-02, AD-05, HR-01, HR-04, AD-02, CL-02, CL-23 and AD-04. Add a database test with each fix.

**Stage 2. Make checks trustworthy.** Run the live-database tests by default, add CI, repair the migration snapshot, rebuild `dist`.

**Stage 3. Correct money and stock.** SF-03 then SF-08; SF-04 to SF-06; SF-10 to SF-15; SF-17 to SF-19; TA-15, TA-16; CD-05, CD-06; HR-03, HR-05 to HR-08. Then design ledger posting (SF-16).

**Stage 4. Close access gaps.** CD-03, CD-04, CD-08 to CD-12, RN-03, TA-03, TA-05, TA-18.

**Stage 5. Correct AMC and tasks.** TA-01, TA-02, TA-07, TA-08, TA-10. Some of these overlap with Phases 4A and 4C in `docs/phase4/PHASE_4_DEVELOPMENT_ROADMAP.md`.

**Stage 6. New work.** Mobile field tasks (Phase 4), HR request inbox, complaint register, mobile release setup.

Other high items, and medium and low items, can be taken when their module is next changed.

## 7. Data to check now

Read-only checks on the live database would show whether these defects have already caused harm:

- invoices with status `paid` and `paid_amount` below the total (CD-02);
- payroll items for employees whose exit date is before the period or whose joining date is inside it (HR-02);
- journals in status `reversed` (SF-02), and reversed increase adjustments (SF-03);
- AMC milestones with more than one invoice (TA-15);
- customers whose GSTIN or PAN begins with `****` (CD-07);
- attendance dated after, or well before, the day it was created (HR-04);
- expenses whose amount differs from the taxable value (SF-17).

## 8. Limits of this audit

Admin screens were not opened in a browser and the mobile app was not run on a device. Cloudinary, SMTP, SMS, WhatsApp, load and production were not tested. The development database was not read. Findings marked "traced in code" need a test as part of the fix.
