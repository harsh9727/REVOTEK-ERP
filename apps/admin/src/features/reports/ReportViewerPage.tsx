import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  RECORD_EXPORT_ENTITIES,
  REPORT_CATEGORY_LABELS,
  REPORT_DATE_PRESETS,
  REPORT_EXPORT_FORMATS,
  REPORT_FILTER_OPERATORS,
  type GlobalReportFilters,
  type RecordExportEntityType,
  type ReportColumnMeta,
  type ReportExecuteInput,
  type ReportExecuteResponse,
  type ReportExportFormat,
  type ReportExportItem,
  type ReportExportScope,
  type ReportFilterCondition,
  type ReportFilterGroup,
  type ReportSavedFilterItem,
} from '@revotek/shared';
import {
  ArrowLeft,
  BookmarkPlus,
  Download,
  Filter,
  Lock,
  Plus,
  Printer,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { DataTable, type DataTableColumn, type DataTableQueryState } from '@/components/shared/DataTable';
import {
  DownloadFormatDialog,
  type RecordDownloadFormat,
} from '@/components/shared/DownloadFormatDialog';
import { RecordDetailDialog } from '@/components/shared/RecordDetailDialog';
import { ErrorState, PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { apiDelete, apiGet, apiGetBlob, apiPost } from '@/lib/api/client';
import { downloadRecordReport } from '@/lib/export/record-download';

type ReportRow = Record<string, unknown> & { id: string };

interface FilterOptionsData {
  departments: Array<{ id: string; name: string }>;
  employees: Array<{ id: string; name: string; code: string }>;
  customers: Array<{ id: string; name: string; code: string }>;
  suppliers: Array<{ id: string; name: string; code: string }>;
  sites: Array<{ id: string; name: string; building: string | null; customerId: string }>;
  elevators: Array<{ id: string; code: string; name: string; siteId: string }>;
  users: Array<{ id: string; name: string; email: string }>;
  financialYears: string[];
}

const DATE_PRESET_LABELS: Record<string, string> = {
  all: 'All Dates',
  today: 'Today',
  yesterday: 'Yesterday',
  this_week: 'This Week',
  this_month: 'This Month',
  previous_month: 'Previous Month',
  financial_year: 'Financial Year',
  custom: 'Custom Range',
};

const OPERATOR_LABELS: Record<string, string> = {
  eq: 'Equals',
  neq: 'Not Equals',
  contains: 'Contains',
  not_contains: 'Does Not Contain',
  gt: 'Greater Than (>)',
  lt: 'Less Than (<)',
  between: 'Between',
  is_empty: 'Is Empty',
  is_not_empty: 'Is Not Empty',
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_RECORD_ENTITIES = new Set<string>(RECORD_EXPORT_ENTITIES);

function formatCellValue(value: unknown, col: ReportColumnMeta): string {
  if (value === null || value === undefined || value === '') return '—';
  if (col.format === 'currency') {
    const num = Number(value);
    if (!Number.isFinite(num)) return String(value);
    return `₹${num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  if (col.format === 'number') {
    const num = Number(value);
    return Number.isFinite(num) ? num.toLocaleString('en-IN') : String(value);
  }
  if (col.format === 'percentage') {
    const num = Number(value);
    return Number.isFinite(num) ? `${num}%` : String(value);
  }
  if (col.format === 'boolean') {
    return value === true || value === 'true' ? 'Yes' : 'No';
  }
  return String(value);
}

export function ReportViewerPage() {
  const { reportId = '' } = useParams<{ reportId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [queryState, setQueryState] = React.useState<DataTableQueryState>({
    page: 1,
    pageSize: 25,
    search: '',
    status: 'all',
    fromDate: '',
    toDate: '',
    sortBy: undefined,
    sortOrder: 'desc',
  });

  const [globalFilters, setGlobalFilters] = React.useState<GlobalReportFilters>({
    datePreset: 'all',
  });
  const [filterGroup, setFilterGroup] = React.useState<ReportFilterGroup>({
    conjunction: 'AND',
    conditions: [],
  });
  const [showRuleBuilder, setShowRuleBuilder] = React.useState(false);

  // Saved filters modal
  const [saveDialogOpen, setSaveDialogOpen] = React.useState(false);
  const [presetName, setPresetName] = React.useState('');
  const [presetDefault, setPresetDefault] = React.useState(false);

  // Server-side Enterprise Export modal
  const [exportDialogOpen, setExportDialogOpen] = React.useState(false);
  const [exportFormat, setExportFormat] = React.useState<ReportExportFormat>('pdf');
  const [exportScope, setExportScope] = React.useState<ReportExportScope>('filtered');
  const [exportBackground, setExportBackground] = React.useState(false);

  // Row detail & individual record download
  const [selectedRow, setSelectedRow] = React.useState<ReportRow | null>(null);
  const [downloadTargetRow, setDownloadTargetRow] = React.useState<ReportRow | null>(null);
  const [downloadingFormat, setDownloadingFormat] = React.useState<RecordDownloadFormat | null>(null);

  const filterOptionsQuery = useQuery({
    queryKey: ['reports', 'filter-options'],
    queryFn: () => apiGet<FilterOptionsData>('/reports/filter-options'),
  });

  const savedFiltersQuery = useQuery({
    queryKey: ['reports', 'saved-filters', reportId],
    enabled: Boolean(reportId),
    queryFn: () =>
      apiGet<ReportSavedFilterItem[]>('/reports/saved-filters', {
        reportId: UUID_REGEX.test(reportId) ? reportId : undefined,
      }),
  });

  const executePayload: ReportExecuteInput = React.useMemo(
    () => ({
      page: queryState.page,
      pageSize: queryState.pageSize,
      sortBy: queryState.sortBy,
      sortOrder: queryState.sortOrder ?? 'desc',
      search: queryState.search || undefined,
      globalFilters,
      filterGroup:
        filterGroup.conditions.length > 0 ? filterGroup : undefined,
    }),
    [queryState, globalFilters, filterGroup],
  );

  const executeQuery = useQuery({
    queryKey: ['reports', 'execute', reportId, executePayload],
    enabled: Boolean(reportId),
    queryFn: () => apiPost<ReportExecuteResponse>(`/reports/${reportId}/execute`, executePayload),
  });

  const saveFilterMutation = useMutation({
    mutationFn: () =>
      apiPost<ReportSavedFilterItem>('/reports/saved-filters', {
        reportId:
          executeQuery.data?.data.report.id && UUID_REGEX.test(executeQuery.data.data.report.id)
            ? executeQuery.data.data.report.id
            : null,
        name: presetName.trim(),
        filterConfig: {
          globalFilters,
          filterGroup: filterGroup.conditions.length > 0 ? filterGroup : undefined,
        },
        isDefault: presetDefault,
      }),
    onSuccess: () => {
      toast({ title: 'Filter preset saved', variant: 'success' });
      setSaveDialogOpen(false);
      setPresetName('');
      setPresetDefault(false);
      void queryClient.invalidateQueries({ queryKey: ['reports', 'saved-filters'] });
    },
    onError: (err) => {
      toast({ title: 'Failed to save filter preset', description: err.message, variant: 'error' });
    },
  });

  const serverExportMutation = useMutation({
    mutationFn: async () => {
      const res = await apiPost<ReportExportItem>(`/reports/${reportId}/export`, {
        exportFormat,
        exportScope,
        executeInput: executePayload,
        background: exportBackground,
      });
      return res.data;
    },
    onSuccess: async (exported) => {
      setExportDialogOpen(false);
      if (exported.status === 'completed') {
        const { blob, filename } = await apiGetBlob(`/reports/exports/${exported.id}/download`);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename || exported.fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        toast({ title: `Exported ${exported.fileName}`, variant: 'success' });
      } else {
        toast({
          title: 'Background export queued',
          description: `Track progress and download "${exported.fileName}" from Export History.`,
          variant: 'info',
        });
      }
    },
    onError: (err) => {
      toast({ title: 'Export failed', description: err.message, variant: 'error' });
    },
  });

  const deleteSavedFilterMutation = useMutation({
    mutationFn: (id: string) => apiDelete(`/reports/saved-filters/${id}`),
    onSuccess: () => {
      toast({ title: 'Saved filter deleted', variant: 'info' });
      void queryClient.invalidateQueries({ queryKey: ['reports', 'saved-filters'] });
    },
  });

  const data = executeQuery.data?.data;
  const report = data?.report;
  const opts = filterOptionsQuery.data?.data;
  const availableFilterKeys = React.useMemo(
    () => new Set(report?.availableFilters ?? ['dateRange']),
    [report?.availableFilters],
  );

  const tableRows: ReportRow[] = React.useMemo(
    () =>
      (data?.rows ?? []).map((r, idx) => ({
        ...r,
        id: typeof r.id === 'string' && r.id ? r.id : `row-${idx}`,
      })),
    [data?.rows],
  );

  const columns: DataTableColumn<ReportRow>[] = React.useMemo(() => {
    const cols = data?.columns ?? [];
    return cols.map((col) => ({
      key: col.key,
      header: col.header,
      sortable: col.sortable !== false,
      align:
        col.format === 'currency' || col.format === 'number' || col.format === 'percentage'
          ? 'right'
          : 'left',
      exportValue: (row) => formatCellValue(row[col.key], col),
      render: (row) => {
        const val = row[col.key];
        if (col.format === 'badge' && val !== null && val !== undefined) {
          return <Badge variant="outline">{String(val)}</Badge>;
        }
        return (
          <span
            className={
              col.format === 'currency' || col.format === 'number'
                ? 'font-mono text-xs tabular-nums'
                : undefined
            }
          >
            {formatCellValue(val, col)}
          </span>
        );
      },
    }));
  }, [data?.columns]);

  const canDownloadRecord = Boolean(
    report?.recordEntityType && VALID_RECORD_ENTITIES.has(report.recordEntityType),
  );

  const handleGlobalFilterChange = <K extends keyof GlobalReportFilters>(
    key: K,
    val: GlobalReportFilters[K],
  ) => {
    setGlobalFilters((prev) => ({
      ...prev,
      [key]: val === 'all_reset' || val === '' ? undefined : val,
    }));
    setQueryState((prev) => ({ ...prev, page: 1 }));
  };

  const resetAllFilters = () => {
    setGlobalFilters({ datePreset: 'all' });
    setFilterGroup({ conjunction: 'AND', conditions: [] });
    setQueryState((prev) => ({ ...prev, page: 1, search: '' }));
  };

  const addConditionRow = () => {
    const firstField = data?.columns[0]?.key ?? 'status';
    setFilterGroup((prev) => ({
      ...prev,
      conditions: [
        ...prev.conditions,
        { field: firstField, operator: 'contains', value: '' },
      ],
    }));
  };

  const updateCondition = (idx: number, patch: Partial<ReportFilterCondition>) => {
    setFilterGroup((prev) => ({
      ...prev,
      conditions: prev.conditions.map((c, i) => (i === idx ? { ...c, ...patch } : c)),
    }));
    setQueryState((prev) => ({ ...prev, page: 1 }));
  };

  const removeCondition = (idx: number) => {
    setFilterGroup((prev) => ({
      ...prev,
      conditions: prev.conditions.filter((_, i) => i !== idx),
    }));
    setQueryState((prev) => ({ ...prev, page: 1 }));
  };

  const applySavedPreset = (presetId: string) => {
    const found = (savedFiltersQuery.data?.data ?? []).find((f) => f.id === presetId);
    if (!found) return;
    if (found.filterConfig.globalFilters) {
      setGlobalFilters({
        ...found.filterConfig.globalFilters,
        datePreset: found.filterConfig.globalFilters.datePreset ?? 'all',
      });
    }
    if (found.filterConfig.filterGroup) {
      setFilterGroup(found.filterConfig.filterGroup);
      setShowRuleBuilder(true);
    }
    setQueryState((prev) => ({ ...prev, page: 1 }));
    toast({ title: `Applied "${found.name}"`, variant: 'info' });
  };

  const handleDownloadRecordFormat = async (format: RecordDownloadFormat) => {
    if (!downloadTargetRow || !report?.recordEntityType) return;
    setDownloadingFormat(format);
    try {
      await downloadRecordReport(
        report.recordEntityType as RecordExportEntityType,
        downloadTargetRow.id,
        format,
        `${report.code}_${downloadTargetRow.id.slice(0, 8)}`,
      );
      toast({ title: `Record ${format.toUpperCase()} downloaded`, variant: 'success' });
      setDownloadTargetRow(null);
    } catch (err) {
      toast({
        title: 'Download failed',
        description: err instanceof Error ? err.message : 'Unable to download record',
        variant: 'error',
      });
    } finally {
      setDownloadingFormat(null);
    }
  };

  if (executeQuery.isError && !data) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Report Viewer"
          actions={
            <Button asChild variant="outline">
              <Link to="/reports/library">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back to Library
              </Link>
            </Button>
          }
        />
        <ErrorState
          message={executeQuery.error?.message ?? 'Failed to execute report'}
          onRetry={() => void executeQuery.refetch()}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={report?.name ?? 'Executing Report...'}
        description={report?.description ?? 'Live enterprise report execution with dynamic filters.'}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {report ? (
              <div className="flex items-center gap-1.5 mr-2">
                <Badge variant="outline" className="font-mono text-xs">
                  {report.code}
                </Badge>
                <Badge variant="secondary" className="text-xs">
                  {REPORT_CATEGORY_LABELS[report.category] ?? report.category}
                </Badge>
                {report.isConfidential ? (
                  <Badge variant="warning" className="text-xs">
                    <Lock className="mr-1 h-3 w-3" aria-hidden="true" />
                    Confidential
                  </Badge>
                ) : null}
              </div>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowRuleBuilder((v) => !v)}
            >
              <Filter className="h-4 w-4" aria-hidden="true" />
              {showRuleBuilder ? 'Hide AND/OR Rules' : 'Advanced Rules'}
              {filterGroup.conditions.length > 0 ? ` (${filterGroup.conditions.length})` : ''}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSaveDialogOpen(true)}
            >
              <BookmarkPlus className="h-4 w-4" aria-hidden="true" />
              Save Filters
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => setExportDialogOpen(true)}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Export Report
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => window.print()}>
              <Printer className="h-4 w-4" aria-hidden="true" />
              Print
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link to="/reports/library">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Library
              </Link>
            </Button>
          </div>
        }
      />

      {data?.unavailableReason ? (
        <Card className="border-amber-300 bg-amber-50/60 dark:bg-amber-950/20">
          <CardContent className="pt-4 text-sm text-amber-900 dark:text-amber-200">
            {data.unavailableReason}
          </CardContent>
        </Card>
      ) : null}

      {/* Global Filters + Saved Presets Bar */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-sm font-semibold">Global Report Filters</CardTitle>
            <div className="flex flex-wrap items-center gap-2">
              {(savedFiltersQuery.data?.data ?? []).length > 0 ? (
                <Select onValueChange={applySavedPreset}>
                  <SelectTrigger className="h-8 w-48 text-xs" aria-label="Apply saved filter preset">
                    <SelectValue placeholder="Saved Filter Presets..." />
                  </SelectTrigger>
                  <SelectContent>
                    {(savedFiltersQuery.data?.data ?? []).map((sf) => (
                      <SelectItem key={sf.id} value={sf.id}>
                        {sf.name} {sf.isDefault ? '(Default)' : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : null}
              <Button type="button" variant="ghost" size="sm" onClick={resetAllFilters}>
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
          {availableFilterKeys.has('dateRange') || availableFilterKeys.has('financialYear') ? (
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Date Preset</label>
              <Select
                value={globalFilters.datePreset ?? 'all'}
                onValueChange={(val) =>
                  handleGlobalFilterChange('datePreset', val as GlobalReportFilters['datePreset'])
                }
              >
                <SelectTrigger className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {REPORT_DATE_PRESETS.map((p) => (
                    <SelectItem key={p} value={p}>
                      {DATE_PRESET_LABELS[p] ?? p}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          {globalFilters.datePreset === 'custom' || availableFilterKeys.has('dateRange') ? (
            <>
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">From Date</label>
                <Input
                  type="date"
                  className="h-9"
                  value={globalFilters.fromDate ?? ''}
                  onChange={(e) => {
                    setGlobalFilters((prev) => ({
                      ...prev,
                      datePreset: 'custom',
                      fromDate: e.target.value || undefined,
                    }));
                    setQueryState((prev) => ({ ...prev, page: 1 }));
                  }}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">To Date</label>
                <Input
                  type="date"
                  className="h-9"
                  value={globalFilters.toDate ?? ''}
                  onChange={(e) => {
                    setGlobalFilters((prev) => ({
                      ...prev,
                      datePreset: 'custom',
                      toDate: e.target.value || undefined,
                    }));
                    setQueryState((prev) => ({ ...prev, page: 1 }));
                  }}
                />
              </div>
            </>
          ) : null}

          {availableFilterKeys.has('financialYear') && opts?.financialYears ? (
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Financial Year</label>
              <Select
                value={globalFilters.financialYear ?? 'all_reset'}
                onValueChange={(val) => handleGlobalFilterChange('financialYear', val)}
              >
                <SelectTrigger className="h-9">
                  <SelectValue placeholder="All FY" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all_reset">All Financial Years</SelectItem>
                  {opts.financialYears.map((fy) => (
                    <SelectItem key={fy} value={fy}>
                      FY {fy}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          {availableFilterKeys.has('departmentId') && opts?.departments ? (
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Department</label>
              <Select
                value={globalFilters.departmentId ?? 'all_reset'}
                onValueChange={(val) => handleGlobalFilterChange('departmentId', val)}
              >
                <SelectTrigger className="h-9">
                  <SelectValue placeholder="All Departments" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all_reset">All Departments</SelectItem>
                  {opts.departments.map((d) => (
                    <SelectItem key={d.id} value={d.id}>
                      {d.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          {availableFilterKeys.has('employeeId') && opts?.employees && opts.employees.length > 0 ? (
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Employee</label>
              <Select
                value={globalFilters.employeeId ?? 'all_reset'}
                onValueChange={(val) => handleGlobalFilterChange('employeeId', val)}
              >
                <SelectTrigger className="h-9">
                  <SelectValue placeholder="All Employees" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all_reset">All Employees</SelectItem>
                  {opts.employees.map((e) => (
                    <SelectItem key={e.id} value={e.id}>
                      {e.name} ({e.code})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          {availableFilterKeys.has('customerId') && opts?.customers && opts.customers.length > 0 ? (
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Customer</label>
              <Select
                value={globalFilters.customerId ?? 'all_reset'}
                onValueChange={(val) => handleGlobalFilterChange('customerId', val)}
              >
                <SelectTrigger className="h-9">
                  <SelectValue placeholder="All Customers" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all_reset">All Customers</SelectItem>
                  {opts.customers.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          {availableFilterKeys.has('supplierId') && opts?.suppliers && opts.suppliers.length > 0 ? (
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Supplier</label>
              <Select
                value={globalFilters.supplierId ?? 'all_reset'}
                onValueChange={(val) => handleGlobalFilterChange('supplierId', val)}
              >
                <SelectTrigger className="h-9">
                  <SelectValue placeholder="All Suppliers" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all_reset">All Suppliers</SelectItem>
                  {opts.suppliers.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          {availableFilterKeys.has('siteId') && opts?.sites && opts.sites.length > 0 ? (
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Site</label>
              <Select
                value={globalFilters.siteId ?? 'all_reset'}
                onValueChange={(val) => handleGlobalFilterChange('siteId', val)}
              >
                <SelectTrigger className="h-9">
                  <SelectValue placeholder="All Sites" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all_reset">All Sites</SelectItem>
                  {opts.sites.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          {availableFilterKeys.has('elevatorId') && opts?.elevators && opts.elevators.length > 0 ? (
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Elevator</label>
              <Select
                value={globalFilters.elevatorId ?? 'all_reset'}
                onValueChange={(val) => handleGlobalFilterChange('elevatorId', val)}
              >
                <SelectTrigger className="h-9">
                  <SelectValue placeholder="All Elevators" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all_reset">All Elevators</SelectItem>
                  {opts.elevators.map((el) => (
                    <SelectItem key={el.id} value={el.id}>
                      {el.code} — {el.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          {availableFilterKeys.has('building') ? (
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Building</label>
              <Input
                className="h-9"
                placeholder="Building name..."
                value={globalFilters.building ?? ''}
                onChange={(e) => handleGlobalFilterChange('building', e.target.value)}
              />
            </div>
          ) : null}

          {availableFilterKeys.has('status') ? (
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Status</label>
              <Input
                className="h-9"
                placeholder="e.g. active, pending, paid"
                value={globalFilters.status ?? ''}
                onChange={(e) => handleGlobalFilterChange('status', e.target.value)}
              />
            </div>
          ) : null}

          {availableFilterKeys.has('priority') ? (
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Priority</label>
              <Select
                value={globalFilters.priority ?? 'all_reset'}
                onValueChange={(val) => handleGlobalFilterChange('priority', val)}
              >
                <SelectTrigger className="h-9">
                  <SelectValue placeholder="All Priorities" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all_reset">All Priorities</SelectItem>
                  <SelectItem value="low">Low</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                  <SelectItem value="normal">Normal</SelectItem>
                  <SelectItem value="high">High</SelectItem>
                  <SelectItem value="urgent">Urgent</SelectItem>
                </SelectContent>
              </Select>
            </div>
          ) : null}

          {availableFilterKeys.has('amountRange') ? (
            <>
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">Min Amount (₹)</label>
                <Input
                  type="number"
                  className="h-9"
                  placeholder="0"
                  value={globalFilters.minAmount ?? ''}
                  onChange={(e) =>
                    handleGlobalFilterChange(
                      'minAmount',
                      e.target.value === '' ? undefined : Number(e.target.value),
                    )
                  }
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">Max Amount (₹)</label>
                <Input
                  type="number"
                  className="h-9"
                  placeholder="Any"
                  value={globalFilters.maxAmount ?? ''}
                  onChange={(e) =>
                    handleGlobalFilterChange(
                      'maxAmount',
                      e.target.value === '' ? undefined : Number(e.target.value),
                    )
                  }
                />
              </div>
            </>
          ) : null}
        </CardContent>
      </Card>

      {/* Collapsible AND/OR Rule Builder */}
      {showRuleBuilder ? (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-sm font-semibold">
                Advanced Field Filter Conditions
              </CardTitle>
              <div className="flex items-center gap-2">
                <Select
                  value={filterGroup.conjunction}
                  onValueChange={(val) =>
                    setFilterGroup((prev) => ({ ...prev, conjunction: val as 'AND' | 'OR' }))
                  }
                >
                  <SelectTrigger className="h-8 w-36 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="AND">Match ALL (AND)</SelectItem>
                    <SelectItem value="OR">Match ANY (OR)</SelectItem>
                  </SelectContent>
                </Select>
                <Button type="button" size="sm" variant="outline" onClick={addConditionRow}>
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add Rule
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {filterGroup.conditions.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No field conditions added yet. Click &quot;Add Rule&quot; to filter by specific column values.
              </p>
            ) : (
              filterGroup.conditions.map((cond, idx) => (
                <div key={idx} className="flex flex-wrap items-center gap-2">
                  <Select
                    value={cond.field}
                    onValueChange={(val) => updateCondition(idx, { field: val })}
                  >
                    <SelectTrigger className="h-8 w-48 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(data?.columns ?? []).map((col) => (
                        <SelectItem key={col.key} value={col.key}>
                          {col.header}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select
                    value={cond.operator}
                    onValueChange={(val) =>
                      updateCondition(idx, { operator: val as ReportFilterCondition['operator'] })
                    }
                  >
                    <SelectTrigger className="h-8 w-44 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {REPORT_FILTER_OPERATORS.map((op) => (
                        <SelectItem key={op} value={op}>
                          {OPERATOR_LABELS[op] ?? op}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {cond.operator !== 'is_empty' && cond.operator !== 'is_not_empty' ? (
                    <Input
                      className="h-8 w-44 text-xs"
                      placeholder="Value"
                      value={String(cond.value ?? '')}
                      onChange={(e) => updateCondition(idx, { value: e.target.value })}
                    />
                  ) : null}
                  {cond.operator === 'between' ? (
                    <Input
                      className="h-8 w-44 text-xs"
                      placeholder="End value"
                      value={String(cond.valueTo ?? '')}
                      onChange={(e) => updateCondition(idx, { valueTo: e.target.value })}
                    />
                  ) : null}
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8 text-destructive"
                    onClick={() => removeCondition(idx)}
                    aria-label="Remove filter condition"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      ) : null}

      {/* Summary KPI Cards + Totals Strip */}
      {(data?.summary && data.summary.length > 0) ||
      (data?.totals && Object.keys(data.totals).length > 0) ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {(data?.summary ?? []).map((s) => (
            <Card key={s.label}>
              <CardContent className="pt-4">
                <p className="text-xs font-medium text-muted-foreground">{s.label}</p>
                <p className="mt-1 text-xl font-bold text-foreground">{s.value}</p>
              </CardContent>
            </Card>
          ))}
          {Object.entries(data?.totals ?? {}).map(([colKey, totalVal]) => {
            const meta = data?.columns.find((c) => c.key === colKey);
            if (!meta) return null;
            return (
              <Card key={`total-${colKey}`}>
                <CardContent className="pt-4">
                  <p className="text-xs font-medium text-muted-foreground">
                    Total {meta.header}
                  </p>
                  <p className="mt-1 text-xl font-bold text-primary">
                    {formatCellValue(totalVal, meta)}
                  </p>
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : null}

      {/* Main Enterprise Report Table */}
      <DataTable
        data={tableRows}
        columns={columns}
        isLoading={executeQuery.isLoading}
        isFetching={executeQuery.isFetching}
        isError={executeQuery.isError}
        errorMessage={executeQuery.error?.message}
        onRetry={() => void executeQuery.refetch()}
        onRefresh={() => void executeQuery.refetch()}
        totalItems={data?.pagination.totalItems ?? tableRows.length}
        queryState={queryState}
        onQueryChange={setQueryState}
        exportFilename={report ? `${report.code.toLowerCase()}-report` : 'revotek-report'}
        searchPlaceholder="Search across visible report columns..."
        rowActions={[
          {
            label: 'View Record',
            onClick: (row) => setSelectedRow(row),
          },
          ...(report?.recordRouteBase
            ? [
                {
                  label: 'Open Original Module',
                  onClick: () => navigate(report.recordRouteBase!),
                },
              ]
            : []),
          ...(canDownloadRecord
            ? [
                {
                  label: 'Download Record (PDF / Excel)',
                  disabled: (row: ReportRow) => !UUID_REGEX.test(row.id),
                  onClick: (row: ReportRow) => setDownloadTargetRow(row),
                },
              ]
            : []),
        ]}
        emptyTitle="No matching records"
        emptyDescription="Try clearing date bounds or adjusting the active filter conditions."
      />

      {/* Saved Filters Quick Management */}
      {(savedFiltersQuery.data?.data ?? []).length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>Saved presets:</span>
          {(savedFiltersQuery.data?.data ?? []).map((sf) => (
            <Badge key={sf.id} variant="outline" className="gap-1.5 py-1">
              <button
                type="button"
                className="hover:underline"
                onClick={() => applySavedPreset(sf.id)}
              >
                {sf.name}
              </button>
              <button
                type="button"
                onClick={() => deleteSavedFilterMutation.mutate(sf.id)}
                className="text-destructive hover:opacity-80"
                aria-label={`Delete preset ${sf.name}`}
              >
                ×
              </button>
            </Badge>
          ))}
        </div>
      ) : null}

      {/* Save Filter Preset Dialog */}
      <Dialog open={saveDialogOpen} onOpenChange={setSaveDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Save Filter Preset</DialogTitle>
            <DialogDescription>
              Save the current global filters and AND/OR rules for quick reuse.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Preset Name</label>
              <Input
                placeholder="e.g. This Month Active Service Contracts"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
              />
            </div>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <Checkbox
                checked={presetDefault}
                onCheckedChange={(checked) => setPresetDefault(Boolean(checked))}
              />
              Set as default filter for this report
            </label>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setSaveDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={presetName.trim().length < 2 || saveFilterMutation.isPending}
              onClick={() => saveFilterMutation.mutate()}
            >
              Save Preset
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* View Row Record Detail Modal */}
      <RecordDetailDialog
        open={Boolean(selectedRow)}
        onOpenChange={(open) => !open && setSelectedRow(null)}
        title={report?.name ?? 'Record Details'}
        subtitle={selectedRow ? `Record ID: ${selectedRow.id}` : undefined}
        sections={
          selectedRow && data?.columns
            ? [
                {
                  title: 'Report Row Fields',
                  fields: data.columns.map((col) => ({
                    label: col.header,
                    value: formatCellValue(selectedRow[col.key], col),
                  })),
                },
              ]
            : []
        }
      />

      {/* Enterprise Branded Export Dialog */}
      <Dialog open={exportDialogOpen} onOpenChange={setExportDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Export Branded Report</DialogTitle>
            <DialogDescription>
              Generate server-rendered PDF, multi-sheet Excel, or UTF-8 CSV with company header &amp; totals.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Export Format</label>
              <Select
                value={exportFormat}
                onValueChange={(v) => setExportFormat(v as ReportExportFormat)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {REPORT_EXPORT_FORMATS.map((fmt) => (
                    <SelectItem key={fmt} value={fmt}>
                      {fmt.toUpperCase()}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Export Scope</label>
              <Select
                value={exportScope}
                onValueChange={(v) => setExportScope(v as ReportExportScope)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="current_page">Current Page Only</SelectItem>
                  <SelectItem value="filtered">All Filtered Records</SelectItem>
                  <SelectItem value="full">Complete Report (All Records)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <Checkbox
                checked={exportBackground}
                onCheckedChange={(checked) => setExportBackground(Boolean(checked))}
              />
              Queue in Background (download later in Export History)
            </label>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setExportDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={serverExportMutation.isPending}
              onClick={() => serverExportMutation.mutate()}
            >
              {serverExportMutation.isPending ? 'Generating...' : 'Generate Export'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Individual Record Download Dialog */}
      <DownloadFormatDialog
        open={Boolean(downloadTargetRow)}
        onOpenChange={(open) => !open && setDownloadTargetRow(null)}
        recordTitle={report?.name}
        isDownloading={downloadingFormat}
        onSelectFormat={handleDownloadRecordFormat}
      />
    </div>
  );
}
