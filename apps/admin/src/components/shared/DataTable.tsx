import * as React from 'react';
import { APP_CONSTANTS } from '@revotek/shared';
import { ArrowDown, ArrowUp, ArrowUpDown, MoreHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useDataTableFilters } from '@/hooks/useDataTableFilters';
import { exportRowsToCsv, exportRowsToExcel } from '@/lib/export/table-export';
import { DataTableActions, type DataTableActionsConfig } from './DataTableActions';
import { DataTableFilterDrawer } from './DataTableFilterDrawer';
import { DataTablePagination } from './DataTablePagination';
import { DataTableToolbar } from './DataTableToolbar';
import {
  buildEmptyFilterValues,
  isDateRangeValue,
  type FilterFieldConfig,
  type FilterValue,
  type FilterValuesMap,
} from './filter-types';
import { EmptyState, ErrorState, PageLoadingState } from './StateViews';
import { useToast } from './ToastProvider';

export type { FilterFieldConfig, FilterOption, FilterValue, FilterValuesMap } from './filter-types';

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
  isFetching?: boolean;
  isError?: boolean;
  errorMessage?: string;
  requestId?: string;
  onRetry?: () => void;
  onRefresh?: () => void;
  searchPlaceholder?: string;
  searchDebounceMs?: number;
  statusOptions?: Array<{ label: string; value: string }>;
  enableDateRange?: boolean;
  filterConfig?: FilterFieldConfig[];
  filterValues?: FilterValuesMap;
  onFilterValuesChange?: (next: FilterValuesMap) => void;
  syncUrlParams?: boolean;
  toolbarActions?: React.ReactNode;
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

function matchesFilterValue<T extends Record<string, unknown>>(
  row: T,
  field: FilterFieldConfig,
  rawVal: FilterValue,
): boolean {
  if (rawVal === undefined || rawVal === null || rawVal === '' || rawVal === 'all') {
    return true;
  }
  if (field.matchRow) {
    return field.matchRow(row, rawVal);
  }

  const rowVal = row[field.key];
  if (field.type === 'multi_select' && Array.isArray(rawVal)) {
    if (rawVal.length === 0) return true;
    if (rowVal === null || rowVal === undefined) return false;
    return rawVal.includes(String(rowVal));
  }

  if (field.type === 'date_range' && isDateRangeValue(rawVal)) {
    const { from, to } = rawVal;
    if (!from && !to) return true;
    const dateRaw =
      (row[field.key] as string | undefined) ??
      (row.createdAt as string | undefined) ??
      (row.date as string | undefined);
    if (!dateRaw) return false;
    const normalized = String(dateRaw).slice(0, 10);
    if (from && normalized < from) return false;
    if (to && normalized > to) return false;
    return true;
  }

  if (field.type === 'boolean') {
    const targetBool = rawVal === true || rawVal === 'true';
    return Boolean(rowVal) === targetBool;
  }

  if (field.type === 'select') {
    return String(rowVal ?? '') === String(rawVal);
  }

  return String(rowVal ?? '')
    .toLowerCase()
    .includes(String(rawVal).trim().toLowerCase());
}

export function DataTable<T extends { id: string }>({
  data,
  columns,
  isLoading = false,
  isFetching = false,
  isError = false,
  errorMessage = 'Failed to load table records.',
  requestId,
  onRetry,
  onRefresh,
  searchPlaceholder = 'Search records...',
  searchDebounceMs = 400,
  statusOptions,
  enableDateRange = false,
  filterConfig,
  filterValues,
  onFilterValuesChange,
  syncUrlParams = false,
  toolbarActions,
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
  const hasLoadedOnceRef = React.useRef(false);
  if (!isLoading) {
    hasLoadedOnceRef.current = true;
  }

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

  // Merge explicit filterConfig with legacy statusOptions & enableDateRange into a single Filter Drawer model
  const mergedFilterConfigs = React.useMemo<FilterFieldConfig[]>(() => {
    const configs: FilterFieldConfig[] = [...(filterConfig ?? [])];
    const existingKeys = new Set(configs.map((c) => c.key));

    if (statusOptions && statusOptions.length > 0 && !existingKeys.has('status')) {
      configs.push({
        key: 'status',
        label: 'Status',
        type: 'select',
        allLabel: 'All Statuses',
        options: statusOptions,
      });
    }

    if (enableDateRange && !existingKeys.has('dateRange')) {
      configs.push({
        key: 'dateRange',
        label: 'Date Range',
        type: 'date_range',
      });
    }

    return configs;
  }, [filterConfig, statusOptions, enableDateRange]);

  const usesLegacyStatus = Boolean(
    statusOptions && statusOptions.length > 0 && !(filterConfig ?? []).some((c) => c.key === 'status'),
  );
  const usesLegacyDateRange = Boolean(
    enableDateRange && !(filterConfig ?? []).some((c) => c.key === 'dateRange'),
  );

  const [internalModuleFilters, setInternalModuleFilters] = React.useState<FilterValuesMap>(() =>
    buildEmptyFilterValues(mergedFilterConfigs),
  );

  const combinedControlledValues = React.useMemo<FilterValuesMap | undefined>(() => {
    if (mergedFilterConfigs.length === 0) {
      return undefined;
    }
    const base: FilterValuesMap = {
      ...(filterValues ?? internalModuleFilters),
    };
    if (usesLegacyStatus) {
      base.status = query.status || 'all';
    }
    if (usesLegacyDateRange) {
      base.dateRange = { from: query.fromDate || '', to: query.toDate || '' };
    }
    return base;
  }, [mergedFilterConfigs.length, filterValues, internalModuleFilters, usesLegacyStatus, usesLegacyDateRange, query.status, query.fromDate, query.toDate]);

  const handleCombinedFiltersChange = React.useCallback(
    (next: FilterValuesMap) => {
      if (usesLegacyStatus || usesLegacyDateRange) {
        setQuery((prev) => ({
          ...prev,
          page: 1,
          status: usesLegacyStatus ? String(next.status || 'all') : prev.status,
          fromDate:
            usesLegacyDateRange && isDateRangeValue(next.dateRange)
              ? next.dateRange.from
              : prev.fromDate,
          toDate:
            usesLegacyDateRange && isDateRangeValue(next.dateRange)
              ? next.dateRange.to
              : prev.toDate,
        }));
      } else {
        setQuery((prev) => ({ ...prev, page: 1 }));
      }

      if (!filterValues) {
        setInternalModuleFilters(next);
      }
      onFilterValuesChange?.(next);
    },
    [usesLegacyStatus, usesLegacyDateRange, filterValues, onFilterValuesChange, setQuery],
  );

  const filterState = useDataTableFilters({
    configs: mergedFilterConfigs,
    controlledValues: combinedControlledValues,
    onControlledChange: handleCombinedFiltersChange,
    syncUrlParams,
  });

  const [filterDrawerOpen, setFilterDrawerOpen] = React.useState(false);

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

    // Apply client-side filters with AND logic when backend query is not externally controlled
    if (mergedFilterConfigs.length > 0) {
      result = result.filter((row) =>
        mergedFilterConfigs.every((field) => {
          const val = filterState.appliedValues[field.key];
          if (field.key === 'dateRange' && isDateRangeValue(val) && !field.matchRow) {
            const { from, to } = val;
            if (!from && !to) return true;
            const rec = row as Record<string, unknown>;
            const rawDate = (rec.createdAt ?? rec.attendanceDate ?? rec.joiningDate ?? rec.date ?? '') as string;
            if (!rawDate) return false;
            const iso = String(rawDate).slice(0, 10);
            if (from && iso < from) return false;
            if (to && iso > to) return false;
            return true;
          }
          return matchesFilterValue(row as Record<string, unknown>, field, val);
        }),
      );
    }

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
  }, [data, columns, query.search, query.sortBy, query.sortOrder, onQueryChange, mergedFilterConfigs, filterState.appliedValues]);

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

  const handleSearchChange = React.useCallback(
    (nextSearch: string) => {
      setQuery((prev) => ({ ...prev, page: 1, search: nextSearch }));
    },
    [setQuery],
  );

  const toolbarColumns = React.useMemo(
    () => columns.map((c) => ({ key: c.key, header: c.header })),
    [columns],
  );

  const toolbarBulkActions = React.useMemo(
    () =>
      bulkActions?.map((action) => ({
        label: action.label,
        destructive: action.destructive,
        onClick: () => action.onClick(selectedRows),
      })),
    [bulkActions, selectedRows],
  );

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

  if (isLoading && !hasLoadedOnceRef.current && data.length === 0) {
    return <PageLoadingState rows={6} />;
  }

  if (isError) {
    return <ErrorState message={errorMessage} requestId={requestId} onRetry={onRetry} />;
  }

  const showTableBusy = isLoading || isFetching;

  return (
    <div className="space-y-4">
      <DataTableToolbar
        search={query.search}
        searchPlaceholder={searchPlaceholder}
        debounceMs={searchDebounceMs}
        isFetching={showTableBusy}
        onSearchChange={handleSearchChange}
        hasFilters={mergedFilterConfigs.length > 0}
        activeFilterCount={filterState.activeCount}
        onOpenFilters={() => setFilterDrawerOpen(true)}
        activeChips={filterState.activeChips}
        onRemoveChip={filterState.removeChip}
        onClearAllFilters={filterState.clearAll}
        onRefresh={onRefresh}
        columns={toolbarColumns}
        visibleColumns={visibleColumns}
        onToggleColumn={(key, visible) =>
          setVisibleColumns((prev) => ({ ...prev, [key]: visible }))
        }
        canExport={canExport}
        onExportExcel={handleExportExcel}
        onExportCsv={handleExportCsv}
        toolbarActions={toolbarActions}
        selectedCount={selectedRows.length}
        bulkActions={toolbarBulkActions}
      />

      {mergedFilterConfigs.length > 0 ? (
        <DataTableFilterDrawer
          open={filterDrawerOpen}
          onOpenChange={setFilterDrawerOpen}
          configs={mergedFilterConfigs}
          appliedValues={filterState.appliedValues}
          onApply={filterState.setAppliedValues}
        />
      ) : null}

      {isLoading && pagedRows.length === 0 ? (
        <div className="rounded-lg border border-border bg-card p-4 space-y-2.5" aria-busy="true">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : pagedRows.length === 0 ? (
        <EmptyState title={emptyTitle} description={emptyDescription} action={emptyAction} />
      ) : (
        <div className="overflow-hidden rounded-lg border border-border bg-card shadow-sm">
          <Table aria-busy={showTableBusy}>
            <TableHeader>
              <TableRow>
                {bulkActions && bulkActions.length > 0 ? (
                  <TableHead className="w-10">
                    <Checkbox
                      checked={allSelected}
                      onCheckedChange={(checked) => toggleAllRows(Boolean(checked))}
                      aria-label="Select all rows"
                      className="border-primary-foreground/70 data-[state=checked]:border-primary-foreground data-[state=checked]:bg-primary-foreground data-[state=checked]:text-primary"
                    />
                  </TableHead>
                ) : null}

                {activeColumns.map((col) => (
                  <TableHead key={col.key}>
                    {col.sortable ? (
                      <button
                        type="button"
                        onClick={() => handleSort(col.key)}
                        className="-mx-1.5 inline-flex items-center gap-1.5 rounded px-1.5 py-1 text-[12px] font-semibold uppercase tracking-wider text-primary-foreground/95 transition-colors hover:bg-primary-foreground/10 hover:text-primary-foreground"
                      >
                        {col.header}
                        {query.sortBy === col.key ? (
                          query.sortOrder === 'asc' ? (
                            <ArrowUp className="h-3.5 w-3.5 text-primary-foreground" aria-hidden="true" />
                          ) : (
                            <ArrowDown className="h-3.5 w-3.5 text-primary-foreground" aria-hidden="true" />
                          )
                        ) : (
                          <ArrowUpDown className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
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

            <TableBody className={showTableBusy ? 'opacity-65 transition-opacity' : undefined}>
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

          <DataTablePagination
            page={currentPage}
            pageSize={query.pageSize}
            totalPages={totalPages}
            totalItems={effectiveTotal}
            onPageChange={(nextPage) => setQuery((prev) => ({ ...prev, page: nextPage }))}
            onPageSizeChange={(nextSize) =>
              setQuery((prev) => ({ ...prev, page: 1, pageSize: nextSize }))
            }
          />
        </div>
      )}
    </div>
  );
}
