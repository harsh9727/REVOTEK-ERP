import { APP_CONSTANTS } from '@revotek/shared';

export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: `${APP_CONSTANTS.productName} API`,
    version: '0.1.0',
    description:
      'Modular monolith REST API for Revotek Elevators ERP Admin Web Panel and Employee Mobile App (Cookie/CSRF for Web; Bearer JWT + Rotating Refresh Token for Mobile).',
  },
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
      cookieAuth: {
        type: 'apiKey',
        in: 'cookie',
        name: 'revotek_access',
      },
    },
  },
  servers: [
    {
      url: APP_CONSTANTS.apiBasePath,
      description: 'API v1',
    },
  ],
  paths: {
    '/health': {
      get: {
        tags: ['System'],
        summary: 'API and database health status',
        responses: {
          '200': { description: 'API health details' },
          '503': { description: 'Database disconnected in strict mode' },
        },
      },
    },
    '/auth/login': {
      post: {
        tags: ['Authentication'],
        summary: 'Authenticate user and issue HttpOnly session cookie + CSRF token',
        responses: { '200': { description: 'Authenticated user profile & permissions' } },
      },
    },
    '/auth/forgot-password': {
      post: {
        tags: ['Authentication'],
        summary: 'Send a 6-digit password reset OTP to the registered email via SMTP',
        responses: { '200': { description: 'Generic OTP dispatch response' } },
      },
    },
    '/auth/resend-reset-otp': {
      post: {
        tags: ['Authentication'],
        summary: 'Invalidate prior OTP and resend a fresh 6-digit password reset OTP',
        responses: { '200': { description: 'Generic OTP resend response' } },
      },
    },
    '/auth/verify-reset-otp': {
      post: {
        tags: ['Authentication'],
        summary: 'Verify 6-digit email OTP and issue a short-lived single-use reset token',
        responses: { '200': { description: 'OTP verified and reset token issued' } },
      },
    },
    '/auth/reset-password': {
      post: {
        tags: ['Authentication'],
        summary: 'Update password using a single-use reset token and revoke active sessions',
        responses: { '200': { description: 'Password updated and sessions revoked' } },
      },
    },
    '/auth/logout': {
      post: {
        tags: ['Authentication'],
        summary: 'Revoke current session and clear cookie',
        responses: { '200': { description: 'Logged out' } },
      },
    },
    '/auth/me': {
      get: {
        tags: ['Authentication'],
        summary: 'Return currently authenticated user, roles, and permissions',
        responses: { '200': { description: 'Current user summary' } },
      },
    },
    '/dashboard/overview': {
      get: {
        tags: ['Dashboard'],
        summary: 'Role-aware CEO KPIs and analytics datasets filtered by date range',
        responses: { '200': { description: 'Dashboard overview metrics' } },
      },
    },
    '/hr/dashboard': {
      get: { tags: ['HR Management'], summary: 'Role-scoped real-time HR dashboard analytics', responses: { '200': { description: 'HR dashboard metrics' } } },
    },
    '/hr/me': {
      get: { tags: ['HR Management'], summary: 'Authenticated employee self-service profile bundle', responses: { '200': { description: 'Employee profile bundle' } } },
      patch: {
        tags: ['Mobile Self-Service'],
        summary: 'Update allowlisted personal/contact/emergency/avatar profile fields for self',
        responses: { '200': { description: 'Updated employee self-service profile' } },
      },
    },
    '/hr/settings': {
      get: { tags: ['HR Management'], summary: 'Read HR module policy defaults and alert thresholds', responses: { '200': { description: 'HR settings' } } },
      patch: { tags: ['HR Management'], summary: 'Update HR module policy defaults', responses: { '200': { description: 'HR settings updated' } } },
    },
    '/hr/departments': {
      get: { tags: ['HR Management'], summary: 'List departments', responses: { '200': { description: 'Departments list' } } },
      post: { tags: ['HR Management'], summary: 'Create department', responses: { '201': { description: 'Created' } } },
    },
    '/hr/designations': {
      get: { tags: ['HR Management'], summary: 'List designations', responses: { '200': { description: 'Designations list' } } },
      post: { tags: ['HR Management'], summary: 'Create designation', responses: { '201': { description: 'Created' } } },
    },
    '/hr/employees': {
      get: { tags: ['HR Management'], summary: 'List employees', responses: { '200': { description: 'Paginated employees' } } },
      post: { tags: ['HR Management'], summary: 'Create employee', responses: { '201': { description: 'Created' } } },
    },
    '/hr/employees/{employeeId}/profile': {
      get: { tags: ['HR Management'], summary: 'Get 12-tab complete employee profile bundle', responses: { '200': { description: 'Employee 360 profile' } } },
    },
    '/hr/documents': {
      get: { tags: ['HR Management'], summary: 'List employee documents', responses: { '200': { description: 'Documents list' } } },
      post: { tags: ['HR Management'], summary: 'Create employee document record', responses: { '201': { description: 'Created' } } },
    },
    '/hr/documents/{documentId}/download-url': {
      get: { tags: ['HR Management'], summary: 'Generate time-limited signed download URL for employee document', responses: { '200': { description: 'Signed URL response' } } },
    },
    '/hr/performance-reviews': {
      get: { tags: ['HR Management'], summary: 'List performance reviews with verified metrics', responses: { '200': { description: 'Reviews list' } } },
      post: { tags: ['HR Management'], summary: 'Create performance review', responses: { '201': { description: 'Created' } } },
    },
    '/hr/goals': {
      get: { tags: ['HR Management'], summary: 'List employee performance goals', responses: { '200': { description: 'Goals list' } } },
      post: { tags: ['HR Management'], summary: 'Create employee performance goal', responses: { '201': { description: 'Created' } } },
    },
    '/hr/recruitment/jobs': {
      get: { tags: ['HR Lifecycle'], summary: 'List recruitment job vacancies', responses: { '200': { description: 'Job openings' } } },
      post: { tags: ['HR Lifecycle'], summary: 'Create recruitment job vacancy', responses: { '201': { description: 'Created' } } },
    },
    '/hr/recruitment/candidates': {
      get: { tags: ['HR Lifecycle'], summary: 'List recruitment candidates', responses: { '200': { description: 'Candidates' } } },
      post: { tags: ['HR Lifecycle'], summary: 'Create recruitment candidate', responses: { '201': { description: 'Created' } } },
    },
    '/hr/onboarding': {
      get: { tags: ['HR Lifecycle'], summary: 'List employee onboarding checklists', responses: { '200': { description: 'Onboarding checklists' } } },
    },
    '/hr/exits': {
      get: { tags: ['HR Lifecycle'], summary: 'List employee exits and F&F clearance workflows', responses: { '200': { description: 'Exits list' } } },
      post: { tags: ['HR Lifecycle'], summary: 'Submit employee exit request', responses: { '201': { description: 'Created' } } },
    },
    '/hr/training/programs': {
      get: { tags: ['HR Lifecycle'], summary: 'List training programs', responses: { '200': { description: 'Training programs' } } },
      post: { tags: ['HR Lifecycle'], summary: 'Create training program', responses: { '201': { description: 'Created' } } },
    },
    '/hr/assets': {
      get: { tags: ['HR Lifecycle'], summary: 'List employee asset & tool allocations', responses: { '200': { description: 'Asset allocations' } } },
      post: { tags: ['HR Lifecycle'], summary: 'Allocate warehouse inventory item as employee asset', responses: { '201': { description: 'Allocated' } } },
    },
    '/media/signature': {
      post: { tags: ['Media'], summary: 'Generate short-lived Cloudinary signed upload parameters', responses: { '200': { description: 'Signed parameters' } } },
    },
    '/media/{mediaId}/signed-url': {
      get: { tags: ['Media'], summary: 'Issue time-limited signed URL for confidential Cloudinary asset', responses: { '200': { description: 'Signed URL' } } },
    },
    '/media': {
      post: { tags: ['Media'], summary: 'Register uploaded Cloudinary media asset in PostgreSQL', responses: { '201': { description: 'Registered' } } },
    },
    '/attendance/shifts': {
      get: { tags: ['Attendance & Leave'], summary: 'List shifts', responses: { '200': { description: 'Shifts' } } },
    },
    '/attendance/correction-requests': {
      get: { tags: ['Attendance & Leave'], summary: 'List attendance correction requests', responses: { '200': { description: 'Correction requests' } } },
    },
    '/attendance/leave-balances': {
      get: { tags: ['Attendance & Leave'], summary: 'List employee leave balances', responses: { '200': { description: 'Leave balances' } } },
    },
    '/attendance/holidays': {
      get: { tags: ['Attendance & Leave'], summary: 'List holidays', responses: { '200': { description: 'Holidays' } } },
    },
    '/attendance/records': {
      get: { tags: ['Attendance & Leave'], summary: 'List daily attendance records', responses: { '200': { description: 'Attendance records' } } },
    },
    '/attendance/leave-requests': {
      get: { tags: ['Attendance & Leave'], summary: 'List leave requests', responses: { '200': { description: 'Leave requests' } } },
    },
    '/tasks': {
      get: { tags: ['Task Management'], summary: 'List tasks with filters and pagination', responses: { '200': { description: 'Paginated tasks' } } },
      post: { tags: ['Task Management'], summary: 'Create task with optional assignments', responses: { '201': { description: 'Created' } } },
    },
    '/tasks/{taskId}': {
      get: { tags: ['Task Management'], summary: 'Get task details, history, comments, and attachments', responses: { '200': { description: 'Task detail' } } },
    },
    '/crm/leads': {
      get: { tags: ['CRM Management'], summary: 'List CRM leads', responses: { '200': { description: 'Paginated leads' } } },
      post: { tags: ['CRM Management'], summary: 'Create CRM lead', responses: { '201': { description: 'Created' } } },
    },
    '/crm/sources': {
      get: { tags: ['CRM Management'], summary: 'List lead sources', responses: { '200': { description: 'Lead sources' } } },
    },
    '/crm/follow-ups': {
      get: { tags: ['CRM Management'], summary: 'List CRM follow-ups', responses: { '200': { description: 'Follow-ups' } } },
    },
    '/customers': {
      get: { tags: ['Customer Management'], summary: 'List customers', responses: { '200': { description: 'Paginated customers' } } },
      post: { tags: ['Customer Management'], summary: 'Create customer', responses: { '201': { description: 'Created' } } },
    },
    '/customers/sites': {
      get: { tags: ['Customer Management'], summary: 'List building sites', responses: { '200': { description: 'Sites list' } } },
    },
    '/customers/elevators': {
      get: { tags: ['Customer Management'], summary: 'List elevator assets', responses: { '200': { description: 'Elevators list' } } },
    },
    '/documents': {
      get: { tags: ['Document Management'], summary: 'List estimates, contracts, invoices, receipts, work orders, and service reports', responses: { '200': { description: 'Documents list' } } },
      post: { tags: ['Document Management'], summary: 'Create commercial document with server-side GST totals', responses: { '201': { description: 'Created' } } },
    },
    '/documents/{documentId}/pdf': {
      get: { tags: ['Document Management'], summary: 'Download generated PDF document', responses: { '200': { description: 'PDF binary stream' } } },
    },
    '/amc/contracts': {
      get: { tags: ['AMC Management'], summary: 'List AMC contracts (all, active, expiring, expired)', responses: { '200': { description: 'Paginated AMC contracts' } } },
      post: { tags: ['AMC Management'], summary: 'Create AMC contract and auto-schedule visits', responses: { '201': { description: 'Created' } } },
    },
    '/amc/visits': {
      get: { tags: ['AMC Management'], summary: 'List scheduled and completed AMC service visits', responses: { '200': { description: 'AMC visits' } } },
    },
    '/inventory/items': {
      get: { tags: ['Inventory Management'], summary: 'List inventory items and low-stock indicators', responses: { '200': { description: 'Paginated inventory items' } } },
      post: { tags: ['Inventory Management'], summary: 'Create inventory item SKU', responses: { '201': { description: 'Created' } } },
    },
    '/inventory/movements': {
      post: { tags: ['Inventory Management'], summary: 'Record transactional stock movement (in, out, transfer, allocation)', responses: { '201': { description: 'Movement posted' } } },
    },
    '/inventory/ledger': {
      get: { tags: ['Inventory Management'], summary: 'List immutable stock ledger entries', responses: { '200': { description: 'Stock ledger entries' } } },
    },
    '/purchases/orders': {
      get: { tags: ['Purchase Management'], summary: 'List purchase orders with line items', responses: { '200': { description: 'Paginated purchase orders' } } },
      post: { tags: ['Purchase Management'], summary: 'Create purchase order with GST calculation', responses: { '201': { description: 'Created' } } },
    },
    '/purchases/receipts': {
      post: { tags: ['Purchase Management'], summary: 'Record Goods Receipt and increment warehouse stock', responses: { '201': { description: 'GRN posted and stock updated' } } },
    },
    '/payroll/runs': {
      get: { tags: ['Payroll Management'], summary: 'List monthly payroll runs', responses: { '200': { description: 'Payroll runs' } } },
      post: { tags: ['Payroll Management'], summary: 'Compute attendance-prorated monthly payroll with statutory, advance, and loan EMI deductions', responses: { '201': { description: 'Payroll run computed' } } },
    },
    '/payroll/runs/{id}/recalculate': {
      post: { tags: ['Payroll Management'], summary: 'Recalculate draft payroll run items and totals', responses: { '200': { description: 'Recalculated' } } },
    },
    '/payroll/reports/statutory': {
      get: { tags: ['Payroll Management'], summary: 'Monthly statutory deductions and overtime summary', responses: { '200': { description: 'Statutory summary' } } },
    },
    '/payroll/attendance-preview': {
      get: { tags: ['Payroll Management'], summary: 'Preview monthly employee attendance breakdown and proration before processing payroll', responses: { '200': { description: 'Monthly attendance summary' } } },
    },
    '/payroll/policy': {
      get: { tags: ['Payroll Management'], summary: 'Read configurable payroll attendance deduction policy', responses: { '200': { description: 'Payroll policy' } } },
      patch: { tags: ['Payroll Management'], summary: 'Update payroll attendance deduction policy', responses: { '200': { description: 'Policy updated' } } },
    },
    '/payroll/payslips/{id}/pdf': {
      get: { tags: ['Payroll Management'], summary: 'Download official employee payslip PDF', responses: { '200': { description: 'PDF binary stream' } } },
    },
    '/finance/expenses': {
      get: { tags: ['Finance Management'], summary: 'List operational expenses and approval status', responses: { '200': { description: 'Expenses list' } } },
      post: { tags: ['Finance Management'], summary: 'Submit operational expense voucher', responses: { '201': { description: 'Created' } } },
    },
    '/finance/customer-payments': {
      post: { tags: ['Finance Management'], summary: 'Record customer invoice payment with overpayment protection', responses: { '201': { description: 'Receipt recorded and invoice updated' } } },
    },
    '/finance/outstanding': {
      get: { tags: ['Finance Management'], summary: 'List unpaid customer receivables and supplier payables', responses: { '200': { description: 'Outstanding balances' } } },
    },
    '/notifications': {
      get: { tags: ['Notifications'], summary: 'List user and broadcast operational notifications with unread count', responses: { '200': { description: 'Notification feed' } } },
    },
    '/reports/{domain}': {
      get: { tags: ['Reports'], summary: 'Generate structured operational report across 10 ERP domains', responses: { '200': { description: 'Report rows and summary' } } },
    },
    '/reports/{domain}/pdf': {
      get: { tags: ['Reports'], summary: 'Download PDF summary of domain report', responses: { '200': { description: 'PDF binary stream' } } },
    },
    '/admin/workflows': {
      get: { tags: ['Administration'], summary: 'List approval workflow rules', responses: { '200': { description: 'Workflows list' } } },
    },
    '/admin/audit-logs': {
      get: { tags: ['Administration'], summary: 'List immutable security and module audit logs', responses: { '200': { description: 'Paginated audit logs' } } },
    },
    '/admin/company-settings': {
      get: { tags: ['Administration'], summary: 'Fetch Revotek company legal and tax profile', responses: { '200': { description: 'Company settings' } } },
    },
    '/admin/system-settings': {
      get: { tags: ['Administration'], summary: 'Fetch ERP operational and security configuration', responses: { '200': { description: 'System settings' } } },
    },
    '/users': {
      get: {
        tags: ['Users'],
        summary: 'List users with pagination, search, status and role filters',
        responses: { '200': { description: 'Paginated users list' } },
      },
      post: {
        tags: ['Users'],
        summary: 'Create user with assigned roles',
        responses: { '201': { description: 'User created' } },
      },
    },
    '/roles': {
      get: {
        tags: ['Roles & Permissions'],
        summary: 'List all roles with assigned permission IDs and user counts',
        responses: { '200': { description: 'Roles list' } },
      },
      post: {
        tags: ['Roles & Permissions'],
        summary: 'Create a custom role',
        responses: { '201': { description: 'Role created' } },
      },
    },
    '/roles/permissions': {
      get: {
        tags: ['Roles & Permissions'],
        summary: 'List all system permission definitions grouped by module',
        responses: { '200': { description: 'Permissions catalog' } },
      },
    },
    '/auth/refresh': {
      post: {
        tags: ['Mobile Auth'],
        summary: 'Rotate mobile refresh token and issue fresh Bearer access/refresh token pair',
        responses: {
          '200': { description: 'Rotated access & refresh tokens' },
          '401': { description: 'Invalid, expired, or reused refresh token' },
        },
      },
    },
    '/auth/logout-all': {
      post: {
        tags: ['Mobile Auth'],
        summary: 'Revoke all active sessions for authenticated user',
        responses: { '200': { description: 'All sessions revoked' } },
      },
    },
    '/auth/sessions': {
      get: {
        tags: ['Mobile Auth'],
        summary: 'List active web and mobile device sessions for current user',
        responses: { '200': { description: 'Active device sessions' } },
      },
    },
    '/auth/sessions/{sessionId}': {
      delete: {
        tags: ['Mobile Auth'],
        summary: 'Revoke a specific owned device session',
        responses: { '200': { description: 'Session revoked' } },
      },
    },
    '/dashboard/my': {
      get: {
        tags: ['Mobile Self-Service'],
        summary: 'Employee mobile home summary (attendance today, open tasks, AMC visits, unread alerts)',
        responses: { '200': { description: 'Mobile home dashboard payload' } },
      },
    },
    '/finance/expenses/my': {
      get: {
        tags: ['Mobile Self-Service'],
        summary: 'List authenticated user own expense claims (paginated)',
        responses: { '200': { description: 'Own paginated expenses' } },
      },
    },
    '/payroll/my-structure': {
      get: {
        tags: ['Mobile Self-Service'],
        summary: 'Get authenticated employee active salary structure with masked statutory identifiers',
        responses: { '200': { description: 'Own salary structure or null' } },
      },
    },
    '/payroll/my-advances': {
      get: {
        tags: ['Mobile Self-Service'],
        summary: 'List authenticated employee salary advances',
        responses: { '200': { description: 'Own salary advances' } },
      },
    },
    '/payroll/my-loans': {
      get: {
        tags: ['Mobile Self-Service'],
        summary: 'List authenticated employee loans & remaining balances',
        responses: { '200': { description: 'Own employee loans' } },
      },
    },
    '/attendance/me/today': {
      get: {
        tags: ['Mobile Attendance'],
        summary: 'Get authenticated employee today attendance status, assigned shift, and punch eligibility',
        responses: { '200': { description: 'Today attendance summary' } },
      },
    },
    '/attendance/me/check-in': {
      post: {
        tags: ['Mobile Attendance'],
        summary: 'Self check-in supporting Idempotency-Key header, action GPS geofence event, and half-day leave punch',
        responses: {
          '201': { description: 'Checked in with optional action location geofence evaluation' },
          '409': { description: 'Already checked in or idempotency payload mismatch' },
        },
      },
    },
    '/attendance/me/check-out': {
      post: {
        tags: ['Mobile Attendance'],
        summary: 'Self check-out supporting Idempotency-Key header, expectedUpdatedAt optimistic check, and action GPS',
        responses: { '200': { description: 'Checked out cleanly' } },
      },
    },
    '/tasks/my': {
      get: {
        tags: ['Mobile Field Work'],
        summary: 'List tasks assigned to authenticated employee with updatedAfter delta sync support',
        responses: { '200': { description: 'Assigned tasks list' } },
      },
    },
    '/tasks/{taskId}/comments': {
      get: {
        tags: ['Mobile Field Work'],
        summary: 'List non-deleted comments on an accessible task',
        responses: { '200': { description: 'Task comments list' } },
      },
    },
    '/tasks/{taskId}/comments/{commentId}': {
      patch: {
        tags: ['Mobile Field Work'],
        summary: 'Edit own task comment (or any comment as task admin)',
        responses: { '200': { description: 'Updated comment' } },
      },
      delete: {
        tags: ['Mobile Field Work'],
        summary: 'Soft-delete own task comment (or any comment as task admin)',
        responses: { '200': { description: 'Comment deleted' } },
      },
    },
    '/customers/sites/{siteId}': {
      get: {
        tags: ['Mobile Field Work'],
        summary: 'Fetch scoped site detail including GPS geofence coordinates and elevator units',
        responses: { '200': { description: 'Site detail bundle' } },
      },
    },
    '/customers/elevators/{elevatorId}': {
      get: {
        tags: ['Mobile Field Work'],
        summary: 'Fetch scoped elevator technical specs and recent service history',
        responses: { '200': { description: 'Elevator detail bundle' } },
      },
    },
    '/amc/visits/{visitId}': {
      get: {
        tags: ['Mobile Field Work'],
        summary: 'Fetch scoped AMC visit detail with linked task, customer confirmation, and checklist summary',
        responses: { '200': { description: 'AMC visit detail' } },
      },
    },
    '/amc/visits/{visitId}/service-report/pdf': {
      get: {
        tags: ['Mobile Field Work'],
        summary: 'Download AMC service report PDF for an authorized visit',
        responses: { '200': { description: 'PDF binary stream' } },
      },
    },
  },
};
