import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type DepartmentItem,
  type DmsCategoryItem,
  type DmsDocumentItem,
  type DmsFolderItem,
} from '@revotek/shared';
import {
  Archive,
  ChevronRight,
  Folder,
  FolderPlus,
  Layers,
  Pencil,
  Plus,
} from 'lucide-react';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiGet, apiPatch, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import { DmsDocumentDetailModal } from './DmsDocumentDetailModal';
import { DmsUploadModal } from './DmsUploadModal';

export function DmsFoldersCategoriesPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();

  const [tab, setTab] = React.useState<'folders' | 'categories'>('folders');
  const [currentFolderId, setCurrentFolderId] = React.useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = React.useState(false);
  const [selectedDocId, setSelectedDocId] = React.useState<string | null>(null);

  // Folder Modal
  const [folderModalOpen, setFolderModalOpen] = React.useState(false);
  const [editingFolder, setEditingFolder] = React.useState<DmsFolderItem | null>(null);
  const [folderName, setFolderName] = React.useState('');
  const [folderDeptId, setFolderDeptId] = React.useState('');
  const [folderParentId, setFolderParentId] = React.useState('');

  // Category Modal
  const [catModalOpen, setCatModalOpen] = React.useState(false);
  const [editingCat, setEditingCat] = React.useState<DmsCategoryItem | null>(null);
  const [catCode, setCatCode] = React.useState('');
  const [catName, setCatName] = React.useState('');
  const [catParentId, setCatParentId] = React.useState('');
  const [catDesc, setCatDesc] = React.useState('');
  const [catApproval, setCatApproval] = React.useState(false);
  const [catLevels, setCatLevels] = React.useState(1);
  const [catExpiry, setCatExpiry] = React.useState(false);
  const [catRetention, setCatRetention] = React.useState(2555);
  const [catActive, setCatActive] = React.useState(true);

  const foldersQuery = useQuery({
    queryKey: ['dms', 'folders'],
    queryFn: () => apiGet<DmsFolderItem[]>('/dms/folders'),
  });
  const catsQuery = useQuery({
    queryKey: ['dms', 'categories'],
    queryFn: () => apiGet<DmsCategoryItem[]>('/dms/categories'),
  });
  const deptsQuery = useQuery({
    queryKey: ['hr', 'departments', 'dms-folders'],
    queryFn: () => apiGet<DepartmentItem[]>('/hr/departments'),
  });
  const folderDocsQuery = useQuery({
    queryKey: ['dms', 'folder-docs', currentFolderId],
    enabled: Boolean(currentFolderId),
    queryFn: () =>
      apiGet<DmsDocumentItem[]>('/dms/documents', {
        page: 1,
        pageSize: 50,
        folderId: currentFolderId ?? undefined,
      }),
  });

  const allFolders = foldersQuery.data?.data ?? [];
  const allCats = catsQuery.data?.data ?? [];

  const breadcrumbs = React.useMemo(() => {
    const map = new Map(allFolders.map((f) => [f.id, f]));
    const chain: DmsFolderItem[] = [];
    let cursor = currentFolderId ? map.get(currentFolderId) : undefined;
    let guard = 0;
    while (cursor && guard < 10) {
      chain.unshift(cursor);
      cursor = cursor.parentId ? map.get(cursor.parentId) : undefined;
      guard += 1;
    }
    return chain;
  }, [allFolders, currentFolderId]);

  const visibleFolders = allFolders.filter(
    (f) => !f.isArchived && (f.parentId ?? null) === currentFolderId,
  );

  const saveFolderMutation = useMutation({
    mutationFn: () =>
      editingFolder
        ? apiPatch(`/dms/folders/${editingFolder.id}`, {
            name: folderName.trim(),
            parentId: folderParentId || null,
            departmentId: folderDeptId || null,
          })
        : apiPost('/dms/folders', {
            name: folderName.trim(),
            parentId: folderParentId || currentFolderId || null,
            departmentId: folderDeptId || null,
          }),
    onSuccess: () => {
      toast.success(editingFolder ? 'Folder updated' : 'Folder created');
      setFolderModalOpen(false);
      setEditingFolder(null);
      setFolderName('');
      void queryClient.invalidateQueries({ queryKey: ['dms', 'folders'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const archiveFolderMutation = useMutation({
    mutationFn: (folderId: string) => apiPost(`/dms/folders/${folderId}/archive`),
    onSuccess: () => {
      toast.success('Folder archived');
      void queryClient.invalidateQueries({ queryKey: ['dms', 'folders'] });
    },
    onError: (err) => toast.error('Archive failed', err.message),
  });

  const saveCatMutation = useMutation({
    mutationFn: () =>
      editingCat
        ? apiPatch(`/dms/categories/${editingCat.id}`, {
            name: catName.trim(),
            description: catDesc.trim(),
            parentId: catParentId || null,
            approvalRequired: catApproval,
            approvalLevels: catLevels,
            expiryTrackingEnabled: catExpiry,
            retentionDays: catRetention,
            isActive: catActive,
          })
        : apiPost('/dms/categories', {
            code: catCode.trim().toUpperCase(),
            name: catName.trim(),
            description: catDesc.trim(),
            parentId: catParentId || null,
            approvalRequired: catApproval,
            approvalLevels: catLevels,
            expiryTrackingEnabled: catExpiry,
            retentionDays: catRetention,
            isActive: catActive,
          }),
    onSuccess: () => {
      toast.success(editingCat ? 'Category updated' : 'Category created');
      setCatModalOpen(false);
      setEditingCat(null);
      void queryClient.invalidateQueries({ queryKey: ['dms', 'categories'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Categories & Folder Structure"
        description="Organize nested company folders, permissions, subcategories, approval rules, expiry tracking, and retention periods."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant={tab === 'folders' ? 'default' : 'outline'} onClick={() => setTab('folders')}>
              <Folder className="h-4 w-4" />
              Folder Explorer
            </Button>
            <Button type="button" size="sm" variant={tab === 'categories' ? 'default' : 'outline'} onClick={() => setTab('categories')}>
              <Layers className="h-4 w-4" />
              Categories ({allCats.length})
            </Button>
          </div>
        }
      />

      {tab === 'folders' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card p-3">
            <div className="flex flex-wrap items-center gap-1 text-sm">
              <button type="button" className="font-semibold text-primary hover:underline" onClick={() => setCurrentFolderId(null)}>
                Documents
              </button>
              {breadcrumbs.map((b) => (
                <React.Fragment key={b.id}>
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                  <button type="button" className="font-medium hover:underline" onClick={() => setCurrentFolderId(b.id)}>
                    {b.name}
                  </button>
                </React.Fragment>
              ))}
            </div>
            <div className="flex gap-2">
              {hasPermission('dms.folders.manage') || hasPermission('dms.create') ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setEditingFolder(null);
                    setFolderName('');
                    setFolderParentId(currentFolderId ?? '');
                    setFolderDeptId('');
                    setFolderModalOpen(true);
                  }}
                >
                  <FolderPlus className="h-4 w-4" />
                  New Folder
                </Button>
              ) : null}
              {currentFolderId ? (
                <Button type="button" size="sm" onClick={() => setUploadOpen(true)}>
                  <Plus className="h-4 w-4" />
                  Upload Here
                </Button>
              ) : null}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
            {visibleFolders.map((folder) => (
              <Card key={folder.id} className="transition-colors hover:border-primary/50">
                <CardContent className="flex flex-col justify-between gap-3 p-4">
                  <button
                    type="button"
                    className="flex items-start gap-2.5 text-left"
                    onClick={() => setCurrentFolderId(folder.id)}
                  >
                    <Folder className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{folder.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {folder.documentCount ?? 0} docs
                        {folder.departmentName ? ` • ${folder.departmentName}` : ''}
                      </p>
                    </div>
                  </button>
                  {hasPermission('dms.folders.manage') ? (
                    <div className="flex justify-end gap-1 border-t pt-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setEditingFolder(folder);
                          setFolderName(folder.name);
                          setFolderParentId(folder.parentId ?? '');
                          setFolderDeptId(folder.departmentId ?? '');
                          setFolderModalOpen(true);
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      {!folder.isSystem ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => archiveFolderMutation.mutate(folder.id)}
                        >
                          <Archive className="h-3.5 w-3.5 text-destructive" />
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            ))}
          </div>

          {currentFolderId ? (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold">Documents in Current Folder</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {(folderDocsQuery.data?.data ?? []).map((doc) => (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => setSelectedDocId(doc.id)}
                    className="flex w-full items-center justify-between rounded border p-2.5 text-left hover:bg-muted/30"
                  >
                    <div>
                      <p className="font-medium">{doc.documentNumber} — {doc.title}</p>
                      <p className="text-muted-foreground">{doc.fileName} • {doc.categoryName}</p>
                    </div>
                    <Badge variant="outline">{doc.status.toUpperCase()}</Badge>
                  </button>
                ))}
                {(folderDocsQuery.data?.data ?? []).length === 0 ? (
                  <p className="text-muted-foreground">No files inside this folder yet.</p>
                ) : null}
              </CardContent>
            </Card>
          ) : null}
        </div>
      ) : (
        <div className="space-y-4">
          {hasPermission('dms.categories.manage') ? (
            <div className="flex justify-end">
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setEditingCat(null);
                  setCatCode('');
                  setCatName('');
                  setCatParentId('');
                  setCatDesc('');
                  setCatApproval(false);
                  setCatLevels(1);
                  setCatExpiry(false);
                  setCatRetention(2555);
                  setCatActive(true);
                  setCatModalOpen(true);
                }}
              >
                <Plus className="h-4 w-4" />
                Add Category / Subcategory
              </Button>
            </div>
          ) : null}

          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {allCats.map((cat) => (
              <Card key={cat.id}>
                <CardContent className="space-y-2 p-4 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-sm">
                        <span className="font-mono text-primary">{cat.code}</span> — {cat.name}
                      </p>
                      {cat.parentName ? (
                        <p className="text-muted-foreground">Subcategory of {cat.parentName}</p>
                      ) : null}
                    </div>
                    <Badge variant={cat.isActive ? 'success' : 'secondary'}>
                      {cat.isActive ? 'Active' : 'Inactive'}
                    </Badge>
                  </div>
                  <p className="text-muted-foreground">{cat.description || 'Standard DMS document category'}</p>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <Badge variant="outline">{cat.documentCount ?? 0} docs</Badge>
                    {cat.approvalRequired ? <Badge variant="warning">Approval L{cat.approvalLevels}</Badge> : null}
                    {cat.expiryTrackingEnabled ? <Badge variant="outline">Expiry Tracked</Badge> : null}
                    <Badge variant="outline">Retention: {cat.retentionDays}d</Badge>
                  </div>
                  {hasPermission('dms.categories.manage') ? (
                    <div className="flex justify-end pt-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEditingCat(cat);
                          setCatCode(cat.code);
                          setCatName(cat.name);
                          setCatParentId(cat.parentId ?? '');
                          setCatDesc(cat.description ?? '');
                          setCatApproval(cat.approvalRequired);
                          setCatLevels(cat.approvalLevels);
                          setCatExpiry(cat.expiryTrackingEnabled);
                          setCatRetention(cat.retentionDays);
                          setCatActive(cat.isActive);
                          setCatModalOpen(true);
                        }}
                      >
                        Configure
                      </Button>
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      <Dialog open={folderModalOpen} onOpenChange={setFolderModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editingFolder ? 'Update Folder' : 'Create Folder'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="text-xs">Folder Name *</Label>
              <Input className="mt-1" value={folderName} onChange={(e) => setFolderName(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">Parent Folder</Label>
              <select className="mt-1 h-9 w-full rounded border bg-background px-2 text-sm" value={folderParentId} onChange={(e) => setFolderParentId(e.target.value)}>
                <option value="">Root (Documents)</option>
                {allFolders.filter((f) => f.id !== editingFolder?.id && !f.isArchived).map((f) => (
                  <option key={f.id} value={f.id}>{f.name}</option>
                ))}
              </select>
            </div>
            <div>
              <Label className="text-xs">Department Scope (Optional)</Label>
              <select className="mt-1 h-9 w-full rounded border bg-background px-2 text-sm" value={folderDeptId} onChange={(e) => setFolderDeptId(e.target.value)}>
                <option value="">All Departments</option>
                {(deptsQuery.data?.data ?? []).map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setFolderModalOpen(false)}>Cancel</Button>
            <Button type="button" onClick={() => saveFolderMutation.mutate()} disabled={!folderName.trim()}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={catModalOpen} onOpenChange={setCatModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingCat ? `Edit Category ${editingCat.code}` : 'Create Document Category'}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            {!editingCat ? (
              <div>
                <Label className="text-xs">Category Code *</Label>
                <Input className="mt-1" value={catCode} onChange={(e) => setCatCode(e.target.value)} placeholder="e.g. ISO" />
              </div>
            ) : null}
            <div>
              <Label className="text-xs">Category Name *</Label>
              <Input className="mt-1" value={catName} onChange={(e) => setCatName(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">Parent Category (Subcategory if set)</Label>
              <select className="mt-1 h-9 w-full rounded border bg-background px-2 text-sm" value={catParentId} onChange={(e) => setCatParentId(e.target.value)}>
                <option value="">Top-Level Category</option>
                {allCats.filter((c) => !c.parentId && c.id !== editingCat?.id).map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <Label className="text-xs">Retention Days</Label>
              <Input type="number" className="mt-1" value={catRetention} onChange={(e) => setCatRetention(Number(e.target.value) || 365)} />
            </div>
            <div>
              <Label className="text-xs">Approval Levels (1-3)</Label>
              <Input type="number" min={1} max={3} className="mt-1" value={catLevels} onChange={(e) => setCatLevels(Number(e.target.value) || 1)} />
            </div>
            <div className="sm:col-span-2">
              <Label className="text-xs">Description</Label>
              <Input className="mt-1" value={catDesc} onChange={(e) => setCatDesc(e.target.value)} />
            </div>
            <div className="flex flex-wrap gap-4 sm:col-span-2 text-xs">
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={catApproval} onChange={(e) => setCatApproval(e.target.checked)} />
                Approval Required
              </label>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={catExpiry} onChange={(e) => setCatExpiry(e.target.checked)} />
                Track Expiry
              </label>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={catActive} onChange={(e) => setCatActive(e.target.checked)} />
                Active
              </label>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setCatModalOpen(false)}>Cancel</Button>
            <Button type="button" onClick={() => saveCatMutation.mutate()}>Save Category</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DmsUploadModal
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        defaultFolderId={currentFolderId ?? undefined}
      />
      <DmsDocumentDetailModal documentId={selectedDocId} onClose={() => setSelectedDocId(null)} />
    </div>
  );
}
