export const DMS_RELATED_MODULES = [
  'hr',
  'employee',
  'customer',
  'site',
  'building',
  'elevator',
  'amc',
  'sales',
  'finance',
  'purchase',
  'inventory',
  'service',
  'legal',
  'company',
  'other',
] as const;
export type DmsRelatedModule = (typeof DMS_RELATED_MODULES)[number];

export const DMS_DOCUMENT_STATUSES = [
  'draft',
  'pending_approval',
  'approved',
  'rejected',
  'changes_requested',
  'archived',
] as const;
export type DmsDocumentStatus = (typeof DMS_DOCUMENT_STATUSES)[number];

export const DMS_VERSION_STATUSES = ['active', 'superseded', 'restored'] as const;
export type DmsVersionStatus = (typeof DMS_VERSION_STATUSES)[number];

export const DMS_APPROVAL_ACTIONS = [
  'submitted',
  'approved',
  'rejected',
  'changes_requested',
  'resubmitted',
] as const;
export type DmsApprovalAction = (typeof DMS_APPROVAL_ACTIONS)[number];

export const DMS_GRANTEE_TYPES = [
  'employee',
  'user',
  'department',
  'role',
  'designation',
] as const;
export type DmsGranteeType = (typeof DMS_GRANTEE_TYPES)[number];

export const DMS_QUICK_VIEWS = [
  'all',
  'my',
  'recent',
  'shared',
  'pending_approvals',
  'expiring',
  'expired',
  'archived',
  'favorites',
] as const;
export type DmsQuickView = (typeof DMS_QUICK_VIEWS)[number];

export const DMS_REPORT_TYPES = [
  'document_register',
  'category_wise',
  'employee_wise',
  'customer_wise',
  'expiry_report',
  'approval_report',
  'storage_report',
] as const;
export type DmsReportType = (typeof DMS_REPORT_TYPES)[number];

export const DMS_DEFAULT_CATEGORIES = [
  { code: 'HR', name: 'HR Documents', icon: 'Users', approvalRequired: true, expiryTracking: false, retentionDays: 2555 },
  { code: 'EMP', name: 'Employee Documents', icon: 'IdCard', approvalRequired: true, expiryTracking: true, retentionDays: 2555 },
  { code: 'CUST', name: 'Customer Documents', icon: 'Building2', approvalRequired: false, expiryTracking: true, retentionDays: 2555 },
  { code: 'SITE', name: 'Site / Building Documents', icon: 'MapPin', approvalRequired: false, expiryTracking: false, retentionDays: 3650 },
  { code: 'ELV', name: 'Elevator Documents', icon: 'ArrowUpDown', approvalRequired: false, expiryTracking: true, retentionDays: 3650 },
  { code: 'AMC', name: 'AMC / Contract Documents', icon: 'FileCheck', approvalRequired: true, expiryTracking: true, retentionDays: 3650 },
  { code: 'SALES', name: 'Sales Documents', icon: 'Briefcase', approvalRequired: false, expiryTracking: false, retentionDays: 2555 },
  { code: 'FIN', name: 'Finance Documents', icon: 'IndianRupee', approvalRequired: true, expiryTracking: false, retentionDays: 2920 },
  { code: 'PUR', name: 'Purchase Documents', icon: 'ShoppingCart', approvalRequired: false, expiryTracking: false, retentionDays: 2920 },
  { code: 'INV', name: 'Inventory Documents', icon: 'Package', approvalRequired: false, expiryTracking: false, retentionDays: 1825 },
  { code: 'SRV', name: 'Service Documents', icon: 'Wrench', approvalRequired: false, expiryTracking: false, retentionDays: 2555 },
  { code: 'LEGAL', name: 'Legal Documents', icon: 'Scale', approvalRequired: true, expiryTracking: true, retentionDays: 3650 },
  { code: 'COMP', name: 'Company Documents', icon: 'ShieldCheck', approvalRequired: true, expiryTracking: true, retentionDays: 3650 },
  { code: 'OTHER', name: 'Other Documents', icon: 'FileText', approvalRequired: false, expiryTracking: false, retentionDays: 1825 },
] as const;
