import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute, RequirePermission } from '@/components/auth/ProtectedRoute';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { PageLoadingState } from '@/components/shared/StateViews';
import { NAV_MODULES } from '@/config/navigation';
import { ForgotPasswordPage } from '@/features/auth/ForgotPasswordPage';
import { LoginPage } from '@/features/auth/LoginPage';

const AccessRequestsPage = lazy(() =>
  import('@/features/admin/AccessRequestsPage').then((m) => ({ default: m.AccessRequestsPage })),
);
const ActiveSessionsPage = lazy(() =>
  import('@/features/admin/ActiveSessionsPage').then((m) => ({ default: m.ActiveSessionsPage })),
);
const AdminDashboardPage = lazy(() =>
  import('@/features/admin/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage })),
);
const AdminDepartmentsPage = lazy(() =>
  import('@/features/admin/AdminDepartmentsPage').then((m) => ({ default: m.AdminDepartmentsPage })),
);
const AdministrationSettingsPage = lazy(() =>
  import('@/features/admin/AdministrationSettingsPage').then((m) => ({
    default: m.AdministrationSettingsPage,
  })),
);
const AuditLogsPage = lazy(() =>
  import('@/features/admin/AuditLogsPage').then((m) => ({ default: m.AuditLogsPage })),
);
const BackupRecoveryPage = lazy(() =>
  import('@/features/admin/BackupRecoveryPage').then((m) => ({ default: m.BackupRecoveryPage })),
);
const CompanySettingsPage = lazy(() =>
  import('@/features/admin/CompanySettingsPage').then((m) => ({ default: m.CompanySettingsPage })),
);
const FeatureManagementPage = lazy(() =>
  import('@/features/admin/FeatureManagementPage').then((m) => ({ default: m.FeatureManagementPage })),
);
const ImportExportMonitorPage = lazy(() =>
  import('@/features/admin/ImportExportMonitorPage').then((m) => ({
    default: m.ImportExportMonitorPage,
  })),
);
const LoginHistoryPage = lazy(() =>
  import('@/features/admin/LoginHistoryPage').then((m) => ({ default: m.LoginHistoryPage })),
);
const OrgHierarchyPage = lazy(() =>
  import('@/features/admin/OrgHierarchyPage').then((m) => ({ default: m.OrgHierarchyPage })),
);
const PermissionManagementPage = lazy(() =>
  import('@/features/admin/PermissionManagementPage').then((m) => ({
    default: m.PermissionManagementPage,
  })),
);
const RolesPermissionsPage = lazy(() =>
  import('@/features/admin/RolesPermissionsPage').then((m) => ({ default: m.RolesPermissionsPage })),
);
const SecuritySettingsPage = lazy(() =>
  import('@/features/admin/SecuritySettingsPage').then((m) => ({ default: m.SecuritySettingsPage })),
);
const SystemHealthPage = lazy(() =>
  import('@/features/admin/SystemHealthPage').then((m) => ({ default: m.SystemHealthPage })),
);
const SystemSettingsPage = lazy(() =>
  import('@/features/admin/SystemSettingsPage').then((m) => ({ default: m.SystemSettingsPage })),
);
const UsersManagementPage = lazy(() =>
  import('@/features/admin/UsersManagementPage').then((m) => ({ default: m.UsersManagementPage })),
);
const WorkflowsPage = lazy(() =>
  import('@/features/admin/WorkflowsPage').then((m) => ({ default: m.WorkflowsPage })),
);
const AmcBillingPage = lazy(() =>
  import('@/features/amc/AmcBillingPage').then((m) => ({ default: m.AmcBillingPage })),
);
const AmcCalendarPage = lazy(() =>
  import('@/features/amc/AmcCalendarPage').then((m) => ({ default: m.AmcCalendarPage })),
);
const AmcContractsPage = lazy(() =>
  import('@/features/amc/AmcContractsPage').then((m) => ({ default: m.AmcContractsPage })),
);
const AmcDashboardPage = lazy(() =>
  import('@/features/amc/AmcDashboardPage').then((m) => ({ default: m.AmcDashboardPage })),
);
const AmcPackagesPage = lazy(() =>
  import('@/features/amc/AmcPackagesPage').then((m) => ({ default: m.AmcPackagesPage })),
);
const AmcRenewalsPage = lazy(() =>
  import('@/features/amc/AmcRenewalsPage').then((m) => ({ default: m.AmcRenewalsPage })),
);
const AmcReportsPage = lazy(() =>
  import('@/features/amc/AmcReportsPage').then((m) => ({ default: m.AmcReportsPage })),
);
const AmcSettingsPage = lazy(() =>
  import('@/features/amc/AmcSettingsPage').then((m) => ({ default: m.AmcSettingsPage })),
);
const AmcVisitsPage = lazy(() =>
  import('@/features/amc/AmcVisitsPage').then((m) => ({ default: m.AmcVisitsPage })),
);
const AttendancePage = lazy(() =>
  import('@/features/attendance/AttendancePage').then((m) => ({ default: m.AttendancePage })),
);
const HolidaysPage = lazy(() =>
  import('@/features/attendance/HolidaysPage').then((m) => ({ default: m.HolidaysPage })),
);
const LeaveManagementPage = lazy(() =>
  import('@/features/attendance/LeaveManagementPage').then((m) => ({
    default: m.LeaveManagementPage,
  })),
);
const ShiftsPage = lazy(() =>
  import('@/features/attendance/ShiftsPage').then((m) => ({ default: m.ShiftsPage })),
);
const CrmFollowUpsPage = lazy(() =>
  import('@/features/crm/CrmFollowUpsPage').then((m) => ({ default: m.CrmFollowUpsPage })),
);
const CrmLeadsPage = lazy(() =>
  import('@/features/crm/CrmLeadsPage').then((m) => ({ default: m.CrmLeadsPage })),
);
const CrmSourcesPage = lazy(() =>
  import('@/features/crm/CrmSourcesPage').then((m) => ({ default: m.CrmSourcesPage })),
);
const CustomerActivityPage = lazy(() =>
  import('@/features/customers/CustomerActivityPage').then((m) => ({
    default: m.CustomerActivityPage,
  })),
);
const CustomerContactsPage = lazy(() =>
  import('@/features/customers/CustomerContactsPage').then((m) => ({
    default: m.CustomerContactsPage,
  })),
);
const CustomerDashboardPage = lazy(() =>
  import('@/features/customers/CustomerDashboardPage').then((m) => ({
    default: m.CustomerDashboardPage,
  })),
);
const CustomerDocumentsPage = lazy(() =>
  import('@/features/customers/CustomerDocumentsPage').then((m) => ({
    default: m.CustomerDocumentsPage,
  })),
);
const CustomerReportsPage = lazy(() =>
  import('@/features/customers/CustomerReportsPage').then((m) => ({ default: m.CustomerReportsPage })),
);
const CustomerSettingsPage = lazy(() =>
  import('@/features/customers/CustomerSettingsPage').then((m) => ({
    default: m.CustomerSettingsPage,
  })),
);
const CustomersPage = lazy(() =>
  import('@/features/customers/CustomersPage').then((m) => ({ default: m.CustomersPage })),
);
const ElevatorsPage = lazy(() =>
  import('@/features/customers/ElevatorsPage').then((m) => ({ default: m.ElevatorsPage })),
);
const ServiceHistoryPage = lazy(() =>
  import('@/features/customers/ServiceHistoryPage').then((m) => ({ default: m.ServiceHistoryPage })),
);
const SitesPage = lazy(() =>
  import('@/features/customers/SitesPage').then((m) => ({ default: m.SitesPage })),
);
const BusinessAnalyticsPage = lazy(() =>
  import('@/features/dashboard/BusinessAnalyticsPage').then((m) => ({
    default: m.BusinessAnalyticsPage,
  })),
);
const DashboardOverviewPage = lazy(() =>
  import('@/features/dashboard/DashboardOverviewPage').then((m) => ({
    default: m.DashboardOverviewPage,
  })),
);
const CommercialDocumentsPage = lazy(() =>
  import('@/features/documents/CommercialDocumentsPage').then((m) => ({
    default: m.CommercialDocumentsPage,
  })),
);
const DmsDashboardPage = lazy(() =>
  import('@/features/documents/DmsDashboardPage').then((m) => ({ default: m.DmsDashboardPage })),
);
const DmsFoldersCategoriesPage = lazy(() =>
  import('@/features/documents/DmsFoldersCategoriesPage').then((m) => ({
    default: m.DmsFoldersCategoriesPage,
  })),
);
const DmsReportsPage = lazy(() =>
  import('@/features/documents/DmsReportsPage').then((m) => ({ default: m.DmsReportsPage })),
);
const DmsSettingsPage = lazy(() =>
  import('@/features/documents/DmsSettingsPage').then((m) => ({ default: m.DmsSettingsPage })),
);
const DocumentLibraryPage = lazy(() =>
  import('@/features/documents/DocumentLibraryPage').then((m) => ({ default: m.DocumentLibraryPage })),
);
const AccountingLedgersPage = lazy(() =>
  import('@/features/finance/AccountingLedgersPage').then((m) => ({
    default: m.AccountingLedgersPage,
  })),
);
const AccountsPayablePage = lazy(() =>
  import('@/features/finance/AccountsPayablePage').then((m) => ({ default: m.AccountsPayablePage })),
);
const AccountsReceivablePage = lazy(() =>
  import('@/features/finance/AccountsReceivablePage').then((m) => ({
    default: m.AccountsReceivablePage,
  })),
);
const CashBankPage = lazy(() =>
  import('@/features/finance/CashBankPage').then((m) => ({ default: m.CashBankPage })),
);
const CreditDebitNotesPage = lazy(() =>
  import('@/features/finance/CreditDebitNotesPage').then((m) => ({
    default: m.CreditDebitNotesPage,
  })),
);
const ExpensesPage = lazy(() =>
  import('@/features/finance/ExpensesPage').then((m) => ({ default: m.ExpensesPage })),
);
const FinanceBudgetsPage = lazy(() =>
  import('@/features/finance/FinanceBudgetsPage').then((m) => ({ default: m.FinanceBudgetsPage })),
);
const FinanceDashboardPage = lazy(() =>
  import('@/features/finance/FinanceDashboardPage').then((m) => ({
    default: m.FinanceDashboardPage,
  })),
);
const FinanceIncomePage = lazy(() =>
  import('@/features/finance/FinanceIncomePage').then((m) => ({ default: m.FinanceIncomePage })),
);
const FinanceReportsPage = lazy(() =>
  import('@/features/finance/FinanceReportsPage').then((m) => ({ default: m.FinanceReportsPage })),
);
const FinanceSettingsPage = lazy(() =>
  import('@/features/finance/FinanceSettingsPage').then((m) => ({ default: m.FinanceSettingsPage })),
);
const GstTaxPage = lazy(() =>
  import('@/features/finance/GstTaxPage').then((m) => ({ default: m.GstTaxPage })),
);
const OutstandingReportsPage = lazy(() =>
  import('@/features/finance/OutstandingReportsPage').then((m) => ({
    default: m.OutstandingReportsPage,
  })),
);
const PaymentsPage = lazy(() =>
  import('@/features/finance/PaymentsPage').then((m) => ({ default: m.PaymentsPage })),
);
const RecurringTransactionsPage = lazy(() =>
  import('@/features/finance/RecurringTransactionsPage').then((m) => ({
    default: m.RecurringTransactionsPage,
  })),
);
const SalesInvoicesPage = lazy(() =>
  import('@/features/finance/SalesInvoicesPage').then((m) => ({ default: m.SalesInvoicesPage })),
);
const GuidanceDashboardPage = lazy(() =>
  import('@/features/guidance/GuidanceDashboardPage').then((m) => ({ default: m.GuidanceDashboardPage })),
);
const GuidanceModulesDirectoryPage = lazy(() =>
  import('@/features/guidance/GuidanceModulesDirectoryPage').then((m) => ({
    default: m.GuidanceModulesDirectoryPage,
  })),
);
const GuidanceArticleViewerPage = lazy(() =>
  import('@/features/guidance/GuidanceArticleViewerPage').then((m) => ({
    default: m.GuidanceArticleViewerPage,
  })),
);
const GuidanceArticlesFeedPage = lazy(() =>
  import('@/features/guidance/GuidanceArticlesFeedPage').then((m) => ({
    default: m.GuidanceArticlesFeedPage,
  })),
);
const GuidanceFieldDictionaryPage = lazy(() =>
  import('@/features/guidance/GuidanceFieldDictionaryPage').then((m) => ({
    default: m.GuidanceFieldDictionaryPage,
  })),
);
const GuidanceFeaturesPage = lazy(() =>
  import('@/features/guidance/GuidanceFeaturesPage').then((m) => ({
    default: m.GuidanceFeaturesPage,
  })),
);
const GuidanceWorkflowsPage = lazy(() =>
  import('@/features/guidance/GuidanceWorkflowsPage').then((m) => ({
    default: m.GuidanceWorkflowsPage,
  })),
);
const GuidanceConnectionsPage = lazy(() =>
  import('@/features/guidance/GuidanceConnectionsPage').then((m) => ({
    default: m.GuidanceConnectionsPage,
  })),
);
const GuidanceImpactAnalysisPage = lazy(() =>
  import('@/features/guidance/GuidanceImpactAnalysisPage').then((m) => ({
    default: m.GuidanceImpactAnalysisPage,
  })),
);
const GuidanceFaqsPage = lazy(() =>
  import('@/features/guidance/GuidanceFaqsPage').then((m) => ({ default: m.GuidanceFaqsPage })),
);
const GuidanceTroubleshootingPage = lazy(() =>
  import('@/features/guidance/GuidanceTroubleshootingPage').then((m) => ({
    default: m.GuidanceTroubleshootingPage,
  })),
);
const GuidanceGlossaryPage = lazy(() =>
  import('@/features/guidance/GuidanceGlossaryPage').then((m) => ({
    default: m.GuidanceGlossaryPage,
  })),
);
const GuidanceAdminPage = lazy(() =>
  import('@/features/guidance/GuidanceAdminPage').then((m) => ({ default: m.GuidanceAdminPage })),
);
const GuidanceSettingsPage = lazy(() =>
  import('@/features/guidance/GuidanceSettingsPage').then((m) => ({
    default: m.GuidanceSettingsPage,
  })),
);
const DepartmentsPage = lazy(() =>
  import('@/features/hr/DepartmentsPage').then((m) => ({ default: m.DepartmentsPage })),
);
const DesignationsPage = lazy(() =>
  import('@/features/hr/DesignationsPage').then((m) => ({ default: m.DesignationsPage })),
);
const EmployeeAssetsPage = lazy(() =>
  import('@/features/hr/EmployeeAssetsPage').then((m) => ({ default: m.EmployeeAssetsPage })),
);
const EmployeeDocumentsPage = lazy(() =>
  import('@/features/hr/EmployeeDocumentsPage').then((m) => ({
    default: m.EmployeeDocumentsPage,
  })),
);
const EmployeeExitPage = lazy(() =>
  import('@/features/hr/EmployeeExitPage').then((m) => ({ default: m.EmployeeExitPage })),
);
const EmployeesPage = lazy(() =>
  import('@/features/hr/EmployeesPage').then((m) => ({ default: m.EmployeesPage })),
);
const HrDashboardPage = lazy(() =>
  import('@/features/hr/HrDashboardPage').then((m) => ({ default: m.HrDashboardPage })),
);
const HrSettingsPage = lazy(() =>
  import('@/features/hr/HrSettingsPage').then((m) => ({ default: m.HrSettingsPage })),
);
const OnboardingPage = lazy(() =>
  import('@/features/hr/OnboardingPage').then((m) => ({ default: m.OnboardingPage })),
);
const PerformanceManagementPage = lazy(() =>
  import('@/features/hr/PerformanceManagementPage').then((m) => ({
    default: m.PerformanceManagementPage,
  })),
);
const RecruitmentPage = lazy(() =>
  import('@/features/hr/RecruitmentPage').then((m) => ({ default: m.RecruitmentPage })),
);
const TrainingSkillsPage = lazy(() =>
  import('@/features/hr/TrainingSkillsPage').then((m) => ({ default: m.TrainingSkillsPage })),
);
const InventoryAdjustmentsPage = lazy(() =>
  import('@/features/inventory/InventoryAdjustmentsPage').then((m) => ({
    default: m.InventoryAdjustmentsPage,
  })),
);
const InventoryDashboardPage = lazy(() =>
  import('@/features/inventory/InventoryDashboardPage').then((m) => ({
    default: m.InventoryDashboardPage,
  })),
);
const InventoryGrnPage = lazy(() =>
  import('@/features/inventory/InventoryGrnPage').then((m) => ({ default: m.InventoryGrnPage })),
);
const InventoryItemsPage = lazy(() =>
  import('@/features/inventory/InventoryItemsPage').then((m) => ({ default: m.InventoryItemsPage })),
);
const InventoryMaterialIssuesPage = lazy(() =>
  import('@/features/inventory/InventoryMaterialIssuesPage').then((m) => ({
    default: m.InventoryMaterialIssuesPage,
  })),
);
const InventoryMaterialReturnsPage = lazy(() =>
  import('@/features/inventory/InventoryMaterialReturnsPage').then((m) => ({
    default: m.InventoryMaterialReturnsPage,
  })),
);
const InventoryMovementsPage = lazy(() =>
  import('@/features/inventory/InventoryMovementsPage').then((m) => ({
    default: m.InventoryMovementsPage,
  })),
);
const InventoryReportsPage = lazy(() =>
  import('@/features/inventory/InventoryReportsPage').then((m) => ({
    default: m.InventoryReportsPage,
  })),
);
const InventoryReservationsPage = lazy(() =>
  import('@/features/inventory/InventoryReservationsPage').then((m) => ({
    default: m.InventoryReservationsPage,
  })),
);
const InventorySerialBatchPage = lazy(() =>
  import('@/features/inventory/InventorySerialBatchPage').then((m) => ({
    default: m.InventorySerialBatchPage,
  })),
);
const InventorySettingsPage = lazy(() =>
  import('@/features/inventory/InventorySettingsPage').then((m) => ({
    default: m.InventorySettingsPage,
  })),
);
const InventorySetupPage = lazy(() =>
  import('@/features/inventory/InventorySetupPage').then((m) => ({ default: m.InventorySetupPage })),
);
const InventoryStockOverviewPage = lazy(() =>
  import('@/features/inventory/InventoryStockOverviewPage').then((m) => ({
    default: m.InventoryStockOverviewPage,
  })),
);
const InventoryToolsPage = lazy(() =>
  import('@/features/inventory/InventoryToolsPage').then((m) => ({ default: m.InventoryToolsPage })),
);
const InventoryTransfersPage = lazy(() =>
  import('@/features/inventory/InventoryTransfersPage').then((m) => ({
    default: m.InventoryTransfersPage,
  })),
);
const ModuleRoutePage = lazy(() =>
  import('@/features/modules/ModuleRoutePage').then((m) => ({ default: m.ModuleRoutePage })),
);
const NotificationDashboardPage = lazy(() =>
  import('@/features/notifications/NotificationDashboardPage').then((m) => ({
    default: m.NotificationDashboardPage,
  })),
);
const NotificationDeliveryLogsPage = lazy(() =>
  import('@/features/notifications/NotificationDeliveryLogsPage').then((m) => ({
    default: m.NotificationDeliveryLogsPage,
  })),
);
const NotificationReportsPage = lazy(() =>
  import('@/features/notifications/NotificationReportsPage').then((m) => ({
    default: m.NotificationReportsPage,
  })),
);
const NotificationRulesPage = lazy(() =>
  import('@/features/notifications/NotificationRulesPage').then((m) => ({
    default: m.NotificationRulesPage,
  })),
);
const NotificationSchedulesPage = lazy(() =>
  import('@/features/notifications/NotificationSchedulesPage').then((m) => ({
    default: m.NotificationSchedulesPage,
  })),
);
const NotificationSettingsPage = lazy(() =>
  import('@/features/notifications/NotificationSettingsPage').then((m) => ({
    default: m.NotificationSettingsPage,
  })),
);
const NotificationTemplatesPage = lazy(() =>
  import('@/features/notifications/NotificationTemplatesPage').then((m) => ({
    default: m.NotificationTemplatesPage,
  })),
);
const NotificationsPage = lazy(() =>
  import('@/features/notifications/NotificationsPage').then((m) => ({ default: m.NotificationsPage })),
);
const AdvancesLoansPage = lazy(() =>
  import('@/features/payroll/AdvancesLoansPage').then((m) => ({ default: m.AdvancesLoansPage })),
);
const MonthlyPayrollPage = lazy(() =>
  import('@/features/payroll/MonthlyPayrollPage').then((m) => ({ default: m.MonthlyPayrollPage })),
);
const PayslipsPage = lazy(() =>
  import('@/features/payroll/PayslipsPage').then((m) => ({ default: m.PayslipsPage })),
);
const SalaryStructuresPage = lazy(() =>
  import('@/features/payroll/SalaryStructuresPage').then((m) => ({
    default: m.SalaryStructuresPage,
  })),
);
const GoodsReceiptsPage = lazy(() =>
  import('@/features/purchases/GoodsReceiptsPage').then((m) => ({ default: m.GoodsReceiptsPage })),
);
const PurchaseApprovalsPage = lazy(() =>
  import('@/features/purchases/PurchaseApprovalsPage').then((m) => ({
    default: m.PurchaseApprovalsPage,
  })),
);
const PurchaseBudgetsPage = lazy(() =>
  import('@/features/purchases/PurchaseBudgetsPage').then((m) => ({ default: m.PurchaseBudgetsPage })),
);
const PurchaseDashboardPage = lazy(() =>
  import('@/features/purchases/PurchaseDashboardPage').then((m) => ({
    default: m.PurchaseDashboardPage,
  })),
);
const PurchaseOrdersPage = lazy(() =>
  import('@/features/purchases/PurchaseOrdersPage').then((m) => ({ default: m.PurchaseOrdersPage })),
);
const PurchaseReportsPage = lazy(() =>
  import('@/features/purchases/PurchaseReportsPage').then((m) => ({ default: m.PurchaseReportsPage })),
);
const PurchaseRequestsPage = lazy(() =>
  import('@/features/purchases/PurchaseRequestsPage').then((m) => ({
    default: m.PurchaseRequestsPage,
  })),
);
const PurchaseRfqsPage = lazy(() =>
  import('@/features/purchases/PurchaseRfqsPage').then((m) => ({ default: m.PurchaseRfqsPage })),
);
const PurchaseSettingsPage = lazy(() =>
  import('@/features/purchases/PurchaseSettingsPage').then((m) => ({
    default: m.PurchaseSettingsPage,
  })),
);
const QuotationComparisonPage = lazy(() =>
  import('@/features/purchases/QuotationComparisonPage').then((m) => ({
    default: m.QuotationComparisonPage,
  })),
);
const SupplierInvoicesReturnsPage = lazy(() =>
  import('@/features/purchases/SupplierInvoicesReturnsPage').then((m) => ({
    default: m.SupplierInvoicesReturnsPage,
  })),
);
const SupplierPerformancePage = lazy(() =>
  import('@/features/purchases/SupplierPerformancePage').then((m) => ({
    default: m.SupplierPerformancePage,
  })),
);
const SupplierQuotationsPage = lazy(() =>
  import('@/features/purchases/SupplierQuotationsPage').then((m) => ({
    default: m.SupplierQuotationsPage,
  })),
);
const SuppliersPage = lazy(() =>
  import('@/features/purchases/SuppliersPage').then((m) => ({ default: m.SuppliersPage })),
);
const CeoReportsPage = lazy(() =>
  import('@/features/reports/CeoReportsPage').then((m) => ({ default: m.CeoReportsPage })),
);
const CustomReportBuilderPage = lazy(() =>
  import('@/features/reports/CustomReportBuilderPage').then((m) => ({
    default: m.CustomReportBuilderPage,
  })),
);
const ExportHistoryPage = lazy(() =>
  import('@/features/reports/ExportHistoryPage').then((m) => ({ default: m.ExportHistoryPage })),
);
const ModuleReportsHubPage = lazy(() =>
  import('@/features/reports/ModuleReportsHubPage').then((m) => ({
    default: m.ModuleReportsHubPage,
  })),
);
const OperationalReportPage = lazy(() =>
  import('@/features/reports/OperationalReportPage').then((m) => ({
    default: m.OperationalReportPage,
  })),
);
const ReportDashboardPage = lazy(() =>
  import('@/features/reports/ReportDashboardPage').then((m) => ({ default: m.ReportDashboardPage })),
);
const ReportHistoryPage = lazy(() =>
  import('@/features/reports/ReportHistoryPage').then((m) => ({ default: m.ReportHistoryPage })),
);
const ReportLibraryPage = lazy(() =>
  import('@/features/reports/ReportLibraryPage').then((m) => ({ default: m.ReportLibraryPage })),
);
const ReportSettingsPage = lazy(() =>
  import('@/features/reports/ReportSettingsPage').then((m) => ({ default: m.ReportSettingsPage })),
);
const ReportViewerPage = lazy(() =>
  import('@/features/reports/ReportViewerPage').then((m) => ({ default: m.ReportViewerPage })),
);
const ScheduledReportsPage = lazy(() =>
  import('@/features/reports/ScheduledReportsPage').then((m) => ({
    default: m.ScheduledReportsPage,
  })),
);
const SharedReportsPage = lazy(() =>
  import('@/features/reports/SharedReportsPage').then((m) => ({ default: m.SharedReportsPage })),
);
const TasksPage = lazy(() =>
  import('@/features/tasks/TasksPage').then((m) => ({ default: m.TasksPage })),
);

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
  '/guidance/dashboard',
  '/guidance/modules',
  '/guidance/guides',
  '/guidance/fields',
  '/guidance/features',
  '/guidance/workflows',
  '/guidance/connections',
  '/guidance/impact',
  '/guidance/tutorials',
  '/guidance/faqs',
  '/guidance/troubleshooting',
  '/guidance/glossary',
  '/guidance/recent',
  '/guidance/favorites',
  '/guidance/admin',
  '/guidance/settings',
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
    <Suspense fallback={<PageLoadingState rows={6} />}>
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
          <Route path="/guidance" element={<Navigate to="/guidance/dashboard" replace />} />
          <Route
            path="/guidance/dashboard"
            element={
              <RequirePermission permission="guidance.read">
                <GuidanceDashboardPage />
              </RequirePermission>
            }
          />
          <Route
            path="/guidance/modules"
            element={
              <RequirePermission permission="guidance.read">
                <GuidanceModulesDirectoryPage />
              </RequirePermission>
            }
          />
          <Route
            path="/guidance/guides"
            element={
              <RequirePermission permission="guidance.read">
                <GuidanceArticleViewerPage />
              </RequirePermission>
            }
          />
          <Route
            path="/guidance/guides/:slug"
            element={
              <RequirePermission permission="guidance.read">
                <GuidanceArticleViewerPage />
              </RequirePermission>
            }
          />
          <Route
            path="/guidance/fields"
            element={
              <RequirePermission permission="guidance.read">
                <GuidanceFieldDictionaryPage />
              </RequirePermission>
            }
          />
          <Route
            path="/guidance/features"
            element={
              <RequirePermission permission="guidance.read">
                <GuidanceFeaturesPage />
              </RequirePermission>
            }
          />
          <Route
            path="/guidance/workflows"
            element={
              <RequirePermission permission="guidance.read">
                <GuidanceWorkflowsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/guidance/connections"
            element={
              <RequirePermission permission="guidance.read">
                <GuidanceConnectionsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/guidance/impact"
            element={
              <RequirePermission permission="guidance.read">
                <GuidanceImpactAnalysisPage />
              </RequirePermission>
            }
          />
          <Route
            path="/guidance/tutorials"
            element={
              <RequirePermission permission="guidance.read">
                <GuidanceArticlesFeedPage mode="tutorials" />
              </RequirePermission>
            }
          />
          <Route
            path="/guidance/faqs"
            element={
              <RequirePermission permission="guidance.read">
                <GuidanceFaqsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/guidance/troubleshooting"
            element={
              <RequirePermission permission="guidance.read">
                <GuidanceTroubleshootingPage />
              </RequirePermission>
            }
          />
          <Route
            path="/guidance/glossary"
            element={
              <RequirePermission permission="guidance.read">
                <GuidanceGlossaryPage />
              </RequirePermission>
            }
          />
          <Route
            path="/guidance/recent"
            element={
              <RequirePermission permission="guidance.read">
                <GuidanceArticlesFeedPage mode="recent" />
              </RequirePermission>
            }
          />
          <Route
            path="/guidance/favorites"
            element={
              <RequirePermission permission="guidance.read">
                <GuidanceArticlesFeedPage mode="favorites" />
              </RequirePermission>
            }
          />
          <Route
            path="/guidance/admin"
            element={
              <RequirePermission permission="guidance.manage">
                <GuidanceAdminPage />
              </RequirePermission>
            }
          />
          <Route
            path="/guidance/settings"
            element={
              <RequirePermission permission="guidance.settings.manage">
                <GuidanceSettingsPage />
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
    </Suspense>
  );
}
