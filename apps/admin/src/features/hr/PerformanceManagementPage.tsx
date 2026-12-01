import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createPerformanceGoalSchema,
  createPerformanceReviewSchema,
  PERFORMANCE_REVIEW_STATUSES,
  type CreatePerformanceGoalInput,
  type CreatePerformanceReviewInput,
  type EmployeeItem,
  type PerformanceGoalItem,
  type PerformanceReviewItem,
  type PerformanceReviewStatus,
} from '@revotek/shared';
import { Award, Plus, Target } from 'lucide-react';
import { useForm, type Resolver } from 'react-hook-form';
import { ConfirmDeleteDialog } from '@/components/shared/ConfirmDeleteDialog';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import {
  CheckboxField,
  DatePickerField,
  SelectField,
  TextareaField,
  TextInputField,
} from '@/components/shared/FormFields';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { useConfirmDeleteState, useRecordDownload } from '@/components/shared/useCrudHelpers';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { apiGet, apiPatch, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

const REVIEW_BADGE: Record<PerformanceReviewStatus, 'secondary' | 'warning' | 'success'> = {
  draft: 'secondary',
  submitted: 'warning',
  acknowledged: 'success',
};

export function PerformanceManagementPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [reviewOpen, setReviewOpen] = React.useState(false);
  const [goalOpen, setGoalOpen] = React.useState(false);
  const [viewing, setViewing] = React.useState<PerformanceReviewItem | null>(null);
  const handleRecordDownload = useRecordDownload();
  const deleteReviewState = useConfirmDeleteState<PerformanceReviewItem>({
    buildUrl: (r) => `/hr/performance-reviews/${r.id}`,
    invalidateKeys: [['hr', 'performance-reviews']],
    successTitle: 'Performance review deleted',
  });
  const deleteGoalState = useConfirmDeleteState<PerformanceGoalItem>({
    buildUrl: (r) => `/hr/goals/${r.id}`,
    invalidateKeys: [['hr', 'goals']],
    successTitle: 'KPI goal deleted',
  });

  const reviewsQuery = useQuery({
    queryKey: ['hr', 'performance-reviews'],
    queryFn: () => apiGet<PerformanceReviewItem[]>('/hr/performance-reviews'),
  });

  const goalsQuery = useQuery({
    queryKey: ['hr', 'goals'],
    queryFn: () => apiGet<PerformanceGoalItem[]>('/hr/goals'),
  });

  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'lookup'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees?pageSize=100'),
  });

  const form = useForm<CreatePerformanceReviewInput>({
    resolver: zodResolver(createPerformanceReviewSchema) as Resolver<CreatePerformanceReviewInput>,
    defaultValues: {
      employeeId: '',
      reviewerEmployeeId: null,
      reviewPeriod: 'Q4 2026',
      reviewDate: new Date().toISOString().slice(0, 10),
      rating: 4,
      goalsSummary: '',
      strengths: '',
      areasForImprovement: '',
      employeeFeedback: '',
      appreciationNote: '',
      warningIssued: false,
      promotionRecommended: false,
      status: 'submitted',
    },
  });

  const goalForm = useForm<CreatePerformanceGoalInput>({
    resolver: zodResolver(createPerformanceGoalSchema) as Resolver<CreatePerformanceGoalInput>,
    defaultValues: {
      employeeId: '',
      reviewPeriod: 'Q4 2026',
      title: '',
      targetValue: 10,
      achievedValue: 0,
      unit: 'tasks',
      status: 'active',
      dueDate: '',
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreatePerformanceReviewInput) =>
      apiPost<PerformanceReviewItem, CreatePerformanceReviewInput>('/hr/performance-reviews', payload),
    onSuccess: () => {
      toast.success('Performance review recorded with live ERP metrics');
      setReviewOpen(false);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['hr', 'performance-reviews'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const createGoalMutation = useMutation({
    mutationFn: (payload: CreatePerformanceGoalInput) =>
      apiPost<PerformanceGoalItem, CreatePerformanceGoalInput>('/hr/goals', payload),
    onSuccess: () => {
      toast.success('Performance goal assigned');
      setGoalOpen(false);
      goalForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['hr', 'goals'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: PerformanceReviewStatus }) =>
      apiPatch(`/hr/performance-reviews/${id}`, { status }),
    onSuccess: () => {
      toast.success('Review status updated');
      void queryClient.invalidateQueries({ queryKey: ['hr', 'performance-reviews'] });
    },
    onError: (err) => toast.error('Update failed', err.message),
  });

  const markGoalAchieved = useMutation({
    mutationFn: (g: PerformanceGoalItem) =>
      apiPatch(`/hr/goals/${g.id}`, {
        status: 'achieved',
        achievedValue: Number(g.targetValue),
      }),
    onSuccess: () => {
      toast.success('Goal marked achieved');
      void queryClient.invalidateQueries({ queryKey: ['hr', 'goals'] });
    },
    onError: (err) => toast.error('Update failed', err.message),
  });

  const reviewColumns: DataTableColumn<PerformanceReviewItem>[] = [
    {
      key: 'employeeName',
      header: 'Employee',
      sortable: true,
      exportValue: (r) => `${r.employeeCode} ${r.employeeName}`,
      render: (r) => (
        <div>
          <p className="font-medium">{r.employeeName}</p>
          <p className="font-mono text-xs text-muted-foreground">{r.employeeCode}</p>
        </div>
      ),
    },
    { key: 'reviewPeriod', header: 'Cycle', exportValue: (r) => r.reviewPeriod, render: (r) => r.reviewPeriod },
    { key: 'reviewerName', header: 'Reviewer', exportValue: (r) => r.reviewerName ?? '', render: (r) => r.reviewerName ?? 'HR Panel' },
    {
      key: 'rating',
      header: 'Rating',
      sortable: true,
      exportValue: (r) => `${r.rating}/5`,
      render: (r) => <span className="font-mono text-xs font-semibold">{r.rating} / 5</span>,
    },
    {
      key: 'promotionRecommended',
      header: 'Outcome',
      exportValue: (r) => (r.promotionRecommended ? 'Promotion' : r.warningIssued ? 'Warning' : 'Standard'),
      render: (r) =>
        r.promotionRecommended ? (
          <Badge variant="success">Promotion Rec.</Badge>
        ) : r.warningIssued ? (
          <Badge variant="destructive">Warning</Badge>
        ) : (
          <span className="text-xs text-muted-foreground">Standard</span>
        ),
    },
    {
      key: 'status',
      header: 'Status',
      exportValue: (r) => r.status,
      render: (r) => <Badge variant={REVIEW_BADGE[r.status]}>{r.status.toUpperCase()}</Badge>,
    },
  ];

  const goalColumns: DataTableColumn<PerformanceGoalItem>[] = [
    { key: 'employeeName', header: 'Employee', exportValue: (r) => r.employeeName, render: (r) => `${r.employeeCode} — ${r.employeeName}` },
    { key: 'reviewPeriod', header: 'Cycle', exportValue: (r) => r.reviewPeriod, render: (r) => r.reviewPeriod },
    { key: 'title', header: 'KPI / Target', exportValue: (r) => r.title, render: (r) => <span className="font-medium">{r.title}</span> },
    { key: 'progress', header: 'Progress', exportValue: (r) => `${r.achievedValue}/${r.targetValue} ${r.unit}`, render: (r) => <span className="font-mono text-xs">{r.achievedValue} / {r.targetValue} {r.unit}</span> },
    { key: 'status', header: 'Status', exportValue: (r) => r.status, render: (r) => <Badge variant={r.status === 'achieved' ? 'success' : 'outline'}>{r.status.toUpperCase()}</Badge> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Performance & KPI Goals"
        description="Track periodic employee appraisals enriched with live verified ERP tasks, AMC service visits, and sales conversions."
        actions={
          hasPermission('performance.create') ? (
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => setGoalOpen(true)}>
                <Target className="h-4 w-4" /> Assign KPI Goal
              </Button>
              <Button type="button" onClick={() => setReviewOpen(true)}>
                <Plus className="h-4 w-4" /> New Review
              </Button>
            </div>
          ) : null
        }
      />

      <Tabs defaultValue="reviews" className="space-y-4">
        <TabsList>
          <TabsTrigger value="reviews">Appraisal Reviews</TabsTrigger>
          <TabsTrigger value="goals">KPI Goals & Targets</TabsTrigger>
        </TabsList>

        <TabsContent value="reviews">
          <DataTable
            data={reviewsQuery.data?.data ?? []}
            columns={reviewColumns}
            isLoading={reviewsQuery.isLoading}
            isError={reviewsQuery.isError}
            errorMessage={reviewsQuery.error?.message}
            onRetry={() => void reviewsQuery.refetch()}
            onRefresh={() => void reviewsQuery.refetch()}
            statusOptions={PERFORMANCE_REVIEW_STATUSES.map((s) => ({
              value: s,
              label: s.toUpperCase(),
            }))}
            crudActions={{
              onView: (r) => setViewing(r),
              onEdit: (r) => statusMutation.mutate({ id: r.id, status: 'acknowledged' }),
              canEdit: hasPermission('performance.update'),
              editTooltip: 'Acknowledge / Update Review',
              editDisabled: (r) => r.status === 'acknowledged',
              onDelete: (r) => deleteReviewState.setTarget(r),
              canDelete: hasPermission('performance.update'),
              deleteDisabled: (r) => r.status !== 'draft',
              deleteTooltip: (r) =>
                r.status === 'draft' ? 'Delete' : 'Only draft reviews can be deleted',
              onDownload: (r, format) =>
                handleRecordDownload(
                  'performance_review',
                  r.id,
                  format,
                  `${r.employeeCode}_Performance`,
                ),
              canDownload: hasPermission('performance.read'),
            }}
            exportFilename="revotek-performance-reviews"
          />
        </TabsContent>

        <TabsContent value="goals">
          <DataTable
            data={goalsQuery.data?.data ?? []}
            columns={goalColumns}
            isLoading={goalsQuery.isLoading}
            crudActions={{
              onEdit: (r) => markGoalAchieved.mutate(r),
              canEdit: hasPermission('performance.update'),
              editTooltip: 'Mark Goal Achieved',
              editDisabled: (r) => r.status === 'achieved',
              onDelete: (r) => deleteGoalState.setTarget(r),
              canDelete: hasPermission('performance.update'),
              onDownload: (r, format) =>
                handleRecordDownload('goal', r.id, format, `${r.employeeCode}_Goal`),
              canDownload: hasPermission('performance.read'),
            }}
            exportFilename="revotek-performance-goals"
          />
        </TabsContent>
      </Tabs>

      {/* New Review Modal */}
      <Dialog open={reviewOpen} onOpenChange={setReviewOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Award className="h-4 w-4 text-primary" /> Record Performance Review
            </DialogTitle>
            <DialogDescription>Verified task, AMC, and sales metrics are automatically captured from PostgreSQL.</DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit((v) => createMutation.mutate(v))} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                control={form.control}
                name="employeeId"
                label="Employee"
                required
                options={(employeesQuery.data?.data ?? []).map((e) => ({ value: e.id, label: `${e.employeeCode} - ${e.fullName}` }))}
              />
              <SelectField
                control={form.control}
                name="reviewerEmployeeId"
                label="Reviewer"
                options={[
                  { value: '', label: 'HR / Management Panel' },
                  ...(employeesQuery.data?.data ?? []).map((e) => ({ value: e.id, label: `${e.employeeCode} - ${e.fullName}` })),
                ]}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <TextInputField control={form.control} name="reviewPeriod" label="Period" required />
              <DatePickerField control={form.control} name="reviewDate" label="Review Date" required />
              <TextInputField control={form.control} name="rating" label="Rating (1-5)" type="number" required />
            </div>
            <TextareaField control={form.control} name="goalsSummary" label="Goals & KPIs Summary" required />
            <TextareaField control={form.control} name="strengths" label="Strengths" />
            <TextareaField control={form.control} name="areasForImprovement" label="Areas for Improvement" />
            <TextareaField control={form.control} name="appreciationNote" label="Appreciation Note" />
            <div className="flex flex-wrap gap-4">
              <CheckboxField control={form.control} name="promotionRecommended" label="Recommend Promotion / Increment" />
              <CheckboxField control={form.control} name="warningIssued" label="Formal Performance Warning" />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setReviewOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>Save Review</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Assign Goal Modal */}
      <Dialog open={goalOpen} onOpenChange={setGoalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Assign Employee KPI Goal</DialogTitle></DialogHeader>
          <form onSubmit={goalForm.handleSubmit((v) => createGoalMutation.mutate(v))} className="space-y-4">
            <SelectField
              control={goalForm.control}
              name="employeeId"
              label="Employee"
              required
              options={(employeesQuery.data?.data ?? []).map((e) => ({ value: e.id, label: `${e.employeeCode} - ${e.fullName}` }))}
            />
            <TextInputField control={goalForm.control} name="title" label="Goal Title" required placeholder="Complete AMC visits on schedule" />
            <div className="grid gap-4 sm:grid-cols-3">
              <TextInputField control={goalForm.control} name="reviewPeriod" label="Cycle" required />
              <TextInputField control={goalForm.control} name="targetValue" label="Target" type="number" required />
              <TextInputField control={goalForm.control} name="unit" label="Unit" required />
            </div>
            <DatePickerField control={goalForm.control} name="dueDate" label="Target Due Date" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setGoalOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createGoalMutation.isPending}>Assign Goal</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Verified Metrics Details Modal */}
      <Dialog open={Boolean(viewing)} onOpenChange={(o) => !o && setViewing(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{viewing?.employeeCode} — {viewing?.employeeName}</DialogTitle>
            <DialogDescription>{viewing?.reviewPeriod} Appraisal • Rating {viewing?.rating}/5</DialogDescription>
          </DialogHeader>
          {viewing ? (
            <div className="space-y-4 text-sm">
              {viewing.verifiedMetrics ? (
                <div className="rounded-lg border border-border bg-muted/30 p-3">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-primary">
                    Verified ERP Telemetry Snapshot ({viewing.verifiedMetrics.roleFocus.toUpperCase()})
                  </p>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>Tasks Completed: <strong>{viewing.verifiedMetrics.tasksCompleted} / {viewing.verifiedMetrics.tasksAssigned}</strong></div>
                    <div>AMC Visits Completed: <strong>{viewing.verifiedMetrics.amcVisitsCompleted}</strong></div>
                    <div>Service Reports: <strong>{viewing.verifiedMetrics.serviceReportsLogged}</strong></div>
                    <div>Leads Assigned: <strong>{viewing.verifiedMetrics.leadsCreated}</strong></div>
                    <div>Follow-ups Logged: <strong>{viewing.verifiedMetrics.followUpsLogged}</strong></div>
                    <div>Estimates / Contracts: <strong>{viewing.verifiedMetrics.estimatesGenerated} / {viewing.verifiedMetrics.contractsConfirmed}</strong></div>
                  </div>
                </div>
              ) : null}
              <div>
                <p className="text-xs font-semibold text-muted-foreground">Goals Summary</p>
                <p>{viewing.goalsSummary}</p>
              </div>
              {viewing.strengths ? (
                <div><p className="text-xs font-semibold text-muted-foreground">Strengths</p><p>{viewing.strengths}</p></div>
              ) : null}
              {viewing.appreciationNote ? (
                <div><p className="text-xs font-semibold text-muted-foreground">Appreciation</p><p>{viewing.appreciationNote}</p></div>
              ) : null}
              {viewing.areasForImprovement ? (
                <div><p className="text-xs font-semibold text-muted-foreground">Areas for Improvement</p><p>{viewing.areasForImprovement}</p></div>
              ) : null}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
      <ConfirmDeleteDialog
        open={Boolean(deleteReviewState.target)}
        onOpenChange={(o) => !o && deleteReviewState.setTarget(null)}
        entityName="performance review"
        recordLabel={deleteReviewState.target?.employeeName}
        isLoading={deleteReviewState.isDeleting}
        onConfirm={deleteReviewState.confirm}
      />

      <ConfirmDeleteDialog
        open={Boolean(deleteGoalState.target)}
        onOpenChange={(o) => !o && deleteGoalState.setTarget(null)}
        entityName="KPI goal"
        recordLabel={deleteGoalState.target?.title}
        isLoading={deleteGoalState.isDeleting}
        onConfirm={deleteGoalState.confirm}
      />
    </div>
  );
}
