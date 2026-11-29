import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  initiateOnboardingSchema,
  type EmployeeItem,
  type EmployeeOnboardingDto,
  type InitiateOnboardingInput,
} from '@revotek/shared';
import { CheckCircle2, ClipboardCheck, Plus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { DatePickerField, SelectField, TextareaField } from '@/components/shared/FormFields';
import { PageHeader, PageLoadingState, ErrorState, EmptyState } from '@/components/shared/StateViews';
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
import { apiGet, apiPatch, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

export function OnboardingPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);

  const onboardingsQuery = useQuery({
    queryKey: ['hr', 'onboarding'],
    queryFn: () => apiGet<EmployeeOnboardingDto[]>('/hr/onboarding'),
  });

  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'lookup'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees?pageSize=100'),
  });

  const form = useForm<InitiateOnboardingInput>({
    resolver: zodResolver(initiateOnboardingSchema),
    defaultValues: {
      employeeId: '',
      dueDate: new Date().toISOString().slice(0, 10),
      notes: '',
    },
  });

  const initiateMutation = useMutation({
    mutationFn: (payload: InitiateOnboardingInput) => apiPost('/hr/onboarding', payload),
    onSuccess: () => {
      toast.success('Onboarding checklist created');
      setOpen(false);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['hr', 'onboarding'] });
    },
    onError: (err) => toast.error('Failed', err.message),
  });

  const toggleItemMutation = useMutation({
    mutationFn: ({ itemId, isCompleted }: { itemId: string; isCompleted: boolean }) =>
      apiPatch(`/hr/onboarding/items/${itemId}`, { isCompleted }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['hr', 'onboarding'] });
    },
    onError: (err) => toast.error('Update failed', err.message),
  });

  if (onboardingsQuery.isLoading) return <PageLoadingState rows={5} />;
  if (onboardingsQuery.isError) {
    return (
      <ErrorState
        message={onboardingsQuery.error.message}
        onRetry={() => void onboardingsQuery.refetch()}
      />
    );
  }

  const list = onboardingsQuery.data?.data ?? [];
  const canUpdate = hasPermission('onboarding.update');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Employee Onboarding"
        description="Track joining formalities, document verification, PPE safety induction, and ERP activation."
        actions={
          canUpdate ? (
            <Button type="button" onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" /> Initiate Onboarding
            </Button>
          ) : null
        }
      />

      {list.length === 0 ? (
        <EmptyState
          icon={ClipboardCheck}
          title="No active onboarding workflows"
          description="Convert a selected recruitment candidate or initiate an onboarding checklist for a new joiner."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {list.map((onb) => {
            const pct = onb.totalCount > 0 ? Math.round((onb.completedCount / onb.totalCount) * 100) : 0;
            return (
              <Card key={onb.id}>
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <CardTitle className="text-base">
                        {onb.employeeCode} — {onb.employeeName}
                      </CardTitle>
                      <CardDescription>
                        Started {onb.startedAt.slice(0, 10)} • {onb.completedCount} of {onb.totalCount} steps complete
                      </CardDescription>
                    </div>
                    <Badge variant={onb.status === 'completed' ? 'success' : 'warning'}>
                      {pct}% {onb.status === 'completed' ? 'COMPLETED' : 'IN PROGRESS'}
                    </Badge>
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} />
                  </div>
                </CardHeader>
                <CardContent className="space-y-2">
                  {onb.items.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm"
                    >
                      <label className="flex cursor-pointer items-center gap-2.5">
                        <Checkbox
                          checked={item.isCompleted}
                          disabled={!canUpdate || toggleItemMutation.isPending}
                          onCheckedChange={(checked) =>
                            toggleItemMutation.mutate({
                              itemId: item.id,
                              isCompleted: checked === true,
                            })
                          }
                        />
                        <span className={item.isCompleted ? 'line-through text-muted-foreground' : 'font-medium'}>
                          {item.title}
                        </span>
                      </label>
                      <div className="flex items-center gap-2">
                        <Badge variant="outline">{item.category}</Badge>
                        {item.isCompleted ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : null}
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Initiate Onboarding Checklist</DialogTitle>
            <DialogDescription>Assign the standard 6-step Revotek onboarding checklist.</DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit((v) => initiateMutation.mutate(v))} className="space-y-4">
            <SelectField
              control={form.control}
              name="employeeId"
              label="Employee"
              required
              options={(employeesQuery.data?.data ?? []).map((e) => ({
                value: e.id,
                label: `${e.employeeCode} - ${e.fullName}`,
              }))}
            />
            <DatePickerField control={form.control} name="dueDate" label="Target Completion Date" />
            <TextareaField control={form.control} name="notes" label="Notes" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={initiateMutation.isPending}>Start Checklist</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
