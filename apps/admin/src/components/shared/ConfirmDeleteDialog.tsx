import { ConfirmDialog } from '@/components/shared/ConfirmDialog';

export interface ConfirmDeleteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  entityName?: string;
  recordLabel?: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  isLoading?: boolean;
  onConfirm: () => void | Promise<void>;
}

export function ConfirmDeleteDialog({
  open,
  onOpenChange,
  title = 'Confirm Delete',
  entityName = 'record',
  recordLabel,
  description,
  confirmLabel = 'Confirm Delete',
  cancelLabel = 'Cancel',
  isLoading = false,
  onConfirm,
}: ConfirmDeleteDialogProps) {
  const targetText = recordLabel ? `${entityName} (${recordLabel})` : `this ${entityName}`;
  const resolvedDescription =
    description ??
    `Are you sure you want to delete ${targetText}? This action may affect related records. Please review before proceeding.`;

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={resolvedDescription}
      confirmLabel={confirmLabel}
      cancelLabel={cancelLabel}
      variant="destructive"
      isLoading={isLoading}
      onConfirm={onConfirm}
    />
  );
}
