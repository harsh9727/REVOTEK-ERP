import { Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute, RequirePermission } from '@/components/auth/ProtectedRoute';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { NAV_MODULES } from '@/config/navigation';
import { AccessRequestsPage } from '@/features/admin/AccessRequestsPage';
import { ActiveSessionsPage } from '@/features/admin/ActiveSessionsPage';
import { AdminDashboardPage } from '@/features/admin/AdminDashboardPage';
import { AdminDepartmentsPage } from '@/features/admin/AdminDepartmentsPage';
import { AdministrationSettingsPage } from '@/features/admin/AdministrationSettingsPage';
import { AuditLogsPage } from '@/features/admin/AuditLogsPage';
import { BackupRecoveryPage } from '@/features/admin/BackupRecoveryPage';
import { CompanySettingsPage } from '@/features/admin/CompanySettingsPage';
import { FeatureManagementPage } from '@/features/admin/FeatureManagementPage';
import { ImportExportMonitorPage } from '@/features/admin/ImportExportMonitorPage';
import { LoginHistoryPage } from '@/features/admin/LoginHistoryPage';
import { OrgHierarchyPage } from '@/features/admin/OrgHierarchyPage';
import { PermissionManagementPage } from '@/features/admin/PermissionManagementPage';
import { RolesPermissionsPage } from '@/features/admin/RolesPermissionsPage';
import { SecuritySettingsPage } from '@/features/admin/SecuritySettingsPage';
import { SystemHealthPage } from '@/features/admin/SystemHealthPage';
import { SystemSettingsPage } from '@/features/admin/SystemSettingsPage';
import { UsersManagementPage } from '@/features/admin/UsersManagementPage';
import { WorkflowsPage } from '@/features/admin/WorkflowsPage';
import { AmcBillingPage } from '@/features/amc/AmcBillingPage';
import { AmcCalendarPage } from '@/features/amc/AmcCalendarPage';
import { AmcContractsPage } from '@/features/amc/AmcContractsPage';
import { AmcDashboardPage } from '@/features/amc/AmcDashboardPage';
import { AmcPackagesPage } from '@/features/amc/AmcPackagesPage';
import { AmcRenewalsPage } from '@/features/amc/AmcRenewalsPage';
import { AmcReportsPage } from '@/features/amc/AmcReportsPage';
import { AmcSettingsPage } from '@/features/amc/AmcSettingsPage';
import { AmcVisitsPage } from '@/features/amc/AmcVisitsPage';
import { AttendancePage } from '@/features/attendance/AttendancePage';
import { HolidaysPage } from '@/features/attendance/HolidaysPage';
import { LeaveManagementPage } from '@/features/attendance/LeaveManagementPage';
import { ShiftsPage } from '@/features/attendance/ShiftsPage';
import { ForgotPasswordPage } from '@/features/auth/ForgotPasswordPage';
import { LoginPage } from '@/features/auth/LoginPage';
import { CrmFollowUpsPage } from '@/features/crm/CrmFollowUpsPage';
import { CrmLeadsPage } from '@/features/crm/CrmLeadsPage';
import { CrmSourcesPage } from '@/features/crm/CrmSourcesPage';
import { CustomerActivityPage } from '@/features/customers/CustomerActivityPage';
import { CustomerContactsPage } from '@/features/customers/CustomerContactsPage';
import { CustomerDashboardPage } from '@/features/customers/CustomerDashboardPage';
import { CustomerDocumentsPage } from '@/features/customers/CustomerDocumentsPage';
import { CustomerReportsPage } from '@/features/customers/CustomerReportsPage';
import { CustomerSettingsPage } from '@/features/customers/CustomerSettingsPage';
import { CustomersPage } from '@/features/customers/CustomersPage';
import { ElevatorsPage } from '@/features/customers/ElevatorsPage';
import { ServiceHistoryPage } from '@/features/customers/ServiceHistoryPage';
import { SitesPage } from '@/features/customers/SitesPage';
import { BusinessAnalyticsPage } from '@/features/dashboard/BusinessAnalyticsPage';
import { DashboardOverviewPage } from '@/features/dashboard/DashboardOverviewPage';
import { CommercialDocumentsPage } from '@/features/documents/CommercialDocumentsPage';
import { DmsDashboardPage } from '@/features/documents/DmsDashboardPage';
import { DmsFoldersCategoriesPage } from '@/features/documents/DmsFoldersCategoriesPage';
import { DmsReportsPage } from '@/features/documents/DmsReportsPage';
import { DmsSettingsPage } from '@/features/documents/DmsSettingsPage';
import { DocumentLibraryPage } from '@/features/documents/DocumentLibraryPage';
import { AccountingLedgersPage } from '@/features/finance/AccountingLedgersPage';
import { AccountsPayablePage } from '@/features/finance/AccountsPayablePage';
import { AccountsReceivablePage } from '@/features/finance/AccountsReceivablePage';
import { CashBankPage } from '@/features/finance/CashBankPage';
import { CreditDebitNotesPage } from '@/features/finance/CreditDebitNotesPage';
import { ExpensesPage } from '@/features/finance/ExpensesPage';
import { FinanceBudgetsPage } from '@/features/finance/FinanceBudgetsPage';
import { FinanceDashboardPage } from '@/features/finance/FinanceDashboardPage';
import { FinanceIncomePage } from '@/features/finance/FinanceIncomePage';
import { FinanceReportsPage } from '@/features/finance/FinanceReportsPage';
import { FinanceSettingsPage } from '@/features/finance/FinanceSettingsPage';
import { GstTaxPage } from '@/features/finance/GstTaxPage';
import { OutstandingReportsPage } from '@/features/finance/OutstandingReportsPage';
import { PaymentsPage } from '@/features/finance/PaymentsPage';
import { RecurringTransactionsPage } from '@/features/finance/RecurringTransactionsPage';
import { SalesInvoicesPage } from '@/features/finance/SalesInvoicesPage';
import { DepartmentsPage } from '@/features/hr/DepartmentsPage';
import { DesignationsPage } from '@/features/hr/DesignationsPage';
import { EmployeeAssetsPage } from '@/features/hr/EmployeeAssetsPage';
import { EmployeeDocumentsPage } from '@/features/hr/EmployeeDocumentsPage';
import { EmployeeExitPage } from '@/features/hr/EmployeeExitPage';
import { EmployeesPage } from '@/features/hr/EmployeesPage';
import { HrDashboardPage } from '@/features/hr/HrDashboardPage';
import { HrSettingsPage } from '@/features/hr/HrSettingsPage';
import { OnboardingPage } from '@/features/hr/OnboardingPage';
import { PerformanceManagementPage } from '@/features/hr/PerformanceManagementPage';
import { RecruitmentPage } from '@/features/hr/RecruitmentPage';
import { TrainingSkillsPage } from '@/features/hr/TrainingSkillsPage';
import { InventoryAdjustmentsPage } from '@/features/inventory/InventoryAdjustmentsPage';
import { InventoryDashboardPage } from '@/features/inventory/InventoryDashboardPage';
import { InventoryGrnPage } from '@/features/inventory/InventoryGrnPage';
import { InventoryItemsPage } from '@/features/inventory/InventoryItemsPage';
import { InventoryMaterialIssuesPage } from '@/features/inventory/InventoryMaterialIssuesPage';
import { InventoryMaterialReturnsPage } from '@/features/inventory/InventoryMaterialReturnsPage';
import { InventoryMovementsPage } from '@/features/inventory/InventoryMovementsPage';
import { InventoryReportsPage } from '@/features/inventory/InventoryReportsPage';
import { InventoryReservationsPage } from '@/features/inventory/InventoryReservationsPage';
import { InventorySerialBatchPage } from '@/features/inventory/InventorySerialBatchPage';
import { InventorySettingsPage } from '@/features/inventory/InventorySettingsPage';
import { InventorySetupPage } from '@/features/inventory/InventorySetupPage';
import { InventoryStockOverviewPage } from '@/features/inventory/InventoryStockOverviewPage';
import { InventoryToolsPage } from '@/features/inventory/InventoryToolsPage';
import { InventoryTransfersPage } from '@/features/inventory/InventoryTransfersPage';
import { ModuleRoutePage } from '@/features/modules/ModuleRoutePage';
import { NotificationDashboardPage } from '@/features/notifications/NotificationDashboardPage';
import { NotificationDeliveryLogsPage } from '@/features/notifications/NotificationDeliveryLogsPage';
import { NotificationReportsPage } from '@/features/notifications/NotificationReportsPage';
import { NotificationRulesPage } from '@/features/notifications/NotificationRulesPage';
import { NotificationSchedulesPage } from '@/features/notifications/NotificationSchedulesPage';
import { NotificationSettingsPage } from '@/features/notifications/NotificationSettingsPage';
import { NotificationTemplatesPage } from '@/features/notifications/NotificationTemplatesPage';
import { NotificationsPage } from '@/features/notifications/NotificationsPage';
import { AdvancesLoansPage } from '@/features/payroll/AdvancesLoansPage';
import { MonthlyPayrollPage } from '@/features/payroll/MonthlyPayrollPage';
import { PayslipsPage } from '@/features/payroll/PayslipsPage';
import { SalaryStructuresPage } from '@/features/payroll/SalaryStructuresPage';
import { GoodsReceiptsPage } from '@/features/purchases/GoodsReceiptsPage';
import { PurchaseApprovalsPage } from '@/features/purchases/PurchaseApprovalsPage';
import { PurchaseBudgetsPage } from '@/features/purchases/PurchaseBudgetsPage';
import { PurchaseDashboardPage } from '@/features/purchases/PurchaseDashboardPage';
import { PurchaseOrdersPage } from '@/features/purchases/PurchaseOrdersPage';
import { PurchaseReportsPage } from '@/features/purchases/PurchaseReportsPage';
import { PurchaseRequestsPage } from '@/features/purchases/PurchaseRequestsPage';
import { PurchaseRfqsPage } from '@/features/purchases/PurchaseRfqsPage';
import { PurchaseSettingsPage } from '@/features/purchases/PurchaseSettingsPage';
import { QuotationComparisonPage } from '@/features/purchases/QuotationComparisonPage';
import { SupplierInvoicesReturnsPage } from '@/features/purchases/SupplierInvoicesReturnsPage';
import { SupplierPerformancePage } from '@/features/purchases/SupplierPerformancePage';
import { SupplierQuotationsPage } from '@/features/purchases/SupplierQuotationsPage';
import { SuppliersPage } from '@/features/purchases/SuppliersPage';
import { CeoReportsPage } from '@/features/reports/CeoReportsPage';
import { CustomReportBuilderPage } from '@/features/reports/CustomReportBuilderPage';
import { ExportHistoryPage } from '@/features/reports/ExportHistoryPage';
import { ModuleReportsHubPage } from '@/features/reports/ModuleReportsHubPage';
import { OperationalReportPage } from '@/features/reports/OperationalReportPage';
import { ReportDashboardPage } from '@/features/reports/ReportDashboardPage';
import { ReportHistoryPage } from '@/features/reports/ReportHistoryPage';
import { ReportLibraryPage } from '@/features/reports/ReportLibraryPage';
import { ReportSettingsPage } from '@/features/reports/ReportSettingsPage';
import { ReportViewerPage } from '@/features/reports/ReportViewerPage';
import { ScheduledReportsPage } from '@/features/reports/ScheduledReportsPage';
import { SharedReportsPage } from '@/features/reports/SharedReportsPage';
import { TasksPage } from '@/features/tasks/TasksPage';

export const IMPLEMENTED_PATHS = new Set([
  '/',
  '/analytics',
  '/admin/dashboard',
  '/admin/users',
  '/admin/roles',
  '/admin/permissions',
  '/admin/departments',
  '/admin/hierarchy',
  '/hr/dashboard',
  '/hr/employees',
  '/hr/departments',
  '/hr/designations',
  '/hr/documents',
  '/hr/performance',
  '/hr/recruitment',
  '/hr/onboarding',
  '/hr/training',
  '/hr/assets',
  '/hr/exit',
  '/hr/settings',
  '/hr/attendance',
  '/hr/leave',
  '/hr/holidays',
  '/hr/shifts',
  '/tasks',
  '/tasks/dashboard',
  '/tasks/my',
  '/tasks/team',
  '/tasks/field-work',
  '/tasks/calendar',
  '/tasks/new',
  '/tasks/assignments',
  '/tasks/approvals',
  '/tasks/recurring',
  '/tasks/checklists',
  '/tasks/in-progress',
  '/tasks/completed',
  '/tasks/overdue',
  '/tasks/reports',
  '/tasks/settings',
  '/crm/dashboard',
  '/crm/leads',
  '/crm/enquiries',
  '/crm/sources',
  '/crm/follow-ups',
  '/crm/pipeline',
  '/crm/opportunities',
  '/crm/site-visits',
  '/crm/amc-renewals',
  '/crm/communications',
  '/crm/lost',
  '/crm/reports',
  '/crm/settings',
  '/customers/dashboard',
  '/customers',
  '/customers/active',
  '/customers/inactive',
  '/customers/contacts',
  '/customers/sites',
  '/customers/elevators',
  '/customers/service-history',
  '/customers/documents',
  '/customers/activity',
  '/customers/reports',
  '/customers/settings',
  '/documents/dashboard',
  '/documents/estimates',
  '/documents/contracts',
  '/documents/invoices',
  '/documents/receipts',
  '/documents/work-orders',
  '/documents/service-reports',
  '/documents/library',
  '/documents/my',
  '/documents/recent',
  '/documents/shared',
  '/documents/favorites',
  '/documents/approvals',
  '/documents/expiring',
  '/documents/expired',
  '/documents/archived',
  '/documents/folders',
  '/documents/reports',
  '/documents/settings',
  '/amc/dashboard',
  '/amc/contracts',
  '/amc/active',
  '/amc/expiring',
  '/amc/expired',
  '/amc/renewals',
  '/amc/visits',
  '/amc/calendar',
  '/amc/billing',
  '/amc/packages',
  '/amc/reports',
  '/amc/settings',
  '/inventory/dashboard',
  '/inventory/items',
  '/inventory/categories',
  '/inventory/units',
  '/inventory/warehouses',
  '/inventory/stock',
  '/inventory/stock-in',
  '/inventory/stock-out',
  '/inventory/grn',
  '/inventory/material-issues',
  '/inventory/material-returns',
  '/inventory/transfers',
  '/inventory/adjustments',
  '/inventory/reservations',
  '/inventory/tools',
  '/inventory/serials',
  '/inventory/allocations',
  '/inventory/ledger',
  '/inventory/low-stock',
  '/inventory/reports',
  '/inventory/settings',
  '/purchases/dashboard',
  '/purchases/suppliers',
  '/purchases/requests',
  '/purchases/approvals',
  '/purchases/rfqs',
  '/purchases/quotations',
  '/purchases/comparisons',
  '/purchases/orders',
  '/purchases/receipts',
  '/purchases/invoices',
  '/purchases/returns',
  '/purchases/budgets',
  '/purchases/performance',
  '/purchases/reports',
  '/purchases/settings',
  '/payroll/salary-structures',
  '/payroll/monthly',
  '/payroll/advances',
  '/payroll/loans',
  '/payroll/payslips',
  '/payroll/reports',
  '/finance/dashboard',
  '/finance/income',
  '/finance/expenses',
  '/finance/expense-categories',
  '/finance/sales-invoices',
  '/finance/customer-payments',
  '/finance/supplier-payments',
  '/finance/receivables',
  '/finance/payables',
  '/finance/outstanding',
  '/finance/cash-bank',
  '/finance/accounting',
  '/finance/gst',
  '/finance/credit-notes',
  '/finance/debit-notes',
  '/finance/budgets',
  '/finance/recurring',
  '/finance/reports',
  '/finance/settings',
  '/notifications/dashboard',
  '/notifications',
  '/notifications/my',
  '/notifications/scheduled',
  '/notifications/templates',
  '/notifications/rules',
  '/notifications/delivery-logs',
  '/notifications/failed',
  '/notifications/reports',
  '/notifications/history',
  '/notifications/settings',
  '/reports/dashboard',
  '/reports/ceo',
  '/reports/library',
  '/reports/my',
  '/reports/favorites',
  '/reports/builder',
  '/reports/schedules',
  '/reports/shared',
  '/reports/exports',
  '/reports/history',
  '/reports/settings',
  '/reports/view/:reportId',
  '/reports/hr',
  '/reports/attendance',
  '/reports/leave',
  '/reports/payroll',
  '/reports/tasks',
  '/reports/crm',
  '/reports/customers',
  '/reports/sales',
  '/reports/amc',
  '/reports/service',
  '/reports/inventory',
  '/reports/purchases',
  '/reports/finance',
  '/reports/documents',
  '/reports/notifications',
  '/reports/admin',
  '/admin/workflows',
  '/admin/access-requests',
  '/admin/audit-logs',
  '/admin/security-settings',
  '/admin/login-history',
  '/admin/sessions',
  '/admin/backups',
  '/admin/system-health',
  '/admin/features',
  '/admin/import-export',
  '/admin/company-settings',
  '/admin/system-settings',
  '/admin/settings',
]);

export function App() {
  const placeholderRoutes = NAV_MODULES.flatMap((mod) =>
    mod.items
      .filter((item) => !IMPLEMENTED_PATHS.has(item.path))
      .map((item) => ({
        path: item.path,
        permission: item.permission,
        element: (
          <RequirePermission permission={item.permission}>
            <ModuleRoutePage
              moduleName={mod.label}
              pageTitle={item.label}
              phaseLabel={item.phaseLabel}
            />
          </RequirePermission>
        ),
      })),
  );

  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<Navigate to="/forgot-password" replace />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<AdminLayout />}>
          <Route
            path="/"
            element={
              <RequirePermission permission="dashboard.read">
                <DashboardOverviewPage />
              </RequirePermission>
            }
          />
          <Route
            path="/analytics"
            element={
              <RequirePermission permission="dashboard.read">
                <BusinessAnalyticsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/hr/dashboard"
            element={
              <RequirePermission permission="employees.read">
                <HrDashboardPage />
              </RequirePermission>
            }
          />
          <Route
            path="/hr/employees"
            element={
              <RequirePermission permission="employees.read">
                <EmployeesPage />
              </RequirePermission>
            }
          />
          <Route
            path="/hr/departments"
            element={
              <RequirePermission permission="departments.read">
                <DepartmentsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/hr/designations"
            element={
              <RequirePermission permission="designations.read">
                <DesignationsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/hr/documents"
            element={
              <RequirePermission permission="employee_documents.read">
                <EmployeeDocumentsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/hr/performance"
            element={
              <RequirePermission permission="performance.read">
                <PerformanceManagementPage />
              </RequirePermission>
            }
          />
          <Route
            path="/hr/recruitment"
            element={
              <RequirePermission permission="recruitment.read">
                <RecruitmentPage />
              </RequirePermission>
            }
          />
          <Route
            path="/hr/onboarding"
            element={
              <RequirePermission permission="onboarding.read">
                <OnboardingPage />
              </RequirePermission>
            }
          />
          <Route
            path="/hr/training"
            element={
              <RequirePermission permission="training.read">
                <TrainingSkillsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/hr/assets"
            element={
              <RequirePermission permission="hr_assets.read">
                <EmployeeAssetsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/hr/exit"
            element={
              <RequirePermission permission="exit.read">
                <EmployeeExitPage />
              </RequirePermission>
            }
          />
          <Route
            path="/hr/settings"
            element={
              <RequirePermission permission="hr.settings.read">
                <HrSettingsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/hr/attendance"
            element={
              <RequirePermission permission="attendance.read">
                <AttendancePage />
              </RequirePermission>
            }
          />
          <Route
            path="/hr/leave"
            element={
              <RequirePermission permission="leave.read">
                <LeaveManagementPage />
              </RequirePermission>
            }
          />
          <Route
            path="/hr/holidays"
            element={
              <RequirePermission permission="holidays.read">
                <HolidaysPage />
              </RequirePermission>
            }
          />
          <Route
            path="/hr/shifts"
            element={
              <RequirePermission permission="shifts.read">
                <ShiftsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/tasks/dashboard"
            element={
              <RequirePermission permission="tasks.read">
                <TasksPage mode="dashboard" />
              </RequirePermission>
            }
          />
          <Route
            path="/tasks"
            element={
              <RequirePermission permission="tasks.read">
                <TasksPage mode="all" />
              </RequirePermission>
            }
          />
          <Route
            path="/tasks/my"
            element={
              <RequirePermission permission="tasks.read">
                <TasksPage mode="my" />
              </RequirePermission>
            }
          />
          <Route
            path="/tasks/team"
            element={
              <RequirePermission permission="tasks.read">
                <TasksPage mode="team" />
              </RequirePermission>
            }
          />
          <Route
            path="/tasks/field-work"
            element={
              <RequirePermission permission="tasks.read">
                <TasksPage mode="field" />
              </RequirePermission>
            }
          />
          <Route
            path="/tasks/calendar"
            element={
              <RequirePermission permission="tasks.read">
                <TasksPage mode="calendar" />
              </RequirePermission>
            }
          />
          <Route
            path="/tasks/new"
            element={
              <RequirePermission permission="tasks.create">
                <TasksPage mode="create" />
              </RequirePermission>
            }
          />
          <Route
            path="/tasks/assignments"
            element={
              <RequirePermission permission="tasks.assign">
                <TasksPage mode="assignments" />
              </RequirePermission>
            }
          />
          <Route
            path="/tasks/approvals"
            element={
              <RequirePermission permission="tasks.approve">
                <TasksPage mode="approvals" />
              </RequirePermission>
            }
          />
          <Route
            path="/tasks/recurring"
            element={
              <RequirePermission permission="tasks.read">
                <TasksPage mode="recurring" />
              </RequirePermission>
            }
          />
          <Route
            path="/tasks/checklists"
            element={
              <RequirePermission permission="tasks.read">
                <TasksPage mode="checklists" />
              </RequirePermission>
            }
          />
          <Route
            path="/tasks/in-progress"
            element={
              <RequirePermission permission="tasks.read">
                <TasksPage mode="in_progress" />
              </RequirePermission>
            }
          />
          <Route
            path="/tasks/completed"
            element={
              <RequirePermission permission="tasks.read">
                <TasksPage mode="completed" />
              </RequirePermission>
            }
          />
          <Route
            path="/tasks/overdue"
            element={
              <RequirePermission permission="tasks.read">
                <TasksPage mode="overdue" />
              </RequirePermission>
            }
          />
          <Route
            path="/tasks/reports"
            element={
              <RequirePermission permission="tasks.export">
                <TasksPage mode="reports" />
              </RequirePermission>
            }
          />
          <Route
            path="/tasks/settings"
            element={
              <RequirePermission permission="tasks.checklists.manage">
                <TasksPage mode="settings" />
              </RequirePermission>
            }
          />
          <Route
            path="/crm/dashboard"
            element={
              <RequirePermission permission="leads.read">
                <CrmLeadsPage mode="dashboard" />
              </RequirePermission>
            }
          />
          <Route
            path="/crm/leads"
            element={
              <RequirePermission permission="leads.read">
                <CrmLeadsPage mode="leads" />
              </RequirePermission>
            }
          />
          <Route
            path="/crm/enquiries"
            element={
              <RequirePermission permission="leads.read">
                <CrmLeadsPage mode="enquiries" />
              </RequirePermission>
            }
          />
          <Route
            path="/crm/sources"
            element={
              <RequirePermission permission="leads.read">
                <CrmSourcesPage />
              </RequirePermission>
            }
          />
          <Route
            path="/crm/follow-ups"
            element={
              <RequirePermission permission="leads.read">
                <CrmFollowUpsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/crm/pipeline"
            element={
              <RequirePermission permission="leads.read">
                <CrmLeadsPage mode="pipeline" />
              </RequirePermission>
            }
          />
          <Route
            path="/crm/opportunities"
            element={
              <RequirePermission permission="leads.read">
                <CrmLeadsPage mode="opportunities" />
              </RequirePermission>
            }
          />
          <Route
            path="/crm/site-visits"
            element={
              <RequirePermission permission="leads.read">
                <CrmLeadsPage mode="site-visits" />
              </RequirePermission>
            }
          />
          <Route
            path="/crm/amc-renewals"
            element={
              <RequirePermission permission="amc.read">
                <CrmLeadsPage mode="amc-renewals" />
              </RequirePermission>
            }
          />
          <Route
            path="/crm/communications"
            element={
              <RequirePermission permission="leads.read">
                <CrmLeadsPage mode="communications" />
              </RequirePermission>
            }
          />
          <Route
            path="/crm/lost"
            element={
              <RequirePermission permission="leads.read">
                <CrmLeadsPage mode="lost" />
              </RequirePermission>
            }
          />
          <Route
            path="/crm/reports"
            element={
              <RequirePermission permission="crm.export">
                <CrmLeadsPage mode="reports" />
              </RequirePermission>
            }
          />
          <Route
            path="/crm/settings"
            element={
              <RequirePermission permission="crm.settings.manage">
                <CrmLeadsPage mode="settings" />
              </RequirePermission>
            }
          />
          <Route
            path="/customers/dashboard"
            element={
              <RequirePermission permission="customers.read">
                <CustomerDashboardPage />
              </RequirePermission>
            }
          />
          <Route
            path="/customers"
            element={
              <RequirePermission permission="customers.read">
                <CustomersPage mode="all" />
              </RequirePermission>
            }
          />
          <Route
            path="/customers/active"
            element={
              <RequirePermission permission="customers.read">
                <CustomersPage mode="active" />
              </RequirePermission>
            }
          />
          <Route
            path="/customers/inactive"
            element={
              <RequirePermission permission="customers.read">
                <CustomersPage mode="inactive" />
              </RequirePermission>
            }
          />
          <Route
            path="/customers/contacts"
            element={
              <RequirePermission permission="customers.read">
                <CustomerContactsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/customers/sites"
            element={
              <RequirePermission permission="sites.read">
                <SitesPage />
              </RequirePermission>
            }
          />
          <Route
            path="/customers/elevators"
            element={
              <RequirePermission permission="elevators.read">
                <ElevatorsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/customers/service-history"
            element={
              <RequirePermission permission="elevators.read">
                <ServiceHistoryPage />
              </RequirePermission>
            }
          />
          <Route
            path="/customers/documents"
            element={
              <RequirePermission permission="customers.read">
                <CustomerDocumentsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/customers/activity"
            element={
              <RequirePermission permission="customers.read">
                <CustomerActivityPage />
              </RequirePermission>
            }
          />
          <Route
            path="/customers/reports"
            element={
              <RequirePermission permission="customers.read">
                <CustomerReportsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/customers/settings"
            element={
              <RequirePermission permission="customers.settings.manage">
                <CustomerSettingsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/documents/estimates"
            element={
              <RequirePermission permission="estimates.read">
                <CommercialDocumentsPage documentType="estimate" />
              </RequirePermission>
            }
          />
          <Route
            path="/documents/contracts"
            element={
              <RequirePermission permission="contracts.read">
                <CommercialDocumentsPage documentType="contract" />
              </RequirePermission>
            }
          />
          <Route
            path="/documents/invoices"
            element={
              <RequirePermission permission="invoices.read">
                <CommercialDocumentsPage documentType="invoice" />
              </RequirePermission>
            }
          />
          <Route
            path="/documents/receipts"
            element={
              <RequirePermission permission="receipts.read">
                <CommercialDocumentsPage documentType="receipt" />
              </RequirePermission>
            }
          />
          <Route
            path="/documents/work-orders"
            element={
              <RequirePermission permission="work_orders.read">
                <CommercialDocumentsPage documentType="work_order" />
              </RequirePermission>
            }
          />
          <Route
            path="/documents/service-reports"
            element={
              <RequirePermission permission="service_reports.read">
                <CommercialDocumentsPage documentType="service_report" />
              </RequirePermission>
            }
          />
          <Route
            path="/documents/dashboard"
            element={
              <RequirePermission permission="dms.read">
                <DmsDashboardPage />
              </RequirePermission>
            }
          />
          <Route
            path="/documents/library"
            element={
              <RequirePermission permission="documents.read">
                <DocumentLibraryPage mode="all" />
              </RequirePermission>
            }
          />
          <Route
            path="/documents/my"
            element={
              <RequirePermission permission="dms.read">
                <DocumentLibraryPage mode="my" />
              </RequirePermission>
            }
          />
          <Route
            path="/documents/recent"
            element={
              <RequirePermission permission="dms.read">
                <DocumentLibraryPage mode="recent" />
              </RequirePermission>
            }
          />
          <Route
            path="/documents/shared"
            element={
              <RequirePermission permission="dms.read">
                <DocumentLibraryPage mode="shared" />
              </RequirePermission>
            }
          />
          <Route
            path="/documents/favorites"
            element={
              <RequirePermission permission="dms.read">
                <DocumentLibraryPage mode="favorites" />
              </RequirePermission>
            }
          />
          <Route
            path="/documents/approvals"
            element={
              <RequirePermission permission="dms.approve">
                <DocumentLibraryPage mode="pending_approvals" />
              </RequirePermission>
            }
          />
          <Route
            path="/documents/expiring"
            element={
              <RequirePermission permission="dms.read">
                <DocumentLibraryPage mode="expiring" />
              </RequirePermission>
            }
          />
          <Route
            path="/documents/expired"
            element={
              <RequirePermission permission="dms.read">
                <DocumentLibraryPage mode="expired" />
              </RequirePermission>
            }
          />
          <Route
            path="/documents/archived"
            element={
              <RequirePermission permission="dms.read">
                <DocumentLibraryPage mode="archived" />
              </RequirePermission>
            }
          />
          <Route
            path="/documents/folders"
            element={
              <RequirePermission permission="dms.read">
                <DmsFoldersCategoriesPage />
              </RequirePermission>
            }
          />
          <Route
            path="/documents/reports"
            element={
              <RequirePermission permission="dms.read">
                <DmsReportsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/documents/settings"
            element={
              <RequirePermission permission="dms.settings.manage">
                <DmsSettingsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/amc/dashboard"
            element={
              <RequirePermission permission="amc.read">
                <AmcDashboardPage />
              </RequirePermission>
            }
          />
          <Route
            path="/amc/contracts"
            element={
              <RequirePermission permission="amc.read">
                <AmcContractsPage mode="all" />
              </RequirePermission>
            }
          />
          <Route
            path="/amc/active"
            element={
              <RequirePermission permission="amc.read">
                <AmcContractsPage mode="active" />
              </RequirePermission>
            }
          />
          <Route
            path="/amc/expiring"
            element={
              <RequirePermission permission="amc.read">
                <AmcContractsPage mode="expiring" />
              </RequirePermission>
            }
          />
          <Route
            path="/amc/expired"
            element={
              <RequirePermission permission="amc.read">
                <AmcContractsPage mode="expired" />
              </RequirePermission>
            }
          />
          <Route
            path="/amc/renewals"
            element={
              <RequirePermission permission="amc.read">
                <AmcRenewalsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/amc/visits"
            element={
              <RequirePermission permission="amc.read">
                <AmcVisitsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/amc/calendar"
            element={
              <RequirePermission permission="amc.read">
                <AmcCalendarPage />
              </RequirePermission>
            }
          />
          <Route
            path="/amc/billing"
            element={
              <RequirePermission permission="amc.billing.manage">
                <AmcBillingPage />
              </RequirePermission>
            }
          />
          <Route
            path="/amc/packages"
            element={
              <RequirePermission permission="amc.read">
                <AmcPackagesPage />
              </RequirePermission>
            }
          />
          <Route
            path="/amc/reports"
            element={
              <RequirePermission permission="amc.export">
                <AmcReportsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/amc/settings"
            element={
              <RequirePermission permission="amc.settings.manage">
                <AmcSettingsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/inventory/dashboard"
            element={
              <RequirePermission permission="inventory.read">
                <InventoryDashboardPage />
              </RequirePermission>
            }
          />
          <Route
            path="/inventory/stock"
            element={
              <RequirePermission permission="inventory.read">
                <InventoryStockOverviewPage />
              </RequirePermission>
            }
          />
          <Route
            path="/inventory/grn"
            element={
              <RequirePermission permission="inventory.read">
                <InventoryGrnPage />
              </RequirePermission>
            }
          />
          <Route
            path="/inventory/material-issues"
            element={
              <RequirePermission permission="inventory.read">
                <InventoryMaterialIssuesPage />
              </RequirePermission>
            }
          />
          <Route
            path="/inventory/material-returns"
            element={
              <RequirePermission permission="inventory.read">
                <InventoryMaterialReturnsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/inventory/adjustments"
            element={
              <RequirePermission permission="inventory.read">
                <InventoryAdjustmentsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/inventory/reservations"
            element={
              <RequirePermission permission="inventory.read">
                <InventoryReservationsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/inventory/tools"
            element={
              <RequirePermission permission="inventory.read">
                <InventoryToolsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/inventory/serials"
            element={
              <RequirePermission permission="inventory.read">
                <InventorySerialBatchPage />
              </RequirePermission>
            }
          />
          <Route
            path="/inventory/reports"
            element={
              <RequirePermission permission="inventory.read">
                <InventoryReportsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/inventory/settings"
            element={
              <RequirePermission permission="inventory.read">
                <InventorySettingsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/inventory/items"
            element={
              <RequirePermission permission="inventory.read">
                <InventoryItemsPage lowStockOnly={false} />
              </RequirePermission>
            }
          />
          <Route
            path="/inventory/categories"
            element={
              <RequirePermission permission="inventory.read">
                <InventorySetupPage mode="categories" />
              </RequirePermission>
            }
          />
          <Route
            path="/inventory/units"
            element={
              <RequirePermission permission="inventory.read">
                <InventorySetupPage mode="units" />
              </RequirePermission>
            }
          />
          <Route
            path="/inventory/warehouses"
            element={
              <RequirePermission permission="inventory.read">
                <InventorySetupPage mode="warehouses" />
              </RequirePermission>
            }
          />
          <Route
            path="/inventory/stock-in"
            element={
              <RequirePermission permission="inventory.write">
                <InventoryMovementsPage mode="stock_in" />
              </RequirePermission>
            }
          />
          <Route
            path="/inventory/stock-out"
            element={
              <RequirePermission permission="inventory.write">
                <InventoryMovementsPage mode="stock_out" />
              </RequirePermission>
            }
          />
          <Route
            path="/inventory/transfers"
            element={
              <RequirePermission permission="inventory.write">
                <InventoryTransfersPage />
              </RequirePermission>
            }
          />
          <Route
            path="/inventory/allocations"
            element={
              <RequirePermission permission="inventory.write">
                <InventoryMovementsPage mode="allocation" />
              </RequirePermission>
            }
          />
          <Route
            path="/inventory/ledger"
            element={
              <RequirePermission permission="inventory.read">
                <InventoryMovementsPage mode="ledger" />
              </RequirePermission>
            }
          />
          <Route
            path="/inventory/low-stock"
            element={
              <RequirePermission permission="inventory.read">
                <InventoryItemsPage lowStockOnly={true} />
              </RequirePermission>
            }
          />
          <Route
            path="/purchases/dashboard"
            element={
              <RequirePermission permission="purchases.read">
                <PurchaseDashboardPage />
              </RequirePermission>
            }
          />
          <Route
            path="/purchases/approvals"
            element={
              <RequirePermission permission="purchases.read">
                <PurchaseApprovalsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/purchases/rfqs"
            element={
              <RequirePermission permission="purchases.read">
                <PurchaseRfqsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/purchases/quotations"
            element={
              <RequirePermission permission="purchases.read">
                <SupplierQuotationsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/purchases/comparisons"
            element={
              <RequirePermission permission="purchases.read">
                <QuotationComparisonPage />
              </RequirePermission>
            }
          />
          <Route
            path="/purchases/budgets"
            element={
              <RequirePermission permission="purchases.read">
                <PurchaseBudgetsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/purchases/performance"
            element={
              <RequirePermission permission="purchases.read">
                <SupplierPerformancePage />
              </RequirePermission>
            }
          />
          <Route
            path="/purchases/reports"
            element={
              <RequirePermission permission="purchases.read">
                <PurchaseReportsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/purchases/settings"
            element={
              <RequirePermission permission="purchases.read">
                <PurchaseSettingsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/purchases/suppliers"
            element={
              <RequirePermission permission="suppliers.read">
                <SuppliersPage />
              </RequirePermission>
            }
          />
          <Route
            path="/purchases/requests"
            element={
              <RequirePermission permission="purchases.read">
                <PurchaseRequestsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/purchases/orders"
            element={
              <RequirePermission permission="purchases.read">
                <PurchaseOrdersPage />
              </RequirePermission>
            }
          />
          <Route
            path="/purchases/receipts"
            element={
              <RequirePermission permission="purchases.read">
                <GoodsReceiptsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/purchases/invoices"
            element={
              <RequirePermission permission="purchases.read">
                <SupplierInvoicesReturnsPage mode="invoices" />
              </RequirePermission>
            }
          />
          <Route
            path="/purchases/returns"
            element={
              <RequirePermission permission="purchases.read">
                <SupplierInvoicesReturnsPage mode="returns" />
              </RequirePermission>
            }
          />
          <Route
            path="/payroll/salary-structures"
            element={
              <RequirePermission permission="payroll.read">
                <SalaryStructuresPage />
              </RequirePermission>
            }
          />
          <Route
            path="/payroll/monthly"
            element={
              <RequirePermission permission="payroll.read">
                <MonthlyPayrollPage mode="monthly" />
              </RequirePermission>
            }
          />
          <Route
            path="/payroll/advances"
            element={
              <RequirePermission permission="payroll.read">
                <AdvancesLoansPage mode="advances" />
              </RequirePermission>
            }
          />
          <Route
            path="/payroll/loans"
            element={
              <RequirePermission permission="payroll.read">
                <AdvancesLoansPage mode="loans" />
              </RequirePermission>
            }
          />
          <Route
            path="/payroll/payslips"
            element={
              <RequirePermission permission="payslips.read">
                <PayslipsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/payroll/reports"
            element={
              <RequirePermission permission="payroll.export">
                <MonthlyPayrollPage mode="reports" />
              </RequirePermission>
            }
          />
          <Route
            path="/finance/dashboard"
            element={
              <RequirePermission permission="finance.read">
                <FinanceDashboardPage />
              </RequirePermission>
            }
          />
          <Route
            path="/finance/income"
            element={
              <RequirePermission permission="finance.read">
                <FinanceIncomePage />
              </RequirePermission>
            }
          />
          <Route
            path="/finance/expenses"
            element={
              <RequirePermission permission="expenses.read">
                <ExpensesPage mode="expenses" />
              </RequirePermission>
            }
          />
          <Route
            path="/finance/expense-categories"
            element={
              <RequirePermission permission="expenses.read">
                <ExpensesPage mode="categories" />
              </RequirePermission>
            }
          />
          <Route
            path="/finance/sales-invoices"
            element={
              <RequirePermission permission="invoices.read">
                <SalesInvoicesPage />
              </RequirePermission>
            }
          />
          <Route
            path="/finance/customer-payments"
            element={
              <RequirePermission permission="payments.read">
                <PaymentsPage mode="customer" />
              </RequirePermission>
            }
          />
          <Route
            path="/finance/supplier-payments"
            element={
              <RequirePermission permission="payments.read">
                <PaymentsPage mode="supplier" />
              </RequirePermission>
            }
          />
          <Route
            path="/finance/receivables"
            element={
              <RequirePermission permission="payments.read">
                <AccountsReceivablePage />
              </RequirePermission>
            }
          />
          <Route
            path="/finance/payables"
            element={
              <RequirePermission permission="payments.read">
                <AccountsPayablePage />
              </RequirePermission>
            }
          />
          <Route
            path="/finance/outstanding"
            element={
              <RequirePermission permission="payments.read">
                <OutstandingReportsPage mode="outstanding" />
              </RequirePermission>
            }
          />
          <Route
            path="/finance/cash-bank"
            element={
              <RequirePermission permission="finance.read">
                <CashBankPage />
              </RequirePermission>
            }
          />
          <Route
            path="/finance/accounting"
            element={
              <RequirePermission permission="finance.read">
                <AccountingLedgersPage />
              </RequirePermission>
            }
          />
          <Route
            path="/finance/gst"
            element={
              <RequirePermission permission="finance.read">
                <GstTaxPage />
              </RequirePermission>
            }
          />
          <Route
            path="/finance/credit-notes"
            element={
              <RequirePermission permission="finance.read">
                <CreditDebitNotesPage mode="credit" />
              </RequirePermission>
            }
          />
          <Route
            path="/finance/debit-notes"
            element={
              <RequirePermission permission="finance.read">
                <CreditDebitNotesPage mode="debit" />
              </RequirePermission>
            }
          />
          <Route
            path="/finance/budgets"
            element={
              <RequirePermission permission="finance.read">
                <FinanceBudgetsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/finance/recurring"
            element={
              <RequirePermission permission="finance.read">
                <RecurringTransactionsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/finance/reports"
            element={
              <RequirePermission permission="finance.export">
                <FinanceReportsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/finance/settings"
            element={
              <RequirePermission permission="finance.read">
                <FinanceSettingsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/notifications/dashboard"
            element={
              <RequirePermission permission="notifications.read">
                <NotificationDashboardPage />
              </RequirePermission>
            }
          />
          <Route path="/notifications" element={<NotificationsPage mode="all" />} />
          <Route path="/notifications/my" element={<NotificationsPage mode="my" />} />
          <Route
            path="/notifications/scheduled"
            element={
              <RequirePermission permission="notifications.manage">
                <NotificationSchedulesPage />
              </RequirePermission>
            }
          />
          <Route
            path="/notifications/templates"
            element={
              <RequirePermission permission="notifications.templates.manage">
                <NotificationTemplatesPage />
              </RequirePermission>
            }
          />
          <Route
            path="/notifications/rules"
            element={
              <RequirePermission permission="notifications.rules.manage">
                <NotificationRulesPage />
              </RequirePermission>
            }
          />
          <Route
            path="/notifications/delivery-logs"
            element={
              <RequirePermission permission="notifications.manage">
                <NotificationDeliveryLogsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/notifications/failed"
            element={
              <RequirePermission permission="notifications.manage">
                <NotificationDeliveryLogsPage failedOnly />
              </RequirePermission>
            }
          />
          <Route
            path="/notifications/reports"
            element={
              <RequirePermission permission="notifications.reports.view">
                <NotificationReportsPage />
              </RequirePermission>
            }
          />
          <Route path="/notifications/history" element={<NotificationsPage mode="history" />} />
          <Route path="/notifications/settings" element={<NotificationSettingsPage />} />
          <Route
            path="/reports/dashboard"
            element={
              <RequirePermission permission="reports.dashboard.view">
                <ReportDashboardPage />
              </RequirePermission>
            }
          />
          <Route
            path="/reports/ceo"
            element={
              <RequirePermission permission="finance.read">
                <CeoReportsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/reports/library"
            element={
              <RequirePermission permission="reports.list.view">
                <ReportLibraryPage mode="all" />
              </RequirePermission>
            }
          />
          <Route
            path="/reports/my"
            element={
              <RequirePermission permission="reports.list.view">
                <ReportLibraryPage mode="my" />
              </RequirePermission>
            }
          />
          <Route
            path="/reports/favorites"
            element={
              <RequirePermission permission="reports.list.view">
                <ReportLibraryPage mode="favorites" />
              </RequirePermission>
            }
          />
          <Route
            path="/reports/builder"
            element={
              <RequirePermission permission="reports.custom.create">
                <CustomReportBuilderPage />
              </RequirePermission>
            }
          />
          <Route
            path="/reports/schedules"
            element={
              <RequirePermission permission="reports.schedule.manage">
                <ScheduledReportsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/reports/shared"
            element={
              <RequirePermission permission="reports.list.view">
                <SharedReportsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/reports/exports"
            element={
              <RequirePermission permission="reports.history.view">
                <ExportHistoryPage />
              </RequirePermission>
            }
          />
          <Route
            path="/reports/history"
            element={
              <RequirePermission permission="reports.history.view">
                <ReportHistoryPage />
              </RequirePermission>
            }
          />
          <Route
            path="/reports/settings"
            element={
              <RequirePermission permission="reports.settings.manage">
                <ReportSettingsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/reports/view/:reportId"
            element={
              <RequirePermission permission="reports.list.view">
                <ReportViewerPage />
              </RequirePermission>
            }
          />
          <Route path="/reports/leave" element={<RequirePermission permission="reports.list.view"><ModuleReportsHubPage category="leave" /></RequirePermission>} />
          <Route path="/reports/customers" element={<RequirePermission permission="reports.list.view"><ModuleReportsHubPage category="customers" /></RequirePermission>} />
          <Route path="/reports/service" element={<RequirePermission permission="reports.list.view"><ModuleReportsHubPage category="service" /></RequirePermission>} />
          <Route path="/reports/documents" element={<RequirePermission permission="reports.list.view"><ModuleReportsHubPage category="documents" /></RequirePermission>} />
          <Route path="/reports/notifications" element={<RequirePermission permission="reports.list.view"><ModuleReportsHubPage category="notifications" /></RequirePermission>} />
          <Route path="/reports/admin" element={<RequirePermission permission="reports.list.view"><ModuleReportsHubPage category="admin" /></RequirePermission>} />
          <Route path="/reports/hr" element={<RequirePermission permission="reports.read"><OperationalReportPage domain="hr" /></RequirePermission>} />
          <Route path="/reports/attendance" element={<RequirePermission permission="reports.read"><OperationalReportPage domain="attendance" /></RequirePermission>} />
          <Route path="/reports/payroll" element={<RequirePermission permission="payroll.export"><OperationalReportPage domain="payroll" /></RequirePermission>} />
          <Route path="/reports/tasks" element={<RequirePermission permission="reports.read"><OperationalReportPage domain="tasks" /></RequirePermission>} />
          <Route path="/reports/crm" element={<RequirePermission permission="reports.read"><OperationalReportPage domain="crm" /></RequirePermission>} />
          <Route path="/reports/sales" element={<RequirePermission permission="reports.read"><OperationalReportPage domain="sales" /></RequirePermission>} />
          <Route path="/reports/amc" element={<RequirePermission permission="reports.read"><OperationalReportPage domain="amc" /></RequirePermission>} />
          <Route path="/reports/inventory" element={<RequirePermission permission="reports.read"><OperationalReportPage domain="inventory" /></RequirePermission>} />
          <Route path="/reports/purchases" element={<RequirePermission permission="reports.read"><OperationalReportPage domain="purchases" /></RequirePermission>} />
          <Route path="/reports/finance" element={<RequirePermission permission="finance.export"><OperationalReportPage domain="finance" /></RequirePermission>} />
          <Route
            path="/admin/dashboard"
            element={
              <RequirePermission permission="admin.read">
                <AdminDashboardPage />
              </RequirePermission>
            }
          />
          <Route
            path="/admin/users"
            element={
              <RequirePermission permission="users.read">
                <UsersManagementPage />
              </RequirePermission>
            }
          />
          <Route
            path="/admin/roles"
            element={
              <RequirePermission permission="roles.read">
                <RolesPermissionsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/admin/permissions"
            element={
              <RequirePermission permission="roles.read">
                <PermissionManagementPage />
              </RequirePermission>
            }
          />
          <Route
            path="/admin/departments"
            element={
              <RequirePermission permission="departments.read">
                <AdminDepartmentsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/admin/hierarchy"
            element={
              <RequirePermission permission="departments.read">
                <OrgHierarchyPage />
              </RequirePermission>
            }
          />
          <Route
            path="/admin/workflows"
            element={
              <RequirePermission permission="workflows.read">
                <WorkflowsPage />
              </RequirePermission>
            }
          />
          <Route path="/admin/access-requests" element={<AccessRequestsPage />} />
          <Route
            path="/admin/audit-logs"
            element={
              <RequirePermission permission="audit_logs.read">
                <AuditLogsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/admin/security-settings"
            element={
              <RequirePermission permission="security.manage">
                <SecuritySettingsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/admin/login-history"
            element={
              <RequirePermission permission="login_events.read">
                <LoginHistoryPage />
              </RequirePermission>
            }
          />
          <Route
            path="/admin/sessions"
            element={
              <RequirePermission permission="sessions.read">
                <ActiveSessionsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/admin/company-settings"
            element={
              <RequirePermission permission="settings.read">
                <CompanySettingsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/admin/system-settings"
            element={
              <RequirePermission permission="settings.read">
                <SystemSettingsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/admin/backups"
            element={
              <RequirePermission permission="admin.backup.manage">
                <BackupRecoveryPage />
              </RequirePermission>
            }
          />
          <Route
            path="/admin/system-health"
            element={
              <RequirePermission permission="admin.health.view">
                <SystemHealthPage />
              </RequirePermission>
            }
          />
          <Route
            path="/admin/features"
            element={
              <RequirePermission permission="settings.read">
                <FeatureManagementPage />
              </RequirePermission>
            }
          />
          <Route
            path="/admin/import-export"
            element={
              <RequirePermission permission="admin.import_export.view">
                <ImportExportMonitorPage />
              </RequirePermission>
            }
          />
          <Route
            path="/admin/settings"
            element={
              <RequirePermission permission="settings.read">
                <AdministrationSettingsPage />
              </RequirePermission>
            }
          />
          {placeholderRoutes.map((route) => (
            <Route key={route.path} path={route.path} element={route.element} />
          ))}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Route>
    </Routes>
  );
}
