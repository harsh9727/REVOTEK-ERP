import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DMS_RELATED_MODULES,
  type AmcContractItem,
  type CommercialDocumentItem,
  type CustomerItem,
  type DepartmentItem,
  type DmsCategoryItem,
  type DmsFolderItem,
  type DmsRelatedModule,
  type ElevatorItem,
  type EmployeeItem,
  type MediaCategory,
  type SiteItem,
} from '@revotek/shared';
import { AlertCircle, CheckCircle2, RefreshCw, Upload, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/shared/ToastProvider';
import { apiGet, apiPost } from '@/lib/api/client';
import {
  computeFileSha256,
  uploadFileViaSignedCloudinaryWithProgress,
  validateUploadFile,
} from '@/lib/media/cloudinary-upload';

interface QueuedFileState {
  id: string;
  file: File;
  progress: number;
  status: 'queued' | 'uploading' | 'done' | 'error' | 'cancelled';
  error?: string;
  previewUrl?: string;
  controller?: AbortController;
}

const MODULE_TO_MEDIA_CAT: Partial<Record<DmsRelatedModule, MediaCategory>> = {
  hr: 'hr_policy_document',
  employee: 'employee_document',
  customer: 'customer_document',
  site: 'site_document',
  building: 'site_document',
  elevator: 'elevator_document',
  amc: 'amc_document',
  sales: 'sales_document',
  finance: 'finance_document',
  purchase: 'purchase_document',
  inventory: 'inventory_document',
  legal: 'legal_document',
  company: 'company_document',
};

export function DmsUploadModal({
  open,
  onOpenChange,
  defaultFolderId,
  defaultCategoryId,
  defaultModule = 'company',
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultFolderId?: string;
  defaultCategoryId?: string;
  defaultModule?: DmsRelatedModule;
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [queue, setQueue] = React.useState<QueuedFileState[]>([]);
  const [dragging, setDragging] = React.useState(false);
  const [title, setTitle] = React.useState('');
  const [categoryId, setCategoryId] = React.useState(defaultCategoryId ?? '');
  const [subcategoryId, setSubcategoryId] = React.useState('');
  const [folderId, setFolderId] = React.useState(defaultFolderId ?? '');
  const [documentType, setDocumentType] = React.useState('Policy / Certificate');
  const [relatedModule, setRelatedModule] = React.useState<DmsRelatedModule>(defaultModule);
  const [customerId, setCustomerId] = React.useState('');
  const [employeeId, setEmployeeId] = React.useState('');
  const [siteId, setSiteId] = React.useState('');
  const [elevatorId, setElevatorId] = React.useState('');
  const [amcContractId, setAmcContractId] = React.useState('');
  const [commercialDocumentId, setCommercialDocumentId] = React.useState('');
  const [departmentId, setDepartmentId] = React.useState('');
  const [documentDate, setDocumentDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [expiryDate, setExpiryDate] = React.useState('');
  const [tagsText, setTagsText] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [remarks, setRemarks] = React.useState('');
  const [isConfidential, setIsConfidential] = React.useState(false);
  const [submitForApproval, setSubmitForApproval] = React.useState(false);
  const [ignoreDuplicateWarning, setIgnoreDuplicateWarning] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    if (defaultFolderId) setFolderId(defaultFolderId);
  }, [defaultFolderId]);
  React.useEffect(() => {
    if (defaultCategoryId) setCategoryId(defaultCategoryId);
  }, [defaultCategoryId]);

  const catsQuery = useQuery({
    queryKey: ['dms', 'categories'],
    queryFn: () => apiGet<DmsCategoryItem[]>('/dms/categories'),
  });
  const foldersQuery = useQuery({
    queryKey: ['dms', 'folders'],
    queryFn: () => apiGet<DmsFolderItem[]>('/dms/folders'),
  });
  const customersQuery = useQuery({
    queryKey: ['customers', 'dms-lookup'],
    queryFn: () => apiGet<CustomerItem[]>('/customers', { page: 1, pageSize: 100 }),
  });
  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'dms-lookup'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees', { page: 1, pageSize: 100 }),
  });
  const deptsQuery = useQuery({
    queryKey: ['hr', 'departments', 'dms-lookup'],
    queryFn: () => apiGet<DepartmentItem[]>('/hr/departments'),
  });
  const sitesQuery = useQuery({
    queryKey: ['customers', 'sites', 'dms-lookup'],
    queryFn: () => apiGet<SiteItem[]>('/customers/sites', { page: 1, pageSize: 100 }),
  });
  const elevatorsQuery = useQuery({
    queryKey: ['customers', 'elevators', 'dms-lookup'],
    queryFn: () => apiGet<ElevatorItem[]>('/customers/elevators', { page: 1, pageSize: 100 }),
  });
  const commDocsQuery = useQuery({
    queryKey: ['documents', 'dms-lookup'],
    queryFn: () => apiGet<CommercialDocumentItem[]>('/documents', { page: 1, pageSize: 50 }),
  });
  const amcQuery = useQuery({
    queryKey: ['amc', 'dms-lookup'],
    queryFn: () => apiGet<AmcContractItem[]>('/amc/contracts', { page: 1, pageSize: 50 }),
  });

  const parentCategories = React.useMemo(
    () => (catsQuery.data?.data ?? []).filter((c) => !c.parentId && c.isActive),
    [catsQuery.data?.data],
  );
  const subcategories = React.useMemo(
    () => (catsQuery.data?.data ?? []).filter((c) => c.parentId === categoryId && c.isActive),
    [catsQuery.data?.data, categoryId],
  );

  React.useEffect(() => {
    if (!categoryId && parentCategories.length > 0) {
      setCategoryId(parentCategories[0]!.id);
    }
  }, [categoryId, parentCategories]);

  const enqueueFiles = (files: FileList | File[]) => {
    const arr = Array.from(files);
    const items: QueuedFileState[] = arr.map((file) => {
      const err = validateUploadFile(file);
      return {
        id: `${file.name}-${file.size}-${Math.random().toString(36).slice(2)}`,
        file,
        progress: 0,
        status: err ? 'error' : 'queued',
        error: err ?? undefined,
        previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined,
      };
    });
    setQueue((prev) => [...prev, ...items]);
    if (!title && arr.length === 1) {
      const cleanName = arr[0]!.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
      setTitle(cleanName);
    }
  };

  const uploadSingleQueuedItem = async (item: QueuedFileState) => {
    const controller = new AbortController();
    setQueue((prev) =>
      prev.map((q) =>
        q.id === item.id ? { ...q, status: 'uploading', progress: 5, error: undefined, controller } : q,
      ),
    );
    try {
      const mediaCategory = MODULE_TO_MEDIA_CAT[relatedModule] ?? 'general_document';
      const [asset, sha256Hash] = await Promise.all([
        uploadFileViaSignedCloudinaryWithProgress({
          file: item.file,
          category: mediaCategory,
          relatedEntityType: 'dms_upload',
          relatedEntityId: categoryId || 'general',
          signal: controller.signal,
          onProgress: (pct) => {
            setQueue((prev) => prev.map((q) => (q.id === item.id ? { ...q, progress: pct } : q)));
          },
        }),
        computeFileSha256(item.file),
      ]);

      const resolvedTitle =
        queue.length > 1
          ? item.file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ')
          : title.trim() || item.file.name;

      const tags = tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      await apiPost('/dms/documents', {
        title: resolvedTitle,
        description: description.trim() || undefined,
        categoryId,
        subcategoryId: subcategoryId || undefined,
        folderId: folderId || undefined,
        documentType: documentType.trim() || 'General Document',
        relatedModule,
        customerId: customerId || undefined,
        employeeId: employeeId || undefined,
        siteId: siteId || undefined,
        elevatorId: elevatorId || undefined,
        amcContractId: amcContractId || undefined,
        commercialDocumentId: commercialDocumentId || undefined,
        departmentId: departmentId || undefined,
        mediaAssetId: asset.id,
        sha256Hash,
        documentDate: documentDate || undefined,
        expiryDate: expiryDate || undefined,
        tags,
        remarks: remarks.trim() || undefined,
        isConfidential,
        submitForApproval,
        ignoreDuplicateWarning,
      });

      setQueue((prev) =>
        prev.map((q) => (q.id === item.id ? { ...q, status: 'done', progress: 100 } : q)),
      );
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Upload failed';
      setQueue((prev) =>
        prev.map((q) =>
          q.id === item.id
            ? {
                ...q,
                status: message.includes('cancelled') ? 'cancelled' : 'error',
                error: message,
              }
            : q,
        ),
      );
      return false;
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!categoryId) {
      toast.error('Validation', 'Please select a document category.');
      return;
    }
    const pending = queue.filter((q) => q.status === 'queued' || q.status === 'error');
    if (pending.length === 0) {
      toast.error('Validation', 'Select or drop at least one valid file.');
      return;
    }

    setSubmitting(true);
    let okCount = 0;
    for (const item of pending) {
      const ok = await uploadSingleQueuedItem(item);
      if (ok) okCount += 1;
    }
    setSubmitting(false);

    if (okCount > 0) {
      toast.success('Documents uploaded', `${okCount} document(s) registered in DMS.`);
      void queryClient.invalidateQueries({ queryKey: ['dms'] });
    }
    if (okCount === pending.length) {
      setQueue([]);
      setTitle('');
      onOpenChange(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Upload Controlled Documents</DialogTitle>
          <DialogDescription>
            Supports single or multi-file drag-and-drop (PDF, Office, CSV, WebP/JPG/PNG). Private documents use authenticated Cloudinary storage.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              if (e.dataTransfer.files.length > 0) enqueueFiles(e.dataTransfer.files);
            }}
            className={`flex flex-col items-center justify-center rounded-lg border-2 border-dashed p-5 text-center transition-colors ${
              dragging ? 'border-primary bg-primary/5' : 'border-border bg-muted/20'
            }`}
          >
            <Upload className="h-7 w-7 text-primary" />
            <p className="mt-2 text-sm font-medium">
              Drag &amp; drop files here, or browse from device
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              PDF, DOC, DOCX, XLS, XLSX, CSV (up to 10 MB) • Images JPG/PNG/WEBP (&lt; 500 KB)
            </p>
            <Input
              type="file"
              multiple
              accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.jpg,.jpeg,.png,.webp"
              className="mt-3 max-w-xs cursor-pointer"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  enqueueFiles(e.target.files);
                }
              }}
            />
          </div>

          {queue.length > 0 ? (
            <div className="space-y-2 rounded-lg border border-border p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Upload Queue ({queue.length})
              </p>
              {queue.map((q) => (
                <div key={q.id} className="flex items-center justify-between gap-3 rounded border bg-background p-2 text-xs">
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    {q.previewUrl ? (
                      <img src={q.previewUrl} alt="" className="h-8 w-8 rounded object-cover" />
                    ) : null}
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{q.file.name}</p>
                      <div className="mt-1 flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                          <div
                            className={`h-full transition-all ${q.status === 'error' ? 'bg-destructive' : 'bg-primary'}`}
                            style={{ width: `${q.progress}%` }}
                          />
                        </div>
                        <span className="w-10 text-right font-mono">{q.progress}%</span>
                      </div>
                      {q.error ? <p className="mt-1 text-destructive">{q.error}</p> : null}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    {q.status === 'done' ? <Badge variant="success"><CheckCircle2 className="mr-1 h-3 w-3" />Done</Badge> : null}
                    {q.status === 'error' ? (
                      <Button type="button" size="sm" variant="outline" onClick={() => void uploadSingleQueuedItem(q)}>
                        <RefreshCw className="h-3 w-3" />
                      </Button>
                    ) : null}
                    {q.status === 'uploading' && q.controller ? (
                      <Button type="button" size="sm" variant="outline" onClick={() => q.controller?.abort()}>
                        Cancel
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={() => setQueue((prev) => prev.filter((item) => item.id !== q.id))}
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label className="text-xs">Document Title *</Label>
              <Input
                className="mt-1"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={queue.length > 1 ? 'Auto-derived from each filename' : 'e.g. ISO 9001 Safety Certificate'}
                required={queue.length <= 1}
              />
            </div>
            <div>
              <Label className="text-xs">Document Type *</Label>
              <Input
                className="mt-1"
                value={documentType}
                onChange={(e) => setDocumentType(e.target.value)}
                required
              />
            </div>
            <div>
              <Label className="text-xs">Category *</Label>
              <select
                className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm"
                value={categoryId}
                onChange={(e) => {
                  setCategoryId(e.target.value);
                  setSubcategoryId('');
                }}
                required
              >
                <option value="">Select Category</option>
                {parentCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label className="text-xs">Subcategory (Optional)</Label>
              <select
                className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm"
                value={subcategoryId}
                onChange={(e) => setSubcategoryId(e.target.value)}
              >
                <option value="">None</option>
                {subcategories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <Label className="text-xs">Destination Folder</Label>
              <select
                className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm"
                value={folderId}
                onChange={(e) => setFolderId(e.target.value)}
              >
                <option value="">Root / Default</option>
                {(foldersQuery.data?.data ?? []).filter((f) => !f.isArchived).map((f) => (
                  <option key={f.id} value={f.id}>{f.name}</option>
                ))}
              </select>
            </div>
            <div>
              <Label className="text-xs">Related ERP Module</Label>
              <select
                className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm"
                value={relatedModule}
                onChange={(e) => setRelatedModule(e.target.value as DmsRelatedModule)}
              >
                {DMS_RELATED_MODULES.map((m) => (
                  <option key={m} value={m}>{m.toUpperCase()}</option>
                ))}
              </select>
            </div>
            <div>
              <Label className="text-xs">Linked Customer (Optional)</Label>
              <select
                className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm"
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
              >
                <option value="">None</option>
                {(customersQuery.data?.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>{c.customerCode} — {c.companyName}</option>
                ))}
              </select>
            </div>
            <div>
              <Label className="text-xs">Linked Employee (Optional)</Label>
              <select
                className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm"
                value={employeeId}
                onChange={(e) => setEmployeeId(e.target.value)}
              >
                <option value="">None</option>
                {(employeesQuery.data?.data ?? []).map((emp) => (
                  <option key={emp.id} value={emp.id}>{emp.employeeCode} — {emp.fullName}</option>
                ))}
              </select>
            </div>
            <div>
              <Label className="text-xs">Linked Site / Elevator (Optional)</Label>
              <select
                className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm"
                value={siteId}
                onChange={(e) => setSiteId(e.target.value)}
              >
                <option value="">Site: None</option>
                {(sitesQuery.data?.data ?? []).map((s) => (
                  <option key={s.id} value={s.id}>{s.siteCode} — {s.siteName}</option>
                ))}
              </select>
            </div>
            <div>
              <Label className="text-xs">Linked Elevator (Optional)</Label>
              <select
                className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm"
                value={elevatorId}
                onChange={(e) => setElevatorId(e.target.value)}
              >
                <option value="">Elevator: None</option>
                {(elevatorsQuery.data?.data ?? []).map((el) => (
                  <option key={el.id} value={el.id}>{el.elevatorCode} — {el.elevatorName}</option>
                ))}
              </select>
            </div>
            <div>
              <Label className="text-xs">Linked AMC Contract (Optional)</Label>
              <select
                className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm"
                value={amcContractId}
                onChange={(e) => setAmcContractId(e.target.value)}
              >
                <option value="">AMC Contract: None</option>
                {(amcQuery.data?.data ?? []).map((amc) => (
                  <option key={amc.id} value={amc.id}>
                    {amc.contractNumber} — {amc.customerName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label className="text-xs">Linked Department (Optional)</Label>
              <select
                className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm"
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
              >
                <option value="">Company-Wide</option>
                {(deptsQuery.data?.data ?? []).map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>
            <div>
              <Label className="text-xs">Linked Commercial Doc (Optional)</Label>
              <select
                className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm"
                value={commercialDocumentId}
                onChange={(e) => setCommercialDocumentId(e.target.value)}
              >
                <option value="">None</option>
                {(commDocsQuery.data?.data ?? []).map((cd) => (
                  <option key={cd.id} value={cd.id}>{cd.documentNumber} — {cd.subject}</option>
                ))}
              </select>
            </div>
            <div>
              <Label className="text-xs">Document Date</Label>
              <Input type="date" className="mt-1" value={documentDate} onChange={(e) => setDocumentDate(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">Expiry Date (Optional)</Label>
              <Input type="date" className="mt-1" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} />
            </div>
            <div className="sm:col-span-2">
              <Label className="text-xs">Tags (comma separated)</Label>
              <Input
                className="mt-1"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="e.g. safety, compliance, iso9001"
              />
            </div>
            <div className="sm:col-span-2">
              <Label className="text-xs">Description / Notes</Label>
              <Textarea
                className="mt-1"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
            <div className="sm:col-span-2">
              <Label className="text-xs">Remarks</Label>
              <Input className="mt-1" value={remarks} onChange={(e) => setRemarks(e.target.value)} />
            </div>
          </div>

          <div className="flex flex-wrap gap-5 pt-1 text-xs">
            <label className="flex items-center gap-2">
              <Checkbox checked={isConfidential} onCheckedChange={(v) => setIsConfidential(Boolean(v))} />
              Confidential / Restricted Document
            </label>
            <label className="flex items-center gap-2">
              <Checkbox checked={submitForApproval} onCheckedChange={(v) => setSubmitForApproval(Boolean(v))} />
              Submit for Approval Workflow
            </label>
            <label className="flex items-center gap-2">
              <Checkbox checked={ignoreDuplicateWarning} onCheckedChange={(v) => setIgnoreDuplicateWarning(Boolean(v))} />
              <span className="inline-flex items-center gap-1">
                <AlertCircle className="h-3.5 w-3.5 text-amber-600" />
                Allow duplicate file if deliberate
              </span>
            </label>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Uploading...' : `Upload ${queue.length > 0 ? `(${queue.length})` : ''}`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
