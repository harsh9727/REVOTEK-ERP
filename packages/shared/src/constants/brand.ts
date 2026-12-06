export const APP_CONSTANTS = {
  companyName: 'Revotek Elevators',
  productName: 'Revotek Elevators ERP',
  apiBasePath: '/api/v1',
  timezone: 'Asia/Kolkata',
  defaultPageSize: 25,
  pageSizeOptions: [10, 25, 50, 100] as const,
  maxPageSize: 100,
} as const;
