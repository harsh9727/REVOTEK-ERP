import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createLeadSourceSchema,
  type CreateLeadSourceInput,
  type LeadSourceItem,
} from '@revotek/shared';
import { Plus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { CheckboxField, TextInputField } from '@/components/shared/FormFields';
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
import { apiGet, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

export function CrmSourcesPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);

  const sourcesQuery = useQuery({
    queryKey: ['crm', 'sources'],
    queryFn: () => apiGet<LeadSourceItem[]>('/crm/sources'),
  });

  const form = useForm<CreateLeadSourceInput>({
    resolver: zodResolver(createLeadSourceSchema),
    defaultValues: { code: '', name: '', isActive: true },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateLeadSourceInput) => apiPost('/crm/sources', payload),
    onSuccess: () => {
      toast.success('Lead source added');
      setOpen(false);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['crm', 'sources'] });
    },
    onError: (err) => toast.error('Creation failed', err.message),
  });

  const columns: DataTableColumn<LeadSourceItem>[] = [
    {
      key: 'code',
      header: 'Code',
      exportValue: (r) => r.code,
      render: (r) => <span className="font-mono text-xs font-semibold">{r.code}</span>,
    },
    {
      key: 'name',
      header: 'Source Name',
      exportValue: (r) => r.name,
      render: (r) => <span className="font-medium">{r.name}</span>,
    },
    {
      key: 'leadCount',
      header: 'Leads',
      exportValue: (r) => r.leadCount,
      render: (r) => <Badge variant="outline">{r.leadCount}</Badge>,
    },
    {
      key: 'isActive',
      header: 'Status',
      exportValue: (r) => (r.isActive ? 'Active' : 'Inactive'),
      render: (r) => <Badge variant={r.isActive ? 'success' : 'secondary'}>{r.isActive ? 'Active' : 'Inactive'}</Badge>,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Lead Sources"
        description="Track acquisition channels such as Website, Builder Referral, IndiaMART, or Cold Outreach."
        actions={
          hasPermission('leads.create') ? (
            <Button type="button" onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Source
            </Button>
          ) : null
        }
      />

      <DataTable
        data={sourcesQuery.data?.data ?? []}
        columns={columns}
        isLoading={sourcesQuery.isLoading}
        isError={sourcesQuery.isError}
        errorMessage={sourcesQuery.error?.message}
        onRetry={() => void sourcesQuery.refetch()}
        exportFilename="revotek-lead-sources"
        emptyTitle="No lead sources configured"
        emptyDescription="Add acquisition channels to analyze CRM ROI."
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Lead Source</DialogTitle>
            <DialogDescription>Configure inquiry channel code and name.</DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit((vals) => createMutation.mutate(vals))} className="space-y-4">
            <TextInputField control={form.control} name="code" label="Code" placeholder="WEBSITE" required />
            <TextInputField control={form.control} name="name" label="Source Name" placeholder="Website Inquiry" required />
            <CheckboxField control={form.control} name="isActive" label="Active source" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>Save Source</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
