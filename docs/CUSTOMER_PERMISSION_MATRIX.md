# Customer Management Permission Matrix & Field Masking

| Role | Customers Read / Scope | Create / Update | Archive / Restore / Delete | Blacklist | Tax IDs (GSTIN/PAN) | Finance / Invoices / Payments Tab | Confidential Docs | Export / PDF |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `ceo_super_admin` | All customers | Full | Full | Yes | Unmasked | Full | Full | Full (`customers.export`) |
| `system_admin` | All customers | Full | Full | Yes | Unmasked | Full | Full | Full (`customers.export`) |
| `sales_manager` | All customers | Full | Archive/Delete/Restore | Yes | Unmasked | Read-only financial tabs | Full | Full (`customers.export`) |
| `sales_executive` | Own assigned / created / lead-converted customers only | Create & update own/unrestricted fields | No delete/archive | No | Masked unless creator/owner | Hidden unless permitted | Non-confidential only | PDF (masked), no bulk export |
| `customer_care` | All customers (contacts, complaints, comms) | Create & update contact/comms | No delete/archive | No | Masked | Hidden | Non-confidential only | Blocked bulk export |
| `service_manager` | All operational customers (sites, elevators, AMC, tasks) | Update sites/elevators | No customer delete | No | Masked | Hidden | Technical/site docs | AMC/Service PDF |
| `technician` | **Only customers with assigned tasks / AMC visits** | Add elevator service history | No | No | **Masked** (`***`) | **Hidden (`customer_finance.read` denied)** | Site photos/task reports only | Blocked |
| `accountant` | All customers (for billing/collections) | None (read-only master) | No | No | Unmasked | **Full Invoices, Receipts & Payments** | GST/PO/Invoices only | Financial PDF/XLSX (`customers.export`) |
