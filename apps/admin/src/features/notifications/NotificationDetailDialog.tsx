import type { NotificationItem } from '@revotek/shared';
import {
  Archive,
  CheckCheck,
  ExternalLink,
  MailOpen,
  ShieldAlert,
  Trash2,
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
import {
  getCategoryLabel,
  getEffectivePriority,
  getPriorityBadgeVariant,
} from './notification-helpers';

interface NotificationDetailDialogProps {
  notification: NotificationItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onToggleRead: (item: NotificationItem) => void;
  onArchive: (item: NotificationItem) => void;
  onDelete: (item: NotificationItem) => void;
  onOpenRecord: (item: NotificationItem) => void;
  isBusy?: boolean;
}

export function NotificationDetailDialog({
  notification,
  open,
  onOpenChange,
  onToggleRead,
  onArchive,
  onDelete,
  onOpenRecord,
  isBusy = false,
}: NotificationDetailDialogProps) {
  if (!notification) return null;

  const priority = getEffectivePriority(notification);
  const canOpen = Boolean(notification.actionPath) && notification.canOpenRelatedRecord !== false;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={getPriorityBadgeVariant(priority)}>{priority.toUpperCase()}</Badge>
            <Badge variant="outline">{getCategoryLabel(notification.category)}</Badge>
            <Badge variant={notification.isRead ? 'secondary' : 'default'}>
              {notification.isRead ? 'Read' : 'Unread'}
            </Badge>
            {notification.isArchived ? <Badge variant="secondary">Archived</Badge> : null}
          </div>
          <DialogTitle className="pt-1 text-lg">{notification.title}</DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Created {new Date(notification.createdAt).toLocaleString()}
            {notification.readAt ? ` • Read ${new Date(notification.readAt).toLocaleString()}` : ''}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="rounded-lg border border-border bg-muted/30 p-3 text-sm text-foreground">
            {notification.message}
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-md border border-border p-2.5">
              <p className="font-medium text-muted-foreground">Module</p>
              <p className="mt-0.5 font-semibold text-foreground">
                {getCategoryLabel(notification.module ?? notification.category)}
              </p>
            </div>
            <div className="rounded-md border border-border p-2.5">
              <p className="font-medium text-muted-foreground">Event Type</p>
              <p className="mt-0.5 font-mono text-foreground">
                {notification.eventType ?? 'general.alert'}
              </p>
            </div>
            <div className="rounded-md border border-border p-2.5">
              <p className="font-medium text-muted-foreground">Related Entity</p>
              <p className="mt-0.5 font-mono text-foreground">
                {notification.relatedEntityType ?? '—'}
              </p>
            </div>
            <div className="rounded-md border border-border p-2.5">
              <p className="font-medium text-muted-foreground">Record Reference ID</p>
              <p className="mt-0.5 truncate font-mono text-foreground">
                {notification.relatedEntityId ?? '—'}
              </p>
            </div>
          </div>

          {notification.actionPath && notification.canOpenRelatedRecord === false ? (
            <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                You can view this alert summary, but you lack module permissions to open the linked
                ERP record directly.
              </span>
            </div>
          ) : null}
        </div>

        <DialogFooter className="flex-wrap gap-2 sm:justify-between">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isBusy}
              onClick={() => onToggleRead(notification)}
            >
              {notification.isRead ? (
                <>
                  <MailOpen className="h-4 w-4" /> Mark Unread
                </>
              ) : (
                <>
                  <CheckCheck className="h-4 w-4" /> Mark Read
                </>
              )}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isBusy}
              onClick={() => onArchive(notification)}
            >
              <Archive className="h-4 w-4" />
              {notification.isArchived ? 'Restore' : 'Archive'}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-destructive hover:text-destructive"
              disabled={isBusy}
              onClick={() => onDelete(notification)}
            >
              <Trash2 className="h-4 w-4" /> Delete
            </Button>
          </div>

          {canOpen ? (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                onOpenRecord(notification);
                onOpenChange(false);
              }}
            >
              <ExternalLink className="h-4 w-4" /> Open Related Record
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
