import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createBackupRecordSchema,
  type BackupHistoryItem,
  type CreateBackupRecordInput,
} from '@revotek/shared';
import { CheckCircle2, DatabaseBackup, Plus, ShieldCheck } from 'lucide-react';
import { type Resolver, useForm } from 'react-hook-form';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { SelectField, TextInputField } from '@/components/shared/FormFields';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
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
import { Input } from '@/components/ui/input';
import { apiGet, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

const STATUS_BADGE_MAP: Record<string, 'success' | 'warning' | 'destructive' | 'secondary' | 'outline'> = {
  completed: 'success',
  running: 'outline',
  failed: 'destructive',
  restore_requested: 'warning',
  restore_approved: 'success',
  restored: 'success',
};

export function BackupRecoveryPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { user, hasPermission } = useAuth();
  const isCeo = user?.roles.some((r) => r.code === 'ceo_super_admin') ?? false;
  const canManage = isCeo || hasPermission('admin.backup.manage');

  const [createOpen, setCreateOpen] = React.useState(false);
  const [restoreTarget, setRestoreTarget] = React.useState<BackupHistoryItem | null>(null);
  const [restoreNotes, setRestoreNotes] = React.useState('');

  const backupsQuery = useQuery({
    queryKey: ['admin', 'backups'],
    queryFn: () => apiGet<BackupHistoryItem[]>('/admin/backups'),
  });

  const form = useForm<CreateBackupRecordInput>({
    resolver: zodResolver(createBackupRecordSchema) as Resolver<CreateBackupRecordInput>,
    defaultValues: {
      backupType: 'manual',
      storageProvider: 'postgresql_pg_dump',
      notes: '',
    },
  });

  const invalidate = () => void queryClient.invalidateQueries({ queryKey: ['admin', 'backups'] });

  const createMutation = useMutation({
    mutationFn: (payload: CreateBackupRecordInput) => apiPost('/admin/backups', payload),
    onSuccess: () => {
      toast.success('Backup snapshot recorded');
      setCreateOpen(false);
      form.reset();
      invalidate();
    },
    onError: (err) => toast.error('Backup failed', err.message),
  });

  const verifyMutation = useMutation({
    mutationFn: (id: string) => apiPost(`/admin/backups/${id}/verify`, {}),
    onSuccess: () => {
      toast.success('Backup verified', 'Checksum and recoverability verified.');
      invalidate();
    },
    onError: (err) => toast.error('Verification failed', err.message),
  });

  const requestRestoreMutation = useMutation({
    mutationFn: ({ id, notes }: { id: string; notes: string }) =>
      apiPost(`/admin/backups/${id}/restore-request`, { notes }),
    onSuccess: () => {
      toast.success('Restore requested', 'Awaiting CEO / Super Admin dual-control approval.');
      setRestoreTarget(null);
      setRestoreNotes('');
      invalidate();
    },
    onError: (err) => toast.error('Request failed', err.message),
  });

  const approveRestoreMutation = useMutation({
    mutationFn: (id: string) => apiPost(`/admin/backups/${id}/restore-approve`, {}),
    onSuccess: () => {
      toast.success('Restore approved', 'Dual-control restore authorization recorded.');
      invalidate();
    },
    onError: (err) => toast.error('Approval failed', err.message),
  });

  const columns: DataTableColumn<BackupHistoryItem>[] = [
    {
      key: 'backupCode',
      header: 'Snapshot Code',
      exportValue: (r) => r.backupCode,
      render: (r) => (
        <div>
          <p className="font-mono text-xs font-semibold">{r.backupCode}</p>
          <p className="text-[11px] text-muted-foreground">
            {r.backupType} • {r.storageProvider}
          </p>
        </div>
      ),
    },
    {
      key: 'checksumSha256',
      header: 'Integrity Digest',
      exportValue: (r) => r.checksumSha256 ?? '',
      render: (r) => (
        <span className="font-mono text-[11px] text-muted-foreground">
          {r.checksumSha256 ? `${r.checksumSha256.slice(0, 16)}...` : '—'}
        </span>
      ),
    },
    {
      key: 'verifiedRecoverable',
      header: 'Verified',
      exportValue: (r) => (r.verifiedRecoverable ? 'Yes' : 'Pending'),
      render: (r) =>
        r.verifiedRecoverable ? (
          <Badge variant="success">
            <CheckCircle2 className="mr-1 h-3 w-3" aria-hidden="true" />
            Verified
          </Badge>
        ) : (
          <Badge variant="outline">Unverified</Badge>
        ),
    },
    {
      key: 'status',
      header: 'Status & Dual Control',
      exportValue: (r) => r.status,
      render: (r) => (
        <div className="space-y-0.5 text-xs">
          <Badge variant={STATUS_BADGE_MAP[r.status] ?? 'outline'}>
            {r.status.replace(/_/g, ' ')}
          </Badge>
          {r.restoreRequestedByName ? (
            <p className="text-[11px] text-muted-foreground">
              Req: {r.restoreRequestedByName}
              {r.restoreApprovedByName ? ` • Appr: ${r.restoreApprovedByName}` : ''}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'createdAt',
      header: 'Created',
      exportValue: (r) => new Date(r.createdAt).toLocaleString(),
      render: (r) => (
        <div className="text-xs">
          <p>{new Date(r.createdAt).toLocaleString()}</p>
          <p className="text-[11px] text-muted-foreground">By {r.initiatedByName ?? 'Scheduler'}</p>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Backup & Recovery Visibility"
        description="Track database snapshot metadata, SHA-256 checksums, and dual-control restore authorizations without exposing infrastructure credentials."
        actions={
          canManage ? (
            <Button type="button" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Record Snapshot
            </Button>
          ) : null
        }
      />

      <DataTable
        data={backupsQuery.data?.data ?? []}
        columns={columns}
        isLoading={backupsQuery.isLoading}
        isError={backupsQuery.isError}
        errorMessage={backupsQuery.error?.message}
        onRetry={() => void backupsQuery.refetch()}
        onRefresh={() => void backupsQuery.refetch()}
        exportFilename="revotek-backup-history"
        crudActions={{
          extraActions: canManage
            ? [
                {
                  label: 'Verify Recoverability',
                  onClick: (r) => verifyMutation.mutate(r.id),
                  disabled: (r) => r.verifiedRecoverable,
                },
                {
                  label: 'Request Restore',
                  onClick: (r) => setRestoreTarget(r),
                  disabled: (r) => r.status === 'restore_requested',
                },
                {
                  label: 'Approve Restore (CEO)',
                  onClick: (r) => approveRestoreMutation.mutate(r.id),
                  disabled: (r) => !isCeo || r.status !== 'restore_requested',
                },
              ]
            : [],
        }}
        emptyTitle="No backup snapshots logged yet"
        emptyDescription="Record manual or scheduled PostgreSQL snapshots to maintain recovery visibility."
      />

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <DatabaseBackup className="h-4 w-4 text-primary" />
              Record Backup Snapshot
            </DialogTitle>
            <DialogDescription>
              Log a verified backup snapshot metadata entry with retention tracking.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={form.handleSubmit((vals) => createMutation.mutate(vals))}
          >
            <SelectField
              control={form.control}
              name="backupType"
              label="Backup Type"
              options={[
                { label: 'Manual Snapshot', value: 'manual' },
                { label: 'Automated Daily', value: 'automated' },
                { label: 'Pre-Migration Safety', value: 'pre_migration' },
              ]}
            />
            <SelectField
              control={form.control}
              name="storageProvider"
              label="Storage Provider"
              options={[
                { label: 'PostgreSQL pg_dump', value: 'postgresql_pg_dump' },
                { label: 'Neon / Cloud Snapshot', value: 'neon_snapshot' },
                { label: 'Local Encrypted Archive', value: 'local_archive' },
              ]}
            />
            <TextInputField
              control={form.control}
              name="notes"
              label="Notes"
              placeholder="e.g. Pre-release DB backup"
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Recording...' : 'Record Snapshot'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(restoreTarget)} onOpenChange={(o) => !o && setRestoreTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-amber-600" />
              Dual-Control Restore Request
            </DialogTitle>
            <DialogDescription>
              Request authorization to restore snapshot {restoreTarget?.backupCode}. A different CEO / Super Admin must approve.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!restoreTarget || restoreNotes.trim().length < 5) return;
              requestRestoreMutation.mutate({ id: restoreTarget.id, notes: restoreNotes.trim() });
            }}
          >
            <Input
              value={restoreNotes}
              onChange={(e) => setRestoreNotes(e.target.value)}
              placeholder="Reason for recovery & incident reference (min 5 chars)..."
              required
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRestoreTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={requestRestoreMutation.isPending}>
                Submit Request
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
