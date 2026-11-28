# 13. Reports, Dashboards and Exports

## 13.1 Report standards
Every report should show:
- Report title and generation time.
- Applied filters and date range.
- Currency and units.
- Data scope and permission context.
- Totals and clear column headings.
- Exporting user and timestamp in audit logs.

## 13.2 HR reports
- Employee master list.
- Department-wise headcount.
- Attendance daily/monthly.
- Late arrival and overtime.
- Leave balance and leave register.
- Employee document expiry.
- Payroll register and payslip.

## 13.3 Operations reports
- Task status and ageing.
- Employee-wise task completion.
- SLA and emergency response.
- Service history by customer/site/elevator.
- AMC scheduled vs completed visits.
- AMC expiry and renewal pipeline.

## 13.4 CRM and sales reports
- Leads by source and status.
- Follow-ups due/overdue.
- Lead conversion and lost reasons.
- Estimates issued/accepted/rejected.
- Sales by period, owner and service type.

## 13.5 Finance and inventory reports
- Invoice register and outstanding ageing.
- Collections and receipts.
- Expenses by category/employee.
- Supplier payables.
- Stock summary and stock ledger.
- Low-stock and reorder report.
- Purchase register and material consumption.

## 13.6 Export formats
- CSV: data interchange and simple lists.
- XLSX: operational analysis and formatted tables.
- PDF: formal reports, estimates, contracts, invoices and payslips.
- Original file: authorized document download.

Exports must apply the same permissions and record scopes as the on-screen data. Large exports should run as background jobs and notify the user when ready.
