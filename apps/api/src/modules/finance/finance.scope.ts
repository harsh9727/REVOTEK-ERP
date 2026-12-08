import type { AuthContext } from '../auth/auth.context.js';

export interface FinanceAccessScope {
  userId: string;
  isSuperAdmin: boolean;
  hasFullFinanceRead: boolean;
  hasFullExpenseRead: boolean;
  canViewDashboard: boolean;
  canViewBankDetails: boolean;
  canManageSettings: boolean;
  canApprove: boolean;
  canManageJournals: boolean;
  canExport: boolean;
}

const PRIVILEGED_ROLES = new Set(['ceo_super_admin', 'finance_manager', 'accountant', 'system_admin']);
const FULL_EXPENSE_READ_ROLES = new Set([
  'ceo_super_admin',
  'super_admin',
  'system_admin',
  'admin',
  'finance_manager',
  'accountant',
  'accounts_manager',
  'readonly_user',
]);

function hasAny(perms: Set<string>, codes: string[]): boolean {
  return codes.some((c) => perms.has(c));
}

export function resolveFinanceScope(auth: AuthContext): FinanceAccessScope {
  const perms = new Set(auth.permissions);
  const roleCodes = new Set(auth.roles.map((r) => r.code));
  const isSuperAdmin = roleCodes.has('ceo_super_admin') || perms.has('*');
  const canApprove =
    isSuperAdmin || hasAny(perms, ['finance.approval.decide', 'expenses.approve']);
  const hasFullExpenseRead =
    isSuperAdmin ||
    canApprove ||
    perms.has('finance.read') ||
    Array.from(roleCodes).some((r) => FULL_EXPENSE_READ_ROLES.has(r));

  return {
    userId: auth.user.id,
    isSuperAdmin,
    hasFullFinanceRead:
      isSuperAdmin || hasAny(perms, ['finance.read', 'expenses.read', 'payments.read']),
    hasFullExpenseRead,
    canViewDashboard:
      isSuperAdmin ||
      hasAny(perms, ['finance.dashboard.view', 'finance.read', 'dashboard.read']),
    canViewBankDetails:
      isSuperAdmin ||
      perms.has('finance.account.bank_details') ||
      Array.from(roleCodes).some((r) => PRIVILEGED_ROLES.has(r)),
    canManageSettings:
      isSuperAdmin || hasAny(perms, ['finance.settings.manage', 'settings.update']),
    canApprove,
    canManageJournals:
      isSuperAdmin || hasAny(perms, ['finance.journal.manage', 'expenses.approve']),
    canExport: isSuperAdmin || hasAny(perms, ['finance.export', 'reports.read']),
  };
}
