import * as React from 'react';
import { APP_CONSTANTS } from '@revotek/shared';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Download,
  FileSpreadsheet,
  FileText,
  MoreHorizontal,
  Printer,
  RefreshCw,
  Search,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { exportRowsToCsv, exportRowsToExcel } from '@/lib/export/table-export';
import { DataTableActions, type DataTableActionsConfig } from './DataTableActions';
import { EmptyState, ErrorState, PageLoadingState } from './StateViews';
import { useToast } from './ToastProvider';

export interface DataTableColumn<T> {
  key: string;
  header: string;
  sortable?: boolean;
  defaultVisible?: boolean;
  sortValue?: (row: T) => string | number;
  exportValue?: (row: T) => string | number | boolean | null | undefined;
  render: (row: T) => React.ReactNode;
}

export interface DataTableRowAction<T> {
  label: string;
  onClick: (row: T) => void;
  destructive?: boolean;
  disabled?: (row: T) => boolean;
}

export interface DataTableBulkAction<T> {
  label: string;
  onClick: (rows: T[]) => void;
  destructive?: boolean;
}

export interface DataTableQueryState {
  page: number;
  pageSize: number;
  search: string;
  status: string;
  fromDate: string;
  toDate: string;
  sortBy?: string;
  sortOrder: 'asc' | 'desc';
}

export interface DataTableProps<T extends { id: string }> {
  data: T[];
  columns: DataTableColumn<T>[];
  isLoading?: boolean;
  isError?: boolean;
  errorMessage?: string;
  requestId?: string;
  onRetry?: () => void;
  onRefresh?: () => void;
  searchPlaceholder?: string;
  statusOptions?: Array<{ label: string; value: string }>;
  enableDateRange?: boolean;
  exportFilename?: string;
  canExport?: boolean;
  crudActions?: DataTableActionsConfig<T>;
  renderRowActions?: (row: T) => React.ReactNode;
  rowActions?: DataTableRowAction<T>[];
  bulkActions?: DataTableBulkAction<T>[];
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: React.ReactNode;
  totalItems?: number;
  queryState?: DataTableQueryState;
  onQueryChange?: (next: DataTableQueryState) => void;
  onExportAll?: () => Promise<T[]>;
}

export function DataTable<T extends { id: string }>({
  data,
  columns,
  isLoading = false,
  isError = false,
  errorMessage = 'Failed to load table records.',
  requestId,
  onRetry,
  onRefresh,
  searchPlaceholder = 'Search records...',
  statusOptions,
  enableDateRange = false,
  exportFilename = 'revotek-export',
  canExport = true,
  crudActions,
  renderRowActions,
  rowActions,
  bulkActions,
  emptyTitle = 'No records found',
  emptyDescription = 'Adjust your search or filters, or create a new record.',
  emptyAction,
  totalItems,
  queryState,
  onQueryChange,
  onExportAll,
}: DataTableProps<T>) {
  const { toast } = useToast();
  const [internalQuery, setInternalQuery] = React.useState<DataTableQueryState>({
    page: 1,
    pageSize: APP_CONSTANTS.defaultPageSize,
    search: '',
    status: 'all',
    fromDate: '',
    toDate: '',
    sortBy: undefined,
    sortOrder: 'desc',
  });

  const query = queryState ?? internalQuery;
  const setQuery = React.useCallback(
    (updater: (prev: DataTableQueryState) => DataTableQueryState) => {
      if (onQueryChange && queryState) {
        onQueryChange(updater(queryState));
      } else {
        setInternalQuery(updater);
      }
    },
    [onQueryChange, queryState],
  );

  const [visibleColumns, setVisibleColumns] = React.useState<Record<string, boolean>>(() =>
    Object.fromEntries(columns.map((col) => [col.key, col.defaultVisible ?? true])),
  );
  const [selectedIds, setSelectedIds] = React.useState<Record<string, boolean>>({});

  const activeColumns = React.useMemo(
    () => columns.filter((col) => visibleColumns[col.key] !== false),
    [columns, visibleColumns],
  );

  const processedRows = React.useMemo(() => {
    if (onQueryChange) {
      return data;
    }

    let result = [...data];
    const searchLower = query.search.trim().toLowerCase();
    if (searchLower) {
      result = result.filter((row) =>
        columns.some((col) => {
          const val = col.exportValue?.(row);
          return val !== undefined && val !== null && String(val).toLowerCase().includes(searchLower);
        }),
      );
    }

    if (query.sortBy) {
      const sortCol = columns.find((col) => col.key === query.sortBy);
      if (sortCol) {
        result.sort((a, b) => {
          const valA = sortCol.sortValue?.(a) ?? sortCol.exportValue?.(a) ?? '';
          const valB = sortCol.sortValue?.(b) ?? sortCol.exportValue?.(b) ?? '';
          const cmp = String(valA).localeCompare(String(valB), undefined, { numeric: true });
          return query.sortOrder === 'asc' ? cmp : -cmp;
        });
      }
    }

    return result;
  }, [data, columns, query.search, query.sortBy, query.sortOrder, onQueryChange]);

  const effectiveTotal = totalItems ?? processedRows.length;
  const totalPages = Math.max(1, Math.ceil(effectiveTotal / query.pageSize));
  const currentPage = Math.min(query.page, totalPages);

  const pagedRows = React.useMemo(() => {
    if (onQueryChange) return processedRows;
    const start = (currentPage - 1) * query.pageSize;
    return processedRows.slice(start, start + query.pageSize);
  }, [processedRows, currentPage, query.pageSize, onQueryChange]);

  const selectedRows = React.useMemo(
    () => pagedRows.filter((row) => selectedIds[row.id]),
    [pagedRows, selectedIds],
  );

  const allSelected = pagedRows.length > 0 && selectedRows.length === pagedRows.length;

  const toggleAllRows = (checked: boolean) => {
    if (!checked) {
      setSelectedIds({});
      return;
    }
    setSelectedIds(Object.fromEntries(pagedRows.map((row) => [row.id, true])));
  };

  const handleSort = (columnKey: string) => {
    setQuery((prev) => ({
      ...prev,
      page: 1,
      sortBy: columnKey,
      sortOrder: prev.sortBy === columnKey && prev.sortOrder === 'asc' ? 'desc' : 'asc',
    }));
  };

  const handleExportCsv = async () => {
    try {
      const exportRows = onExportAll ? await onExportAll() : processedRows;
      const exportCols = activeColumns.map((col) => ({
        key: col.key,
        header: col.header,
        getValue: (row: T) => col.exportValue?.(row) ?? '',
      }));
      exportRowsToCsv(exportFilename, exportCols, exportRows);
      toast.success('CSV exported', `Exported ${exportRows.length} rows.`);
    } catch (error) {
      toast.error('Export failed', error instanceof Error ? error.message : 'Unable to export.');
    }
  };

  const handleExportExcel = async () => {
    try {
      const exportRows = onExportAll ? await onExportAll() : processedRows;
      const exportCols = activeColumns.map((col) => ({
        key: col.key,
        header: col.header,
        getValue: (row: T) => col.exportValue?.(row) ?? '',
      }));
      await exportRowsToExcel(exportFilename, exportFilename, exportCols, exportRows);
      toast.success('Excel exported', `Exported ${exportRows.length} rows.`);
    } catch (error) {
      toast.error('Export failed', error instanceof Error ? error.message : 'Unable to export.');
    }
  };

  if (isLoading) {
    return <PageLoadingState rows={6} />;
  }

  if (isError) {
    return <ErrorState message={errorMessage} requestId={requestId} onRetry={onRetry} />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={query.search}
                onChange={(e) =>
                  setQuery((prev) => ({ ...prev, page: 1, search: e.target.value }))
                }
                placeholder={searchPlaceholder}
                aria-label="Search table"
                className="pl-9"
              />
            </div>

            {statusOptions && statusOptions.length > 0 ? (
              <Select
                value={query.status}
                onValueChange={(value) =>
                  setQuery((prev) => ({ ...prev, page: 1, status: value }))
                }
              >
                <SelectTrigger className="w-40" aria-label="Filter by status">
                  <SelectValue placeholder="All statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  {statusOptions.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}

            {enableDateRange ? (
              <div className="flex items-center gap-2">
                <Input
                  type="date"
                  value={query.fromDate}
                  aria-label="From date"
                  onChange={(e) =>
                    setQuery((prev) => ({ ...prev, page: 1, fromDate: e.target.value }))
                  }
                  className="w-36"
                />
                <span className="text-xs text-muted-foreground">to</span>
                <Input
                  type="date"
                  value={query.toDate}
                  aria-label="To date"
                  onChange={(e) =>
                    setQuery((prev) => ({ ...prev, page: 1, toDate: e.target.value }))
                  }
                  className="w-36"
                />
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onRefresh ? (
              <Button type="button" variant="outline" size="sm" onClick={onRefresh}>
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Refresh
              </Button>
            ) : null}

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="outline" size="sm">
                  <Columns3 className="h-4 w-4" aria-hidden="true" />
                  Columns
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuLabel>Toggle Columns</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {columns.map((col) => (
                  <DropdownMenuCheckboxItem
                    key={col.key}
                    checked={visibleColumns[col.key] !== false}
                    onCheckedChange={(checked) =>
                      setVisibleColumns((prev) => ({ ...prev, [col.key]: Boolean(checked) }))
                    }
                  >
                    {col.header}
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            {canExport ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button" variant="outline" size="sm">
                    <Download className="h-4 w-4" aria-hidden="true" />
                    Export
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-44">
                  <DropdownMenuItem onClick={() => void handleExportExcel()}>
                    <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                    Excel (.xlsx)
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={handleExportCsv}>
                    <FileText className="h-4 w-4" aria-hidden="true" />
                    CSV (.csv)
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => window.print()}>
                    <Printer className="h-4 w-4" aria-hidden="true" />
                    Print View
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </div>
        </div>

        {bulkActions && bulkActions.length > 0 && selectedRows.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/60 px-3 py-2 text-sm">
            <span className="font-medium text-foreground">
              {selectedRows.length} item{selectedRows.length === 1 ? '' : 's'} selected
            </span>
            <div className="flex items-center gap-2">
              {bulkActions.map((action) => (
                <Button
                  key={action.label}
                  type="button"
                  size="sm"
                  variant={action.destructive ? 'destructive' : 'outline'}
                  onClick={() => action.onClick(selectedRows)}
                >
                  {action.label}
                </Button>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      {pagedRows.length === 0 ? (
        <EmptyState title={emptyTitle} description={emptyDescription} action={emptyAction} />
      ) : (
        <div className="rounded-lg border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                {bulkActions && bulkActions.length > 0 ? (
                  <TableHead className="w-10">
                    <Checkbox
                      checked={allSelected}
                      onCheckedChange={(checked) => toggleAllRows(Boolean(checked))}
                      aria-label="Select all rows"
                    />
                  </TableHead>
                ) : null}

                {activeColumns.map((col) => (
                  <TableHead key={col.key}>
                    {col.sortable ? (
                      <button
                        type="button"
                        onClick={() => handleSort(col.key)}
                        className="inline-flex items-center gap-1 font-semibold uppercase tracking-wide text-muted-foreground hover:text-foreground"
                      >
                        {col.header}
                        {query.sortBy === col.key ? (
                          query.sortOrder === 'asc' ? (
                            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                          )
                        ) : (
                          <ArrowUpDown className="h-3.5 w-3.5 opacity-50" aria-hidden="true" />
                        )}
                      </button>
                    ) : (
                      col.header
                    )}
                  </TableHead>
                ))}

                {crudActions || renderRowActions || (rowActions && rowActions.length > 0) ? (
                  <TableHead className="w-28 whitespace-nowrap text-right">Actions</TableHead>
                ) : null}
              </TableRow>
            </TableHeader>

            <TableBody>
              {pagedRows.map((row) => (
                <TableRow
                  key={row.id}
                  data-state={selectedIds[row.id] ? 'selected' : undefined}
                >
                  {bulkActions && bulkActions.length > 0 ? (
                    <TableCell>
                      <Checkbox
                        checked={Boolean(selectedIds[row.id])}
                        onCheckedChange={(checked) =>
                          setSelectedIds((prev) => ({ ...prev, [row.id]: Boolean(checked) }))
                        }
                        aria-label="Select row"
                      />
                    </TableCell>
                  ) : null}

                  {activeColumns.map((col) => (
                    <TableCell key={col.key}>{col.render(row)}</TableCell>
                  ))}

                  {renderRowActions ? (
                    <TableCell className="whitespace-nowrap text-right">
                      {renderRowActions(row)}
                    </TableCell>
                  ) : crudActions ? (
                    <TableCell className="whitespace-nowrap text-right">
                      <DataTableActions
                        row={row}
                        config={{
                          ...crudActions,
                          extraActions: crudActions.extraActions ?? rowActions,
                        }}
                      />
                    </TableCell>
                  ) : rowActions && rowActions.length > 0 ? (
                    <TableCell className="text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label="Open row actions"
                            className="h-8 w-8"
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {rowActions.map((action) => (
                            <DropdownMenuItem
                              key={action.label}
                              disabled={action.disabled?.(row)}
                              onClick={() => action.onClick(row)}
                              className={action.destructive ? 'text-destructive' : undefined}
                            >
                              {action.label}
                            </DropdownMenuItem>
                          ))}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>

          <div className="flex flex-col gap-3 border-t border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span>Rows per page:</span>
              <Select
                value={String(query.pageSize)}
                onValueChange={(val) =>
                  setQuery((prev) => ({ ...prev, page: 1, pageSize: Number(val) }))
                }
              >
                <SelectTrigger className="h-8 w-20" aria-label="Rows per page">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {APP_CONSTANTS.pageSizeOptions.map((size) => (
                    <SelectItem key={size} value={String(size)}>
                      {size}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <span>
                Total: <strong className="text-foreground">{effectiveTotal}</strong>
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">
                Page {currentPage} of {totalPages}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={currentPage <= 1}
                onClick={() => setQuery((prev) => ({ ...prev, page: currentPage - 1 }))}
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                Previous
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={currentPage >= totalPages}
                onClick={() => setQuery((prev) => ({ ...prev, page: currentPage + 1 }))}
              >
                Next
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
