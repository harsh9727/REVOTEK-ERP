import * as React from 'react';
import { FileSpreadsheet, FileText, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export type RecordDownloadFormat = 'pdf' | 'xlsx';

export interface DownloadFormatDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  recordTitle?: string;
  isDownloading?: RecordDownloadFormat | null;
  onSelectFormat: (format: RecordDownloadFormat) => void | Promise<void>;
}

export function DownloadFormatDialog({
  open,
  onOpenChange,
  recordTitle = 'Selected Record',
  isDownloading = null,
  onSelectFormat,
}: DownloadFormatDialogProps) {
  const busy = Boolean(isDownloading);

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Download Record Report</DialogTitle>
          <DialogDescription>
            Choose a file format to download <span className="font-medium text-foreground">{recordTitle}</span>.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2.5 py-2">
          <Button
            type="button"
            variant="outline"
            className="justify-start gap-3 h-11"
            disabled={busy}
            onClick={() => void onSelectFormat('pdf')}
          >
            {isDownloading === 'pdf' ? (
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
            ) : (
              <FileText className="h-4 w-4 text-primary" />
            )}
            <div className="text-left">
              <div className="text-sm font-medium">Download PDF</div>
              <div className="text-xs text-muted-foreground">Branded corporate report (.pdf)</div>
            </div>
          </Button>
          <Button
            type="button"
            variant="outline"
            className="justify-start gap-3 h-11"
            disabled={busy}
            onClick={() => void onSelectFormat('xlsx')}
          >
            {isDownloading === 'xlsx' ? (
              <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
            ) : (
              <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
            )}
            <div className="text-left">
              <div className="text-sm font-medium">Download Excel</div>
              <div className="text-xs text-muted-foreground">Structured workbook (.xlsx)</div>
            </div>
          </Button>
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" disabled={busy} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
