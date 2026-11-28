export const BRAND_COLORS = {
  primaryBlue: '#123B70',
  secondaryGray: '#64748B',
  darkBlack: '#111827',
  white: '#FFFFFF',
  lightBackground: '#F8FAFC',
  border: '#E2E8F0',
  success: '#16A34A',
  warning: '#D97706',
  danger: '#DC2626',
  info: '#0284C7',
} as const;

export const APP_CONSTANTS = {
  companyName: 'Revotek Elevators',
  productName: 'Revotek Elevators ERP',
  apiBasePath: '/api/v1',
  timezone: 'Asia/Kolkata',
  defaultPageSize: 25,
  pageSizeOptions: [10, 25, 50, 100] as const,
  maxPageSize: 100,
} as const;
