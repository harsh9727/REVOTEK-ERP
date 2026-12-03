import { z } from 'zod';

export const RECORD_EXPORT_ENTITIES = [
  'employee',
  'department',
  'designation',
  'employee_document',
  'attendance',
  'leave_request',
  'leave_type',
  'holiday',
  'shift',
  'candidate',
  'job_opening',
  'interview',
  'performance_review',
  'goal',
  'training_program',
  'training_enrollment',
  'asset_allocation',
  'employee_exit',
  'salary_structure',
  'payroll_run',
  'payslip',
  'advance_loan',
  'task',
  'lead',
  'customer',
  'site',
  'elevator',
  'service_history',
  'commercial_document',
  'amc_contract',
  'amc_visit',
  'inventory_item',
  'stock_movement',
  'supplier',
  'purchase_request',
  'purchase_rfq',
  'quotation_comparison',
  'purchase_order',
  'goods_receipt',
  'supplier_invoice',
  'purchase_return',
  'expense',
  'customer_payment',
  'supplier_payment',
  'audit_log',
] as const;

export type RecordExportEntityType = (typeof RECORD_EXPORT_ENTITIES)[number];

export const recordExportParamsSchema = z.object({
  entityType: z.enum(RECORD_EXPORT_ENTITIES),
  id: z.string().uuid('Invalid record identifier'),
});

export interface RecordExportField {
  label: string;
  value: string;
}

export interface RecordExportSection {
  title: string;
  fields: RecordExportField[];
}

export interface RecordExportTable {
  title: string;
  sheetName: string;
  columns: Array<{ header: string; key: string }>;
  rows: Array<Record<string, string | number>>;
}

export interface RecordExportCompanyMeta {
  name: string;
  legalName?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  gstin?: string | null;
}

export interface RecordExportDocument {
  entityType: RecordExportEntityType;
  entityId: string;
  filenameBase: string;
  title: string;
  subtitle?: string;
  generatedAt: string;
  company: RecordExportCompanyMeta;
  sections: RecordExportSection[];
  tables: RecordExportTable[];
  securityNotice?: string;
}
