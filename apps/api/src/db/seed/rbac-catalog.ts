export interface PermissionSeedDefinition {
  code: string;
  module: string;
  action: string;
  description: string;
}

export interface RoleSeedDefinition {
  code: string;
  name: string;
  description: string;
  isSystem: boolean;
  permissionCodes: string[] | ['*'];
}

export const PERMISSION_CATALOG: PermissionSeedDefinition[] = [
  // Dashboard
  { code: 'dashboard.read', module: 'dashboard', action: 'read', description: 'View CEO dashboard and analytics' },
  // Administration & RBAC
  { code: 'admin.read', module: 'administration', action: 'read', description: 'Access administration module' },
  { code: 'users.read', module: 'users', action: 'read', description: 'View user accounts' },
  { code: 'users.create', module: 'users', action: 'create', description: 'Create user accounts' },
  { code: 'users.update', module: 'users', action: 'update', description: 'Update user accounts and roles' },
  { code: 'users.delete', module: 'users', action: 'delete', description: 'Archive user accounts' },
  { code: 'users.export', module: 'users', action: 'export', description: 'Export user lists' },
  { code: 'roles.read', module: 'roles', action: 'read', description: 'View roles and permission matrix' },
  { code: 'roles.create', module: 'roles', action: 'create', description: 'Create custom roles' },
  { code: 'roles.update', module: 'roles', action: 'update', description: 'Update role permissions' },
  { code: 'audit_logs.read', module: 'audit_logs', action: 'read', description: 'View security and system audit logs' },
  { code: 'settings.read', module: 'settings', action: 'read', description: 'View company and system settings' },
  { code: 'settings.update', module: 'settings', action: 'update', description: 'Modify company and system settings' },
  { code: 'workflows.read', module: 'workflows', action: 'read', description: 'View approval workflows' },
  { code: 'workflows.update', module: 'workflows', action: 'update', description: 'Configure approval workflows' },
  // HR & Attendance
  { code: 'hr.read', module: 'hr', action: 'read', description: 'Access HR management module' },
  { code: 'employees.read', module: 'employees', action: 'read', description: 'View employee profiles' },
  { code: 'employees.create', module: 'employees', action: 'create', description: 'Create employee records' },
  { code: 'employees.update', module: 'employees', action: 'update', description: 'Update employee records' },
  { code: 'employees.delete', module: 'employees', action: 'delete', description: 'Archive employee records' },
  { code: 'employees.export', module: 'employees', action: 'export', description: 'Export employee directory' },
  { code: 'departments.read', module: 'departments', action: 'read', description: 'View departments' },
  { code: 'departments.create', module: 'departments', action: 'create', description: 'Create departments' },
  { code: 'departments.update', module: 'departments', action: 'update', description: 'Update departments' },
  { code: 'departments.delete', module: 'departments', action: 'delete', description: 'Archive departments' },
  { code: 'designations.read', module: 'designations', action: 'read', description: 'View designations' },
  { code: 'designations.create', module: 'designations', action: 'create', description: 'Create designations' },
  { code: 'designations.update', module: 'designations', action: 'update', description: 'Update designations' },
  { code: 'employee_documents.read', module: 'employee_documents', action: 'read', description: 'View employee documents' },
  { code: 'employee_documents.create', module: 'employee_documents', action: 'create', description: 'Upload or add employee documents' },
  { code: 'employee_documents.update', module: 'employee_documents', action: 'update', description: 'Verify or update employee documents' },
  { code: 'performance.read', module: 'performance', action: 'read', description: 'View employee performance reviews' },
  { code: 'performance.create', module: 'performance', action: 'create', description: 'Create performance reviews' },
  { code: 'performance.update', module: 'performance', action: 'update', description: 'Update performance reviews' },
  { code: 'media.upload', module: 'media', action: 'create', description: 'Generate signed Cloudinary upload tokens' },
  { code: 'attendance.read', module: 'attendance', action: 'read', description: 'View attendance records' },
  { code: 'attendance.create', module: 'attendance', action: 'create', description: 'Record attendance check-in/out' },
  { code: 'attendance.update', module: 'attendance', action: 'update', description: 'Correct or approve attendance' },
  { code: 'leave.read', module: 'leave', action: 'read', description: 'View leave requests and types' },
  { code: 'leave.create', module: 'leave', action: 'create', description: 'Submit leave requests and configure leave types' },
  { code: 'leave.approve', module: 'leave', action: 'approve', description: 'Approve or reject leave requests' },
  { code: 'holidays.read', module: 'holidays', action: 'read', description: 'View holidays' },
  { code: 'holidays.create', module: 'holidays', action: 'create', description: 'Create holidays' },
  { code: 'shifts.read', module: 'shifts', action: 'read', description: 'View work shifts' },
  { code: 'shifts.create', module: 'shifts', action: 'create', description: 'Create and update shifts' },
  // Payroll
  { code: 'payroll.read', module: 'payroll', action: 'read', description: 'View salary structures and payroll runs' },
  { code: 'payroll.create', module: 'payroll', action: 'create', description: 'Generate monthly payroll runs' },
  { code: 'payroll.approve', module: 'payroll', action: 'approve', description: 'Approve payroll disbursements' },
  { code: 'payroll.export', module: 'payroll', action: 'export', description: 'Export payroll reports' },
  { code: 'payslips.read', module: 'payslips', action: 'read', description: 'View payslips' },
  // Tasks
  { code: 'tasks.read', module: 'tasks', action: 'read', description: 'View tasks' },
  { code: 'tasks.create', module: 'tasks', action: 'create', description: 'Create tasks' },
  { code: 'tasks.update', module: 'tasks', action: 'update', description: 'Update tasks and statuses' },
  { code: 'tasks.assign', module: 'tasks', action: 'assign', description: 'Assign technicians to tasks' },
  { code: 'tasks.export', module: 'tasks', action: 'export', description: 'Export task reports' },
  // CRM
  { code: 'crm.read', module: 'crm', action: 'read', description: 'Access CRM module' },
  { code: 'leads.read', module: 'leads', action: 'read', description: 'View leads and follow-ups' },
  { code: 'leads.create', module: 'leads', action: 'create', description: 'Create leads' },
  { code: 'leads.update', module: 'leads', action: 'update', description: 'Update leads and pipeline stage' },
  { code: 'crm.export', module: 'crm', action: 'export', description: 'Export CRM reports' },
  // Customers, Sites & Elevators
  { code: 'customers.read', module: 'customers', action: 'read', description: 'View customers and contacts' },
  { code: 'customers.create', module: 'customers', action: 'create', description: 'Create customers' },
  { code: 'customers.update', module: 'customers', action: 'update', description: 'Update customers' },
  { code: 'sites.read', module: 'sites', action: 'read', description: 'View building sites' },
  { code: 'sites.create', module: 'sites', action: 'create', description: 'Create building sites' },
  { code: 'elevators.read', module: 'elevators', action: 'read', description: 'View elevator assets and service history' },
  { code: 'elevators.create', module: 'elevators', action: 'create', description: 'Register elevator assets and service logs' },
  // Documents
  { code: 'documents.read', module: 'documents', action: 'read', description: 'Access document library' },
  { code: 'documents.create', module: 'documents', action: 'create', description: 'Create commercial documents' },
  { code: 'documents.export', module: 'documents', action: 'export', description: 'Download and export commercial PDFs' },
  { code: 'estimates.read', module: 'estimates', action: 'read', description: 'View estimates' },
  { code: 'estimates.approve', module: 'estimates', action: 'approve', description: 'Approve estimates' },
  { code: 'contracts.read', module: 'contracts', action: 'read', description: 'View contracts' },
  { code: 'invoices.read', module: 'invoices', action: 'read', description: 'View invoices' },
  { code: 'invoices.approve', module: 'invoices', action: 'approve', description: 'Approve and issue invoices' },
  { code: 'receipts.read', module: 'receipts', action: 'read', description: 'View payment receipts' },
  { code: 'work_orders.read', module: 'work_orders', action: 'read', description: 'View work orders' },
  { code: 'service_reports.read', module: 'service_reports', action: 'read', description: 'View service reports' },
  // AMC
  { code: 'amc.read', module: 'amc', action: 'read', description: 'View AMC contracts and visit schedules' },
  { code: 'amc.create', module: 'amc', action: 'create', description: 'Create AMC contracts' },
  { code: 'amc.update', module: 'amc', action: 'update', description: 'Update or renew AMC contracts' },
  { code: 'amc.export', module: 'amc', action: 'export', description: 'Export AMC reports' },
  // Inventory & Purchases
  { code: 'inventory.read', module: 'inventory', action: 'read', description: 'View inventory items and stock ledger' },
  { code: 'inventory.write', module: 'inventory', action: 'update', description: 'Record stock movements and allocations' },
  { code: 'purchases.read', module: 'purchases', action: 'read', description: 'View purchase requests and orders' },
  { code: 'purchases.approve', module: 'purchases', action: 'approve', description: 'Approve purchase orders' },
  { code: 'suppliers.read', module: 'suppliers', action: 'read', description: 'View suppliers' },
  // Finance & Reports
  { code: 'finance.read', module: 'finance', action: 'read', description: 'Access finance management' },
  { code: 'expenses.read', module: 'expenses', action: 'read', description: 'View expenses' },
  { code: 'expenses.approve', module: 'expenses', action: 'approve', description: 'Approve expenses' },
  { code: 'payments.read', module: 'payments', action: 'read', description: 'View customer and supplier payments' },
  { code: 'finance.export', module: 'finance', action: 'export', description: 'Export financial reports' },
  { code: 'reports.read', module: 'reports', action: 'read', description: 'View operational reports' },
];

const READ_ONLY_CODES = PERMISSION_CATALOG.filter((p) => p.action === 'read').map((p) => p.code);

export const INITIAL_ROLES: RoleSeedDefinition[] = [
  {
    code: 'ceo_super_admin',
    name: 'CEO / Super Admin',
    description: 'Full unrestricted executive and system access across all Revotek ERP modules.',
    isSystem: true,
    permissionCodes: ['*'],
  },
  {
    code: 'system_admin',
    name: 'System Admin',
    description: 'Manages users, roles, workflows, audit logs, and system settings.',
    isSystem: true,
    permissionCodes: [
      'dashboard.read', 'admin.read', 'users.read', 'users.create', 'users.update', 'users.delete', 'users.export',
      'roles.read', 'roles.create', 'roles.update', 'audit_logs.read', 'settings.read', 'settings.update',
      'workflows.read', 'workflows.update', 'reports.read',
    ],
  },
  {
    code: 'hr_manager',
    name: 'HR Manager',
    description: 'Manages employees, departments, attendance, leave approvals, shifts, and payroll prep.',
    isSystem: true,
    permissionCodes: [
      'dashboard.read', 'hr.read', 'employees.read', 'employees.create', 'employees.update', 'employees.delete',
      'employees.export', 'departments.read', 'departments.create', 'departments.update', 'departments.delete',
      'designations.read', 'designations.create', 'designations.update',
      'employee_documents.read', 'employee_documents.create', 'employee_documents.update',
      'performance.read', 'performance.create', 'performance.update', 'media.upload',
      'attendance.read', 'attendance.create', 'attendance.update', 'leave.read', 'leave.create', 'leave.approve',
      'holidays.read', 'holidays.create', 'shifts.read', 'shifts.create',
      'payroll.read', 'payslips.read', 'reports.read',
    ],
  },
  {
    code: 'accountant',
    name: 'Accountant',
    description: 'Manages payroll approvals, invoices, receipts, expenses, payments, and financial reports.',
    isSystem: true,
    permissionCodes: [
      'dashboard.read', 'payroll.read', 'payroll.create', 'payroll.approve', 'payroll.export', 'payslips.read',
      'documents.read', 'estimates.read', 'contracts.read', 'invoices.read', 'invoices.approve', 'receipts.read',
      'purchases.read', 'suppliers.read', 'finance.read', 'expenses.read', 'expenses.approve', 'payments.read',
      'finance.export', 'reports.read',
    ],
  },
  {
    code: 'sales_manager',
    name: 'Sales Manager',
    description: 'Oversees CRM leads, sales pipeline, estimates, contracts, and customer onboarding.',
    isSystem: true,
    permissionCodes: [
      'dashboard.read', 'crm.read', 'leads.read', 'leads.create', 'leads.update', 'crm.export',
      'customers.read', 'customers.create', 'customers.update', 'sites.read', 'sites.create', 'elevators.read', 'elevators.create',
      'documents.read', 'estimates.read', 'estimates.approve', 'contracts.read', 'amc.read', 'reports.read',
    ],
  },
  {
    code: 'sales_executive',
    name: 'Sales Executive',
    description: 'Captures and follows up on leads, prepares estimates, and maintains customer contacts.',
    isSystem: true,
    permissionCodes: [
      'crm.read', 'leads.read', 'leads.create', 'leads.update', 'customers.read', 'customers.create',
      'sites.read', 'documents.read', 'estimates.read', 'contracts.read',
    ],
  },
  {
    code: 'service_manager',
    name: 'Service Manager',
    description: 'Manages field tasks, AMC contracts, elevator service history, and technician assignments.',
    isSystem: true,
    permissionCodes: [
      'dashboard.read', 'tasks.read', 'tasks.create', 'tasks.update', 'tasks.assign', 'tasks.export',
      'customers.read', 'sites.read', 'elevators.read', 'documents.read', 'work_orders.read', 'service_reports.read',
      'amc.read', 'amc.create', 'amc.update', 'amc.export', 'inventory.read', 'reports.read',
    ],
  },
  {
    code: 'service_coordinator',
    name: 'Service Coordinator',
    description: 'Schedules AMC visits, dispatches tasks, and tracks work orders and service reports.',
    isSystem: true,
    permissionCodes: [
      'tasks.read', 'tasks.create', 'tasks.update', 'tasks.assign', 'customers.read', 'sites.read',
      'elevators.read', 'documents.read', 'work_orders.read', 'service_reports.read', 'amc.read', 'amc.update',
    ],
  },
  {
    code: 'inventory_manager',
    name: 'Inventory Manager',
    description: 'Controls warehouses, stock movements, material allocations, suppliers, and purchases.',
    isSystem: true,
    permissionCodes: [
      'dashboard.read', 'inventory.read', 'inventory.write', 'purchases.read', 'purchases.approve',
      'suppliers.read', 'tasks.read', 'reports.read',
    ],
  },
  {
    code: 'technician',
    name: 'Technician',
    description: 'Views assigned elevator service tasks, work orders, attendance, leave, and own payslips.',
    isSystem: true,
    permissionCodes: [
      'tasks.read', 'tasks.update', 'customers.read', 'sites.read', 'elevators.read',
      'documents.read', 'work_orders.read', 'service_reports.read', 'attendance.read', 'leave.read', 'payslips.read',
    ],
  },
  {
    code: 'employee',
    name: 'Employee',
    description: 'General employee self-service access for attendance, leave, tasks, and payslips.',
    isSystem: true,
    permissionCodes: ['tasks.read', 'attendance.read', 'leave.read', 'holidays.read', 'payslips.read'],
  },
  {
    code: 'readonly_user',
    name: 'Read-only User',
    description: 'Auditor / read-only visibility across permitted operational records.',
    isSystem: true,
    permissionCodes: READ_ONLY_CODES,
  },
];
