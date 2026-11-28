import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createEmployeeDocumentSchema,
  DOCUMENT_TYPES,
  DOCUMENT_VERIFICATION_STATUSES,
  type CreateEmployeeDocumentInput,
  type DocumentVerificationStatus,
  type EmployeeDocumentItem,
  type EmployeeItem,
} from '@revotek/shared';
import { Plus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { DataTable, type DataTableColumn, type DataTableRowAction } from '@/components/shared/DataTable';
import {
  DatePickerField,
  FileUploadField,
  SelectField,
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
import { uploadFileViaSignedCloudinary } from '@/lib/media/cloudinary-upload';

const VERIFICATION_BADGE: Record<DocumentVerificationStatus, 'warning' | 'success' | 'destructive'> = {
  pending: 'warning',
  verified: 'success',
  rejected: 'destructive',
};

export function EmployeeDocumentsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [isUploading, setIsUploading] = React.useState(false);

  const docsQuery = useQuery({
    queryKey: ['hr', 'documents'],
    queryFn: () => apiGet<EmployeeDocumentItem[]>('/hr/documents'),
  });

  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'lookup'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees', { page: 1, pageSize: 100 }),
  });

  const form = useForm<CreateEmployeeDocumentInput>({
    resolver: zodResolver(createEmployeeDocumentSchema),
    defaultValues: {
      employeeId: '',
      documentType: 'aadhaar',
      title: '',
      documentNumber: '',
      issuedDate: '',
      expiryDate: '',
      verificationStatus: 'pending',
      notes: '',
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateEmployeeDocumentInput) =>
      apiPost<EmployeeDocumentItem, CreateEmployeeDocumentInput>('/hr/documents', payload),
    onSuccess: () => {
      toast.success('Document saved');
      setDialogOpen(false);
      setSelectedFile(null);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['hr', 'documents'] });
    },
    onError: (err) => toast.error('Failed to save document', err.message),
  });

  const verifyMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: DocumentVerificationStatus }) =>
      apiPatch(`/hr/documents/${id}`, { verificationStatus: status }),
    onSuccess: () => {
      toast.success('Verification updated');
      void queryClient.invalidateQueries({ queryKey: ['hr', 'documents'] });
    },
    onError: (err) => toast.error('Update failed', err.message),
  });

  const handleSubmit = async (values: CreateEmployeeDocumentInput) => {
    try {
      let mediaAssetId: string | null = null;
      if (selectedFile) {
        setIsUploading(true);
        const asset = await uploadFileViaSignedCloudinary({
          file: selectedFile,
          category: 'employee_document',
          relatedEntityType: 'employee',
          relatedEntityId: values.employeeId,
        });
        mediaAssetId = asset.id;
      }
      await createMutation.mutateAsync({ ...values, mediaAssetId });
    } catch (err) {
      toast.error('Upload failed', err instanceof Error ? err.message : 'Unable to upload file.');
    } finally {
      setIsUploading(false);
    }
  };

  const columns: DataTableColumn<EmployeeDocumentItem>[] = [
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
      key: 'title',
      header: 'Document',
      sortable: true,
      exportValue: (r) => r.title,
      render: (r) => (
        <div>
          <p className="font-medium">{r.title}</p>
          <p className="text-xs text-muted-foreground">{r.documentType.replace(/_/g, ' ')}</p>
        </div>
      ),
    },
    {
      key: 'documentNumber',
      header: 'Ref Number',
      exportValue: (r) => r.documentNumber ?? '',
      render: (r) => r.documentNumber || '—',
    },
    {
      key: 'verificationStatus',
      header: 'Verification',
      exportValue: (r) => r.verificationStatus,
      render: (r) => (
        <Badge variant={VERIFICATION_BADGE[r.verificationStatus]}>
          {r.verificationStatus.toUpperCase()}
        </Badge>
      ),
    },
  ];

  const rowActions: DataTableRowAction<EmployeeDocumentItem>[] = hasPermission('employee_documents.update')
    ? [
        {
          label: 'Mark Verified',
          onClick: (row) => verifyMutation.mutate({ id: row.id, status: 'verified' }),
        },
        {
          label: 'Mark Rejected',
          destructive: true,
          onClick: (row) => verifyMutation.mutate({ id: row.id, status: 'rejected' }),
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Employee Documents"
        description="Track employee identity, compliance, and onboarding documents with authenticated Cloudinary storage."
        actions={
          hasPermission('employee_documents.create') ? (
            <Button type="button" onClick={() => setDialogOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Document
            </Button>
          ) : null
        }
      />

      <DataTable
        data={docsQuery.data?.data ?? []}
        columns={columns}
        isLoading={docsQuery.isLoading}
        isError={docsQuery.isError}
        errorMessage={docsQuery.error?.message}
        onRetry={() => void docsQuery.refetch()}
        onRefresh={() => void docsQuery.refetch()}
        searchPlaceholder="Search employee or document..."
        exportFilename="revotek-employee-documents"
        rowActions={rowActions}
        emptyTitle="No employee documents recorded"
        emptyDescription="Add employee ID proofs, offer letters, or safety certificates."
      />

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Add Employee Document</DialogTitle>
            <DialogDescription>
              Files upload securely to Cloudinary using short-lived backend signatures.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4">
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
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                control={form.control}
                name="documentType"
                label="Document Type"
                required
                options={DOCUMENT_TYPES.map((t) => ({ label: t.replace(/_/g, ' '), value: t }))}
              />
              <SelectField
                control={form.control}
                name="verificationStatus"
                label="Initial Status"
                required
                options={DOCUMENT_VERIFICATION_STATUSES.map((s) => ({ label: s, value: s }))}
              />
            </div>
            <TextInputField control={form.control} name="title" label="Document Title" required />
            <TextInputField control={form.control} name="documentNumber" label="Document Number" />
            <div className="grid gap-4 sm:grid-cols-2">
              <DatePickerField control={form.control} name="issuedDate" label="Issued Date" />
              <DatePickerField control={form.control} name="expiryDate" label="Expiry Date" />
            </div>
            <FileUploadField
              id="employee-doc-file"
              label="Attachment (PDF, JPG, PNG, WebP)"
              accept=".pdf,.jpg,.jpeg,.png,.webp"
              selectedFilename={selectedFile?.name}
              onFileSelect={setSelectedFile}
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isUploading || createMutation.isPending}>
                {isUploading || createMutation.isPending ? 'Saving...' : 'Save Document'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
