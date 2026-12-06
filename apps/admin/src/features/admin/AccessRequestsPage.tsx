import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ACCESS_REQUEST_TYPES,
  APP_CONSTANTS,
  createAccessRequestSchema,
  type AccessRequestItem,
  type CreateAccessRequestInput,
  type DecideAccessRequestInput,
  type RoleListItem,
} from '@revotek/shared';
import { CheckCircle2, Plus, XCircle } from 'lucide-react';
import { useForm } from 'react-hook-form';
import {
  DataTable,
  type DataTableColumn,
  type DataTableQueryState,
} from '@/components/shared/DataTable';
import { SelectField, TextareaField, TextInputField } from '@/components/shared/FormFields';
import { RecordDetailDialog } from '@/components/shared/RecordDetailDialog';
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

const STATUS_BADGE_MAP: Record<
  AccessRequestItem['status'],
  'success' | 'warning' | 'destructive' | 'secondary' | 'outline'
> = {
  draft: 'secondary',
  submitted: 'outline',
  pending_manager: 'warning',
  pending_admin: 'warning',
  pending_ceo: 'warning',
  approved: 'success',
  rejected: 'destructive',
  expired: 'secondary',
  cancelled: 'secondary',
};

const STAGE_BY_STATUS: Partial<Record<AccessRequestItem['status'], 'manager' | 'admin' | 'ceo'>> = {
  pending_manager: 'manager',
  pending_admin: 'admin',
  pending_ceo: 'ceo',
};

export function AccessRequestsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission, user } = useAuth();
  const isCeo = user?.roles.some((r) => r.code === 'ceo_super_admin') ?? false;
  const canAdminDecide = isCeo || hasPermission('access_requests.approve') || hasPermission('users.update');

  const [createOpen, setCreateOpen] = React.useState(false);
  const [viewing, setViewing] = React.useState<AccessRequestItem | null>(null);
  const [deciding, setDeciding] = React.useState<{
    item: AccessRequestItem;
    stage: 'manager' | 'admin' | 'ceo';
    decision: 'approve' | 'reject';
  } | null>(null);
  const [decisionComments, setDecisionComments] = React.useState('');

  const [queryState, setQueryState] = React.useState<DataTableQueryState>({
    page: 1,
    pageSize: APP_CONSTANTS.defaultPageSize,
    search: '',
    status: 'all',
    fromDate: '',
    toDate: '',
    sortBy: 'createdAt',
    sortOrder: 'desc',
  });

  const requestsQuery = useQuery({
    queryKey: ['admin', 'access-requests', queryState],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiGet<AccessRequestItem[]>(
        '/admin/access-requests',
        {
          page: queryState.page,
          pageSize: queryState.pageSize,
          status: queryState.status !== 'all' ? queryState.status : undefined,
          search: queryState.search || undefined,
        },
        { signal },
      ),
  });

  const rolesQuery = useQuery({
    queryKey: ['roles'],
    enabled: createOpen && hasPermission('roles.read'),
    queryFn: () => apiGet<RoleListItem[]>('/roles'),
  });

  const form = useForm<CreateAccessRequestInput>({
    resolver: zodResolver(createAccessRequestSchema),
    defaultValues: {
      requestType: 'additional_permission',
      targetModule: 'Reports',
      targetPermissionCode: '',
      targetRoleId: null,
      targetDepartmentId: null,
      reason: '',
      durationDays: 30,
    },
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin', 'access-requests'] });
    void queryClient.invalidateQueries({ queryKey: ['admin', 'dashboard'] });
  };

  const createMutation = useMutation({
    mutationFn: (payload: CreateAccessRequestInput) => apiPost('/admin/access-requests', payload),
    onSuccess: () => {
      toast.success('Access request submitted');
      setCreateOpen(false);
      form.reset();
      invalidate();
    },
    onError: (err) => toast.error('Submission failed', err.message),
  });

  const decideMutation = useMutation({
    mutationFn: ({
      id,
      stage,
      payload,
    }: {
      id: string;
      stage: 'manager' | 'admin' | 'ceo';
      payload: DecideAccessRequestInput;
    }) => apiPost(`/admin/access-requests/${id}/decide/${stage}`, payload),
    onSuccess: () => {
      toast.success('Decision recorded');
      setDeciding(null);
      setDecisionComments('');
      invalidate();
    },
    onError: (err) => toast.error('Decision failed', err.message),
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) => apiPost(`/admin/access-requests/${id}/cancel`, {}),
    onSuccess: () => {
      toast.success('Request cancelled');
      invalidate();
    },
    onError: (err) => toast.error('Cancellation failed', err.message),
  });

  const columns: DataTableColumn<AccessRequestItem>[] = [
    {
      key: 'requestNumber',
      header: 'Request #',
      exportValue: (r) => r.requestNumber,
      render: (r) => <span className="font-mono text-xs font-semibold">{r.requestNumber}</span>,
    },
    {
      key: 'requesterName',
      header: 'Requester',
      exportValue: (r) => `${r.requesterName ?? ''} (${r.requesterEmail ?? ''})`,
      render: (r) => (
        <div>
          <p className="text-xs font-medium">{r.requesterName ?? 'User'}</p>
          <p className="text-[11px] text-muted-foreground">{r.requesterEmail}</p>
        </div>
      ),
    },
    {
      key: 'targetModule',
      header: 'Requested Scope',
      exportValue: (r) => `${r.targetModule} - ${r.requestType}`,
      render: (r) => (
        <div className="text-xs">
          <p className="font-medium">{r.targetModule}</p>
          <p className="text-muted-foreground">
            {r.requestType.replace(/_/g, ' ')}
            {r.targetRoleName ? ` • Role: ${r.targetRoleName}` : ''}
            {r.targetPermissionCode ? ` • ${r.targetPermissionCode}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'durationDays',
      header: 'Duration / Expiry',
      exportValue: (r) => (r.durationDays ? `${r.durationDays} days` : 'Permanent'),
      render: (r) => (
        <span className="text-xs">
          {r.durationDays ? `${r.durationDays} day(s)` : 'Permanent'}
          {r.expiresAt ? ` (until ${new Date(r.expiresAt).toLocaleDateString()})` : ''}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      exportValue: (r) => r.status,
      render: (r) => (
        <div className="space-y-0.5">
          <Badge variant={STATUS_BADGE_MAP[r.status]}>
            {r.status.replace(/_/g, ' ')}
          </Badge>
          {r.requiresCeoApproval ? (
            <p className="text-[10px] text-amber-700">CEO approval required</p>
          ) : null}
        </div>
      ),
    },
  ];

  const roles = rolesQuery.data?.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Access Request Management"
        description="Multi-stage access governance workflow with manager, administrator, and CEO approval tracking and automatic temporary access expiry."
        actions={
          <Button type="button" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            New Access Request
          </Button>
        }
      />

      <DataTable
        data={requestsQuery.data?.data ?? []}
        columns={columns}
        isLoading={requestsQuery.isLoading}
        isFetching={requestsQuery.isFetching}
        isError={requestsQuery.isError}
        errorMessage={requestsQuery.error?.message}
        onRetry={() => void requestsQuery.refetch()}
        onRefresh={() => void requestsQuery.refetch()}
        searchPlaceholder="Search request number, requester, module, or reason..."
        statusOptions={[
          { label: 'Pending Manager', value: 'pending_manager' },
          { label: 'Pending Admin', value: 'pending_admin' },
          { label: 'Pending CEO', value: 'pending_ceo' },
          { label: 'Approved', value: 'approved' },
          { label: 'Rejected', value: 'rejected' },
          { label: 'Expired', value: 'expired' },
        ]}
        exportFilename="revotek-access-requests"
        crudActions={{
          onView: (r) => setViewing(r),
          extraActions: [
            {
              label: 'Approve Stage',
              onClick: (r) => {
                const stage = STAGE_BY_STATUS[r.status];
                if (stage) setDeciding({ item: r, stage, decision: 'approve' });
              },
              disabled: (r) => {
                if (r.requesterUserId === user?.id) return true;
                const stage = STAGE_BY_STATUS[r.status];
                if (!stage) return true;
                if (stage === 'ceo') return !isCeo;
                if (stage === 'admin') return !canAdminDecide;
                return false;
              },
            },
            {
              label: 'Reject Stage',
              destructive: true,
              onClick: (r) => {
                const stage = STAGE_BY_STATUS[r.status];
                if (stage) setDeciding({ item: r, stage, decision: 'reject' });
              },
              disabled: (r) => {
                if (r.requesterUserId === user?.id) return true;
                const stage = STAGE_BY_STATUS[r.status];
                if (!stage) return true;
                if (stage === 'ceo') return !isCeo;
                if (stage === 'admin') return !canAdminDecide;
                return false;
              },
            },
            {
              label: 'Cancel Request',
              onClick: (r) => cancelMutation.mutate(r.id),
              disabled: (r) =>
                (r.requesterUserId !== user?.id && !isCeo) ||
                ['approved', 'rejected', 'expired', 'cancelled'].includes(r.status),
            },
          ],
        }}
        totalItems={requestsQuery.data?.meta.pagination?.totalItems ?? 0}
        queryState={queryState}
        onQueryChange={setQueryState}
        emptyTitle="No access requests found"
        emptyDescription="Submit a request to elevate permissions or grant time-limited module access."
      />

      {/* New Request Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Submit Access Request</DialogTitle>
            <DialogDescription>
              Request module permissions, role updates, or temporary elevated access.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={form.handleSubmit((vals) => createMutation.mutate(vals))}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                control={form.control}
                name="requestType"
                label="Request Type"
                required
                options={ACCESS_REQUEST_TYPES.map((t) => ({
                  label: t.replace(/_/g, ' '),
                  value: t,
                }))}
              />
              <TextInputField
                control={form.control}
                name="targetModule"
                label="Target Module"
                required
                placeholder="e.g. Finance, Reports"
              />
            </div>

            {roles.length > 0 ? (
              <SelectField
                control={form.control}
                name="targetRoleId"
                label="Requested Role (Optional)"
                options={[
                  { label: 'None (Permission / Module Only)', value: '__none__' },
                  ...roles.map((r) => ({ label: r.name, value: r.id })),
                ]}
              />
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField
                control={form.control}
                name="targetPermissionCode"
                label="Permission Code (Optional)"
                placeholder="e.g. finance.export"
              />
              <TextInputField
                control={form.control}
                name="durationDays"
                label="Duration (Days, blank=permanent)"
                type="number"
              />
            </div>

            <TextareaField
              control={form.control}
              name="reason"
              label="Business Justification"
              required
              placeholder="Explain why this access is needed..."
            />

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Submitting...' : 'Submit Request'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Decision Dialog */}
      <Dialog open={Boolean(deciding)} onOpenChange={(o) => !o && setDeciding(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {deciding?.decision === 'approve' ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              ) : (
                <XCircle className="h-4 w-4 text-destructive" />
              )}
              {deciding?.decision === 'approve' ? 'Approve' : 'Reject'} ({deciding?.stage.toUpperCase()} Stage)
            </DialogTitle>
            <DialogDescription>
              {deciding?.item.requestNumber} — {deciding?.item.requesterName} requesting{' '}
              {deciding?.item.targetModule}
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!deciding) return;
              decideMutation.mutate({
                id: deciding.item.id,
                stage: deciding.stage,
                payload: { decision: deciding.decision, comments: decisionComments },
              });
            }}
          >
            <div className="space-y-1.5">
              <label htmlFor="decision-comments" className="text-sm font-medium">
                Reviewer Comments
              </label>
              <Input
                id="decision-comments"
                value={decisionComments}
                onChange={(e) => setDecisionComments(e.target.value)}
                placeholder="Optional approval/rejection notes..."
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDeciding(null)}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant={deciding?.decision === 'reject' ? 'destructive' : 'default'}
                disabled={decideMutation.isPending}
              >
                Confirm
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Detail Dialog */}
      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing ? `Access Request ${viewing.requestNumber}` : 'Access Request'}
        subtitle={viewing?.requesterName ?? undefined}
        badge={
          viewing ? (
            <Badge variant={STATUS_BADGE_MAP[viewing.status]}>
              {viewing.status.replace(/_/g, ' ').toUpperCase()}
            </Badge>
          ) : null
        }
        sections={
          viewing
            ? [
                {
                  title: 'Request Summary & Approval History',
                  fields: [
                    { label: 'Requester', value: `${viewing.requesterName} (${viewing.requesterEmail})` },
                    { label: 'Type', value: viewing.requestType.replace(/_/g, ' ') },
                    { label: 'Module', value: viewing.targetModule },
                    { label: 'Permission Code', value: viewing.targetPermissionCode ?? '—' },
                    { label: 'Target Role', value: viewing.targetRoleName ?? '—' },
                    {
                      label: 'Temporary Duration',
                      value: viewing.durationDays ? `${viewing.durationDays} days` : 'Permanent',
                    },
                    { label: 'Reason', value: viewing.reason, span: 2 },
                    { label: 'Manager Notes', value: viewing.managerComments ?? '—' },
                    { label: 'Admin Notes', value: viewing.adminComments ?? '—' },
                    { label: 'CEO Notes', value: viewing.ceoComments ?? '—' },
                  ],
                },
              ]
            : []
        }
      />
    </div>
  );
}
