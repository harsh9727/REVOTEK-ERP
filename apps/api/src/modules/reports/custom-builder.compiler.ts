import type {
  BuilderDataSourceMeta,
  CustomReportDefinition,
  ReportColumnMeta,
  ReportExecuteInput,
} from '@revotek/shared';
import { BadRequestError, ForbiddenError } from '../../shared/errors/app-error.js';
import type { AuthContext } from '../auth/auth.context.js';
import { runHrWorkforceAdapter } from './adapters/hr-workforce.adapter.js';
import { runOperationsCrmAdapter } from './adapters/operations-crm.adapter.js';
import { runSupplyFinanceGovAdapter } from './adapters/supply-finance-gov.adapter.js';
import { applyReportTransforms, type AdapterRow } from './report-filter.utils.js';
import { isSuperAdminAuth, type ReportExecutionSecurityContext } from './report-scope.guard.js';

interface InternalBuilderSource extends BuilderDataSourceMeta {
  adapterKey: string;
}

export const ALLOWED_BUILDER_SOURCES: InternalBuilderSource[] = [
  {
    key: 'employees',
    adapterKey: 'hr.employee_master',
    module: 'hr',
    label: 'Employees Directory',
    description: 'Active and historical workforce records with department and designation attributes.',
    requiredPermissions: ['employees.read'],
    allowedJoins: [{ key: 'department', label: 'Department', description: 'Join department name' }],
    fields: [
      { key: 'employeeCode', label: 'Employee Code', description: 'Unique employee ID', type: 'text', format: 'text', aggregatable: false, groupable: false },
      { key: 'fullName', label: 'Full Name', description: 'Employee full name', type: 'text', format: 'text', aggregatable: false, groupable: false },
      { key: 'departmentName', label: 'Department', description: 'Assigned department', type: 'text', format: 'text', aggregatable: false, groupable: true },
      { key: 'designationName', label: 'Designation', description: 'Job title', type: 'text', format: 'text', aggregatable: false, groupable: true },
      { key: 'employmentType', label: 'Employment Type', description: 'Permanent / Contract / Intern', type: 'enum', format: 'text', aggregatable: false, groupable: true },
      { key: 'employmentStatus', label: 'Status', description: 'Active / Inactive / Resigned', type: 'enum', format: 'badge', aggregatable: false, groupable: true },
      { key: 'joiningDate', label: 'Joining Date', description: 'Date of joining', type: 'date', format: 'date', aggregatable: false, groupable: true },
      { key: 'workLocation', label: 'Work Location', description: 'Assigned base city', type: 'text', format: 'text', aggregatable: false, groupable: true },
    ],
  },
  {
    key: 'attendance',
    adapterKey: 'attendance.daily',
    module: 'attendance',
    label: 'Daily Attendance Register',
    description: 'Check-in, work minutes, late arrival, early exit, and overtime logs.',
    requiredPermissions: ['attendance.read'],
    allowedJoins: [{ key: 'shift', label: 'Shift', description: 'Assigned work shift' }],
    fields: [
      { key: 'attendanceDate', label: 'Attendance Date', description: 'Work date', type: 'date', format: 'date', aggregatable: false, groupable: true },
      { key: 'employeeCode', label: 'Employee Code', description: 'Employee code', type: 'text', format: 'text', aggregatable: false, groupable: false },
      { key: 'employeeName', label: 'Employee Name', description: 'Full name', type: 'text', format: 'text', aggregatable: false, groupable: true },
      { key: 'departmentName', label: 'Department', description: 'Department', type: 'text', format: 'text', aggregatable: false, groupable: true },
      { key: 'shiftName', label: 'Shift', description: 'Shift name', type: 'text', format: 'text', aggregatable: false, groupable: true },
      { key: 'status', label: 'Status', description: 'Present / Absent / Late / Half Day', type: 'enum', format: 'badge', aggregatable: false, groupable: true },
      { key: 'workMinutes', label: 'Work Minutes', description: 'Worked duration in minutes', type: 'number', format: 'number', aggregatable: true, groupable: false },
      { key: 'lateMinutes', label: 'Late Minutes', description: 'Late arrival duration', type: 'number', format: 'number', aggregatable: true, groupable: false },
      { key: 'overtimeMinutes', label: 'Overtime Minutes', description: 'Overtime worked', type: 'number', format: 'number', aggregatable: true, groupable: false },
    ],
  },
  {
    key: 'leave_requests',
    adapterKey: 'leave.history',
    module: 'leave',
    label: 'Leave Requests Register',
    description: 'Submitted, approved, and pending employee leave applications.',
    requiredPermissions: ['leave.read'],
    allowedJoins: [],
    fields: [
      { key: 'employeeCode', label: 'Employee Code', description: 'Employee code', type: 'text', format: 'text', aggregatable: false, groupable: false },
      { key: 'employeeName', label: 'Employee Name', description: 'Applicant name', type: 'text', format: 'text', aggregatable: false, groupable: true },
      { key: 'leaveTypeName', label: 'Leave Type', description: 'Casual / Sick / Earned', type: 'text', format: 'text', aggregatable: false, groupable: true },
      { key: 'startDate', label: 'Start Date', description: 'Leave start date', type: 'date', format: 'date', aggregatable: false, groupable: true },
      { key: 'endDate', label: 'End Date', description: 'Leave end date', type: 'date', format: 'date', aggregatable: false, groupable: false },
      { key: 'daysCount', label: 'Days Count', description: 'Total leave days', type: 'number', format: 'number', aggregatable: true, groupable: false },
      { key: 'status', label: 'Approval Status', description: 'Pending / Approved / Rejected', type: 'enum', format: 'badge', aggregatable: false, groupable: true },
    ],
  },
  {
    key: 'payroll',
    adapterKey: 'payroll.register',
    module: 'payroll',
    label: 'Payroll Register (Restricted)',
    description: 'Monthly salary earnings, statutory deductions, and net payable amounts.',
    requiredPermissions: ['payroll.read'],
    allowedJoins: [],
    fields: [
      { key: 'payslipNumber', label: 'Payslip #', description: 'Unique payslip ID', type: 'text', format: 'text', aggregatable: false, groupable: false },
      { key: 'payrollMonth', label: 'Payroll Month', description: 'YYYY-MM', type: 'text', format: 'text', aggregatable: false, groupable: true },
      { key: 'employeeName', label: 'Employee Name', description: 'Employee name', type: 'text', format: 'text', aggregatable: false, groupable: false },
      { key: 'departmentName', label: 'Department', description: 'Department', type: 'text', format: 'text', aggregatable: false, groupable: true },
      { key: 'payableDays', label: 'Payable Days', description: 'Paid calendar days', type: 'number', format: 'number', aggregatable: true, groupable: false },
      { key: 'earnedGrossPay', label: 'Gross Pay', description: 'Total gross salary', type: 'currency', format: 'currency', aggregatable: true, groupable: false, isConfidential: true },
      { key: 'totalDeductions', label: 'Deductions', description: 'Statutory + Advance deductions', type: 'currency', format: 'currency', aggregatable: true, groupable: false, isConfidential: true },
      { key: 'netPayable', label: 'Net Payable', description: 'Net salary paid', type: 'currency', format: 'currency', aggregatable: true, groupable: false, isConfidential: true },
    ],
  },
  {
    key: 'tasks',
    adapterKey: 'tasks.all',
    module: 'tasks',
    label: 'Operational Tasks',
    description: 'Assigned tasks across installations, field visits, AMC, and office teams.',
    requiredPermissions: ['tasks.read'],
    allowedJoins: [],
    fields: [
      { key: 'taskNumber', label: 'Task #', description: 'Task number', type: 'text', format: 'text', aggregatable: false, groupable: false },
      { key: 'title', label: 'Title', description: 'Task title', type: 'text', format: 'text', aggregatable: false, groupable: false },
      { key: 'taskCategory', label: 'Category', description: 'Task category', type: 'enum', format: 'text', aggregatable: false, groupable: true },
      { key: 'priority', label: 'Priority', description: 'Urgent / High / Medium / Low', type: 'enum', format: 'badge', aggregatable: false, groupable: true },
      { key: 'status', label: 'Status', description: 'Task status', type: 'enum', format: 'badge', aggregatable: false, groupable: true },
      { key: 'dueDate', label: 'Due Date', description: 'Target due date', type: 'date', format: 'date', aggregatable: false, groupable: true },
      { key: 'daysOverdue', label: 'Days Overdue', description: 'Overdue days count', type: 'number', format: 'number', aggregatable: true, groupable: false },
      { key: 'actualMinutes', label: 'Site Minutes', description: 'Logged site duration', type: 'number', format: 'number', aggregatable: true, groupable: false },
      { key: 'siteName', label: 'Site', description: 'Site name', type: 'text', format: 'text', aggregatable: false, groupable: true },
    ],
  },
  {
    key: 'crm_leads',
    adapterKey: 'crm.leads',
    module: 'crm',
    label: 'CRM Sales Leads',
    description: 'Lead pipeline, estimated deal value, owner, and conversion status.',
    requiredPermissions: ['crm.read'],
    allowedJoins: [],
    fields: [
      { key: 'leadNumber', label: 'Lead #', description: 'Lead number', type: 'text', format: 'text', aggregatable: false, groupable: false },
      { key: 'contactName', label: 'Contact Name', description: 'Lead contact', type: 'text', format: 'text', aggregatable: false, groupable: false },
      { key: 'companyName', label: 'Company', description: 'Customer company', type: 'text', format: 'text', aggregatable: false, groupable: false },
      { key: 'stage', label: 'Stage', description: 'Pipeline stage', type: 'enum', format: 'badge', aggregatable: false, groupable: true },
      { key: 'estimatedValue', label: 'Estimated Value', description: 'Deal value', type: 'currency', format: 'currency', aggregatable: true, groupable: false },
      { key: 'ownerName', label: 'Sales Owner', description: 'Assigned sales executive', type: 'text', format: 'text', aggregatable: false, groupable: true },
    ],
  },
  {
    key: 'amc_contracts',
    adapterKey: 'amc.all',
    module: 'amc',
    label: 'AMC Contracts Portfolio',
    description: 'Elevator maintenance contracts, dates, status, and contract valuation.',
    requiredPermissions: ['amc.read'],
    allowedJoins: [{ key: 'customer', label: 'Customer', description: 'Customer company' }],
    fields: [
      { key: 'contractNumber', label: 'Contract #', description: 'AMC contract number', type: 'text', format: 'text', aggregatable: false, groupable: false },
      { key: 'customerName', label: 'Customer', description: 'Customer company', type: 'text', format: 'text', aggregatable: false, groupable: true },
      { key: 'siteName', label: 'Site', description: 'Site / Building', type: 'text', format: 'text', aggregatable: false, groupable: true },
      { key: 'startDate', label: 'Start Date', description: 'Contract start', type: 'date', format: 'date', aggregatable: false, groupable: true },
      { key: 'endDate', label: 'End Date', description: 'Contract expiry', type: 'date', format: 'date', aggregatable: false, groupable: false },
      { key: 'daysRemaining', label: 'Days Remaining', description: 'Days until expiry', type: 'number', format: 'number', aggregatable: true, groupable: false },
      { key: 'contractValue', label: 'Contract Value', description: 'Annual contract value', type: 'currency', format: 'currency', aggregatable: true, groupable: false },
      { key: 'status', label: 'Status', description: 'Active / Expired / Pending', type: 'enum', format: 'badge', aggregatable: false, groupable: true },
    ],
  },
  {
    key: 'service_complaints',
    adapterKey: 'complaints.all',
    module: 'service',
    label: 'Service Complaints & Breakdowns',
    description: 'Customer elevator complaints, SLA priorities, technicians, and resolution hours.',
    requiredPermissions: ['service.read'],
    allowedJoins: [],
    fields: [
      { key: 'complaintNumber', label: 'Complaint #', description: 'Ticket ID', type: 'text', format: 'text', aggregatable: false, groupable: false },
      { key: 'customerName', label: 'Customer', description: 'Customer name', type: 'text', format: 'text', aggregatable: false, groupable: true },
      { key: 'siteName', label: 'Site', description: 'Site name', type: 'text', format: 'text', aggregatable: false, groupable: true },
      { key: 'priority', label: 'Priority', description: 'Severity level', type: 'enum', format: 'badge', aggregatable: false, groupable: true },
      { key: 'status', label: 'Status', description: 'Resolution state', type: 'enum', format: 'badge', aggregatable: false, groupable: true },
      { key: 'technicianName', label: 'Technician', description: 'Assigned engineer', type: 'text', format: 'text', aggregatable: false, groupable: true },
      { key: 'resolutionHours', label: 'Resolution Hours', description: 'Hours taken to resolve', type: 'number', format: 'number', aggregatable: true, groupable: false },
    ],
  },
  {
    key: 'inventory_stock',
    adapterKey: 'inventory.valuation',
    module: 'inventory',
    label: 'Inventory Valuation & Stock',
    description: 'Warehouse-wise stock on hand and spare parts inventory value.',
    requiredPermissions: ['inventory.read'],
    allowedJoins: [],
    fields: [
      { key: 'sku', label: 'SKU', description: 'Item SKU', type: 'text', format: 'text', aggregatable: false, groupable: false },
      { key: 'itemName', label: 'Item Name', description: 'Item title', type: 'text', format: 'text', aggregatable: false, groupable: true },
      { key: 'warehouseName', label: 'Warehouse', description: 'Storage location', type: 'text', format: 'text', aggregatable: false, groupable: true },
      { key: 'quantityOnHand', label: 'Qty On Hand', description: 'Available stock qty', type: 'number', format: 'number', aggregatable: true, groupable: false },
      { key: 'totalValue', label: 'Stock Value', description: 'Valuation amount', type: 'currency', format: 'currency', aggregatable: true, groupable: false },
    ],
  },
  {
    key: 'purchase_orders',
    adapterKey: 'purchases.orders',
    module: 'purchases',
    label: 'Purchase Orders Register',
    description: 'Supplier procurement orders, order dates, approval statuses, and PO totals.',
    requiredPermissions: ['purchases.read'],
    allowedJoins: [],
    fields: [
      { key: 'poNumber', label: 'PO #', description: 'Purchase order ID', type: 'text', format: 'text', aggregatable: false, groupable: false },
      { key: 'supplierName', label: 'Supplier', description: 'Vendor name', type: 'text', format: 'text', aggregatable: false, groupable: true },
      { key: 'orderDate', label: 'Order Date', description: 'PO issue date', type: 'date', format: 'date', aggregatable: false, groupable: true },
      { key: 'status', label: 'Status', description: 'PO fulfillment status', type: 'enum', format: 'badge', aggregatable: false, groupable: true },
      { key: 'grandTotal', label: 'Grand Total', description: 'Total PO value', type: 'currency', format: 'currency', aggregatable: true, groupable: false },
    ],
  },
  {
    key: 'finance_cashflow',
    adapterKey: 'finance.income_vs_expense',
    module: 'finance',
    label: 'Finance Income vs Expense',
    description: 'Monthly income receipts, operating expenses, and net cashflow summary.',
    requiredPermissions: ['finance.read'],
    allowedJoins: [],
    fields: [
      { key: 'month', label: 'Month', description: 'YYYY-MM', type: 'text', format: 'text', aggregatable: false, groupable: true },
      { key: 'totalIncome', label: 'Total Income', description: 'Recognized income', type: 'currency', format: 'currency', aggregatable: true, groupable: false },
      { key: 'totalExpense', label: 'Total Expense', description: 'Recorded expenses', type: 'currency', format: 'currency', aggregatable: true, groupable: false },
      { key: 'netCashflow', label: 'Net Cashflow', description: 'Income minus Expense', type: 'currency', format: 'currency', aggregatable: true, groupable: false },
    ],
  },
];

export function listAllowedBuilderSources(auth: AuthContext): BuilderDataSourceMeta[] {
  const superAdmin = isSuperAdminAuth(auth);
  const perms = new Set(auth.permissions);
  return ALLOWED_BUILDER_SOURCES.filter((src) => {
    if (superAdmin) return true;
    return src.requiredPermissions.every((p) => perms.has(p));
  }).map(({ adapterKey: _unused, ...rest }) => rest);
}

export function resolveBuilderSource(dataSourceKey: string, auth: AuthContext): InternalBuilderSource {
  const source = ALLOWED_BUILDER_SOURCES.find((s) => s.key === dataSourceKey);
  if (!source) {
    throw new BadRequestError(`Data source '${dataSourceKey}' is not on the approved report builder allowlist.`);
  }
  if (!isSuperAdminAuth(auth)) {
    const perms = new Set(auth.permissions);
    const ok = source.requiredPermissions.every((p) => perms.has(p));
    if (!ok) {
      throw new ForbiddenError(`Missing required module permission: ${source.requiredPermissions.join(', ')}`);
    }
  }
  return source;
}

function validateDefinitionFields(source: InternalBuilderSource, def: CustomReportDefinition) {
  const allowedFieldMap = new Map(source.fields.map((f) => [f.key, f]));
  const allowedJoinsSet = new Set(source.allowedJoins.map((j) => j.key));

  for (const joinKey of def.joins) {
    if (!allowedJoinsSet.has(joinKey)) {
      throw new BadRequestError(`Join '${joinKey}' is not permitted for data source '${source.key}'.`);
    }
  }

  for (const col of def.columns) {
    if (!allowedFieldMap.has(col.field)) {
      throw new BadRequestError(`Column '${col.field}' is not on the allowlist for '${source.key}'.`);
    }
  }

  if (def.groupBy && !allowedFieldMap.has(def.groupBy)) {
    throw new BadRequestError(`Group by field '${def.groupBy}' is not allowed.`);
  }
  if (def.groupByMonthField && !allowedFieldMap.has(def.groupByMonthField)) {
    throw new BadRequestError(`Group by month field '${def.groupByMonthField}' is not allowed.`);
  }

  if (def.filterGroup) {
    for (const cond of def.filterGroup.conditions) {
      if (!allowedFieldMap.has(cond.field)) {
        throw new BadRequestError(`Filter field '${cond.field}' is not allowed.`);
      }
    }
  }

  return allowedFieldMap;
}

export function buildColumnsFromDefinition(
  source: InternalBuilderSource,
  def: CustomReportDefinition,
): ReportColumnMeta[] {
  const fieldMap = new Map(source.fields.map((f) => [f.key, f]));
  const sortedCols = [...def.columns].filter((c) => c.visible).sort((a, b) => a.order - b.order);

  if (def.groupBy || def.groupByMonthField) {
    const groupKey = def.groupByMonthField ? `${def.groupByMonthField}_month` : def.groupBy!;
    const groupLabel = def.groupByMonthField
      ? `${fieldMap.get(def.groupByMonthField)?.label ?? def.groupByMonthField} (Month)`
      : fieldMap.get(def.groupBy!)?.label ?? def.groupBy!;

    const cols: ReportColumnMeta[] = [
      { key: groupKey, header: groupLabel, format: 'text', sortable: true, defaultVisible: true },
      { key: 'recordCount', header: 'Record Count', format: 'number', sortable: true, defaultVisible: true },
    ];

    for (const col of sortedCols) {
      const meta = fieldMap.get(col.field);
      if (col.aggregation !== 'none' || meta?.aggregatable) {
        cols.push({
          key: col.field,
          header: col.label,
          format: col.format,
          sortable: true,
          defaultVisible: true,
          isConfidential: meta?.isConfidential,
        });
      }
    }
    return cols;
  }

  return sortedCols.map((c) => {
    const meta = fieldMap.get(c.field);
    return {
      key: c.field,
      header: c.label,
      format: c.format,
      sortable: true,
      defaultVisible: c.visible,
      isConfidential: meta?.isConfidential,
    };
  });
}

function aggregateRows(
  rows: AdapterRow[],
  def: CustomReportDefinition,
  source: InternalBuilderSource,
): AdapterRow[] {
  const fieldMap = new Map(source.fields.map((f) => [f.key, f]));
  const isMonth = Boolean(def.groupByMonthField);
  const rawGroupField = def.groupByMonthField || def.groupBy!;
  const outGroupKey = isMonth ? `${rawGroupField}_month` : rawGroupField;

  const buckets = new Map<string, AdapterRow[]>();
  for (const row of rows) {
    const rawVal = row[rawGroupField];
    const bucketKey =
      rawVal === null || rawVal === undefined || rawVal === ''
        ? 'Unassigned'
        : isMonth
          ? String(rawVal).slice(0, 7)
          : String(rawVal);
    const list = buckets.get(bucketKey) ?? [];
    list.push(row);
    buckets.set(bucketKey, list);
  }

  const aggregated: AdapterRow[] = [];
  for (const [groupVal, items] of buckets.entries()) {
    const entry: AdapterRow = {
      id: `${outGroupKey}:${groupVal}`,
      [outGroupKey]: groupVal,
      recordCount: items.length,
    };

    for (const col of def.columns) {
      const meta = fieldMap.get(col.field);
      const agg = col.aggregation !== 'none' ? col.aggregation : meta?.aggregatable ? 'sum' : 'none';
      if (agg === 'none') continue;

      if (agg === 'count') {
        entry[col.field] = items.length;
        continue;
      }

      const nums = items
        .map((it) => Number(it[col.field]))
        .filter((n) => Number.isFinite(n));

      if (nums.length === 0) {
        entry[col.field] = 0;
        continue;
      }

      if (agg === 'sum') {
        entry[col.field] = Math.round(nums.reduce((a, b) => a + b, 0) * 100) / 100;
      } else if (agg === 'avg') {
        entry[col.field] = Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 100) / 100;
      } else if (agg === 'min') {
        entry[col.field] = Math.min(...nums);
      } else if (agg === 'max') {
        entry[col.field] = Math.max(...nums);
      }
    }

    aggregated.push(entry);
  }

  return aggregated;
}

export async function executeCustomReportDefinition(params: {
  definition: CustomReportDefinition;
  input: ReportExecuteInput;
  security: ReportExecutionSecurityContext;
  skipPagination?: boolean;
}) {
  const { definition, input, security, skipPagination } = params;
  const source = resolveBuilderSource(definition.dataSourceKey, security.auth);
  validateDefinitionFields(source, definition);

  const adapterOut =
    (await runHrWorkforceAdapter(source.adapterKey, security.hrScope)) ??
    (await runOperationsCrmAdapter(source.adapterKey, security.hrScope)) ??
    (await runSupplyFinanceGovAdapter(source.adapterKey, security.hrScope));

  const rawRows = adapterOut?.rows ?? [];
  const columns = buildColumnsFromDefinition(source, definition);

  // Merge saved definition filterGroup with runtime filterGroup
  const mergedInput: ReportExecuteInput = {
    ...input,
    sortBy: input.sortBy ?? definition.defaultSortBy,
    sortOrder: input.sortOrder ?? definition.defaultSortOrder ?? 'desc',
    filterGroup:
      input.filterGroup && input.filterGroup.conditions.length > 0
        ? input.filterGroup
        : definition.filterGroup,
  };

  if (definition.groupBy || definition.groupByMonthField) {
    // Filter raw rows before grouping
    const preFiltered = applyReportTransforms(
      rawRows,
      {
        ...mergedInput,
        sortBy: undefined,
      },
      source.fields.map((f) => ({ key: f.key, header: f.label, format: f.format })),
      { skipPagination: true },
    );

    const groupedRows = aggregateRows(
      preFiltered.rows as AdapterRow[],
      definition,
      source,
    );

    const finalOut = applyReportTransforms(
      groupedRows,
      {
        page: mergedInput.page,
        pageSize: mergedInput.pageSize,
        sortBy: mergedInput.sortBy,
        sortOrder: mergedInput.sortOrder,
        search: mergedInput.search,
      },
      columns,
      { skipPagination },
    );

    return {
      columns,
      rows: finalOut.rows,
      totals: definition.includeGrandTotals ? finalOut.totals : {},
      pagination: finalOut.pagination,
      summary: [
        { label: 'Groups', value: String(groupedRows.length) },
        { label: 'Source Rows', value: String(preFiltered.pagination.totalItems) },
      ],
    };
  }

  const finalOut = applyReportTransforms(rawRows, mergedInput, columns, { skipPagination });

  return {
    columns,
    rows: finalOut.rows,
    totals: definition.includeGrandTotals ? finalOut.totals : {},
    pagination: finalOut.pagination,
    summary: adapterOut?.summary ?? [
      { label: 'Matching Records', value: String(finalOut.pagination.totalItems) },
    ],
  };
}
