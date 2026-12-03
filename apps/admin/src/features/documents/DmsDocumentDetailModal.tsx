import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DMS_GRANTEE_TYPES,
  type DepartmentItem,
  type DmsCategoryItem,
  type DmsDocumentDetailBundle,
  type DmsFolderItem,
  type DmsGranteeType,
  type DmsVersionItem,
  type EmployeeItem,
} from '@revotek/shared';
import {
  CheckCircle2,
  Download,
  Eye,
  History,
  Lock,
  RotateCcw,
  Share2,
  Shield,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { DocumentPreviewDialog } from '@/components/shared/DocumentPreviewDialog';
import { useToast } from '@/components/shared/ToastProvider';
import { apiDelete, apiGet, apiPatch, apiPost } from '@/lib/api/client';
import {
  computeFileSha256,
  fetchDmsDocumentDownloadUrl,
  uploadFileViaSignedCloudinaryWithProgress,
} from '@/lib/media/cloudinary-upload';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const STATUS_VARIANT: Record<string, 'success' | 'warning' | 'destructive' | 'secondary' | 'default'> = {
  draft: 'secondary',
  pending_approval: 'warning',
  approved: 'success',
  rejected: 'destructive',
  changes_requested: 'warning',
  archived: 'outline' as 'secondary',
};

export function DmsDocumentDetailModal({
  documentId,
  initialTab = 'overview',
  onClose,
}: {
  documentId: string | null;
  initialTab?: 'overview' | 'versions' | 'approvals' | 'sharing' | 'retention' | 'activity';
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [tab, setTab] = React.useState(initialTab);
  const [previewState, setPreviewState] = React.useState<{
    open: boolean;
    url: string | null;
    fileName: string;
    mimeType: string;
    canPrint: boolean;
    loading: boolean;
  }>({ open: false, url: null, fileName: '', mimeType: '', canPrint: false, loading: false });

  // Edit metadata state
  const [editTitle, setEditTitle] = React.useState('');
  const [editCategoryId, setEditCategoryId] = React.useState('');
  const [editFolderId, setEditFolderId] = React.useState('');
  const [editExpiryDate, setEditExpiryDate] = React.useState('');
  const [editDescription, setEditDescription] = React.useState('');

  // Version upload state
  const [verFile, setVerFile] = React.useState<File | null>(null);
  const [verDesc, setVerDesc] = React.useState('');
  const [verExpiry, setVerExpiry] = React.useState('');
  const [verResubmit, setVerResubmit] = React.useState(true);
  const [verUploading, setVerUploading] = React.useState(false);

  // Compare versions state
  const [compareA, setCompareA] = React.useState('');
  const [compareB, setCompareB] = React.useState('');

  // Approval state
  const [approvalRemarks, setApprovalRemarks] = React.useState('');

  // Share & Permission state
  const [granteeType, setGranteeType] = React.useState<DmsGranteeType>('department');
  const [granteeId, setGranteeId] = React.useState('');
  const [granteeCode, setGranteeCode] = React.useState('');
  const [shareUserId, setShareUserId] = React.useState('');
  const [shareExpiry, setShareExpiry] = React.useState('');
  const [shareRemarks, setShareRemarks] = React.useState('');

  // Retention / Legal Hold state
  const [holdReason, setHoldReason] = React.useState('');

  React.useEffect(() => {
    setTab(initialTab);
  }, [initialTab, documentId]);

  const bundleQuery = useQuery({
    queryKey: ['dms', 'bundle', documentId],
    enabled: Boolean(documentId),
    queryFn: () => apiGet<DmsDocumentDetailBundle>(`/dms/documents/${documentId}`),
  });

  const catsQuery = useQuery({
    queryKey: ['dms', 'categories'],
    enabled: Boolean(documentId),
    queryFn: () => apiGet<DmsCategoryItem[]>('/dms/categories'),
  });
  const foldersQuery = useQuery({
    queryKey: ['dms', 'folders'],
    enabled: Boolean(documentId),
    queryFn: () => apiGet<DmsFolderItem[]>('/dms/folders'),
  });
  const deptsQuery = useQuery({
    queryKey: ['hr', 'departments', 'dms-modal'],
    enabled: Boolean(documentId),
    queryFn: () => apiGet<DepartmentItem[]>('/hr/departments'),
  });
  const empQuery = useQuery({
    queryKey: ['hr', 'employees', 'dms-modal'],
    enabled: Boolean(documentId),
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees', { page: 1, pageSize: 100 }),
  });
  const rolesQuery = useQuery({
    queryKey: ['roles', 'dms-modal'],
    enabled: Boolean(documentId),
    queryFn: () => apiGet<Array<{ id: string; code: string; name: string }>>('/roles'),
  });

  const b = bundleQuery.data?.data;
  React.useEffect(() => {
    if (b?.document) {
      setEditTitle(b.document.title);
      setEditCategoryId(b.document.categoryId);
      setEditFolderId(b.document.folderId ?? '');
      setEditExpiryDate(b.document.expiryDate ?? '');
      setEditDescription(b.document.description ?? '');
      if (b.versions.length >= 2) {
        setCompareA(b.versions[0]!.id);
        setCompareB(b.versions[1]!.id);
      }
    }
  }, [b]);

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['dms'] });
  };

  const openSignedPreview = async (versionId?: string) => {
    if (!documentId || !b) return;
    setPreviewState({
      open: true,
      url: null,
      fileName: b.document.fileName,
      mimeType: b.document.mimeType,
      canPrint: b.capabilities.canPrint,
      loading: true,
    });
    try {
      const signed = await fetchDmsDocumentDownloadUrl(documentId, versionId);
      setPreviewState({
        open: true,
        url: signed.signedUrl,
        fileName: signed.fileName,
        mimeType: signed.mimeType,
        canPrint: signed.canPrint,
        loading: false,
      });
    } catch (err) {
      setPreviewState((p) => ({ ...p, open: false, loading: false }));
      toast.error('Preview failed', err instanceof Error ? err.message : 'Unable to generate signed URL.');
    }
  };

  const handleDownloadVersion = async (versionId?: string) => {
    if (!documentId) return;
    try {
      const signed = await fetchDmsDocumentDownloadUrl(documentId, versionId);
      window.open(signed.signedUrl, '_blank', 'noopener,noreferrer');
      invalidateAll();
    } catch (err) {
      toast.error('Download failed', err instanceof Error ? err.message : 'Unauthorized or unavailable');
    }
  };

  const saveMetadataMutation = useMutation({
    mutationFn: () =>
      apiPatch(`/dms/documents/${documentId}`, {
        title: editTitle.trim(),
        categoryId: editCategoryId,
        folderId: editFolderId || null,
        expiryDate: editExpiryDate || '',
        description: editDescription,
      }),
    onSuccess: () => {
      toast.success('Document updated');
      invalidateAll();
    },
    onError: (err) => toast.error('Update failed', err.message),
  });

  const handleUploadNewVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!documentId || !verFile || verDesc.trim().length < 2) {
      toast.error('Validation', 'Select a file and describe what changed.');
      return;
    }
    setVerUploading(true);
    try {
      const [asset, sha256Hash] = await Promise.all([
        uploadFileViaSignedCloudinaryWithProgress({
          file: verFile,
          category: 'company_document',
          relatedEntityType: 'dms_upload',
          relatedEntityId: documentId,
        }),
        computeFileSha256(verFile),
      ]);
      await apiPost(`/dms/documents/${documentId}/versions`, {
        mediaAssetId: asset.id,
        sha256Hash,
        changeDescription: verDesc.trim(),
        expiryDate: verExpiry || undefined,
        resubmitApproval: verResubmit,
      });
      toast.success('New version uploaded');
      setVerFile(null);
      setVerDesc('');
      invalidateAll();
    } catch (err) {
      toast.error('Version upload failed', err instanceof Error ? err.message : 'Error uploading version');
    } finally {
      setVerUploading(false);
    }
  };

  const restoreVerMutation = useMutation({
    mutationFn: (versionId: string) =>
      apiPost(`/dms/documents/${documentId}/versions/${versionId}/restore`),
    onSuccess: () => {
      toast.success('Version restored as new latest version');
      invalidateAll();
    },
    onError: (err) => toast.error('Restore failed', err.message),
  });

  const approvalMutation = useMutation({
    mutationFn: ({ mode }: { mode: 'submit-approval' | 'approve' | 'reject' | 'request-changes' }) =>
      apiPost(`/dms/documents/${documentId}/${mode}`, { remarks: approvalRemarks.trim() }),
    onSuccess: () => {
      toast.success('Approval status updated');
      setApprovalRemarks('');
      invalidateAll();
    },
    onError: (err) => toast.error('Approval failed', err.message),
  });

  const grantPermMutation = useMutation({
    mutationFn: () =>
      apiPost(`/dms/documents/${documentId}/permissions`, {
        granteeType,
        granteeId: granteeType === 'role' ? null : granteeId || null,
        granteeCode: granteeType === 'role' ? granteeCode : null,
        canView: true,
        canDownload: true,
      }),
    onSuccess: () => {
      toast.success('Permission granted');
      setGranteeId('');
      setGranteeCode('');
      invalidateAll();
    },
    onError: (err) => toast.error('Grant failed', err.message),
  });

  const shareMutation = useMutation({
    mutationFn: () =>
      apiPost(`/dms/documents/${documentId}/shares`, {
        shareType: 'internal',
        recipientUserId: shareUserId || undefined,
        expiresAt: shareExpiry ? new Date(`${shareExpiry}T23:59:59Z`).toISOString() : undefined,
        remarks: shareRemarks || undefined,
      }),
    onSuccess: () => {
      toast.success('Document shared');
      setShareUserId('');
      setShareRemarks('');
      invalidateAll();
    },
    onError: (err) => toast.error('Share failed', err.message),
  });

  const revokeShareMutation = useMutation({
    mutationFn: (shareId: string) => apiPost(`/dms/shares/${shareId}/revoke`),
    onSuccess: () => {
      toast.success('Share revoked');
      invalidateAll();
    },
  });

  const revokePermMutation = useMutation({
    mutationFn: (permId: string) => apiDelete(`/dms/permissions/${permId}`),
    onSuccess: () => {
      toast.success('Permission revoked');
      invalidateAll();
    },
  });

  const legalHoldMutation = useMutation({
    mutationFn: (legalHold: boolean) =>
      apiPost(`/dms/documents/${documentId}/legal-hold`, {
        legalHold,
        reason: holdReason.trim() || 'Compliance hold toggle',
      }),
    onSuccess: () => {
      toast.success('Legal hold updated');
      setHoldReason('');
      invalidateAll();
    },
    onError: (err) => toast.error('Update failed', err.message),
  });

  const archiveMutation = useMutation({
    mutationFn: (archive: boolean) =>
      apiPost(`/dms/documents/${documentId}/${archive ? 'archive' : 'restore'}`, {
        reason: holdReason.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success('Archive state updated');
      invalidateAll();
    },
    onError: (err) => toast.error('Action failed', err.message),
  });

  const verA: DmsVersionItem | undefined = b?.versions.find((v) => v.id === compareA);
  const verB: DmsVersionItem | undefined = b?.versions.find((v) => v.id === compareB);

  return (
    <>
      <Dialog open={Boolean(documentId)} onOpenChange={(next) => { if (!next) onClose(); }}>
        <DialogContent className="max-h-[92vh] max-w-5xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2 pr-8">
              <span className="font-mono text-sm text-primary">{b?.document.documentNumber}</span>
              <span>{b?.document.title ?? 'Document Control'}</span>
              {b?.document.status ? (
                <Badge variant={STATUS_VARIANT[b.document.status] ?? 'secondary'}>
                  {b.document.status.replace(/_/g, ' ').toUpperCase()}
                </Badge>
              ) : null}
              {b?.document.legalHold ? (
                <Badge variant="destructive"><Lock className="mr-1 h-3 w-3" />LEGAL HOLD</Badge>
              ) : null}
            </DialogTitle>
            <DialogDescription>
              {b?.document.categoryName} • Current {`v${b?.document.currentVersionNumber ?? 1}.0`} ({b?.document.fileName})
            </DialogDescription>
          </DialogHeader>

          {bundleQuery.isLoading || !b ? (
            <div className="py-10 text-center text-sm text-muted-foreground">Loading document control bundle...</div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ['overview', 'Overview & Edit'],
                      ['versions', `Versions (${b.versions.length})`],
                      ['approvals', `Approvals (${b.approvals.length})`],
                      ['sharing', `Access & Shares (${b.permissions.length + b.shares.length})`],
                      ['retention', 'Retention & Hold'],
                      ['activity', `Audit Trail (${b.activity.length})`],
                    ] as const
                  ).map(([key, label]) => (
                    <Button
                      key={key}
                      type="button"
                      size="sm"
                      variant={tab === key ? 'default' : 'outline'}
                      onClick={() => setTab(key)}
                    >
                      {label}
                    </Button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => void openSignedPreview()}>
                    <Eye className="h-3.5 w-3.5" />
                    Preview
                  </Button>
                  {b.capabilities.canDownload ? (
                    <Button type="button" size="sm" onClick={() => void handleDownloadVersion()}>
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </Button>
                  ) : null}
                </div>
              </div>

              {tab === 'overview' ? (
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2 rounded-lg border p-3 text-xs">
                    <p className="font-semibold uppercase text-muted-foreground">Document Information</p>
                    <p><strong>Module:</strong> {b.document.relatedModule.toUpperCase()}</p>
                    <p><strong>Linked Record:</strong> {b.document.relatedRecordLabel ?? 'Company / Standalone'}</p>
                    <p><strong>File Name:</strong> {b.document.fileName} ({formatBytes(b.document.fileSizeBytes)})</p>
                    <p><strong>Uploaded By:</strong> {b.document.uploadedByName ?? 'System'} on {b.document.createdAt.slice(0, 10)}</p>
                    <p><strong>Expiry Date:</strong> {b.document.expiryDate ?? 'No Expiry'} {b.document.isExpired ? <Badge variant="destructive">EXPIRED</Badge> : null}</p>
                    <p><strong>Retention Until:</strong> {b.document.retentionUntil ?? 'Default Policy'}</p>
                    <p><strong>Tags:</strong> {b.document.tags.length > 0 ? b.document.tags.join(', ') : '—'}</p>
                  </div>

                  <div className="space-y-3 rounded-lg border p-3">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">Edit Metadata</p>
                    <div>
                      <Label className="text-xs">Title</Label>
                      <Input className="mt-1 h-8" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} disabled={!b.capabilities.canEditMetadata} />
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div>
                        <Label className="text-xs">Category</Label>
                        <select className="mt-1 h-8 w-full rounded border bg-background px-2 text-xs" value={editCategoryId} onChange={(e) => setEditCategoryId(e.target.value)} disabled={!b.capabilities.canEditMetadata}>
                          {(catsQuery.data?.data ?? []).map((c) => (
                            <option key={c.id} value={c.id}>{c.name}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <Label className="text-xs">Folder</Label>
                        <select className="mt-1 h-8 w-full rounded border bg-background px-2 text-xs" value={editFolderId} onChange={(e) => setEditFolderId(e.target.value)} disabled={!b.capabilities.canEditMetadata}>
                          <option value="">Root</option>
                          {(foldersQuery.data?.data ?? []).map((f) => (
                            <option key={f.id} value={f.id}>{f.name}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div>
                      <Label className="text-xs">Expiry Date</Label>
                      <Input type="date" className="mt-1 h-8" value={editExpiryDate} onChange={(e) => setEditExpiryDate(e.target.value)} disabled={!b.capabilities.canEditMetadata} />
                    </div>
                    <div>
                      <Label className="text-xs">Description</Label>
                      <Textarea rows={2} className="mt-1 text-xs" value={editDescription} onChange={(e) => setEditDescription(e.target.value)} disabled={!b.capabilities.canEditMetadata} />
                    </div>
                    {b.capabilities.canEditMetadata ? (
                      <Button type="button" size="sm" onClick={() => saveMetadataMutation.mutate()} disabled={saveMetadataMutation.isPending}>
                        Save Changes
                      </Button>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {tab === 'versions' ? (
                <div className="space-y-4">
                  {b.capabilities.canUploadVersion ? (
                    <form onSubmit={handleUploadNewVersion} className="grid gap-3 rounded-lg border bg-muted/20 p-3 sm:grid-cols-4">
                      <div>
                        <Label className="text-xs">New Version File *</Label>
                        <Input type="file" className="mt-1 h-9 text-xs" onChange={(e) => setVerFile(e.target.files?.[0] ?? null)} />
                      </div>
                      <div>
                        <Label className="text-xs">Change Summary *</Label>
                        <Input className="mt-1 h-9" value={verDesc} onChange={(e) => setVerDesc(e.target.value)} placeholder="e.g. Renewed 2027 certificate" required />
                      </div>
                      <div>
                        <Label className="text-xs">New Expiry Date</Label>
                        <Input type="date" className="mt-1 h-9" value={verExpiry} onChange={(e) => setVerExpiry(e.target.value)} />
                      </div>
                      <div className="flex flex-col justify-end gap-1">
                        <label className="flex items-center gap-1.5 text-xs">
                          <input type="checkbox" checked={verResubmit} onChange={(e) => setVerResubmit(e.target.checked)} />
                          Resubmit Approval
                        </label>
                        <Button type="submit" size="sm" disabled={verUploading}>
                          <Upload className="h-3.5 w-3.5" />
                          {verUploading ? 'Uploading...' : 'Upload Version'}
                        </Button>
                      </div>
                    </form>
                  ) : null}

                  <div className="space-y-2">
                    {b.versions.map((v) => (
                      <div key={v.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-xs">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold">{v.versionLabel}</span>
                            {v.isCurrent ? <Badge variant="success">Current</Badge> : <Badge variant="outline">{v.versionStatus}</Badge>}
                            <span className="font-medium">{v.fileName}</span>
                            <span className="text-muted-foreground">({formatBytes(v.fileSizeBytes)})</span>
                          </div>
                          <p className="mt-1 text-muted-foreground">
                            {v.changeDescription ?? '—'} • Uploaded by {v.uploadedByName ?? 'System'} on {v.createdAt.slice(0, 10)}
                          </p>
                        </div>
                        <div className="flex gap-1.5">
                          <Button type="button" size="sm" variant="outline" onClick={() => void openSignedPreview(v.id)}>
                            <Eye className="h-3 w-3" />
                            Preview
                          </Button>
                          {b.capabilities.canDownload ? (
                            <Button type="button" size="sm" variant="outline" onClick={() => void handleDownloadVersion(v.id)}>
                              <Download className="h-3 w-3" />
                              Download
                            </Button>
                          ) : null}
                          {!v.isCurrent && b.capabilities.canUploadVersion ? (
                            <Button type="button" size="sm" variant="outline" onClick={() => restoreVerMutation.mutate(v.id)}>
                              <RotateCcw className="h-3 w-3" />
                              Restore
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>

                  {b.versions.length >= 2 && verA && verB ? (
                    <div className="rounded-lg border p-3 text-xs">
                      <div className="mb-2 flex flex-wrap items-center gap-2">
                        <span className="font-semibold uppercase text-muted-foreground">Compare Versions:</span>
                        <select className="h-7 rounded border px-2" value={compareA} onChange={(e) => setCompareA(e.target.value)}>
                          {b.versions.map((v) => <option key={v.id} value={v.id}>{v.versionLabel}</option>)}
                        </select>
                        <span>vs</span>
                        <select className="h-7 rounded border px-2" value={compareB} onChange={(e) => setCompareB(e.target.value)}>
                          {b.versions.map((v) => <option key={v.id} value={v.id}>{v.versionLabel}</option>)}
                        </select>
                      </div>
                      <div className="grid grid-cols-2 gap-3 rounded bg-muted/20 p-2">
                        <div>
                          <p className="font-semibold">{verA.versionLabel}: {verA.fileName}</p>
                          <p>Size: {formatBytes(verA.fileSizeBytes)} | Ext: {verA.fileExtension.toUpperCase()}</p>
                          <p>SHA256: {verA.sha256Hash ? `${verA.sha256Hash.slice(0, 16)}...` : '—'}</p>
                        </div>
                        <div>
                          <p className="font-semibold">{verB.versionLabel}: {verB.fileName}</p>
                          <p>Size: {formatBytes(verB.fileSizeBytes)} | Ext: {verB.fileExtension.toUpperCase()}</p>
                          <p>SHA256: {verB.sha256Hash ? `${verB.sha256Hash.slice(0, 16)}...` : '—'}</p>
                        </div>
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {tab === 'approvals' ? (
                <div className="space-y-4">
                  <div className="space-y-2 rounded-lg border p-3">
                    <Label className="text-xs">Review Remarks (required for Reject / Request Changes)</Label>
                    <Textarea rows={2} value={approvalRemarks} onChange={(e) => setApprovalRemarks(e.target.value)} />
                    <div className="flex flex-wrap gap-2">
                      {b.capabilities.canEditMetadata && b.document.status !== 'approved' ? (
                        <Button type="button" size="sm" variant="outline" onClick={() => approvalMutation.mutate({ mode: 'submit-approval' })}>
                          Submit / Resubmit for Approval
                        </Button>
                      ) : null}
                      {b.capabilities.canApprove ? (
                        <>
                          <Button type="button" size="sm" onClick={() => approvalMutation.mutate({ mode: 'approve' })}>
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Approve
                          </Button>
                          <Button type="button" size="sm" variant="outline" onClick={() => approvalMutation.mutate({ mode: 'request-changes' })}>
                            Request Changes
                          </Button>
                          <Button type="button" size="sm" variant="destructive" onClick={() => approvalMutation.mutate({ mode: 'reject' })}>
                            <XCircle className="h-3.5 w-3.5" />
                            Reject
                          </Button>
                        </>
                      ) : null}
                    </div>
                  </div>
                  <div className="space-y-2">
                    {b.approvals.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No approval workflow steps recorded yet.</p>
                    ) : (
                      b.approvals.map((a) => (
                        <div key={a.id} className="rounded border p-2.5 text-xs">
                          <div className="flex justify-between">
                            <span className="font-semibold">{a.stepLabel ?? a.action.toUpperCase()}</span>
                            <span className="text-muted-foreground">{a.actedAt.slice(0, 16).replace('T', ' ')}</span>
                          </div>
                          <p className="mt-1">By: {a.actedByName ?? 'System'} {a.remarks ? `— "${a.remarks}"` : ''}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              ) : null}

              {tab === 'sharing' ? (
                <div className="space-y-4">
                  {b.capabilities.canShare ? (
                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="space-y-2 rounded-lg border p-3">
                        <p className="text-xs font-semibold uppercase text-muted-foreground">Grant Role / Dept / Employee ACL</p>
                        <select className="h-8 w-full rounded border bg-background px-2 text-xs" value={granteeType} onChange={(e) => setGranteeType(e.target.value as DmsGranteeType)}>
                          {DMS_GRANTEE_TYPES.map((g) => <option key={g} value={g}>{g.toUpperCase()}</option>)}
                        </select>
                        {granteeType === 'role' ? (
                          <select className="h-8 w-full rounded border bg-background px-2 text-xs" value={granteeCode} onChange={(e) => setGranteeCode(e.target.value)}>
                            <option value="">Select Role</option>
                            {(rolesQuery.data?.data ?? []).map((r) => <option key={r.id} value={r.code}>{r.name}</option>)}
                          </select>
                        ) : granteeType === 'department' ? (
                          <select className="h-8 w-full rounded border bg-background px-2 text-xs" value={granteeId} onChange={(e) => setGranteeId(e.target.value)}>
                            <option value="">Select Department</option>
                            {(deptsQuery.data?.data ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                          </select>
                        ) : (
                          <select className="h-8 w-full rounded border bg-background px-2 text-xs" value={granteeId} onChange={(e) => setGranteeId(e.target.value)}>
                            <option value="">Select Employee</option>
                            {(empQuery.data?.data ?? []).map((emp) => <option key={emp.id} value={emp.id}>{emp.employeeCode} — {emp.fullName}</option>)}
                          </select>
                        )}
                        <Button type="button" size="sm" onClick={() => grantPermMutation.mutate()}>
                          <Shield className="h-3.5 w-3.5" />
                          Grant Access
                        </Button>
                      </div>

                      <div className="space-y-2 rounded-lg border p-3">
                        <p className="text-xs font-semibold uppercase text-muted-foreground">Share With Team Member (Internal)</p>
                        <select className="h-8 w-full rounded border bg-background px-2 text-xs" value={shareUserId} onChange={(e) => setShareUserId(e.target.value)}>
                          <option value="">Select Employee Account</option>
                          {(empQuery.data?.data ?? []).filter((e) => e.userId).map((emp) => (
                            <option key={emp.id} value={emp.userId!}>{emp.fullName} ({emp.employeeCode})</option>
                          ))}
                        </select>
                        <Input type="date" className="h-8 text-xs" value={shareExpiry} onChange={(e) => setShareExpiry(e.target.value)} placeholder="Expiry Date" />
                        <Input className="h-8 text-xs" value={shareRemarks} onChange={(e) => setShareRemarks(e.target.value)} placeholder="Share note" />
                        <Button type="button" size="sm" onClick={() => shareMutation.mutate()} disabled={!shareUserId}>
                          <Share2 className="h-3.5 w-3.5" />
                          Share Document
                        </Button>
                      </div>
                    </div>
                  ) : null}

                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="space-y-1.5 rounded border p-3 text-xs">
                      <p className="font-semibold">ACL Grants</p>
                      {b.permissions.map((p) => (
                        <div key={p.id} className="flex items-center justify-between border-b py-1">
                          <span>{p.granteeType}: {p.granteeLabel} {p.isRevoked ? '(Revoked)' : ''}</span>
                          {!p.isRevoked && b.capabilities.canShare ? (
                            <Button type="button" size="sm" variant="ghost" onClick={() => revokePermMutation.mutate(p.id)}>
                              <Trash2 className="h-3 w-3 text-destructive" />
                            </Button>
                          ) : null}
                        </div>
                      ))}
                    </div>
                    <div className="space-y-1.5 rounded border p-3 text-xs">
                      <p className="font-semibold">Share History</p>
                      {b.shares.map((s) => (
                        <div key={s.id} className="flex items-center justify-between border-b py-1">
                          <span>{s.recipientUserName ?? s.recipientDepartmentName ?? s.recipientRoleCode ?? 'External'} • {s.isActive ? 'Active' : 'Revoked'}</span>
                          {s.isActive && b.capabilities.canShare ? (
                            <Button type="button" size="sm" variant="ghost" onClick={() => revokeShareMutation.mutate(s.id)}>
                              Revoke
                            </Button>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : null}

              {tab === 'retention' ? (
                <div className="space-y-3 rounded-lg border p-4 text-xs">
                  <p><strong>Retention Policy Until:</strong> {b.document.retentionUntil ?? 'Not set'}</p>
                  <p><strong>Legal Hold Status:</strong> {b.document.legalHold ? 'LOCKED UNDER LEGAL HOLD' : 'Not under legal hold'}</p>
                  <Input className="max-w-md" value={holdReason} onChange={(e) => setHoldReason(e.target.value)} placeholder="Reason for Legal Hold / Archive action" />
                  <div className="flex flex-wrap gap-2">
                    {b.capabilities.canArchive ? (
                      <>
                        <Button type="button" size="sm" variant="outline" onClick={() => archiveMutation.mutate(b.document.status !== 'archived')}>
                          {b.document.status === 'archived' ? 'Restore from Archive' : 'Archive Document'}
                        </Button>
                        <Button type="button" size="sm" variant={b.document.legalHold ? 'outline' : 'destructive'} onClick={() => legalHoldMutation.mutate(!b.document.legalHold)}>
                          <Lock className="h-3.5 w-3.5" />
                          {b.document.legalHold ? 'Release Legal Hold' : 'Place on Legal Hold'}
                        </Button>
                      </>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {tab === 'activity' ? (
                <div className="max-h-72 space-y-1.5 overflow-y-auto rounded-lg border p-3 text-xs">
                  {b.activity.map((a) => (
                    <div key={a.id} className="flex items-center justify-between border-b py-1.5">
                      <div>
                        <span className="font-semibold uppercase text-primary">{a.action.replace(/_/g, ' ')}</span>
                        {' '}— {a.actorName ?? 'System'}
                        {a.remarks ? <span className="text-muted-foreground"> ({a.remarks})</span> : null}
                      </div>
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {a.createdAt.slice(0, 19).replace('T', ' ')}
                      </span>
                    </div>
                  ))}
                  {b.activity.length === 0 ? (
                    <div className="flex items-center gap-2 py-4 text-muted-foreground">
                      <History className="h-4 w-4" />
                      No audit events logged yet.
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <DocumentPreviewDialog
        open={previewState.open}
        onOpenChange={(next) => setPreviewState((p) => ({ ...p, open: next }))}
        title={b?.document.title ?? 'Document Preview'}
        subtitle={b?.document.documentNumber}
        fileName={previewState.fileName}
        mimeType={previewState.mimeType}
        signedUrl={previewState.url}
        canDownload={b?.capabilities.canDownload}
        canPrint={previewState.canPrint}
        isLoading={previewState.loading}
        badgeText={b ? `v${b.document.currentVersionNumber}.0` : undefined}
      />
    </>
  );
}
