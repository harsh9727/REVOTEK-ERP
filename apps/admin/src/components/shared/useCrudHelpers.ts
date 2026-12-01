import * as React from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { RecordExportEntityType } from '@revotek/shared';
import type { RecordDownloadFormat } from '@/components/shared/DownloadFormatDialog';
import { useToast } from '@/components/shared/ToastProvider';
import { apiDelete } from '@/lib/api/client';
import { downloadRecordReport } from '@/lib/export/record-download';

export function useRecordDownload() {
  const { toast } = useToast();

  return React.useCallback(
    async (
      entityType: RecordExportEntityType,
      id: string,
      format: RecordDownloadFormat,
      fallbackFilenameBase?: string,
    ) => {
      try {
        const filename = await downloadRecordReport(entityType, id, format, fallbackFilenameBase);
        toast.success('Download ready', `${filename} downloaded successfully.`);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to download record report.';
        toast.error('Download failed', message);
      }
    },
    [toast],
  );
}

export function useConfirmDeleteState<T extends { id: string }>(options: {
  buildUrl: (row: T) => string;
  invalidateKeys: readonly (readonly unknown[])[];
  successTitle?: string;
  buildSuccessMessage?: (row: T) => string;
  method?: 'delete' | 'post';
  postMutate?: (row: T) => Promise<unknown>;
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [target, setTarget] = React.useState<T | null>(null);

  const mutation = useMutation({
    mutationFn: async (row: T) => {
      if (options.postMutate) {
        return options.postMutate(row);
      }
      return apiDelete(options.buildUrl(row));
    },
    onSuccess: (_data, row) => {
      toast.success(
        options.successTitle ?? 'Record deleted',
        options.buildSuccessMessage ? options.buildSuccessMessage(row) : 'The record was removed.',
      );
      setTarget(null);
      for (const key of options.invalidateKeys) {
        void queryClient.invalidateQueries({ queryKey: [...key] });
      }
    },
    onError: (err) => {
      const message = err instanceof Error ? err.message : 'Unable to delete record.';
      toast.error('Cannot delete record', message);
    },
  });

  const confirm = React.useCallback(() => {
    if (!target || mutation.isPending) return;
    mutation.mutate(target);
  }, [target, mutation]);

  return {
    target,
    setTarget,
    isDeleting: mutation.isPending,
    confirm,
  };
}
