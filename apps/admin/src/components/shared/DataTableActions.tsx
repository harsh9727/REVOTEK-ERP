import * as React from 'react';
import {
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Loader2,
  MoreHorizontal,
  Pencil,
  Trash2,
} from 'lucide-react';
import type { DataTableRowAction } from '@/components/shared/DataTable';
import type { RecordDownloadFormat } from '@/components/shared/DownloadFormatDialog';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

export interface IconActionButtonProps {
  label: string;
  tooltip?: string;
  onClick?: () => void;
  disabled?: boolean;
  isLoading?: boolean;
  icon: React.ReactNode;
  className?: string;
}

function ActionTooltipButton({
  label,
  tooltip,
  onClick,
  disabled = false,
  isLoading = false,
  icon,
  className,
}: IconActionButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="inline-flex">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={label}
            disabled={disabled || isLoading}
            onClick={(e) => {
              e.stopPropagation();
              onClick?.();
            }}
            className={cn('h-7 w-7 rounded-md text-muted-foreground', className)}
          >
            {isLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : icon}
          </Button>
        </span>
      </TooltipTrigger>
      <TooltipContent>{tooltip ?? label}</TooltipContent>
    </Tooltip>
  );
}

export function ViewAction({
  label = 'View',
  tooltip = 'View',
  onClick,
  disabled,
}: {
  label?: string;
  tooltip?: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <ActionTooltipButton
      label={label}
      tooltip={tooltip}
      disabled={disabled}
      onClick={onClick}
      icon={<Eye className="h-3.5 w-3.5" />}
      className="hover:bg-slate-100 hover:text-slate-900"
    />
  );
}

export function EditAction({
  label = 'Edit',
  tooltip = 'Edit',
  onClick,
  disabled,
}: {
  label?: string;
  tooltip?: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <ActionTooltipButton
      label={label}
      tooltip={tooltip}
      disabled={disabled}
      onClick={onClick}
      icon={<Pencil className="h-3.5 w-3.5" />}
      className="hover:bg-blue-50 hover:text-primary"
    />
  );
}

export function DeleteAction({
  label = 'Delete',
  tooltip = 'Delete',
  onClick,
  disabled,
  isLoading,
}: {
  label?: string;
  tooltip?: string;
  onClick: () => void;
  disabled?: boolean;
  isLoading?: boolean;
}) {
  return (
    <ActionTooltipButton
      label={label}
      tooltip={tooltip}
      disabled={disabled}
      isLoading={isLoading}
      onClick={onClick}
      icon={<Trash2 className="h-3.5 w-3.5" />}
      className="text-destructive/80 hover:bg-destructive/10 hover:text-destructive"
    />
  );
}

export function DownloadAction({
  label = 'Download',
  tooltip = 'Download',
  onDownload,
  disabled = false,
  supportsPdf = true,
  supportsExcel = true,
}: {
  label?: string;
  tooltip?: string;
  onDownload: (format: RecordDownloadFormat) => void | Promise<void>;
  disabled?: boolean;
  supportsPdf?: boolean;
  supportsExcel?: boolean;
}) {
  const [downloading, setDownloading] = React.useState(false);

  const trigger = async (format: RecordDownloadFormat) => {
    if (downloading || disabled) return;
    setDownloading(true);
    try {
      await onDownload(format);
    } finally {
      setDownloading(false);
    }
  };

  if (supportsPdf && !supportsExcel) {
    return (
      <ActionTooltipButton
        label={label}
        tooltip={tooltip}
        disabled={disabled}
        isLoading={downloading}
        onClick={() => void trigger('pdf')}
        icon={<Download className="h-3.5 w-3.5" />}
        className="hover:bg-emerald-50 hover:text-emerald-700"
      />
    );
  }

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="inline-flex">
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={label}
                disabled={disabled || downloading}
                onClick={(e) => e.stopPropagation()}
                className="h-7 w-7 rounded-md text-muted-foreground hover:bg-emerald-50 hover:text-emerald-700"
              >
                {downloading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
              </Button>
            </DropdownMenuTrigger>
          </span>
        </TooltipTrigger>
        <TooltipContent>{tooltip ?? label}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
        {supportsPdf ? (
          <DropdownMenuItem onClick={() => void trigger('pdf')}>
            <FileText className="h-4 w-4 text-primary" />
            <span>Download PDF</span>
          </DropdownMenuItem>
        ) : null}
        {supportsExcel ? (
          <DropdownMenuItem onClick={() => void trigger('xlsx')}>
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
            <span>Download Excel</span>
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export interface DataTableActionsConfig<T> {
  onView?: (row: T) => void;
  onEdit?: (row: T) => void;
  onDelete?: (row: T) => void;
  onDownload?: (row: T, format: RecordDownloadFormat) => void | Promise<void>;
  canView?: boolean | ((row: T) => boolean);
  canEdit?: boolean | ((row: T) => boolean);
  canDelete?: boolean | ((row: T) => boolean);
  canDownload?: boolean | ((row: T) => boolean);
  viewTooltip?: string | ((row: T) => string);
  editTooltip?: string | ((row: T) => string);
  deleteTooltip?: string | ((row: T) => string);
  downloadTooltip?: string | ((row: T) => string);
  viewDisabled?: (row: T) => boolean;
  editDisabled?: (row: T) => boolean;
  deleteDisabled?: (row: T) => boolean;
  downloadDisabled?: (row: T) => boolean;
  extraActions?: DataTableRowAction<T>[];
}

function resolveBool<T>(value: boolean | ((row: T) => boolean) | undefined, row: T, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  return typeof value === 'function' ? value(row) : value;
}

function resolveText<T>(value: string | ((row: T) => string) | undefined, row: T, fallback: string): string {
  if (value === undefined) return fallback;
  return typeof value === 'function' ? value(row) : value;
}

export function DataTableActions<T>({
  row,
  config,
}: {
  row: T;
  config: DataTableActionsConfig<T>;
}) {
  const showView = Boolean(config.onView) && resolveBool(config.canView, row, true);
  const showEdit = Boolean(config.onEdit) && resolveBool(config.canEdit, row, true);
  const showDelete = Boolean(config.onDelete) && resolveBool(config.canDelete, row, true);
  const showDownload = Boolean(config.onDownload) && resolveBool(config.canDownload, row, true);
  const visibleExtra = (config.extraActions ?? []).filter((item) => !item.disabled?.(row));

  return (
    <TooltipProvider delayDuration={180}>
      <div className="inline-flex items-center justify-end gap-0.5 whitespace-nowrap">
        {showView ? (
          <ViewAction
            tooltip={resolveText(config.viewTooltip, row, 'View')}
            disabled={config.viewDisabled?.(row)}
            onClick={() => config.onView?.(row)}
          />
        ) : null}
        {showEdit ? (
          <EditAction
            tooltip={resolveText(config.editTooltip, row, 'Edit')}
            disabled={config.editDisabled?.(row)}
            onClick={() => config.onEdit?.(row)}
          />
        ) : null}
        {showDelete ? (
          <DeleteAction
            tooltip={resolveText(config.deleteTooltip, row, 'Delete')}
            disabled={config.deleteDisabled?.(row)}
            onClick={() => config.onDelete?.(row)}
          />
        ) : null}
        {showDownload ? (
          <DownloadAction
            tooltip={resolveText(config.downloadTooltip, row, 'Download')}
            disabled={config.downloadDisabled?.(row)}
            onDownload={(format) => config.onDownload!(row, format)}
          />
        ) : null}
        {visibleExtra.length > 0 ? (
          <DropdownMenu>
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="inline-flex">
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="More actions"
                      onClick={(e) => e.stopPropagation()}
                      className="h-7 w-7 rounded-md text-muted-foreground hover:bg-accent"
                    >
                      <MoreHorizontal className="h-3.5 w-3.5" />
                    </Button>
                  </DropdownMenuTrigger>
                </span>
              </TooltipTrigger>
              <TooltipContent>More actions</TooltipContent>
            </Tooltip>
            <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
              {visibleExtra.map((action) => (
                <DropdownMenuItem
                  key={action.label}
                  className={action.destructive ? 'text-destructive focus:text-destructive' : undefined}
                  onClick={() => action.onClick(row)}
                >
                  {action.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
    </TooltipProvider>
  );
}
