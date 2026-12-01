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
import { Plus, ShieldCheck } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { ConfirmDeleteDialog } from '@/components/shared/ConfirmDeleteDialog';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import {
  DatePickerField,
  FileUploadField,
  SelectField,
  TextareaField,
  TextInputField,
} from '@/components/shared/FormFields';
import { RecordDetailDialog } from '@/components/shared/RecordDetailDialog';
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
import { apiGet, apiPatch, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import {
  fetchDocumentDownloadUrl,
  uploadFileViaSignedCloudinary,
} from '@/lib/media/cloudinary-upload';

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
  const [editingDoc, setEditingDoc] = React.useState<EmployeeDocumentItem | null>(null);
  const [viewingDoc, setViewingDoc] = React.useState<EmployeeDocumentItem | null>(null);
  const [rejectingDoc, setRejectingDoc] = React.useState<EmployeeDocumentItem | null>(null);
  const [rejectionReason, setRejectionReason] = React.useState('');
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [isUploading, setIsUploading] = React.useState(false);
  const handleRecordDownload = useRecordDownload();
  const deleteState = useConfirmDeleteState<EmployeeDocumentItem>({
    buildUrl: (r) => `/hr/documents/${r.id}`,
    invalidateKeys: [['hr', 'documents']],
    successTitle: 'Document deleted',
    buildSuccessMessage: (r) => `${r.title} was removed safely (audit log preserved).`,
  });

  const docsQuery = useQuery({
    queryKey: ['hr', 'documents'],
    queryFn: () => apiGet<EmployeeDocumentItem[]>('/hr/documents'),
  });

  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'lookup'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees?pageSize=100'),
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
      toast.success('Document saved securely');
      setDialogOpen(false);
      setSelectedFile(null);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['hr', 'documents'] });
    },
    onError: (err) => toast.error('Failed to save document', err.message),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Partial<CreateEmployeeDocumentInput> }) =>
      apiPatch<EmployeeDocumentItem>(`/hr/documents/${id}`, payload),
    onSuccess: () => {
      toast.success('Document updated');
      setDialogOpen(false);
      setEditingDoc(null);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['hr', 'documents'] });
    },
    onError: (err) => toast.error('Update failed', err.message),
  });

  const verifyMutation = useMutation({
    mutationFn: ({
      id,
      status,
      reason,
    }: {
      id: string;
      status: DocumentVerificationStatus;
      reason?: string;
    }) =>
      apiPatch(`/hr/documents/${id}`, {
        verificationStatus: status,
        ...(reason ? { rejectionReason: reason } : {}),
      }),
    onSuccess: () => {
      toast.success('Verification updated');
      setRejectingDoc(null);
      setRejectionReason('');
      void queryClient.invalidateQueries({ queryKey: ['hr', 'documents'] });
    },
    onError: (err) => toast.error('Update failed', err.message),
  });

  const handleSubmit = async (values: CreateEmployeeDocumentInput) => {
    if (editingDoc) {
      updateMutation.mutate({
        id: editingDoc.id,
        payload: {
          title: values.title,
          documentType: values.documentType,
          documentNumber: values.documentNumber || undefined,
          issuedDate: values.issuedDate || undefined,
          expiryDate: values.expiryDate || undefined,
          notes: values.notes || undefined,
        },
      });
      return;
    }
    try {
      setIsUploading(true);
      let mediaAssetId: string | null = null;
      if (selectedFile) {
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

  const handleDownloadSigned = async (doc: EmployeeDocumentItem) => {
    try {
      const signed = await fetchDocumentDownloadUrl(doc.id);
      window.open(signed.signedUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      toast.error('Access denied', err instanceof Error ? err.message : 'Unable to generate download URL.');
    }
  };

  const columns: DataTableColumn<EmployeeDocumentItem>[] = [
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
    {
      key: 'documentType',
      header: 'Type',
      exportValue: (r) => r.documentType,
      render: (r) => <Badge variant="outline">{r.documentType.replace(/_/g, ' ').toUpperCase()}</Badge>,
    },
    {
      key: 'title',
      header: 'Title',
      exportValue: (r) => r.title,
      render: (r) => <span className="font-medium">{r.title}</span>,
    },
    {
      key: 'documentNumber',
      header: 'Doc Number (Masked)',
      exportValue: (r) => r.documentNumber ?? '',
      render: (r) => <span className="font-mono text-xs">{r.documentNumber || '—'}</span>,
    },
    {
      key: 'expiryDate',
      header: 'Expiry',
      exportValue: (r) => r.expiryDate ?? '',
      render: (r) => <span className="font-mono text-xs">{r.expiryDate || 'No expiry'}</span>,
    },
    {
      key: 'verificationStatus',
      header: 'Verification',
      exportValue: (r) => r.verificationStatus,
      render: (r) => (
        <div>
          <Badge variant={VERIFICATION_BADGE[r.verificationStatus]}>
            {r.verificationStatus.toUpperCase()}
          </Badge>
          {r.verifiedByName ? (
            <p className="mt-0.5 text-[11px] text-muted-foreground">By {r.verifiedByName}</p>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Employee Documents Vault"
        description="Authenticated Cloudinary vault with time-limited signed URLs, expiry tracking, and audit logging."
        actions={
          hasPermission('employee_documents.create') ? (
              <Button
                type="button"
                onClick={() => {
                  setEditingDoc(null);
                  form.reset({
                    employeeId: '',
                    documentType: 'aadhaar',
                    title: '',
                    documentNumber: '',
                    issuedDate: '',
                    expiryDate: '',
                    verificationStatus: 'pending',
                    notes: '',
                  });
                  setDialogOpen(true);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Upload Document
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
                statusOptions={DOCUMENT_VERIFICATION_STATUSES.map((s) => ({
                  value: s,
                  label: s.toUpperCase(),
                }))}
                crudActions={{
                  onView: (r) => setViewingDoc(r),
                  onEdit: (r) => {
                    setEditingDoc(r);
                    form.reset({
                      employeeId: r.employeeId,
                      documentType: r.documentType,
                      title: r.title,
                      documentNumber: r.documentNumber ?? '',
                      issuedDate: r.issuedDate ?? '',
                      expiryDate: r.expiryDate ?? '',
                      verificationStatus: r.verificationStatus,
                      notes: r.notes ?? '',
                    });
                    setDialogOpen(true);
                  },
                  canEdit: hasPermission('employee_documents.create'),
                  onDelete: (r) => deleteState.setTarget(r),
                  canDelete:
                    hasPermission('employee_documents.verify') || hasPermission('employees.delete'),
                  onDownload: (r, format) =>
                    handleRecordDownload('employee_document', r.id, format, `${r.employeeCode}_${r.documentType}`),
                  canDownload: hasPermission('employee_documents.read'),
                  extraActions: [
                    {
                      label: 'Open Attachment (Signed URL)',
                      disabled: (r) => !r.mediaAssetId,
                      onClick: (r) => void handleDownloadSigned(r),
                    },
                    {
                      label: 'Mark Verified',
                      disabled: (r) =>
                        r.verificationStatus === 'verified' || !hasPermission('employee_documents.verify'),
                      onClick: (r) => verifyMutation.mutate({ id: r.id, status: 'verified' }),
                    },
                    {
                      label: 'Reject Document',
                      destructive: true,
                      disabled: (r) =>
                        r.verificationStatus === 'rejected' || !hasPermission('employee_documents.verify'),
                      onClick: (r) => {
                        setRejectionReason('');
                        setRejectingDoc(r);
                      },
                    },
                  ],
                }}
                exportFilename="revotek-employee-documents"
                emptyTitle="No employee documents uploaded"
              />

                <Dialog
                  open={dialogOpen}
                  onOpenChange={(open) => {
                    setDialogOpen(open);
                    if (!open) setEditingDoc(null);
                  }}
                >
                  <DialogContent className="sm:max-w-lg">
                    <DialogHeader>
                      <DialogTitle className="flex items-center gap-2">
                        <ShieldCheck className="h-4 w-4 text-primary" />
                        {editingDoc ? 'Edit Employee Document' : 'Upload Confidential Document'}
                      </DialogTitle>
                      <DialogDescription>
                        Files are uploaded directly to authenticated Cloudinary storage and accessed via expiring signed links.
                      </DialogDescription>
                    </DialogHeader>
                    <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4">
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
                      <div className="grid gap-4 sm:grid-cols-2">
                        <SelectField
                          control={form.control}
                          name="documentType"
                          label="Document Type"
                          required
                          options={DOCUMENT_TYPES.map((t) => ({
                            value: t,
                            label: t.replace(/_/g, ' ').toUpperCase(),
                          }))}
                        />
                        <TextInputField control={form.control} name="documentNumber" label="Document Number" placeholder="Stored masked in UI" />
                      </div>
                      <TextInputField control={form.control} name="title" label="Document Title" required placeholder="e.g. Aadhaar Card Front & Back" />
                      <div className="grid gap-4 sm:grid-cols-2">
                        <DatePickerField control={form.control} name="issuedDate" label="Issued Date" />
                        <DatePickerField control={form.control} name="expiryDate" label="Expiry Date" />
                      </div>
                      <TextareaField control={form.control} name="notes" label="Notes" />
                      <FileUploadField
                        id="employee-document-upload"
                        label="Attachment (PDF/DOCX max 10 MB; Images < 500 KB)"
                        accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx"
                        selectedFilename={selectedFile?.name}
                        onFileSelect={setSelectedFile}
                      />
                      <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
                          <Button
                            type="submit"
                            disabled={isUploading || createMutation.isPending || updateMutation.isPending}
                          >
                            {isUploading ? 'Uploading...' : 'Save Document'}
                          </Button>
                      </DialogFooter>
                    </form>
                  </DialogContent>
                </Dialog>

                <RecordDetailDialog
                  open={Boolean(viewingDoc)}
                  onOpenChange={(o) => !o && setViewingDoc(null)}
                  title={viewingDoc?.title ?? 'Document Details'}
                  subtitle={
                    viewingDoc ? `${viewingDoc.employeeCode} — ${viewingDoc.employeeName}` : undefined
                  }
                  badge={
                    viewingDoc ? (
                      <Badge variant={VERIFICATION_BADGE[viewingDoc.verificationStatus]}>
                        {viewingDoc.verificationStatus.toUpperCase()}
                      </Badge>
                    ) : null
                  }
                  sections={
                    viewingDoc
                      ? [
                        {
                          title: 'Document Information',
                          fields: [
                            { label: 'Document Type', value: viewingDoc.documentType.replace(/_/g, ' ') },
                            { label: 'Masked Number', value: viewingDoc.documentNumber },
                            { label: 'Issued Date', value: viewingDoc.issuedDate },
                            { label: 'Expiry Date', value: viewingDoc.expiryDate },
                            { label: 'Notes', value: viewingDoc.notes, span: 2 },
                          ],
                        },
                      ]
                      : []
                  }
                >
                  {viewingDoc?.mediaAssetId ? (
                    <div className="flex justify-end">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void handleDownloadSigned(viewingDoc)}
                      >
                        Open Attachment (Expiring Signed URL)
                      </Button>
                    </div>
                  ) : null}
                </RecordDetailDialog>

                <ConfirmDeleteDialog
                  open={Boolean(deleteState.target)}
                  onOpenChange={(o) => !o && deleteState.setTarget(null)}
                  entityName="employee document"
                  recordLabel={deleteState.target?.title}
                  isLoading={deleteState.isDeleting}
                  onConfirm={deleteState.confirm}
                />

                <Dialog open={Boolean(rejectingDoc)} onOpenChange={(o) => !o && setRejectingDoc(null)}>
                  <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                      <DialogTitle>Reject Document Verification</DialogTitle>
                      <DialogDescription>
                        Provide a clear reason for rejecting {rejectingDoc?.title}.
                      </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4">
                      <textarea
                        className="w-full rounded-md border border-border bg-background p-2 text-sm"
                        rows={3}
                        value={rejectionReason}
                        onChange={(e) => setRejectionReason(e.target.value)}
                        placeholder="e.g. Blurry scan or expired certificate"
                      />
                      <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setRejectingDoc(null)}>Cancel</Button>
                        <Button
                          type="button"
                          variant="destructive"
                          disabled={!rejectionReason.trim() || verifyMutation.isPending}
                          onClick={() =>
                            rejectingDoc &&
                            verifyMutation.mutate({
                              id: rejectingDoc.id,
                              status: 'rejected',
                              reason: rejectionReason.trim(),
                            })
                          }
                        >
                          Confirm Rejection
                        </Button>
                      </DialogFooter>
                    </div>
                  </DialogContent>
                </Dialog>
              </div>
              );
}
