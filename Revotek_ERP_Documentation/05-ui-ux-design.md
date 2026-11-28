# 5. UI / UX Design System

## 5.1 Visual direction
Professional, modern, clean and operations-focused. The interface should feel appropriate for an engineering and elevator service company, with clear hierarchy and minimal decoration.

## 5.2 Brand palette
| Token | Hex | Usage |
|---|---|---|
| Primary blue | `#123B70` | Primary actions, navigation and key emphasis |
| Slate gray | `#64748B` | Secondary text, icons and metadata |
| Near black | `#111827` | Main text and strong contrast |
| White | `#FFFFFF` | Main surfaces |
| Light background | `#F8FAFC` | App background |
| Border | `#E2E8F0` | Dividers and input borders |
| Success | `#16A34A` | Successful state |
| Warning | `#D97706` | Warning state |
| Danger | `#DC2626` | Destructive/error state |
| Info | `#0284C7` | Informational state |

Use semantic Tailwind tokens rather than scattering raw hex values throughout components. Check contrast for all text and interactive controls.

## 5.3 Typography and spacing
- Use a readable sans-serif font stack.
- Establish consistent heading, body, label and helper-text sizes.
- Use a consistent spacing scale.
- Keep forms aligned and avoid excessively wide input fields.
- Use clear field labels; do not rely on placeholders as labels.

## 5.4 Application shell
- Left sidebar with logo and grouped navigation.
- Top bar with page title/breadcrumb, global search (if implemented), notifications and user menu.
- Main content area with consistent page padding.
- Sidebar supports collapse on smaller screens.
- Use page-level permission checks to hide unavailable navigation, while enforcing authorization on API requests.

## 5.5 Suggested navigation
1. Dashboard
2. CRM
   - Leads
   - Follow-ups
3. Customers
   - Customers
   - Sites
   - Elevators
4. Service Operations
   - Tasks
   - AMC Contracts
   - Service Reports
5. HR
   - Employees
   - Attendance
   - Leave
   - Shifts
   - Payroll
6. Documents
   - Estimates
   - Contracts
   - Invoices
   - Document Library
7. Inventory
   - Items
   - Warehouses
   - Stock Movements
   - Purchase
   - Suppliers
8. Finance
   - Expenses
   - Payments
   - Outstanding
9. Reports
10. Administration
   - Users and Roles
   - Departments and Designations
   - Settings
   - Audit Logs

Navigation should be permission-aware.

## 5.6 Standard list page
- Page title and short description.
- Primary action (for example Add Employee).
- Search and filters.
- Table with sorting and pagination.
- Row action menu.
- Bulk actions only when appropriate.
- Export action with permission check.
- Empty state with a useful next action.
- Loading skeleton and error/retry state.

## 5.7 Standard form
- Group related fields into sections.
- Mark required fields.
- Show inline validation and server errors.
- Preserve user input after recoverable errors.
- Disable submit while saving.
- Prevent accidental double submission.
- Show success/error toast after server response.
- Ask confirmation before leaving a dirty form when practical.

## 5.8 Status design
Use consistent labels and colours for statuses. Never rely on colour alone; include readable text and accessible status indicators.

## 5.9 shadcn/ui and Lucide
- Use shadcn/ui for shared primitives.
- Keep shared components in a common UI folder.
- Use Lucide React icons consistently.
- Icons should have accessible labels when they are the only content of a control.
- Avoid creating custom components when a shared design-system component already exists.

## 5.10 Responsive behaviour
- Desktop: full sidebar and data tables.
- Tablet: collapsible sidebar and adaptable filters.
- Mobile: stacked forms, compact navigation and card/list treatment for dense tables.
- Ensure critical employee workflows are usable on a phone.
