import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import type { DmsDashboardResponse } from '@revotek/shared';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Clock,
  FileText,
  HardDrive,
  Plus,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { PageHeader } from '@/components/shared/StateViews';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { apiGet } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import { DmsDocumentDetailModal } from './DmsDocumentDetailModal';
import { DmsUploadModal } from './DmsUploadModal';

function formatStorage(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DmsDashboardPage() {
  const { hasPermission } = useAuth();
  const [uploadOpen, setUploadOpen] = React.useState(false);
  const [selectedDocId, setSelectedDocId] = React.useState<string | null>(null);

  const dashQuery = useQuery({
    queryKey: ['dms', 'dashboard'],
    queryFn: () => apiGet<DmsDashboardResponse>('/dms/dashboard'),
  });

  const d = dashQuery.data?.data;

  const statCards = d
    ? [
        { label: 'Total Documents', value: d.summary.totalDocuments, icon: FileText, tone: 'text-primary' },
        { label: 'Approved Documents', value: d.summary.approvedDocuments, icon: CheckCircle2, tone: 'text-emerald-600' },
        { label: 'Pending Approval', value: d.summary.pendingApproval, icon: Clock, tone: 'text-amber-600' },
        { label: 'Rejected Documents', value: d.summary.rejectedDocuments, icon: XCircle, tone: 'text-destructive' },
        { label: 'Expiring Soon (30d)', value: d.summary.expiringDocuments, icon: AlertTriangle, tone: 'text-amber-600' },
        { label: 'Expired Documents', value: d.summary.expiredDocuments, icon: AlertTriangle, tone: 'text-destructive' },
        { label: 'Archived Documents', value: d.summary.archivedDocuments, icon: Archive, tone: 'text-muted-foreground' },
        { label: 'Total Storage Used', value: formatStorage(d.summary.totalStorageBytes), icon: HardDrive, tone: 'text-blue-600' },
      ]
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Document Management Dashboard"
        description="Real-time overview of controlled files, approvals, expiration alerts, storage utilization, and activity."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void dashQuery.refetch()}
              disabled={dashQuery.isFetching}
            >
              <RefreshCw className={`h-4 w-4 ${dashQuery.isFetching ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
            {hasPermission('dms.create') || hasPermission('media.upload') ? (
              <Button type="button" size="sm" onClick={() => setUploadOpen(true)}>
                <Plus className="h-4 w-4" />
                Upload Document
              </Button>
            ) : null}
          </div>
        }
      />

      {dashQuery.isLoading ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            Loading live document repository metrics...
          </CardContent>
        </Card>
      ) : !d ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-destructive">
            {dashQuery.error?.message ?? 'Unable to load Document Management Dashboard.'}
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {statCards.map((c) => {
              const Icon = c.icon;
              return (
                <Card key={c.label}>
                  <CardHeader className="flex flex-row items-center justify-between pb-2">
                    <CardTitle className="text-xs font-medium text-muted-foreground">{c.label}</CardTitle>
                    <Icon className={`h-4 w-4 ${c.tone}`} />
                  </CardHeader>
                  <CardContent>
                    <p className="text-2xl font-bold">{c.value}</p>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-semibold">Pending Approval Queue</CardTitle>
                <Link to="/documents/approvals" className="text-xs text-primary hover:underline">View all</Link>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {d.pendingApprovalList.length === 0 ? (
                  <p className="text-muted-foreground">No pending approvals.</p>
                ) : (
                  d.pendingApprovalList.map((doc) => (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => setSelectedDocId(doc.id)}
                      className="flex w-full items-center justify-between rounded border p-2 text-left hover:bg-muted/40"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium">{doc.title}</p>
                        <p className="text-muted-foreground">{doc.documentNumber} • {doc.uploadedByName ?? 'Staff'}</p>
                      </div>
                      <Badge variant="warning">Pending</Badge>
                    </button>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-semibold">Documents Expiring Soon</CardTitle>
                <Link to="/documents/expiring" className="text-xs text-primary hover:underline">View all</Link>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {d.expiringSoonList.length === 0 ? (
                  <p className="text-muted-foreground">No upcoming expirations in next 30 days.</p>
                ) : (
                  d.expiringSoonList.map((doc) => (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => setSelectedDocId(doc.id)}
                      className="flex w-full items-center justify-between rounded border p-2 text-left hover:bg-muted/40"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium">{doc.title}</p>
                        <p className="text-muted-foreground">{doc.categoryName}</p>
                      </div>
                      <Badge variant="warning">{doc.expiryDate}</Badge>
                    </button>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold">Storage Usage Overview</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="flex justify-between">
                  <span>Used: {formatStorage(d.storageOverview.usedBytes)}</span>
                  <span>Quota: {formatStorage(d.storageOverview.quotaBytes)}</span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full bg-primary"
                    style={{
                      width: `${Math.min(100, Math.round((d.storageOverview.usedBytes / Math.max(1, d.storageOverview.quotaBytes)) * 100))}%`,
                    }}
                  />
                </div>
                <p className="text-muted-foreground">
                  Total Cloudinary Objects: {d.storageOverview.mediaAssetCount} • Controlled DMS: {formatStorage(d.storageOverview.dmsBytes)}
                </p>
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold">Recently Uploaded &amp; My Recent Documents</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {d.recentlyUploaded.map((doc) => (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => setSelectedDocId(doc.id)}
                    className="flex w-full items-center justify-between rounded border p-2 text-left hover:bg-muted/40"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">{doc.documentNumber} — {doc.title}</p>
                      <p className="text-muted-foreground">{doc.categoryName} • {doc.fileExtension.toUpperCase()} • {doc.uploadedByName ?? 'System'}</p>
                    </div>
                    <Badge variant="outline">{doc.createdAt.slice(0, 10)}</Badge>
                  </button>
                ))}
                {d.recentlyUploaded.length === 0 ? <p className="text-muted-foreground">No uploads yet.</p> : null}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold">Category &amp; Department Breakdown</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2 text-xs">
                <div className="space-y-1.5">
                  <p className="font-semibold text-muted-foreground">By Category</p>
                  {d.categoryDistribution.slice(0, 8).map((c) => (
                    <div key={c.categoryId} className="flex justify-between border-b py-1">
                      <span className="truncate">{c.categoryName}</span>
                      <span className="font-mono font-semibold">{c.count}</span>
                    </div>
                  ))}
                </div>
                <div className="space-y-1.5">
                  <p className="font-semibold text-muted-foreground">By Department</p>
                  {d.departmentDistribution.slice(0, 8).map((dept) => (
                    <div key={dept.departmentName} className="flex justify-between border-b py-1">
                      <span className="truncate">{dept.departmentName}</span>
                      <span className="font-mono font-semibold">{dept.count}</span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold">Recent Document Activity Timeline</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {d.recentActivity.length === 0 ? (
                <p className="text-muted-foreground">No recent activity.</p>
              ) : (
                d.recentActivity.map((act) => (
                  <div key={act.id} className="flex flex-wrap items-center justify-between gap-2 border-b py-1.5">
                    <span>
                      <strong className="uppercase text-primary">{act.action.replace(/_/g, ' ')}</strong>{' '}
                      {act.documentNumber ? `(${act.documentNumber}) ` : ''}by {act.actorName ?? 'System'}
                      {act.remarks ? ` — ${act.remarks}` : ''}
                    </span>
                    <span className="font-mono text-muted-foreground">{act.createdAt.slice(0, 16).replace('T', ' ')}</span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </>
      )}

      <DmsUploadModal open={uploadOpen} onOpenChange={setUploadOpen} />
      <DmsDocumentDetailModal documentId={selectedDocId} onClose={() => setSelectedDocId(null)} />
    </div>
  );
}
