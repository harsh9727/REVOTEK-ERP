# 14. Integrations and Future Scope

## 14.1 Tally Prime
Before integration, decide whether Tally Prime or ERP is the accounting system of record.
Possible approaches:
- Manual Excel/CSV export and import as an initial controlled process.
- Structured integration through a supported Tally interface after technical validation.
- Sync selected masters, invoices, receipts, purchases and ledger entries with reconciliation.

Never assume two-way synchronization is safe without conflict rules, unique external IDs, retry handling and reconciliation reports.

## 14.2 WhatsApp Business
Potential use cases:
- Lead acknowledgement.
- Follow-up reminders.
- Service visit confirmation.
- AMC renewal reminders.
- Invoice/payment reminders.
- Task assignment alerts to employees.

Use approved WhatsApp Business Platform providers and templates where required. Record opt-in/communication preferences and avoid sending sensitive data in messages.

## 14.3 Email and push
- Email for estimates, invoices, password reset and formal notices.
- Push notifications if a native app is introduced.
- Keep message delivery status and retry history.

## 14.4 Maps and geolocation
Use a maps/geocoding provider for address display and field-service navigation. Minimize location capture and follow the employee privacy requirements in `09-security-and-privacy.md`.

## 14.5 Future features
- Customer portal for service requests and invoice access.
- QR code on elevator asset for quick service history.
- Preventive maintenance checklists.
- Vendor portal and supplier quotations.
- Multi-branch support.
- Advanced analytics and forecasting.
- E-signature and customer approvals.
- Native Android/iOS application.
- AI-assisted report summaries, subject to data governance and human review.
