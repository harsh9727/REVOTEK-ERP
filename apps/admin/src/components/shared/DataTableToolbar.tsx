import { Columns3, Download, FileSpreadsheet, FileText, Filter, Printer, RefreshCw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { ActiveFilterChips } from './ActiveFilterChips';
import { DataTableSearch } from './DataTableSearch';
import type { ActiveFilterChipItem } from './filter-types';

export interface ToolbarColumnMeta {
  key: string;
  header: string;
}

export interface DataTableToolbarProps {
  search: string;
  searchPlaceholder: string;
  debounceMs: number;
  isFetching?: boolean;
  onSearchChange: (nextSearch: string) => void;
  hasFilters: boolean;
  activeFilterCount: number;
  onOpenFilters: () => void;
  activeChips: ActiveFilterChipItem[];
  onRemoveChip: (chip: ActiveFilterChipItem) => void;
  onClearAllFilters: () => void;
  onRefresh?: () => void;
  columns: ToolbarColumnMeta[];
  visibleColumns: Record<string, boolean>;
  onToggleColumn: (key: string, visible: boolean) => void;
  canExport: boolean;
  onExportExcel: () => void | Promise<void>;
  onExportCsv: () => void;
  toolbarActions?: React.ReactNode;
  selectedCount: number;
  bulkActions?: Array<{
    label: string;
    destructive?: boolean;
    onClick: () => void;
  }>;
}

export function DataTableToolbar({
  search,
  searchPlaceholder,
  debounceMs,
  isFetching,
  onSearchChange,
  hasFilters,
  activeFilterCount,
  onOpenFilters,
  activeChips,
  onRemoveChip,
  onClearAllFilters,
  onRefresh,
  columns,
  visibleColumns,
  onToggleColumn,
  canExport,
  onExportExcel,
  onExportCsv,
  toolbarActions,
  selectedCount,
  bulkActions,
}: DataTableToolbarProps) {
  return (
    <TooltipProvider delayDuration={180}>
      <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-2">
            <DataTableSearch
              value={search}
              debounceMs={debounceMs}
              placeholder={searchPlaceholder}
              isFetching={isFetching}
              onDebouncedChange={onSearchChange}
            />

            {hasFilters ? (
              <Button
                type="button"
                variant={activeFilterCount > 0 ? 'secondary' : 'outline'}
                size="sm"
                onClick={onOpenFilters}
                aria-label={
                  activeFilterCount > 0 ? `Filters (${activeFilterCount} active)` : 'Filters'
                }
                className={
                  activeFilterCount > 0
                    ? 'border border-primary/30 bg-primary/10 text-primary hover:bg-primary/15'
                    : undefined
                }
              >
                <Filter className="h-4 w-4" aria-hidden="true" />
                <span>Filters</span>
                {activeFilterCount > 0 ? (
                  <Badge
                    variant="default"
                    className="ml-0.5 h-5 min-w-[20px] rounded-full px-1.5 text-[11px]"
                  >
                    {activeFilterCount}
                  </Badge>
                ) : null}
              </Button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onRefresh ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button type="button" variant="outline" size="sm" onClick={onRefresh}>
                    <RefreshCw
                      className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    Refresh
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Reload table records</TooltipContent>
              </Tooltip>
            ) : null}

            <DropdownMenu>
              <Tooltip>
                <TooltipTrigger asChild>
                  <DropdownMenuTrigger asChild>
                    <Button type="button" variant="outline" size="sm">
                      <Columns3 className="h-4 w-4" aria-hidden="true" />
                      Columns
                    </Button>
                  </DropdownMenuTrigger>
                </TooltipTrigger>
                <TooltipContent>Show or hide table columns</TooltipContent>
              </Tooltip>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuLabel>Toggle Columns</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {columns.map((col) => (
                  <DropdownMenuCheckboxItem
                    key={col.key}
                    checked={visibleColumns[col.key] !== false}
                    onCheckedChange={(checked) => onToggleColumn(col.key, Boolean(checked))}
                  >
                    {col.header}
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            {canExport ? (
              <DropdownMenu>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <DropdownMenuTrigger asChild>
                      <Button type="button" variant="outline" size="sm">
                        <Download className="h-4 w-4" aria-hidden="true" />
                        Export
                      </Button>
                    </DropdownMenuTrigger>
                  </TooltipTrigger>
                  <TooltipContent>Export visible table rows</TooltipContent>
                </Tooltip>
                <DropdownMenuContent align="end" className="w-44">
                  <DropdownMenuItem onClick={() => void onExportExcel()}>
                    <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                    Excel (.xlsx)
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={onExportCsv}>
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

            {toolbarActions}
          </div>
        </div>

        <ActiveFilterChips
          chips={activeChips}
          onRemoveChip={onRemoveChip}
          onClearAll={onClearAllFilters}
        />

        {bulkActions && bulkActions.length > 0 && selectedCount > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/60 px-3 py-2 text-sm">
            <span className="font-medium text-foreground">
              {selectedCount} item{selectedCount === 1 ? '' : 's'} selected
            </span>
            <div className="flex items-center gap-2">
              {bulkActions.map((action) => (
                <Button
                  key={action.label}
                  type="button"
                  size="sm"
                  variant={action.destructive ? 'destructive' : 'outline'}
                  onClick={action.onClick}
                >
                  {action.label}
                </Button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </TooltipProvider>
  );
}
