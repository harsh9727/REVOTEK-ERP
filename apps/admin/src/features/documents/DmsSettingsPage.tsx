import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { DmsSettingsInput, DmsStorageOrphanItem } from '@revotek/shared';
import { BellRing, Save, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiGet, apiPost, apiPut } from '@/lib/api/client';

export function DmsSettingsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const settingsQuery = useQuery({
    queryKey: ['dms', 'settings'],
    queryFn: () => apiGet<DmsSettingsInput>('/dms/settings'),
  });
  const orphansQuery = useQuery({
    queryKey: ['dms', 'orphans'],
    queryFn: () => apiGet<DmsStorageOrphanItem[]>('/dms/storage/orphans'),
  });

  const [prefix, setPrefix] = React.useState('DOC');
  const [maxDocMb, setMaxDocMb] = React.useState(10);
  const [maxImgKb, setMaxImgKb] = React.useState(500);
  const [formatsText, setFormatsText] = React.useState('pdf, doc, docx, xls, xlsx, csv, jpg, jpeg, png, webp');
  const [intervalsText, setIntervalsText] = React.useState('30, 15, 7, 1, 0');
  const [extSharing, setExtSharing] = React.useState(false);
  const [extHours, setExtHours] = React.useState(72);
  const [quotaMb, setQuotaMb] = React.useState(5120);
  const [retentionDays, setRetentionDays] = React.useState(2555);
  const [notifyUpload, setNotifyUpload] = React.useState(true);
  const [notifyApproval, setNotifyApproval] = React.useState(true);
  const [notifyExpiry, setNotifyExpiry] = React.useState(true);
  const [notifyShare, setNotifyShare] = React.useState(true);

  React.useEffect(() => {
    const s = settingsQuery.data?.data;
    if (s) {
      setPrefix(s.documentNumberPrefix);
      setMaxDocMb(s.maxDocumentSizeMb);
      setMaxImgKb(s.maxImageSizeKb);
      setFormatsText(s.allowedFormats.join(', '));
      setIntervalsText(s.expiryReminderIntervals.join(', '));
      setExtSharing(s.enableExternalSharing);
      setExtHours(s.externalLinkMaxHours);
      setQuotaMb(s.storageWarningQuotaMb);
      setRetentionDays(s.defaultRetentionDays);
      setNotifyUpload(s.notifyOnUpload);
      setNotifyApproval(s.notifyOnApproval);
      setNotifyExpiry(s.notifyOnExpiry);
      setNotifyShare(s.notifyOnShare);
    }
  }, [settingsQuery.data?.data]);

  const saveMutation = useMutation({
    mutationFn: () =>
      apiPut('/dms/settings', {
        documentNumberPrefix: prefix.trim() || 'DOC',
        maxDocumentSizeMb: maxDocMb,
        maxImageSizeKb: maxImgKb,
        allowedFormats: formatsText.split(',').map((f) => f.trim().toLowerCase()).filter(Boolean),
        expiryReminderIntervals: intervalsText
          .split(',')
          .map((n) => Number.parseInt(n.trim(), 10))
          .filter((n) => Number.isFinite(n) && n >= 0),
        enableExternalSharing: extSharing,
        externalLinkMaxHours: extHours,
        storageWarningQuotaMb: quotaMb,
        defaultRetentionDays: retentionDays,
        notifyOnUpload: notifyUpload,
        notifyOnApproval: notifyApproval,
        notifyOnExpiry: notifyExpiry,
        notifyOnShare: notifyShare,
      }),
    onSuccess: () => {
      toast.success('Settings saved');
      void queryClient.invalidateQueries({ queryKey: ['dms', 'settings'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const syncMutation = useMutation({
    mutationFn: () => apiPost<{ updatedExpired: number; createdReminders: number }>('/dms/expiry/sync'),
    onSuccess: (res) => {
      toast.success(
        'Expiry check complete',
        `Updated expired: ${res.data.updatedExpired}, Reminders created: ${res.data.createdReminders}`,
      );
      void queryClient.invalidateQueries({ queryKey: ['dms'] });
    },
  });

  const cleanupMutation = useMutation({
    mutationFn: () => apiPost<{ cleanedCount: number; freedBytes: number }>('/dms/storage/cleanup'),
    onSuccess: (res) => {
      toast.success('Orphan cleanup completed', `Cleaned ${res.data.cleanedCount} unreferenced assets.`);
      void queryClient.invalidateQueries({ queryKey: ['dms', 'orphans'] });
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Document Management Settings"
        description="Configure numbering formats, file limits, expiry reminder intervals, retention defaults, external link controls, and storage cleanup."
        actions={
          <Button type="button" size="sm" variant="outline" onClick={() => syncMutation.mutate()}>
            <BellRing className="h-4 w-4" />
            Run Expiry Reminder Sync
          </Button>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-semibold">Global Policy &amp; Upload Limits</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <div>
            <Label className="text-xs">Document Number Prefix</Label>
            <Input className="mt-1" value={prefix} onChange={(e) => setPrefix(e.target.value)} />
          </div>
          <div>
            <Label className="text-xs">Max Document Size (MB)</Label>
            <Input type="number" className="mt-1" value={maxDocMb} onChange={(e) => setMaxDocMb(Number(e.target.value) || 10)} />
          </div>
          <div>
            <Label className="text-xs">Max Image Size (KB)</Label>
            <Input type="number" className="mt-1" value={maxImgKb} onChange={(e) => setMaxImgKb(Number(e.target.value) || 500)} />
          </div>
          <div className="sm:col-span-2">
            <Label className="text-xs">Allowed File Formats</Label>
            <Input className="mt-1" value={formatsText} onChange={(e) => setFormatsText(e.target.value)} />
          </div>
          <div>
            <Label className="text-xs">Default Retention Days</Label>
            <Input type="number" className="mt-1" value={retentionDays} onChange={(e) => setRetentionDays(Number(e.target.value) || 2555)} />
          </div>
          <div>
            <Label className="text-xs">Expiry Reminder Intervals (days)</Label>
            <Input className="mt-1" value={intervalsText} onChange={(e) => setIntervalsText(e.target.value)} />
          </div>
          <div>
            <Label className="text-xs">Storage Warning Quota (MB)</Label>
            <Input type="number" className="mt-1" value={quotaMb} onChange={(e) => setQuotaMb(Number(e.target.value) || 5120)} />
          </div>
          <div>
            <Label className="text-xs">External Link Expiry (Hours)</Label>
            <Input type="number" className="mt-1" value={extHours} onChange={(e) => setExtHours(Number(e.target.value) || 72)} />
          </div>

          <div className="flex flex-wrap gap-6 pt-2 text-xs sm:col-span-3">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={extSharing} onChange={(e) => setExtSharing(e.target.checked)} />
              Allow External Short-Lived Links (disabled by default)
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={notifyUpload} onChange={(e) => setNotifyUpload(e.target.checked)} />
              Notify on Upload
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={notifyApproval} onChange={(e) => setNotifyApproval(e.target.checked)} />
              Notify on Approval Actions
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={notifyExpiry} onChange={(e) => setNotifyExpiry(e.target.checked)} />
              Notify on Expiry Reminders
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={notifyShare} onChange={(e) => setNotifyShare(e.target.checked)} />
              Notify on Share
            </label>
          </div>

          <div className="sm:col-span-3">
            <Button type="button" onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}>
              <Save className="h-4 w-4" />
              Save DMS Configuration
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-sm font-semibold">Storage Hygiene &amp; Orphan Asset Cleanup</CardTitle>
          {(orphansQuery.data?.data ?? []).length > 0 ? (
            <Button type="button" size="sm" variant="destructive" onClick={() => cleanupMutation.mutate()}>
              <Trash2 className="h-4 w-4" />
              Clean Orphan Assets
            </Button>
          ) : null}
        </CardHeader>
        <CardContent className="text-xs text-muted-foreground">
          {(orphansQuery.data?.data ?? []).length === 0
            ? 'Zero unreferenced Cloudinary DMS orphan uploads older than 24h detected.'
            : `${(orphansQuery.data?.data ?? []).length} unreferenced orphan upload(s) ready for safe cleanup.`}
        </CardContent>
      </Card>
    </div>
  );
}
