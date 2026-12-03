export const CUSTOMER_TYPES = [
  'builder',
  'society',
  'commercial',
  'hospital',
  'hotel',
  'office',
  'shopping_mall',
  'industrial',
  'government',
  'individual',
  'other',
] as const;
export type CustomerType = (typeof CUSTOMER_TYPES)[number];

export const CUSTOMER_STATUSES = ['potential', 'active', 'inactive', 'on_hold', 'blacklisted'] as const;
export type CustomerStatus = (typeof CUSTOMER_STATUSES)[number];

export const CUSTOMER_ADDRESS_TYPES = ['billing', 'communication', 'registered', 'branch'] as const;
export type CustomerAddressType = (typeof CUSTOMER_ADDRESS_TYPES)[number];

export const CUSTOMER_DOCUMENT_CATEGORIES = [
  'agreement',
  'amc_contract',
  'gst_certificate',
  'pan_document',
  'purchase_order',
  'work_order',
  'technical_doc',
  'site_photo',
  'elevator_doc',
  'inspection_report',
  'other',
] as const;
export type CustomerDocumentCategory = (typeof CUSTOMER_DOCUMENT_CATEGORIES)[number];

export const CUSTOMER_DOCUMENT_STATUSES = ['active', 'expired', 'archived'] as const;
export type CustomerDocumentStatus = (typeof CUSTOMER_DOCUMENT_STATUSES)[number];

export const CUSTOMER_DASHBOARD_PRESETS = [
  'today',
  'yesterday',
  'week',
  'month',
  'quarter',
  'year',
  'custom',
] as const;
export type CustomerDashboardPreset = (typeof CUSTOMER_DASHBOARD_PRESETS)[number];

export const CUSTOMER_REPORT_TYPES = [
  'customer_master',
  'active_customers',
  'inactive_customers',
  'potential_customers',
  'customer_type_summary',
  'city_wise_customers',
  'state_wise_customers',
  'new_registrations',
  'customer_sites',
  'site_wise_elevators',
  'customer_site_summary',
  'site_status_report',
  'customer_elevators',
  'elevator_status_report',
  'brand_wise_elevators',
  'customer_elevator_summary',
  'active_amc_customers',
  'expired_amc_customers',
  'upcoming_amc_renewals',
  'customers_without_amc',
  'customer_sales',
  'customer_outstanding',
  'customer_payment_history',
  'customer_invoices',
  'customer_complaints',
  'customer_service_history',
  'pending_complaints',
  'customer_technician_visits',
] as const;
export type CustomerReportType = (typeof CUSTOMER_REPORT_TYPES)[number];

export const ELEVATOR_TYPES = ['passenger', 'goods', 'hospital', 'capsule', 'dumbwaiter'] as const;
export type ElevatorType = (typeof ELEVATOR_TYPES)[number];

export const ELEVATOR_DRIVE_TYPES = ['traction', 'mrl', 'hydraulic'] as const;
export type ElevatorDriveType = (typeof ELEVATOR_DRIVE_TYPES)[number];

export const ELEVATOR_STATUSES = [
  'operational',
  'under_maintenance',
  'breakdown',
  'modernizing',
  'decommissioned',
] as const;
export type ElevatorStatus = (typeof ELEVATOR_STATUSES)[number];
