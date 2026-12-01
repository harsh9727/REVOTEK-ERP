import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createDesignationSchema,
  type CreateDesignationInput,
  type DepartmentItem,
  type DesignationItem,
  type UpdateDesignationInput,
} from '@revotek/shared';
import { Plus } from 'lucide-react';
import { useForm, type Resolver } from 'react-hook-form';
import { ConfirmDeleteDialog } from '@/components/shared/ConfirmDeleteDialog';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import {
  CheckboxField,
  SelectField,
  TextInputField,
} from '@/components/shared/FormFields';
import { RecordDetailDialog } from '@/components/shared/RecordDetailDialog';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { useRecordDownload } from '@/components/shared/useCrudHelpers';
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

export function DesignationsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<DesignationItem | null>(null);
  const [viewing, setViewing] = React.useState<DesignationItem | null>(null);
  const [archiving, setArchiving] = React.useState<DesignationItem | null>(null);
  const handleRecordDownload = useRecordDownload();

  const designationsQuery = useQuery({
    queryKey: ['hr', 'designations'],
    queryFn: () => apiGet<DesignationItem[]>('/hr/designations'),
  });

  const departmentsQuery = useQuery({
    queryKey: ['hr', 'departments'],
    queryFn: () => apiGet<DepartmentItem[]>('/hr/departments'),
  });

  const form = useForm<CreateDesignationInput>({
    resolver: zodResolver(createDesignationSchema) as Resolver<CreateDesignationInput>,
    defaultValues: {
      name: '',
      departmentId: null,
      reportingManagerDesignationId: null,
      isActive: true,
    },
  });

  React.useEffect(() => {
    if (editing) {
      form.reset({
        name: editing.name,
        departmentId: editing.departmentId,
        reportingManagerDesignationId: editing.reportingManagerDesignationId,
        isActive: editing.isActive,
      });
    } else {
      form.reset({
        name: '',
        departmentId: null,
        reportingManagerDesignationId: null,
        isActive: true,
      });
    }
  }, [editing, form]);

  const saveMutation = useMutation({
    mutationFn: (payload: CreateDesignationInput) =>
      editing
        ? apiPatch<DesignationItem, UpdateDesignationInput>(`/hr/designations/${editing.id}`, payload)
        : apiPost<DesignationItem, CreateDesignationInput>('/hr/designations', payload),
    onSuccess: () => {
      toast.success(editing ? 'Designation updated' : 'Designation created');
      setDialogOpen(false);
      setEditing(null);
      void queryClient.invalidateQueries({ queryKey: ['hr', 'designations'] });
    },
    onError: (err) => toast.error('Operation failed', err.message),
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => apiPost(`/hr/designations/${id}/archive`),
    onSuccess: () => {
      toast.success('Designation archived');
      setArchiving(null);
      void queryClient.invalidateQueries({ queryKey: ['hr', 'designations'] });
    },
    onError: (err) => toast.error('Archive failed', err.message),
  });

  const columns: DataTableColumn<DesignationItem>[] = [
    {
      key: 'code',
      header: 'Code',
      sortable: true,
      exportValue: (r) => r.code,
      render: (r) => <span className="font-mono text-xs font-semibold">{r.code}</span>,
    },
    {
      key: 'name',
      header: 'Designation',
      sortable: true,
      exportValue: (r) => r.name,
      render: (r) => <span className="font-medium">{r.name}</span>,
    },
    {
      key: 'departmentName',
      header: 'Department',
      exportValue: (r) => r.departmentName ?? '',
      render: (r) => r.departmentName ?? 'All Departments',
    },
    {
      key: 'reportingManagerDesignationName',
      header: 'Reports To',
      exportValue: (r) => r.reportingManagerDesignationName ?? '',
      render: (r) => r.reportingManagerDesignationName ?? 'Executive / Top',
    },
    {
      key: 'level',
      header: 'Level',
      sortable: true,
      exportValue: (r) => r.level,
      render: (r) => <Badge variant="outline">L{r.level}</Badge>,
    },
    {
      key: 'employeeCount',
      header: 'Staff',
      exportValue: (r) => r.employeeCount,
      render: (r) => r.employeeCount,
    },
    {
      key: 'isActive',
      header: 'Status',
      exportValue: (r) => (r.isActive ? 'Active' : 'Inactive'),
      render: (r) => (
        <Badge variant={r.isActive ? 'success' : 'secondary'}>
          {r.isActive ? 'Active' : 'Inactive'}
        </Badge>
      ),
    },
  ];

  const designations = designationsQuery.data?.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Designations"
        description="Define job roles, organizational levels, department mappings, and reporting hierarchy."
        actions={
          hasPermission('designations.create') ? (
            <Button
              type="button"
              onClick={() => {
                setEditing(null);
                setDialogOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              New Designation
            </Button>
          ) : null
        }
      />

      <DataTable
        data={designations}
        columns={columns}
        isLoading={designationsQuery.isLoading}
        isError={designationsQuery.isError}
        errorMessage={designationsQuery.error?.message}
        onRetry={() => void designationsQuery.refetch()}
        onRefresh={() => void designationsQuery.refetch()}
        searchPlaceholder="Search designation title or code..."
        filterConfig={[
          {
            key: 'departmentId',
            label: 'Department',
            type: 'select',
            allLabel: 'All Departments',
            options: (departmentsQuery.data?.data ?? []).map((d) => ({
              value: d.id,
              label: d.name,
            })),
          },
          {
            key: 'isActive',
            label: 'Status',
            type: 'boolean',
            allLabel: 'All Designations',
          },
        ]}
        crudActions={{
          onView: (r) => setViewing(r),
          onEdit: (r) => {
            setEditing(r);
            setDialogOpen(true);
          },
          canEdit: hasPermission('designations.update'),
          onDelete: (r) => setArchiving(r),
          canDelete: hasPermission('designations.delete'),
          onDownload: (r, format) =>
            handleRecordDownload('designation', r.id, format, `${r.code}_Designation_Details`),
          canDownload: hasPermission('designations.read'),
        }}
        exportFilename="revotek-designations"
      />

      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) setEditing(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Designation' : 'Create Designation'}</DialogTitle>
            <DialogDescription>Configure designation title, department, and reporting designation.</DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit((v) => saveMutation.mutate(v))} className="space-y-4">
            <TextInputField control={form.control} name="name" label="Title" required placeholder="Senior Elevator Technician" />
            <SelectField
              control={form.control}
              name="departmentId"
              label="Department"
              options={[
                { value: '', label: 'All Departments' },
                ...(departmentsQuery.data?.data ?? []).map((d) => ({ value: d.id, label: d.name })),
              ]}
            />
            <SelectField
              control={form.control}
              name="reportingManagerDesignationId"
              label="Reporting Manager Designation"
              options={[
                { value: '', label: 'None / Top Level' },
                ...designations
                  .filter((d) => d.id !== editing?.id)
                  .map((d) => ({ value: d.id, label: d.name })),
              ]}
            />
            <CheckboxField control={form.control} name="isActive" label="Designation is active" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveMutation.isPending}>Save</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

        <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing?.name ?? 'Designation Details'}
        subtitle={viewing ? `Code: ${viewing.code}` : undefined}
        badge={
          viewing ? (
            <Badge variant={viewing.isActive ? 'success' : 'secondary'}>
              {viewing.isActive ? 'ACTIVE' : 'INACTIVE'}
            </Badge>
          ) : null
        }
        sections={
          viewing
            ? [
              {
                title: 'Designation Information',
                fields: [
                  { label: 'Code', value: viewing.code },
                  { label: 'Title', value: viewing.name },
                  { label: 'Department', value: viewing.departmentName },
                  { label: 'Hierarchy Level', value: String(viewing.level) },
                  { label: 'Employee Count', value: String(viewing.employeeCount) },
                  { label: 'Description', value: viewing.description, span: 2 },
                ],
              },
            ]
            : []
        }
      />

      <ConfirmDeleteDialog
        open={Boolean(archiving)}
        onOpenChange={(o) => !o && setArchiving(null)}
        entityName="designation"
        recordLabel={archiving?.name}
        description={`Are you sure you want to delete/archive designation '${archiving?.name ?? ''}'? Designations currently held by employees cannot be archived.`}
        isLoading={archiveMutation.isPending}
        onConfirm={() => {
          if (archiving && !archiveMutation.isPending) archiveMutation.mutate(archiving.id);
        }}
      />
    </div>
  );
}
