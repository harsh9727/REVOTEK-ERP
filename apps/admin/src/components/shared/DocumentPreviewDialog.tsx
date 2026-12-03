import * as React from 'react';
import {
  Download,
  FileText,
  Maximize2,
  Minimize2,
  Printer,
  RotateCw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export interface DocumentPreviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  subtitle?: string;
  fileName: string;
  mimeType: string;
  signedUrl: string | null;
  canDownload?: boolean;
  canPrint?: boolean;
  badgeText?: string;
  onDownload?: () => void;
  isLoading?: boolean;
}

export function DocumentPreviewDialog({
  open,
  onOpenChange,
  title,
  subtitle,
  fileName,
  mimeType,
  signedUrl,
  canDownload = true,
  canPrint = false,
  badgeText,
  onDownload,
  isLoading = false,
}: DocumentPreviewDialogProps) {
  const [fullscreen, setFullscreen] = React.useState(false);
  const [zoom, setZoom] = React.useState(1);
  const [rotation, setRotation] = React.useState(0);

  React.useEffect(() => {
    if (!open) {
      setZoom(1);
      setRotation(0);
      setFullscreen(false);
    }
  }, [open]);

  const lowerName = fileName.toLowerCase();
  const isPdf = mimeType === 'application/pdf' || lowerName.endsWith('.pdf');
  const isImage =
    mimeType.startsWith('image/') ||
    /\.(jpg|jpeg|png|webp|gif)$/i.test(lowerName);
  const isOffice =
    /\.(doc|docx|xls|xlsx|csv)$/i.test(lowerName) ||
    mimeType.includes('word') ||
    mimeType.includes('excel') ||
    mimeType.includes('spreadsheet') ||
    mimeType.includes('csv');

  const officeViewerUrl = React.useMemo(() => {
    if (!signedUrl || !isOffice || lowerName.endsWith('.csv')) return null;
    return `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(signedUrl)}`;
  }, [signedUrl, isOffice, lowerName]);

  const handlePrint = () => {
    if (!signedUrl) return;
    const win = window.open(signedUrl, '_blank', 'noopener,noreferrer');
    if (win) {
      setTimeout(() => {
        try {
          win.print();
        } catch {
          // Cross-origin PDFs handle print inside browser viewer
        }
      }, 600);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={
          fullscreen
            ? 'flex h-[94vh] max-w-[96vw] flex-col'
            : 'flex max-h-[90vh] max-w-4xl flex-col'
        }
      >
        <DialogHeader className="shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
            <div>
              <DialogTitle className="flex items-center gap-2">
                <span>{title}</span>
                {badgeText ? <Badge variant="secondary">{badgeText}</Badge> : null}
              </DialogTitle>
              <DialogDescription className="mt-1">
                {subtitle ?? fileName}
              </DialogDescription>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {isImage ? (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                    title="Zoom out"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                    title="Zoom in"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setRotation((r) => (r + 90) % 360)}
                    title="Rotate 90°"
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                  </Button>
                </>
              ) : null}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setFullscreen((f) => !f)}
                title={fullscreen ? 'Exit fullscreen' : 'Fullscreen preview'}
              >
                {fullscreen ? (
                  <Minimize2 className="h-3.5 w-3.5" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" />
                )}
              </Button>
              {canPrint && signedUrl ? (
                <Button type="button" size="sm" variant="outline" onClick={handlePrint}>
                  <Printer className="h-3.5 w-3.5" />
                  Print
                </Button>
              ) : null}
              {canDownload && signedUrl ? (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    if (onDownload) {
                      onDownload();
                    } else {
                      window.open(signedUrl, '_blank', 'noopener,noreferrer');
                    }
                  }}
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </Button>
              ) : null}
            </div>
          </div>
        </DialogHeader>

        <div className="min-h-[360px] flex-1 overflow-auto rounded-lg border border-border bg-muted/20 p-2">
          {isLoading ? (
            <div className="flex h-full min-h-[320px] items-center justify-center text-sm text-muted-foreground">
              Generating authenticated preview URL...
            </div>
          ) : !signedUrl ? (
            <div className="flex h-full min-h-[320px] flex-col items-center justify-center gap-2 text-center text-sm text-muted-foreground">
              <FileText className="h-8 w-8 text-muted-foreground/60" />
              <p>Preview unavailable or access restricted.</p>
            </div>
          ) : isPdf ? (
            <iframe
              title={fileName}
              src={signedUrl}
              className={fullscreen ? 'h-[74vh] w-full rounded border bg-white' : 'h-[62vh] w-full rounded border bg-white'}
            />
          ) : isImage ? (
            <div className="flex min-h-[360px] items-center justify-center overflow-auto p-4">
              <img
                src={signedUrl}
                alt={title}
                style={{
                  transform: `scale(${zoom}) rotate(${rotation}deg)`,
                  transformOrigin: 'center center',
                }}
                className="max-h-[60vh] rounded object-contain shadow-sm transition-transform duration-150"
              />
            </div>
          ) : officeViewerUrl ? (
            <div className="space-y-2">
              <iframe
                title={fileName}
                src={officeViewerUrl}
                className={fullscreen ? 'h-[70vh] w-full rounded border bg-white' : 'h-[58vh] w-full rounded border bg-white'}
              />
              <p className="text-center text-xs text-muted-foreground">
                If your browser restricts external Office preview frames, use Download to open locally.
              </p>
            </div>
          ) : (
            <div className="flex h-full min-h-[320px] flex-col items-center justify-center gap-3 p-6 text-center">
              <FileText className="h-10 w-10 text-primary" />
              <div>
                <p className="font-medium text-foreground">{fileName}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Inline preview is not supported for {mimeType || 'this file format'}. Use the authorized download action below.
                </p>
              </div>
              {canDownload ? (
                <Button
                  type="button"
                  onClick={() => {
                    if (onDownload) onDownload();
                    else window.open(signedUrl, '_blank', 'noopener,noreferrer');
                  }}
                >
                  <Download className="h-4 w-4" />
                  Download File
                </Button>
              ) : null}
            </div>
          )}
        </div>

        <DialogFooter className="shrink-0">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Close Preview
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
