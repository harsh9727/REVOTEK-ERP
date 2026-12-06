import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  REPORT_CATEGORY_LABELS,
  REPORT_SHARE_TARGET_TYPES,
  type ReportDefinitionItem,
  type ReportShareItem,
  type ReportShareTargetType,
} from '@revotek/shared';
import { Play, Share2, ShieldCheck, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ErrorState, PageHeader, PageLoadingState } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { apiDelete, apiGet, apiPost } from '@/lib/api/client';

interface SharedWithMeRow {
  share: ReportShareItem;
  sharedByName: string | null;
  report: ReportDefinitionItem;
}

interface FilterTargetsData {
  departments: Array<{ id: string; name: string }>;
  users: Array<{ id: string; name: string; email: string }>;
  roles?: Array<{ id: string; code: string; name: string }>;
}

export function SharedReportsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [manageReport, setManageReport] = React.useState<ReportDefinitionItem | null>(null);
  const [targetType, setTargetType] = React.useState<ReportShareTargetType>('user');
  const [targetId, setTargetId] = React.useState('');
  const [canEdit, setCanEdit] = React.useState(false);
  const [canExport, setCanExport] = React.useState(true);

  const sharedWithMeQuery = useQuery({
    queryKey: ['reports', 'shared-with-me'],
    queryFn: () => apiGet<SharedWithMeRow[]>('/reports/shared-with-me'),
  });

  const myCustomQuery = useQuery({
    queryKey: ['reports', 'library', 'my-for-sharing'],
    queryFn: () => apiGet<ReportDefinitionItem[]>('/reports/library', { onlyMine: true, pageSize: 100 }),
  });

  const targetsQuery = useQuery({
    queryKey: ['reports', 'filter-options'],
    queryFn: () => apiGet<FilterTargetsData>('/reports/filter-options'),
  });

  const sharesForReportQuery = useQuery({
    queryKey: ['reports', 'shares', manageReport?.id],
    enabled: Boolean(manageReport?.id),
    queryFn: () => apiGet<ReportShareItem[]>(`/reports/${manageReport!.id}/shares`),
  });

  const createShareMutation = useMutation({
    mutationFn: () =>
      apiPost<ReportShareItem>(`/reports/${manageReport!.id}/shares`, {
        shareTargetType: targetType,
        targetUserId: targetType === 'user' ? targetId : null,
        targetDepartmentId: targetType === 'department' ? targetId : null,
        targetRoleId: targetType === 'role' ? targetId : null,
        canEdit,
        canExport,
      }),
    onSuccess: () => {
      toast.success('Report shared successfully');
      setTargetId('');
      void queryClient.invalidateQueries({ queryKey: ['reports', 'shares', manageReport?.id] });
    },
    onError: (err) => toast.error('Sharing failed', err.message),
  });

  const revokeMutation = useMutation({
    mutationFn: ({ reportId, shareId }: { reportId: string; shareId: string }) =>
      apiDelete(`/reports/${reportId}/shares/${shareId}`),
    onSuccess: () => {
      toast.info('Access revoked');
      void queryClient.invalidateQueries({ queryKey: ['reports', 'shares', manageReport?.id] });
    },
  });

  if (sharedWithMeQuery.isLoading) {
    return <PageLoadingState rows={6} />;
  }

  if (sharedWithMeQuery.isError) {
    return (
      <ErrorState
        message={sharedWithMeQuery.error?.message ?? 'Failed to load shared reports'}
        onRetry={() => void sharedWithMeQuery.refetch()}
      />
    );
  }

  const sharedItems = sharedWithMeQuery.data?.data ?? [];
  const myCustomReports = myCustomQuery.data?.data ?? [];
  const targets = targetsQuery.data?.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Shared Reports & Access Governance"
        description="View reports shared with you and manage custom report sharing across users, departments, and roles."
      />

      {/* Shared With Me */}
      <div className="space-y-3">
        <h2 className="text-base font-semibold text-foreground">Shared With Me</h2>
        {sharedItems.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              No custom reports have been explicitly shared with you yet.
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {sharedItems.map(({ share, sharedByName, report }) => (
              <Card key={share.id}>
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline" className="font-mono text-[10px]">
                      {report.code}
                    </Badge>
                    <Badge variant="secondary" className="text-[10px]">
                      {REPORT_CATEGORY_LABELS[report.category] ?? report.category}
                    </Badge>
                    <Badge variant={share.canExport ? 'success' : 'warning'} className="text-[10px]">
                      {share.canExport ? 'Can Export' : 'View Only'}
                    </Badge>
                  </div>
                  <CardTitle className="text-base">{report.name}</CardTitle>
                  <CardDescription className="text-xs">
                    Shared by {sharedByName ?? 'Colleague'} ({share.shareTargetType})
                  </CardDescription>
                </CardHeader>
                <CardContent className="pt-0">
                  <Button asChild size="sm" className="w-full">
                    <Link to={`/reports/view/${report.id}`}>
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      Open Shared Report
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Share My Custom Reports */}
      <div className="space-y-3">
        <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
          <ShieldCheck className="h-4 w-4 text-primary" />
          Manage Shares for My Custom Reports
        </h2>
        {myCustomReports.length === 0 ? (
          <Card>
            <CardContent className="py-8 text-center text-xs text-muted-foreground">
              Create a custom report in the Builder to share it with teammates while enforcing module RBAC.
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {myCustomReports.map((rep) => (
              <Card key={rep.id}>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="outline" className="font-mono text-[10px]">
                      {rep.code}
                    </Badge>
                    <Badge variant="secondary" className="text-[10px]">
                      {rep.visibility.toUpperCase()}
                    </Badge>
                  </div>
                  <CardTitle className="text-base">{rep.name}</CardTitle>
                </CardHeader>
                <CardContent className="flex gap-2 pt-0">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="flex-1"
                    onClick={() => setManageReport(rep)}
                  >
                    <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Share Access
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Share Management Dialog */}
      <Dialog open={Boolean(manageReport)} onOpenChange={(o) => !o && setManageReport(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Share: {manageReport?.name}</DialogTitle>
            <DialogDescription>
              Recipients must also hold the underlying module permissions ({manageReport?.requiredPermissions.join(', ')}).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-xs font-medium">Target Type</label>
                <Select
                  value={targetType}
                  onValueChange={(v) => {
                    setTargetType(v as ReportShareTargetType);
                    setTargetId('');
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {REPORT_SHARE_TARGET_TYPES.map((t) => (
                      <SelectItem key={t} value={t}>
                        {t.toUpperCase()}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Select Target</label>
                <Select value={targetId} onValueChange={setTargetId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Choose..." />
                  </SelectTrigger>
                  <SelectContent>
                    {targetType === 'user'
                      ? (targets?.users ?? []).map((u) => (
                          <SelectItem key={u.id} value={u.id}>
                            {u.name}
                          </SelectItem>
                        ))
                      : targetType === 'department'
                        ? (targets?.departments ?? []).map((d) => (
                            <SelectItem key={d.id} value={d.id}>
                              {d.name}
                            </SelectItem>
                          ))
                        : (targets?.roles ?? []).map((r) => (
                            <SelectItem key={r.id} value={r.id}>
                              {r.name}
                            </SelectItem>
                          ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex flex-wrap gap-6">
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <Checkbox checked={canExport} onCheckedChange={(c) => setCanExport(Boolean(c))} />
                Allow PDF / Excel / CSV Export
              </label>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <Checkbox checked={canEdit} onCheckedChange={(c) => setCanEdit(Boolean(c))} />
                Allow Editing Definition
              </label>
            </div>

            <div className="space-y-2 border-t border-border pt-3">
              <p className="text-xs font-semibold uppercase text-muted-foreground">
                Active Share Grants
              </p>
              {(sharesForReportQuery.data?.data ?? []).length === 0 ? (
                <p className="text-xs text-muted-foreground">No active external grants yet.</p>
              ) : (
                (sharesForReportQuery.data?.data ?? []).map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between rounded-md border border-border px-3 py-1.5 text-xs"
                  >
                    <span>
                      <strong>{s.shareTargetType.toUpperCase()}:</strong>{' '}
                      {s.targetUserName || s.targetDepartmentName || s.targetRoleName || 'Target'} (
                      {s.canExport ? 'Export' : 'View'}
                      {s.canEdit ? ', Edit' : ''})
                    </span>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7 text-destructive"
                      onClick={() =>
                        revokeMutation.mutate({ reportId: s.reportId, shareId: s.id })
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))
              )}
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setManageReport(null)}>
              Close
            </Button>
            <Button
              type="button"
              disabled={!targetId || createShareMutation.isPending}
              onClick={() => createShareMutation.mutate()}
            >
              Grant Share Access
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
