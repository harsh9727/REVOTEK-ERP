import {
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  ClipboardCheck,
  FileText,
  IndianRupee,
  LayoutDashboard,
  Package,
  Shield,
  ShoppingCart,
  Target,
  Users,
  Wallet,
  Wrench,
  type LucideIcon,
} from 'lucide-react';

export interface NavSubItem {
  id: string;
  label: string;
  path: string;
  permission?: string;
  phaseLabel?: string;
}

export interface NavModule {
  id: string;
  label: string;
  icon: LucideIcon;
  permission?: string;
  items: NavSubItem[];
}

export const NAV_MODULES: NavModule[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    icon: LayoutDashboard,
    permission: 'dashboard.read',
    items: [
      { id: 'dashboard-overview', label: 'Overview', path: '/', permission: 'dashboard.read', phaseLabel: 'Phase 4' },
      { id: 'dashboard-analytics', label: 'Business Analytics', path: '/analytics', permission: 'dashboard.read', phaseLabel: 'Phase 4' },
    ],
  },
  {
    id: 'hr',
    label: 'HR Management',
    icon: Users,
    permission: 'employees.read',
    items: [
      { id: 'hr-dashboard', label: 'HR Dashboard', path: '/hr/dashboard', permission: 'employees.read', phaseLabel: 'HR Hub' },
      { id: 'hr-employees', label: 'Employees', path: '/hr/employees', permission: 'employees.read', phaseLabel: 'Phase 5' },
      { id: 'hr-departments', label: 'Departments', path: '/hr/departments', permission: 'departments.read', phaseLabel: 'Phase 5' },
      { id: 'hr-designations', label: 'Designations', path: '/hr/designations', permission: 'designations.read', phaseLabel: 'Phase 5' },
      { id: 'hr-attendance', label: 'Attendance', path: '/hr/attendance', permission: 'attendance.read', phaseLabel: 'Phase 6' },
      { id: 'hr-leave', label: 'Leave Management', path: '/hr/leave', permission: 'leave.read', phaseLabel: 'Phase 6' },
      { id: 'hr-holidays', label: 'Holidays', path: '/hr/holidays', permission: 'holidays.read', phaseLabel: 'Phase 6' },
      { id: 'hr-shifts', label: 'Shifts', path: '/hr/shifts', permission: 'shifts.read', phaseLabel: 'Phase 6' },
      { id: 'hr-documents', label: 'Employee Documents', path: '/hr/documents', permission: 'employee_documents.read', phaseLabel: 'Phase 5' },
      { id: 'hr-performance', label: 'Performance Management', path: '/hr/performance', permission: 'performance.read', phaseLabel: 'Phase 5' },
      { id: 'hr-recruitment', label: 'Recruitment', path: '/hr/recruitment', permission: 'recruitment.read', phaseLabel: 'Lifecycle' },
      { id: 'hr-onboarding', label: 'Onboarding', path: '/hr/onboarding', permission: 'onboarding.read', phaseLabel: 'Lifecycle' },
      { id: 'hr-training', label: 'Training & Skills', path: '/hr/training', permission: 'training.read', phaseLabel: 'Lifecycle' },
      { id: 'hr-assets', label: 'Asset Allocation', path: '/hr/assets', permission: 'hr_assets.read', phaseLabel: 'Lifecycle' },
      { id: 'hr-exit', label: 'Exit & Offboarding', path: '/hr/exit', permission: 'exit.read', phaseLabel: 'Lifecycle' },
      { id: 'hr-settings', label: 'HR Settings', path: '/hr/settings', permission: 'hr.settings.read', phaseLabel: 'Policy' },
    ],
  },
  {
    id: 'payroll',
    label: 'Payroll Management',
    icon: Wallet,
    permission: 'payroll.read',
    items: [
      { id: 'payroll-structures', label: 'Salary Structure', path: '/payroll/salary-structures', permission: 'payroll.read', phaseLabel: 'Phase 14' },
      { id: 'payroll-monthly', label: 'Monthly Payroll', path: '/payroll/monthly', permission: 'payroll.read', phaseLabel: 'Phase 14' },
      { id: 'payroll-advances', label: 'Salary Advances', path: '/payroll/advances', permission: 'payroll.read', phaseLabel: 'Phase 14' },
      { id: 'payroll-loans', label: 'Employee Loans', path: '/payroll/loans', permission: 'payroll.read', phaseLabel: 'Phase 14' },
      { id: 'payroll-payslips', label: 'Payslips', path: '/payroll/payslips', permission: 'payslips.read', phaseLabel: 'Phase 14' },
      { id: 'payroll-reports', label: 'Payroll Reports', path: '/payroll/reports', permission: 'payroll.export', phaseLabel: 'Phase 14' },
    ],
  },
  {
    id: 'tasks',
    label: 'Task Management',
    icon: ClipboardCheck,
    permission: 'tasks.read',
    items: [
      { id: 'tasks-dashboard', label: 'Task Dashboard', path: '/tasks/dashboard', permission: 'tasks.read', phaseLabel: 'Field ERP' },
      { id: 'tasks-all', label: 'All Tasks', path: '/tasks', permission: 'tasks.read', phaseLabel: 'Field ERP' },
      { id: 'tasks-my', label: 'My Tasks', path: '/tasks/my', permission: 'tasks.read', phaseLabel: 'Field ERP' },
      { id: 'tasks-team', label: 'Team Tasks', path: '/tasks/team', permission: 'tasks.read', phaseLabel: 'Field ERP' },
      { id: 'tasks-field', label: 'Field Work', path: '/tasks/field-work', permission: 'tasks.read', phaseLabel: 'Field ERP' },
      { id: 'tasks-calendar', label: 'Task Calendar', path: '/tasks/calendar', permission: 'tasks.read', phaseLabel: 'Field ERP' },
      { id: 'tasks-assignments', label: 'Task Assignments', path: '/tasks/assignments', permission: 'tasks.assign', phaseLabel: 'Field ERP' },
      { id: 'tasks-approvals', label: 'Task Approvals', path: '/tasks/approvals', permission: 'tasks.approve', phaseLabel: 'Field ERP' },
      { id: 'tasks-recurring', label: 'Recurring Tasks', path: '/tasks/recurring', permission: 'tasks.read', phaseLabel: 'Field ERP' },
      { id: 'tasks-checklists', label: 'Task Checklists', path: '/tasks/checklists', permission: 'tasks.read', phaseLabel: 'Field ERP' },
      { id: 'tasks-reports', label: 'Task Reports', path: '/tasks/reports', permission: 'tasks.export', phaseLabel: 'Field ERP' },
      { id: 'tasks-settings', label: 'Task Settings', path: '/tasks/settings', permission: 'tasks.checklists.manage', phaseLabel: 'Field ERP' },
    ],
  },
  {
    id: 'crm',
    label: 'CRM Management',
    icon: Target,
    permission: 'crm.read',
    items: [
      { id: 'crm-dashboard', label: 'CRM Dashboard', path: '/crm/dashboard', permission: 'leads.read', phaseLabel: 'CRM ERP' },
      { id: 'crm-leads', label: 'Leads', path: '/crm/leads', permission: 'leads.read', phaseLabel: 'CRM ERP' },
      { id: 'crm-enquiries', label: 'Enquiries', path: '/crm/enquiries', permission: 'leads.read', phaseLabel: 'CRM ERP' },
      { id: 'crm-pipeline', label: 'Sales Pipeline', path: '/crm/pipeline', permission: 'leads.read', phaseLabel: 'CRM ERP' },
      { id: 'crm-opportunities', label: 'Opportunities', path: '/crm/opportunities', permission: 'leads.read', phaseLabel: 'CRM ERP' },
      { id: 'crm-followups', label: 'Follow-ups', path: '/crm/follow-ups', permission: 'leads.read', phaseLabel: 'CRM ERP' },
      { id: 'crm-site-visits', label: 'Site Visits', path: '/crm/site-visits', permission: 'leads.read', phaseLabel: 'CRM ERP' },
      { id: 'crm-amc-renewals', label: 'AMC Opportunities', path: '/crm/amc-renewals', permission: 'amc.read', phaseLabel: 'CRM ERP' },
      { id: 'crm-communications', label: 'Communication Log', path: '/crm/communications', permission: 'leads.read', phaseLabel: 'CRM ERP' },
      { id: 'crm-sources', label: 'Lead Sources', path: '/crm/sources', permission: 'leads.read', phaseLabel: 'CRM ERP' },
      { id: 'crm-lost', label: 'Lost Leads', path: '/crm/lost', permission: 'leads.read', phaseLabel: 'CRM ERP' },
      { id: 'crm-reports', label: 'CRM Reports', path: '/crm/reports', permission: 'crm.export', phaseLabel: 'CRM ERP' },
      { id: 'crm-settings', label: 'CRM Settings', path: '/crm/settings', permission: 'crm.settings.manage', phaseLabel: 'CRM ERP' },
    ],
  },
  {
    id: 'customers',
    label: 'Customer Management',
    icon: Building2,
    permission: 'customers.read',
    items: [
      { id: 'customers-dashboard', label: 'Customer Dashboard', path: '/customers/dashboard', permission: 'customers.read', phaseLabel: 'Customer 360°' },
      { id: 'customers-list', label: 'All Customers', path: '/customers', permission: 'customers.read', phaseLabel: 'Customer 360°' },
      { id: 'customers-active', label: 'Active Customers', path: '/customers/active', permission: 'customers.read', phaseLabel: 'Customer 360°' },
      { id: 'customers-inactive', label: 'Inactive / Potential', path: '/customers/inactive', permission: 'customers.read', phaseLabel: 'Customer 360°' },
      { id: 'customers-contacts', label: 'Customer Contacts', path: '/customers/contacts', permission: 'customers.read', phaseLabel: 'Customer 360°' },
      { id: 'customers-sites', label: 'Sites / Buildings', path: '/customers/sites', permission: 'sites.read', phaseLabel: 'Customer 360°' },
      { id: 'customers-elevators', label: 'Elevators', path: '/customers/elevators', permission: 'elevators.read', phaseLabel: 'Customer 360°' },
      { id: 'customers-history', label: 'Service History', path: '/customers/service-history', permission: 'elevators.read', phaseLabel: 'Customer 360°' },
      { id: 'customers-documents', label: 'Customer Documents', path: '/customers/documents', permission: 'customers.read', phaseLabel: 'Customer 360°' },
      { id: 'customers-activity', label: 'Activity Log', path: '/customers/activity', permission: 'customers.read', phaseLabel: 'Customer 360°' },
      { id: 'customers-reports', label: 'Customer Reports', path: '/customers/reports', permission: 'customers.read', phaseLabel: 'Customer 360°' },
      { id: 'customers-settings', label: 'Customer Settings', path: '/customers/settings', permission: 'customers.settings.manage', phaseLabel: 'Customer 360°' },
    ],
  },
  {
    id: 'documents',
    label: 'Document Management',
    icon: FileText,
    permission: 'documents.read',
    items: [
      { id: 'docs-dashboard', label: 'DMS Dashboard', path: '/documents/dashboard', permission: 'dms.read', phaseLabel: 'DMS ERP' },
      { id: 'docs-library', label: 'All Documents Vault', path: '/documents/library', permission: 'documents.read', phaseLabel: 'DMS ERP' },
      { id: 'docs-my', label: 'My Documents', path: '/documents/my', permission: 'dms.read', phaseLabel: 'DMS ERP' },
      { id: 'docs-recent', label: 'Recent Documents', path: '/documents/recent', permission: 'dms.read', phaseLabel: 'DMS ERP' },
      { id: 'docs-shared', label: 'Shared With Me', path: '/documents/shared', permission: 'dms.read', phaseLabel: 'DMS ERP' },
      { id: 'docs-favorites', label: 'Favorite Documents', path: '/documents/favorites', permission: 'dms.read', phaseLabel: 'DMS ERP' },
      { id: 'docs-approvals', label: 'Pending Approvals', path: '/documents/approvals', permission: 'dms.approve', phaseLabel: 'DMS ERP' },
      { id: 'docs-expiring', label: 'Expiring Documents', path: '/documents/expiring', permission: 'dms.read', phaseLabel: 'DMS ERP' },
      { id: 'docs-expired', label: 'Expired Documents', path: '/documents/expired', permission: 'dms.read', phaseLabel: 'DMS ERP' },
      { id: 'docs-archived', label: 'Archived Documents', path: '/documents/archived', permission: 'dms.read', phaseLabel: 'DMS ERP' },
      { id: 'docs-folders', label: 'Categories & Folders', path: '/documents/folders', permission: 'dms.read', phaseLabel: 'DMS ERP' },
      { id: 'docs-reports', label: 'Document Reports', path: '/documents/reports', permission: 'dms.read', phaseLabel: 'DMS ERP' },
      { id: 'docs-settings', label: 'Document Settings', path: '/documents/settings', permission: 'dms.settings.manage', phaseLabel: 'DMS ERP' },
      { id: 'docs-estimates', label: 'Estimates', path: '/documents/estimates', permission: 'estimates.read', phaseLabel: 'Commercial' },
      { id: 'docs-contracts', label: 'Contracts', path: '/documents/contracts', permission: 'contracts.read', phaseLabel: 'Commercial' },
      { id: 'docs-invoices', label: 'Invoices', path: '/documents/invoices', permission: 'invoices.read', phaseLabel: 'Commercial' },
      { id: 'docs-receipts', label: 'Receipts', path: '/documents/receipts', permission: 'receipts.read', phaseLabel: 'Commercial' },
      { id: 'docs-work-orders', label: 'Work Orders', path: '/documents/work-orders', permission: 'work_orders.read', phaseLabel: 'Commercial' },
      { id: 'docs-service-reports', label: 'Service Reports', path: '/documents/service-reports', permission: 'service_reports.read', phaseLabel: 'Commercial' },
    ],
  },
  {
    id: 'amc',
    label: 'AMC Management',
    icon: Wrench,
    permission: 'amc.read',
    items: [
      { id: 'amc-dashboard', label: 'AMC Dashboard', path: '/amc/dashboard', permission: 'amc.read', phaseLabel: 'AMC ERP' },
      { id: 'amc-contracts', label: 'AMC Contracts', path: '/amc/contracts', permission: 'amc.read', phaseLabel: 'AMC ERP' },
      { id: 'amc-active', label: 'Active AMC', path: '/amc/active', permission: 'amc.read', phaseLabel: 'AMC ERP' },
      { id: 'amc-expiring', label: 'Expiring AMC', path: '/amc/expiring', permission: 'amc.read', phaseLabel: 'AMC ERP' },
      { id: 'amc-expired', label: 'Expired AMC', path: '/amc/expired', permission: 'amc.read', phaseLabel: 'AMC ERP' },
      { id: 'amc-renewals', label: 'Renewals Pipeline', path: '/amc/renewals', permission: 'amc.read', phaseLabel: 'AMC ERP' },
      { id: 'amc-visits', label: 'AMC Visit Schedule', path: '/amc/visits', permission: 'amc.read', phaseLabel: 'AMC ERP' },
      { id: 'amc-calendar', label: 'Service Calendar', path: '/amc/calendar', permission: 'amc.read', phaseLabel: 'AMC ERP' },
      { id: 'amc-billing', label: 'Billing & Milestones', path: '/amc/billing', permission: 'amc.billing.manage', phaseLabel: 'AMC ERP' },
      { id: 'amc-packages', label: 'AMC Packages', path: '/amc/packages', permission: 'amc.read', phaseLabel: 'AMC ERP' },
      { id: 'amc-reports', label: 'AMC Reports', path: '/amc/reports', permission: 'amc.export', phaseLabel: 'AMC ERP' },
      { id: 'amc-settings', label: 'AMC Settings', path: '/amc/settings', permission: 'amc.settings.manage', phaseLabel: 'AMC ERP' },
    ],
  },
  {
    id: 'inventory',
    label: 'Inventory Management',
    icon: Package,
    permission: 'inventory.read',
    items: [
      { id: 'inv-dashboard', label: 'Inventory Dashboard', path: '/inventory/dashboard', permission: 'inventory.read', phaseLabel: 'Inventory' },
      { id: 'inv-items', label: 'Items Master', path: '/inventory/items', permission: 'inventory.read', phaseLabel: 'Inventory' },
      { id: 'inv-categories', label: 'Categories', path: '/inventory/categories', permission: 'inventory.read', phaseLabel: 'Inventory' },
      { id: 'inv-warehouses', label: 'Warehouses', path: '/inventory/warehouses', permission: 'inventory.read', phaseLabel: 'Inventory' },
      { id: 'inv-stock', label: 'Stock Overview', path: '/inventory/stock', permission: 'inventory.read', phaseLabel: 'Inventory' },
      { id: 'inv-stock-in', label: 'Stock In / Opening Stock', path: '/inventory/stock-in', permission: 'inventory.write', phaseLabel: 'Inventory' },
      { id: 'inv-grn', label: 'GRN & Store Receipt', path: '/inventory/grn', permission: 'inventory.read', phaseLabel: 'Inventory' },
      { id: 'inv-material-issues', label: 'Material Issue', path: '/inventory/material-issues', permission: 'inventory.read', phaseLabel: 'Inventory' },
      { id: 'inv-material-returns', label: 'Material Return & Inspection', path: '/inventory/material-returns', permission: 'inventory.read', phaseLabel: 'Inventory' },
      { id: 'inv-transfers', label: 'Warehouse Transfers', path: '/inventory/transfers', permission: 'inventory.write', phaseLabel: 'Inventory' },
      { id: 'inv-adjustments', label: 'Stock Adjustments', path: '/inventory/adjustments', permission: 'inventory.read', phaseLabel: 'Inventory' },
      { id: 'inv-reservations', label: 'Material Reservations', path: '/inventory/reservations', permission: 'inventory.read', phaseLabel: 'Inventory' },
      { id: 'inv-tools', label: 'Tools & Equipment', path: '/inventory/tools', permission: 'inventory.read', phaseLabel: 'Inventory' },
      { id: 'inv-serials', label: 'Serial & Batch Tracking', path: '/inventory/serials', permission: 'inventory.read', phaseLabel: 'Inventory' },
      { id: 'inv-low-stock', label: 'Low Stock Alerts', path: '/inventory/low-stock', permission: 'inventory.read', phaseLabel: 'Inventory' },
      { id: 'inv-ledger', label: 'Stock Ledger', path: '/inventory/ledger', permission: 'inventory.read', phaseLabel: 'Inventory' },
      { id: 'inv-reports', label: 'Inventory Reports', path: '/inventory/reports', permission: 'inventory.read', phaseLabel: 'Inventory' },
      { id: 'inv-settings', label: 'Inventory Settings', path: '/inventory/settings', permission: 'inventory.read', phaseLabel: 'Inventory' },
    ],
  },
  {
    id: 'purchases',
    label: 'Purchase Management',
    icon: ShoppingCart,
    permission: 'purchases.read',
    items: [
      { id: 'pur-dashboard', label: 'Purchase Dashboard', path: '/purchases/dashboard', permission: 'purchases.read', phaseLabel: 'Purchase' },
      { id: 'pur-suppliers', label: 'Suppliers', path: '/purchases/suppliers', permission: 'suppliers.read', phaseLabel: 'Purchase' },
      { id: 'pur-requests', label: 'Purchase Requests', path: '/purchases/requests', permission: 'purchases.read', phaseLabel: 'Purchase' },
      { id: 'pur-approvals', label: 'Approvals', path: '/purchases/approvals', permission: 'purchases.read', phaseLabel: 'Purchase' },
      { id: 'pur-rfqs', label: 'RFQ Management', path: '/purchases/rfqs', permission: 'purchases.read', phaseLabel: 'Purchase' },
      { id: 'pur-quotations', label: 'Supplier Quotations', path: '/purchases/quotations', permission: 'purchases.read', phaseLabel: 'Purchase' },
      { id: 'pur-comparisons', label: 'Quotation Comparison', path: '/purchases/comparisons', permission: 'purchases.read', phaseLabel: 'Purchase' },
      { id: 'pur-orders', label: 'Purchase Orders', path: '/purchases/orders', permission: 'purchases.read', phaseLabel: 'Purchase' },
      { id: 'pur-receipts', label: 'Goods Receipts', path: '/purchases/receipts', permission: 'purchases.read', phaseLabel: 'Purchase' },
      { id: 'pur-invoices', label: 'Supplier Invoices', path: '/purchases/invoices', permission: 'purchases.read', phaseLabel: 'Purchase' },
      { id: 'pur-returns', label: 'Purchase Returns', path: '/purchases/returns', permission: 'purchases.read', phaseLabel: 'Purchase' },
      { id: 'pur-budgets', label: 'Purchase Budgets', path: '/purchases/budgets', permission: 'purchases.read', phaseLabel: 'Purchase' },
      { id: 'pur-performance', label: 'Supplier Performance', path: '/purchases/performance', permission: 'purchases.read', phaseLabel: 'Purchase' },
      { id: 'pur-reports', label: 'Purchase Reports', path: '/purchases/reports', permission: 'purchases.read', phaseLabel: 'Purchase' },
      { id: 'pur-settings', label: 'Purchase Settings', path: '/purchases/settings', permission: 'purchases.read', phaseLabel: 'Purchase' },
    ],
  },
  {
    id: 'finance',
    label: 'Finance Management',
    icon: IndianRupee,
    permission: 'finance.read',
    items: [
      { id: 'fin-dashboard', label: 'Dashboard', path: '/finance/dashboard', permission: 'finance.read', phaseLabel: 'Finance' },
      { id: 'fin-income', label: 'Income Management', path: '/finance/income', permission: 'finance.read', phaseLabel: 'Finance' },
      { id: 'fin-expenses', label: 'Expense Management', path: '/finance/expenses', permission: 'expenses.read', phaseLabel: 'Finance' },
      { id: 'fin-invoices', label: 'Sales Invoices', path: '/finance/sales-invoices', permission: 'invoices.read', phaseLabel: 'Finance' },
      { id: 'fin-cust-pay', label: 'Customer Payments', path: '/finance/customer-payments', permission: 'payments.read', phaseLabel: 'Finance' },
      { id: 'fin-sup-pay', label: 'Supplier Payments', path: '/finance/supplier-payments', permission: 'payments.read', phaseLabel: 'Finance' },
      { id: 'fin-receivables', label: 'Accounts Receivable', path: '/finance/receivables', permission: 'payments.read', phaseLabel: 'Finance' },
      { id: 'fin-payables', label: 'Accounts Payable', path: '/finance/payables', permission: 'payments.read', phaseLabel: 'Finance' },
      { id: 'fin-cash-bank', label: 'Cash & Bank Management', path: '/finance/cash-bank', permission: 'finance.read', phaseLabel: 'Finance' },
      { id: 'fin-accounting', label: 'Accounting & Ledgers', path: '/finance/accounting', permission: 'finance.read', phaseLabel: 'Finance' },
      { id: 'fin-gst', label: 'GST & Tax Management', path: '/finance/gst', permission: 'finance.read', phaseLabel: 'Finance' },
      { id: 'fin-credit-notes', label: 'Credit Notes', path: '/finance/credit-notes', permission: 'finance.read', phaseLabel: 'Finance' },
      { id: 'fin-debit-notes', label: 'Debit Notes', path: '/finance/debit-notes', permission: 'finance.read', phaseLabel: 'Finance' },
      { id: 'fin-budgets', label: 'Budget Management', path: '/finance/budgets', permission: 'finance.read', phaseLabel: 'Finance' },
      { id: 'fin-recurring', label: 'Recurring Transactions', path: '/finance/recurring', permission: 'finance.read', phaseLabel: 'Finance' },
      { id: 'fin-reports', label: 'Financial Reports', path: '/finance/reports', permission: 'finance.export', phaseLabel: 'Finance' },
      { id: 'fin-settings', label: 'Finance Settings', path: '/finance/settings', permission: 'finance.read', phaseLabel: 'Finance' },
    ],
  },
  {
    id: 'notifications',
    label: 'Notification Management',
    icon: Bell,
    items: [
      { id: 'notif-dashboard', label: 'Dashboard', path: '/notifications/dashboard', permission: 'notifications.read', phaseLabel: 'Notifications' },
      { id: 'notif-all', label: 'All Notifications', path: '/notifications', phaseLabel: 'Notifications' },
      { id: 'notif-my', label: 'My Notifications', path: '/notifications/my', phaseLabel: 'Notifications' },
      { id: 'notif-scheduled', label: 'Scheduled Notifications', path: '/notifications/scheduled', permission: 'notifications.manage', phaseLabel: 'Notifications' },
      { id: 'notif-templates', label: 'Notification Templates', path: '/notifications/templates', permission: 'notifications.templates.manage', phaseLabel: 'Notifications' },
      { id: 'notif-rules', label: 'Notification Rules', path: '/notifications/rules', permission: 'notifications.rules.manage', phaseLabel: 'Notifications' },
      { id: 'notif-delivery-logs', label: 'Delivery Logs', path: '/notifications/delivery-logs', permission: 'notifications.manage', phaseLabel: 'Notifications' },
      { id: 'notif-failed', label: 'Failed Notifications', path: '/notifications/failed', permission: 'notifications.manage', phaseLabel: 'Notifications' },
      { id: 'notif-reports', label: 'Notification Reports', path: '/notifications/reports', permission: 'notifications.reports.view', phaseLabel: 'Notifications' },
      { id: 'notif-settings', label: 'Notification Settings', path: '/notifications/settings', phaseLabel: 'Notifications' },
    ],
  },
  {
    id: 'reports',
    label: 'Reports',
    icon: BarChart3,
    permission: 'reports.read',
    items: [
      { id: 'rep-dashboard', label: 'Report Dashboard', path: '/reports/dashboard', permission: 'reports.dashboard.view', phaseLabel: 'Reports' },
      { id: 'rep-ceo', label: 'CEO Business Reports', path: '/reports/ceo', permission: 'finance.read', phaseLabel: 'Executive' },
      { id: 'rep-library', label: 'All Reports', path: '/reports/library', permission: 'reports.list.view', phaseLabel: 'Reports' },
      { id: 'rep-my', label: 'My Reports', path: '/reports/my', permission: 'reports.list.view', phaseLabel: 'Reports' },
      { id: 'rep-favorites', label: 'Favorites', path: '/reports/favorites', permission: 'reports.list.view', phaseLabel: 'Reports' },
      { id: 'rep-builder', label: 'Custom Report Builder', path: '/reports/builder', permission: 'reports.custom.create', phaseLabel: 'Reports' },
      { id: 'rep-schedules', label: 'Scheduled Reports', path: '/reports/schedules', permission: 'reports.schedule.manage', phaseLabel: 'Reports' },
      { id: 'rep-shared', label: 'Shared Reports', path: '/reports/shared', permission: 'reports.list.view', phaseLabel: 'Reports' },
      { id: 'rep-exports', label: 'Export History', path: '/reports/exports', permission: 'reports.history.view', phaseLabel: 'Reports' },
      { id: 'rep-history', label: 'Execution History', path: '/reports/history', permission: 'reports.history.view', phaseLabel: 'Reports' },
      { id: 'rep-settings', label: 'Report Settings', path: '/reports/settings', permission: 'reports.settings.manage', phaseLabel: 'Reports' },
      { id: 'rep-hr', label: 'HR Reports', path: '/reports/hr', permission: 'reports.read', phaseLabel: 'Phase 16' },
      { id: 'rep-att', label: 'Attendance Reports', path: '/reports/attendance', permission: 'reports.read', phaseLabel: 'Phase 16' },
      { id: 'rep-leave', label: 'Leave Reports', path: '/reports/leave', permission: 'reports.list.view', phaseLabel: 'Reports' },
      { id: 'rep-pay', label: 'Payroll Reports', path: '/reports/payroll', permission: 'payroll.export', phaseLabel: 'Phase 16' },
      { id: 'rep-tasks', label: 'Task Reports', path: '/reports/tasks', permission: 'reports.read', phaseLabel: 'Phase 16' },
      { id: 'rep-crm', label: 'CRM Reports', path: '/reports/crm', permission: 'reports.read', phaseLabel: 'Phase 16' },
      { id: 'rep-cust', label: 'Customer Reports', path: '/reports/customers', permission: 'reports.list.view', phaseLabel: 'Reports' },
      { id: 'rep-sales', label: 'Sales Reports', path: '/reports/sales', permission: 'reports.read', phaseLabel: 'Phase 16' },
      { id: 'rep-amc', label: 'AMC Reports', path: '/reports/amc', permission: 'reports.read', phaseLabel: 'Phase 16' },
      { id: 'rep-svc', label: 'Service & Complaint Reports', path: '/reports/service', permission: 'reports.list.view', phaseLabel: 'Reports' },
      { id: 'rep-inv', label: 'Inventory Reports', path: '/reports/inventory', permission: 'reports.read', phaseLabel: 'Phase 16' },
      { id: 'rep-pur', label: 'Purchase Reports', path: '/reports/purchases', permission: 'reports.read', phaseLabel: 'Phase 16' },
      { id: 'rep-fin', label: 'Finance Reports', path: '/reports/finance', permission: 'finance.export', phaseLabel: 'Phase 16' },
      { id: 'rep-doc', label: 'Document Reports', path: '/reports/documents', permission: 'reports.list.view', phaseLabel: 'Reports' },
      { id: 'rep-notif', label: 'Notification Reports', path: '/reports/notifications', permission: 'reports.list.view', phaseLabel: 'Reports' },
      { id: 'rep-admin', label: 'Admin & Audit Reports', path: '/reports/admin', permission: 'reports.list.view', phaseLabel: 'Reports' },
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
    icon: Shield,
    permission: 'admin.read',
    items: [
      { id: 'admin-dashboard', label: 'Admin Dashboard', path: '/admin/dashboard', permission: 'admin.read', phaseLabel: 'Administration' },
      { id: 'admin-users', label: 'User Management', path: '/admin/users', permission: 'users.read', phaseLabel: 'Phase 3' },
      { id: 'admin-roles', label: 'Roles & Permissions', path: '/admin/roles', permission: 'roles.read', phaseLabel: 'Phase 3' },
      { id: 'admin-permissions', label: 'Permission Matrix', path: '/admin/permissions', permission: 'roles.read', phaseLabel: 'Administration' },
      { id: 'admin-departments', label: 'Departments Overview', path: '/admin/departments', permission: 'departments.read', phaseLabel: 'Administration' },
      { id: 'admin-hierarchy', label: 'Reporting Hierarchy', path: '/admin/hierarchy', permission: 'departments.read', phaseLabel: 'Administration' },
      { id: 'admin-workflows', label: 'Approval Workflows', path: '/admin/workflows', permission: 'workflows.read', phaseLabel: 'Phase 17' },
      { id: 'admin-access-requests', label: 'Access Requests', path: '/admin/access-requests', permission: 'admin.read', phaseLabel: 'Administration' },
      { id: 'admin-audit', label: 'Audit Logs', path: '/admin/audit-logs', permission: 'audit_logs.read', phaseLabel: 'Phase 17' },
      { id: 'admin-security', label: 'Security Settings', path: '/admin/security-settings', permission: 'security.manage', phaseLabel: 'Administration' },
      { id: 'admin-login-history', label: 'Login History & Alerts', path: '/admin/login-history', permission: 'login_events.read', phaseLabel: 'Administration' },
      { id: 'admin-sessions', label: 'Active Sessions', path: '/admin/sessions', permission: 'sessions.read', phaseLabel: 'Administration' },
      { id: 'admin-backups', label: 'Backup & Recovery', path: '/admin/backups', permission: 'admin.backup.manage', phaseLabel: 'Administration' },
      { id: 'admin-health', label: 'System Health', path: '/admin/system-health', permission: 'admin.health.view', phaseLabel: 'Administration' },
      { id: 'admin-features', label: 'Feature Management', path: '/admin/features', permission: 'settings.read', phaseLabel: 'Administration' },
      { id: 'admin-import-export', label: 'Import / Export Monitor', path: '/admin/import-export', permission: 'admin.import_export.view', phaseLabel: 'Administration' },
      { id: 'admin-company', label: 'Company Settings', path: '/admin/company-settings', permission: 'settings.read', phaseLabel: 'Phase 17' },
      { id: 'admin-system', label: 'System Settings', path: '/admin/system-settings', permission: 'settings.read', phaseLabel: 'Phase 17' },
      { id: 'admin-settings', label: 'Admin Settings', path: '/admin/settings', permission: 'settings.read', phaseLabel: 'Administration' },
    ],
  },
  {
    id: 'guidance',
    label: 'Guidance Center',
    icon: BookOpen,
    permission: 'guidance.read',
    items: [
      { id: 'guidance-dashboard', label: 'Guidance Dashboard', path: '/guidance/dashboard', permission: 'guidance.read', phaseLabel: 'Knowledge' },
      { id: 'guidance-modules', label: 'All Modules', path: '/guidance/modules', permission: 'guidance.read', phaseLabel: 'Knowledge' },
      { id: 'guidance-guides', label: 'Module Guides', path: '/guidance/guides', permission: 'guidance.read', phaseLabel: 'Knowledge' },
      { id: 'guidance-fields', label: 'Field Dictionary', path: '/guidance/fields', permission: 'guidance.read', phaseLabel: 'Knowledge' },
      { id: 'guidance-features', label: 'Feature & Function Guide', path: '/guidance/features', permission: 'guidance.read', phaseLabel: 'Knowledge' },
      { id: 'guidance-workflows', label: 'Workflow Guide', path: '/guidance/workflows', permission: 'guidance.read', phaseLabel: 'Knowledge' },
      { id: 'guidance-connections', label: 'Module Connections', path: '/guidance/connections', permission: 'guidance.read', phaseLabel: 'Knowledge' },
      { id: 'guidance-impact', label: 'Impact Analysis', path: '/guidance/impact', permission: 'guidance.read', phaseLabel: 'Knowledge' },
      { id: 'guidance-tutorials', label: 'User Tutorials', path: '/guidance/tutorials', permission: 'guidance.read', phaseLabel: 'Knowledge' },
      { id: 'guidance-faqs', label: 'FAQs', path: '/guidance/faqs', permission: 'guidance.read', phaseLabel: 'Knowledge' },
      { id: 'guidance-troubleshooting', label: 'Troubleshooting', path: '/guidance/troubleshooting', permission: 'guidance.read', phaseLabel: 'Knowledge' },
      { id: 'guidance-glossary', label: 'Glossary', path: '/guidance/glossary', permission: 'guidance.read', phaseLabel: 'Knowledge' },
      { id: 'guidance-recent', label: 'Recently Updated', path: '/guidance/recent', permission: 'guidance.read', phaseLabel: 'Knowledge' },
      { id: 'guidance-favorites', label: 'Favorites', path: '/guidance/favorites', permission: 'guidance.read', phaseLabel: 'Knowledge' },
      { id: 'guidance-admin', label: 'Guidance Administration', path: '/guidance/admin', permission: 'guidance.manage', phaseLabel: 'Knowledge' },
      { id: 'guidance-settings', label: 'Guidance Settings', path: '/guidance/settings', permission: 'guidance.settings.manage', phaseLabel: 'Knowledge' },
    ],
  },
];

export function filterNavigationByPermissions(
  modules: NavModule[],
  hasPermission: (permission?: string) => boolean,
): NavModule[] {
  return modules
    .filter((mod) => hasPermission(mod.permission))
    .map((mod) => ({
      ...mod,
      items: mod.items.filter((item) => hasPermission(item.permission)),
    }))
    .filter((mod) => mod.items.length > 0);
}

export interface BreadcrumbSegment {
  label: string;
  path?: string;
}

export function findBreadcrumbTrail(pathname: string): BreadcrumbSegment[] {
  if (pathname === '/') {
    return [{ label: 'Dashboard', path: '/' }, { label: 'Overview' }];
  }

  for (const mod of NAV_MODULES) {
    const match = mod.items.find((item) => item.path === pathname);
    if (match) {
      return [
        { label: mod.label, path: mod.items[0]?.path },
        { label: match.label },
      ];
    }
  }

  return [{ label: 'Dashboard', path: '/' }, { label: 'Page' }];
}
