import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createPerformanceReviewSchema,
  PERFORMANCE_REVIEW_STATUSES,
  type CreatePerformanceReviewInput,
  type EmployeeItem,
  type PerformanceReviewItem,
  type PerformanceReviewStatus,
} from '@revotek/shared';
import { Plus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { DataTable, type DataTableColumn, type DataTableRowAction } from '@/components/shared/DataTable';
import {
  DatePickerField,
  SelectField,
  TextareaField,
  TextInputField,
} from '@/components/shared/FormFields';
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
  const [dialogOpen, setDialogOpen] = React.useState(false);

  const reviewsQuery = useQuery({
    queryKey: ['hr', 'performance'],
    queryFn: () => apiGet<PerformanceReviewItem[]>('/hr/performance'),
  });

  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'lookup'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees', { page: 1, pageSize: 100 }),
  });

  const form = useForm<CreatePerformanceReviewInput>({
    resolver: zodResolver(createPerformanceReviewSchema),
    defaultValues: {
      employeeId: '',
      reviewPeriod: 'Q4 2026',
      reviewDate: new Date().toISOString().slice(0, 10),
      rating: 4,
      goalsSummary: '',
      strengths: '',
      areasForImprovement: '',
      status: 'submitted',
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreatePerformanceReviewInput) =>
      apiPost<PerformanceReviewItem, CreatePerformanceReviewInput>('/hr/performance', payload),
    onSuccess: () => {
      toast.success('Performance review recorded');
      setDialogOpen(false);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['hr', 'performance'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: PerformanceReviewStatus }) =>
      apiPatch(`/hr/performance/${id}`, { status }),
    onSuccess: () => {
      toast.success('Review status updated');
      void queryClient.invalidateQueries({ queryKey: ['hr', 'performance'] });
    },
    onError: (err) => toast.error('Update failed', err.message),
  });

  const columns: DataTableColumn<PerformanceReviewItem>[] = [
    {
      key: 'employeeName',
      header: 'Employee',
      sortable: true,
      exportValue: (r) => `${r.employeeCode} - ${r.employeeName}`,
      render: (r) => (
        <div>
          <p className="font-medium">{r.employeeName}</p>
          <p className="text-xs text-muted-foreground">{r.employeeCode}</p>
        </div>
      ),
    },
    {
      key: 'reviewPeriod',
      header: 'Period',
      sortable: true,
      exportValue: (r) => r.reviewPeriod,
      render: (r) => r.reviewPeriod,
    },
    {
      key: 'reviewDate',
      header: 'Review Date',
      sortable: true,
      exportValue: (r) => r.reviewDate,
      render: (r) => r.reviewDate,
    },
    {
      key: 'rating',
      header: 'Rating',
      sortable: true,
      exportValue: (r) => `${r.rating}/5`,
      render: (r) => <Badge variant="outline">{r.rating} / 5</Badge>,
    },
    {
      key: 'status',
      header: 'Status',
      exportValue: (r) => r.status,
      render: (r) => <Badge variant={REVIEW_BADGE[r.status]}>{r.status.toUpperCase()}</Badge>,
    },
  ];

  const rowActions: DataTableRowAction<PerformanceReviewItem>[] = hasPermission('performance.update')
    ? [
        {
          label: 'Mark Acknowledged',
          onClick: (row) => statusMutation.mutate({ id: row.id, status: 'acknowledged' }),
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Performance Management"
        description="Track periodic employee appraisals, ratings, and development goals."
        actions={
          hasPermission('performance.create') ? (
            <Button type="button" onClick={() => setDialogOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              New Review
            </Button>
          ) : null
        }
      />

      <DataTable
        data={reviewsQuery.data?.data ?? []}
        columns={columns}
        isLoading={reviewsQuery.isLoading}
        isError={reviewsQuery.isError}
        errorMessage={reviewsQuery.error?.message}
        onRetry={() => void reviewsQuery.refetch()}
        onRefresh={() => void reviewsQuery.refetch()}
        searchPlaceholder="Search reviews..."
        exportFilename="revotek-performance-reviews"
        rowActions={rowActions}
        emptyTitle="No performance reviews yet"
        emptyDescription="Create an appraisal review for an active employee."
      />

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Record Performance Review</DialogTitle>
            <DialogDescription>Document goals, strengths, and appraisal rating (1–5).</DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit((vals) => createMutation.mutate(vals))} className="space-y-4">
            <SelectField
              control={form.control}
              name="employeeId"
              label="Employee"
              required
              options={(employeesQuery.data?.data ?? []).map((e) => ({
                label: `${e.employeeCode} — ${e.fullName}`,
                value: e.id,
              }))}
            />
            <div className="grid gap-4 sm:grid-cols-3">
              <TextInputField control={form.control} name="reviewPeriod" label="Period" required />
              <DatePickerField control={form.control} name="reviewDate" label="Date" required />
              <TextInputField control={form.control} name="rating" label="Rating (1-5)" type="number" required />
            </div>
            <SelectField
              control={form.control}
              name="status"
              label="Status"
              required
              options={PERFORMANCE_REVIEW_STATUSES.map((s) => ({ label: s, value: s }))}
            />
            <TextareaField control={form.control} name="goalsSummary" label="Goals Summary" required />
            <TextareaField control={form.control} name="strengths" label="Strengths" />
            <TextareaField control={form.control} name="areasForImprovement" label="Areas for Improvement" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Saving...' : 'Save Review'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
