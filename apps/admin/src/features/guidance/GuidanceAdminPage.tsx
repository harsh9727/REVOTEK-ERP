import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  GUIDANCE_ARTICLE_TYPES,
  GUIDANCE_VERIFICATION_STATUSES,
  type GuidanceAnnouncementItem,
  type GuidanceArticleSummary,
  type GuidanceContentBlock,
  type GuidanceFaqItem,
  type GuidanceGlossaryItem,
} from '@revotek/shared';
import {
  Archive,
  CheckCircle2,
  Edit3,
  History,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/lib/auth/permissions';
import { uploadFileViaSignedCloudinary } from '@/lib/media/cloudinary-upload';
import {
  GuidancePublicationStatusBadge,
  GuidanceVerificationBadge,
} from './components/GuidanceVerificationBadge';
import { guidanceApi } from './guidance.api';

export function GuidanceAdminPage() {
  const { hasPermission } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const canPublish = hasPermission('guidance.publish');
  const canDelete = hasPermission('guidance.delete');

  // Article Modal State
  const [articleDialogOpen, setArticleDialogOpen] = React.useState(false);
  const [editingArticleId, setEditingArticleId] = React.useState<string | null>(null);
  const [slug, setSlug] = React.useState('');
  const [title, setTitle] = React.useState('');
  const [summary, setSummary] = React.useState('');
  const [articleType, setArticleType] = React.useState<string>('tutorial');
  const [moduleId, setModuleId] = React.useState<string>('none');
  const [verificationStatus, setVerificationStatus] = React.useState<string>('verified_implemented');
  const [visibleRolesCsv, setVisibleRolesCsv] = React.useState('');
  const [changeNote, setChangeNote] = React.useState('');
  const [blocks, setBlocks] = React.useState<GuidanceContentBlock[]>([
    { type: 'heading', level: 2, text: 'Overview', anchorId: 'overview' },
    { type: 'paragraph', text: '' },
  ]);
  const [uploadingMedia, setUploadingMedia] = React.useState(false);

  // Version History Dialog
  const [versionTargetId, setVersionTargetId] = React.useState<string | null>(null);

  // Quick Add FAQ State
  const [faqDialogOpen, setFaqDialogOpen] = React.useState(false);
  const [faqQuestion, setFaqQuestion] = React.useState('');
  const [faqAnswer, setFaqAnswer] = React.useState('');
  const [faqKind, setFaqKind] = React.useState<'faq' | 'troubleshooting'>('faq');
  const [faqCategory, setFaqCategory] = React.useState('General');
  const [faqModuleId, setFaqModuleId] = React.useState<string>('none');

  // Quick Add Glossary State
  const [glossaryDialogOpen, setGlossaryDialogOpen] = React.useState(false);
  const [gTerm, setGTerm] = React.useState('');
  const [gGuTerm, setGGuTerm] = React.useState('');
  const [gDef, setGDef] = React.useState('');
  const [gGuDef, setGGuDef] = React.useState('');
  const [gBizMeaning, setGBizMeaning] = React.useState('');
  const [gModuleId, setGModuleId] = React.useState<string>('none');

  // Quick Add Announcement State
  const [annTitle, setAnnTitle] = React.useState('');
  const [annMessage, setAnnMessage] = React.useState('');

  const modulesQuery = useQuery({
    queryKey: ['guidance', 'modules'],
    queryFn: guidanceApi.listModules,
  });

  const articlesQuery = useQuery({
    queryKey: ['guidance', 'admin', 'articles'],
    queryFn: () => guidanceApi.adminListArticles({ page: 1, pageSize: 100 }),
  });

  const faqsQuery = useQuery({
    queryKey: ['guidance', 'admin', 'faqs'],
    queryFn: () => guidanceApi.listFaqs({ page: 1, pageSize: 100 }),
  });

  const glossaryQuery = useQuery({
    queryKey: ['guidance', 'admin', 'glossary'],
    queryFn: () => guidanceApi.listGlossary({ page: 1, pageSize: 100 }),
  });

  const announcementsQuery = useQuery({
    queryKey: ['guidance', 'admin', 'announcements'],
    queryFn: guidanceApi.adminListAnnouncements,
  });

  const versionsQuery = useQuery({
    queryKey: ['guidance', 'admin', 'versions', versionTargetId],
    queryFn: () => guidanceApi.adminListVersions(versionTargetId!),
    enabled: Boolean(versionTargetId),
  });

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['guidance'] });
  };

  const syncMutation = useMutation({
    mutationFn: guidanceApi.adminSyncCatalog,
    onSuccess: (stats) => {
      invalidateAll();
      toast({
        title: `Catalog Synced (${stats.modules} modules refreshed cleanly)`,
      });
    },
  });

  const saveArticleMutation = useMutation({
    mutationFn: async () => {
      const cleanedBlocks = blocks.filter((b) =>
        b.type === 'paragraph' ? b.text.trim().length > 0 : true,
      );
      if (cleanedBlocks.length === 0) {
        throw new Error('At least one non-empty section or paragraph is required.');
      }
      const roleCodes = visibleRolesCsv
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      if (editingArticleId) {
        return guidanceApi.adminUpdateArticle(editingArticleId, {
          title,
          summary,
          articleType,
          moduleId: moduleId !== 'none' ? moduleId : null,
          verificationStatus,
          visibleRoleCodes: roleCodes,
          contentBlocks: cleanedBlocks,
          changeNote: changeNote.trim() || undefined,
        });
      }

      return guidanceApi.adminCreateArticle({
        slug,
        title,
        summary,
        articleType,
        moduleId: moduleId !== 'none' ? moduleId : null,
        verificationStatus,
        visibleRoleCodes: roleCodes,
        contentBlocks: cleanedBlocks,
        changeNote: changeNote.trim() || 'Initial draft',
        initialStatus: 'draft',
      });
    },
    onSuccess: () => {
      invalidateAll();
      setArticleDialogOpen(false);
      toast({ title: editingArticleId ? 'Article updated (new version saved)' : 'Draft article created' });
    },
    onError: (err) => {
      toast({
        title: 'Save failed',
        description: err instanceof Error ? err.message : 'Unable to save article',
        variant: 'error',
      });
    },
  });

  const workflowMutation = useMutation({
    mutationFn: (vars: {
      id: string;
      action: 'submit_review' | 'approve' | 'publish' | 'unpublish' | 'archive' | 'restore';
    }) => guidanceApi.adminWorkflowArticle(vars.id, vars.action),
    onSuccess: () => {
      invalidateAll();
      toast({ title: 'Article status updated' });
    },
  });

  const restoreVersionMutation = useMutation({
    mutationFn: (vars: { articleId: string; versionId: string }) =>
      guidanceApi.adminRestoreVersion(vars.articleId, vars.versionId),
    onSuccess: () => {
      invalidateAll();
      setVersionTargetId(null);
      toast({ title: 'Historical version restored as new Draft' });
    },
  });

  const deleteArticleMutation = useMutation({
    mutationFn: (id: string) => guidanceApi.adminDeleteArticle(id),
    onSuccess: () => {
      invalidateAll();
      toast({ title: 'Article deleted cleanly' });
    },
    onError: (err) => {
      toast({
        title: 'Cannot delete article',
        description: err instanceof Error ? err.message : 'Restricted',
        variant: 'error',
      });
    },
  });

  const createFaqMutation = useMutation({
    mutationFn: () =>
      guidanceApi.adminUpsertFaq(null, {
        moduleId: faqModuleId !== 'none' ? faqModuleId : null,
        entryKind: faqKind,
        category: faqCategory,
        questionOrProblem: faqQuestion,
        answerOrResolution: faqAnswer,
        status: 'published',
      }),
    onSuccess: () => {
      invalidateAll();
      setFaqDialogOpen(false);
      setFaqQuestion('');
      setFaqAnswer('');
      toast({ title: 'FAQ / Troubleshooting item saved' });
    },
  });

  const createGlossaryMutation = useMutation({
    mutationFn: () =>
      guidanceApi.adminUpsertGlossary(null, {
        term: gTerm,
        gujaratiTerm: gGuTerm.trim() || null,
        shortDefinition: gDef,
        gujaratiExplanation: gGuDef.trim() || null,
        businessMeaning: gBizMeaning,
        moduleId: gModuleId !== 'none' ? gModuleId : null,
        status: 'published',
      }),
    onSuccess: () => {
      invalidateAll();
      setGlossaryDialogOpen(false);
      setGTerm('');
      setGGuTerm('');
      setGDef('');
      setGGuDef('');
      setGBizMeaning('');
      toast({ title: 'Glossary term added' });
    },
  });

  const createAnnouncementMutation = useMutation({
    mutationFn: () =>
      guidanceApi.adminUpsertAnnouncement(null, {
        title: annTitle,
        message: annMessage,
        severity: 'info',
        isActive: true,
      }),
    onSuccess: () => {
      invalidateAll();
      setAnnTitle('');
      setAnnMessage('');
      toast({ title: 'Announcement published to Guidance Dashboard' });
    },
  });

  const openNewArticle = () => {
    setEditingArticleId(null);
    setSlug('');
    setTitle('');
    setSummary('');
    setArticleType('tutorial');
    setModuleId('none');
    setVerificationStatus('verified_implemented');
    setVisibleRolesCsv('');
    setChangeNote('');
    setBlocks([
      { type: 'heading', level: 2, text: 'Purpose & Prerequisites', anchorId: 'purpose' },
      { type: 'paragraph', text: '' },
    ]);
    setArticleDialogOpen(true);
  };

  const openEditArticle = async (row: GuidanceArticleSummary) => {
    const detail = await guidanceApi.getArticleDetail(row.slug);
    setEditingArticleId(detail.id);
    setSlug(detail.slug);
    setTitle(detail.title);
    setSummary(detail.summary);
    setArticleType(detail.articleType);
    setModuleId(detail.moduleId ?? 'none');
    setVerificationStatus(detail.verificationStatus);
    setVisibleRolesCsv(detail.visibleRoleCodes.join(', '));
    setChangeNote('');
    setBlocks(detail.contentBlocks);
    setArticleDialogOpen(true);
  };

  const handleAttachCloudinaryFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingMedia(true);
    try {
      const asset = await uploadFileViaSignedCloudinary({
        file,
        category: 'guidance_attachment',
        relatedEntityType: 'guidance_article',
        relatedEntityId: editingArticleId ?? 'new-draft',
      });
      setBlocks((prev) => [
        ...prev,
        {
          type: 'media',
          mediaAssetId: asset.id,
          title: file.name,
          mimeType: file.type,
        },
      ]);
      toast({ title: `Uploaded ${file.name} via Cloudinary` });
    } catch (err) {
      toast({
        title: 'Upload failed',
        description: err instanceof Error ? err.message : 'Unable to upload attachment',
        variant: 'error',
      });
    } finally {
      setUploadingMedia(false);
    }
  };

  const articleColumns: DataTableColumn<GuidanceArticleSummary>[] = [
    {
      key: 'title',
      header: 'Guide Title',
      render: (row) => (
        <div>
          <p className="font-semibold">{row.title}</p>
          <code className="text-[11px] text-muted-foreground">{row.slug}</code>
        </div>
      ),
    },
    {
      key: 'moduleName',
      header: 'Module & Type',
      render: (row) => (
        <div className="space-y-1">
          <Badge variant="secondary">{row.moduleName ?? 'General'}</Badge>
          <p className="text-[11px] text-muted-foreground">v{row.currentVersion} · {row.articleType}</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <div className="flex flex-col gap-1">
          <GuidancePublicationStatusBadge status={row.status} />
          <GuidanceVerificationBadge status={row.verificationStatus} />
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Workflow & Edit',
      render: (row) => (
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" variant="outline" onClick={() => void openEditArticle(row)}>
            <Edit3 className="h-3.5 w-3.5" />
          </Button>
          <Button size="sm" variant="outline" onClick={() => setVersionTargetId(row.id)} title="Versions">
            <History className="h-3.5 w-3.5" />
          </Button>
          {row.status === 'draft' && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => workflowMutation.mutate({ id: row.id, action: 'submit_review' })}
              title="Submit for Review"
            >
              <Send className="h-3.5 w-3.5" />
            </Button>
          )}
          {canPublish && row.status !== 'published' && (
            <Button
              size="sm"
              onClick={() => workflowMutation.mutate({ id: row.id, action: 'publish' })}
              title="Publish"
            >
              <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Publish
            </Button>
          )}
          {row.status !== 'archived' && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => workflowMutation.mutate({ id: row.id, action: 'archive' })}
              title="Archive"
            >
              <Archive className="h-3.5 w-3.5" />
            </Button>
          )}
          {canDelete && !row.isSystemGuide && row.status !== 'published' && (
            <Button
              size="sm"
              variant="ghost"
              className="text-destructive"
              onClick={() => deleteArticleMutation.mutate(row.id)}
              title="Delete Draft/Archived Custom Guide"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      ),
    },
  ];

  const faqColumns: DataTableColumn<GuidanceFaqItem>[] = [
    { key: 'questionOrProblem', header: 'Question / Problem', render: (r) => <span className="font-medium text-xs">{r.questionOrProblem}</span> },
    { key: 'entryKind', header: 'Kind', render: (r) => <Badge variant="outline">{r.entryKind}</Badge> },
    { key: 'category', header: 'Category', render: (r) => <span className="text-xs">{r.category}</span> },
    { key: 'moduleName', header: 'Module', render: (r) => <Badge variant="secondary">{r.moduleName ?? 'General'}</Badge> },
  ];

  const glossaryColumns: DataTableColumn<GuidanceGlossaryItem>[] = [
    { key: 'term', header: 'English Term', render: (r) => <span className="font-semibold text-xs">{r.term}</span> },
    { key: 'gujaratiTerm', header: 'ગુજરાતી Term', render: (r) => <span className="text-xs text-primary">{r.gujaratiTerm ?? '—'}</span> },
    { key: 'shortDefinition', header: 'Definition', render: (r) => <p className="line-clamp-2 max-w-md text-xs text-muted-foreground">{r.shortDefinition}</p> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Guidance Knowledge Base Administration"
        description="Author XSS-safe structured guides, manage review/publishing workflows, restore article versions, update bilingual glossary terms, and publish dashboard notices."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => syncMutation.mutate()} disabled={syncMutation.isPending}>
              <RefreshCw className="mr-1.5 h-4 w-4" /> Sync Verified System Catalog
            </Button>
            <Button onClick={openNewArticle}>
              <Plus className="mr-1.5 h-4 w-4" /> New Guide / Tutorial
            </Button>
          </div>
        }
      />

      <Tabs defaultValue="articles" className="space-y-4">
        <TabsList>
          <TabsTrigger value="articles">Articles & Tutorials</TabsTrigger>
          <TabsTrigger value="faqs">FAQs & Troubleshooting</TabsTrigger>
          <TabsTrigger value="glossary">Bilingual Glossary</TabsTrigger>
          <TabsTrigger value="announcements">Announcements</TabsTrigger>
        </TabsList>

        <TabsContent value="articles">
          <DataTable
            data={articlesQuery.data?.items ?? []}
            columns={articleColumns}
            isLoading={articlesQuery.isLoading}
            searchPlaceholder="Filter articles by title or slug..."
          />
        </TabsContent>

        <TabsContent value="faqs" className="space-y-4">
          <div className="flex justify-end">
            <Button onClick={() => setFaqDialogOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" /> Add FAQ / Troubleshooting Item
            </Button>
          </div>
          <DataTable
            data={faqsQuery.data?.items ?? []}
            columns={faqColumns}
            isLoading={faqsQuery.isLoading}
          />
        </TabsContent>

        <TabsContent value="glossary" className="space-y-4">
          <div className="flex justify-end">
            <Button onClick={() => setGlossaryDialogOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" /> Add EN / ગુજરાતી Term
            </Button>
          </div>
          <DataTable
            data={glossaryQuery.data?.items ?? []}
            columns={glossaryColumns}
            isLoading={glossaryQuery.isLoading}
          />
        </TabsContent>

        <TabsContent value="announcements" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Publish Guidance Announcement</CardTitle>
              <CardDescription>Displayed cleanly on top of the Guidance Dashboard for staff onboarding or policy changes.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>Announcement Title</Label>
                  <Input value={annTitle} onChange={(e) => setAnnTitle(e.target.value)} placeholder="e.g. Updated FY26 AMC GST Checklist" />
                </div>
                <div className="space-y-1">
                  <Label>Message</Label>
                  <Input value={annMessage} onChange={(e) => setAnnMessage(e.target.value)} placeholder="Short helpful notice..." />
                </div>
              </div>
              <Button
                disabled={!annTitle.trim() || !annMessage.trim() || createAnnouncementMutation.isPending}
                onClick={() => createAnnouncementMutation.mutate()}
              >
                Post Announcement
              </Button>
            </CardContent>
          </Card>

          <div className="space-y-2">
            {(announcementsQuery.data ?? []).map((a: GuidanceAnnouncementItem) => (
              <Card key={a.id}>
                <CardContent className="flex items-center justify-between py-3 text-sm">
                  <div>
                    <p className="font-semibold">{a.title}</p>
                    <p className="text-xs text-muted-foreground">{a.message}</p>
                  </div>
                  <Badge variant={a.isActive ? 'default' : 'outline'}>
                    {a.isActive ? 'Active' : 'Inactive'}
                  </Badge>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>
      </Tabs>

      {/* Structured Article Editor Dialog */}
      <Dialog open={articleDialogOpen} onOpenChange={setArticleDialogOpen}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingArticleId ? 'Edit Guidance Article' : 'Create New Draft Article'}</DialogTitle>
            <DialogDescription>
              Uses XSS-safe structured JSON blocks (headings, paragraphs, callouts, links, and Cloudinary media attachments).
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              {!editingArticleId && (
                <div className="space-y-1">
                  <Label>URL Slug *</Label>
                  <Input value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="e.g. sop-breakdown-dispatch" />
                </div>
              )}
              <div className="space-y-1">
                <Label>Article Type</Label>
                <Select value={articleType} onValueChange={setArticleType}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {GUIDANCE_ARTICLE_TYPES.map((t) => (
                      <SelectItem key={t} value={t}>{t.replace('_', ' ')}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Linked ERP Module</Label>
                <Select value={moduleId} onValueChange={setModuleId}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">General / Cross-Module</SelectItem>
                    {(modulesQuery.data ?? []).map((m) => (
                      <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Verification Status</Label>
                <Select value={verificationStatus} onValueChange={setVerificationStatus}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {GUIDANCE_VERIFICATION_STATUSES.map((vs) => (
                      <SelectItem key={vs} value={vs}>{vs.replace(/_/g, ' ')}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1">
              <Label>Title *</Label>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Guide title..." />
            </div>

            <div className="space-y-1">
              <Label>Summary *</Label>
              <Textarea value={summary} onChange={(e) => setSummary(e.target.value)} rows={2} placeholder="Brief 1-2 line overview..." />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Restrict Role Visibility (optional comma-separated role codes)</Label>
                <Input value={visibleRolesCsv} onChange={(e) => setVisibleRolesCsv(e.target.value)} placeholder="Leave blank for all permitted users" />
              </div>
              <div className="space-y-1">
                <Label>Version Change Note</Label>
                <Input value={changeNote} onChange={(e) => setChangeNote(e.target.value)} placeholder="Reason for revision..." />
              </div>
            </div>

            {/* Structured Block List */}
            <div className="space-y-3 rounded-xl border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label className="text-xs font-semibold uppercase text-muted-foreground">Content Blocks</Label>
                <div className="flex flex-wrap gap-1.5">
                  <Button size="sm" variant="outline" onClick={() => setBlocks((b) => [...b, { type: 'heading', level: 2, text: 'New Section' }])}>+ Heading</Button>
                  <Button size="sm" variant="outline" onClick={() => setBlocks((b) => [...b, { type: 'paragraph', text: '' }])}>+ Paragraph</Button>
                  <Button size="sm" variant="outline" onClick={() => setBlocks((b) => [...b, { type: 'callout', variant: 'tip', title: 'Helpful Tip', text: '' }])}>+ Callout</Button>
                  <label className="inline-flex cursor-pointer items-center rounded-md border px-2.5 py-1 text-xs font-medium hover:bg-accent">
                    <Upload className="mr-1 h-3.5 w-3.5" />
                    {uploadingMedia ? 'Uploading...' : 'Attach Image/PDF'}
                    <input type="file" className="hidden" onChange={handleAttachCloudinaryFile} disabled={uploadingMedia} />
                  </label>
                </div>
              </div>

              {blocks.map((block, idx) => (
                <div key={idx} className="space-y-2 rounded-lg border bg-muted/20 p-2.5">
                  <div className="flex items-center justify-between">
                    <Badge variant="outline" className="text-[10px] uppercase">{block.type}</Badge>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 px-2 text-xs text-destructive"
                      onClick={() => setBlocks((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      Remove
                    </Button>
                  </div>
                  {(block.type === 'heading' || block.type === 'paragraph') && (
                    <Textarea
                      rows={block.type === 'heading' ? 1 : 3}
                      value={block.text}
                      onChange={(e) => {
                        const val = e.target.value;
                        setBlocks((prev) =>
                          prev.map((item, i) =>
                            i === idx && (item.type === 'heading' || item.type === 'paragraph')
                              ? { ...item, text: val }
                              : item,
                          ),
                        );
                      }}
                    />
                  )}
                  {block.type === 'callout' && (
                    <div className="space-y-2">
                      <Input
                        value={block.title}
                        onChange={(e) => {
                          const val = e.target.value;
                          setBlocks((prev) =>
                            prev.map((item, i) =>
                              i === idx && item.type === 'callout' ? { ...item, title: val } : item,
                            ),
                          );
                        }}
                        placeholder="Callout title..."
                      />
                      <Textarea
                        rows={2}
                        value={block.text}
                        onChange={(e) => {
                          const val = e.target.value;
                          setBlocks((prev) =>
                            prev.map((item, i) =>
                              i === idx && item.type === 'callout' ? { ...item, text: val } : item,
                            ),
                          );
                        }}
                        placeholder="Callout message..."
                      />
                    </div>
                  )}
                  {block.type === 'media' && (
                    <p className="text-xs text-muted-foreground">Attached Media: {block.title} ({block.mediaAssetId})</p>
                  )}
                </div>
              ))}
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setArticleDialogOpen(false)}>Cancel</Button>
            <Button onClick={() => saveArticleMutation.mutate()} disabled={saveArticleMutation.isPending}>
              Save Article
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Version History Dialog */}
      <Dialog open={Boolean(versionTargetId)} onOpenChange={(o) => !o && setVersionTargetId(null)}>
        <DialogContent className="max-h-[80vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Article Version History</DialogTitle>
            <DialogDescription>Every revision creates an immutable version snapshot.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {(versionsQuery.data ?? []).map((v) => (
              <div key={v.id} className="flex items-center justify-between gap-3 rounded-lg border p-3 text-xs">
                <div>
                  <div className="flex items-center gap-2">
                    <Badge>v{v.versionNumber}</Badge>
                    <GuidancePublicationStatusBadge status={v.statusAtSnapshot} />
                    <span className="font-semibold">{v.title}</span>
                  </div>
                  <p className="mt-1 text-muted-foreground">
                    {v.changeNote ?? 'Revision'} · {new Date(v.createdAt).toLocaleString()}
                  </p>
                </div>
                {canPublish && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      restoreVersionMutation.mutate({ articleId: v.articleId, versionId: v.id })
                    }
                  >
                    <RotateCcw className="mr-1 h-3.5 w-3.5" /> Restore
                  </Button>
                )}
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {/* Add FAQ Dialog */}
      <Dialog open={faqDialogOpen} onOpenChange={setFaqDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add FAQ / Troubleshooting Entry</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Select value={faqKind} onValueChange={(v) => setFaqKind(v as 'faq' | 'troubleshooting')}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="faq">FAQ</SelectItem>
                  <SelectItem value="troubleshooting">Troubleshooting</SelectItem>
                </SelectContent>
              </Select>
              <Select value={faqModuleId} onValueChange={setFaqModuleId}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">General ERP</SelectItem>
                  {(modulesQuery.data ?? []).map((m) => (
                    <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Input value={faqCategory} onChange={(e) => setFaqCategory(e.target.value)} placeholder="Category (e.g. AMC Billing)" />
            <Input value={faqQuestion} onChange={(e) => setFaqQuestion(e.target.value)} placeholder="Question or Problem..." />
            <Textarea rows={3} value={faqAnswer} onChange={(e) => setFaqAnswer(e.target.value)} placeholder="Clear verified answer / fix..." />
          </div>
          <DialogFooter>
            <Button onClick={() => createFaqMutation.mutate()} disabled={!faqQuestion.trim() || !faqAnswer.trim()}>
              Save Item
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Bilingual Glossary Dialog */}
      <Dialog open={glossaryDialogOpen} onOpenChange={setGlossaryDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Bilingual Glossary Term (EN / ગુજરાતી)</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Select value={gModuleId} onValueChange={setGModuleId}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">General ERP</SelectItem>
                {(modulesQuery.data ?? []).map((m) => (
                  <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input value={gTerm} onChange={(e) => setGTerm(e.target.value)} placeholder="English Term *" />
            <Input value={gGuTerm} onChange={(e) => setGGuTerm(e.target.value)} placeholder="ગુજરાતી Term (optional)" />
            <Textarea rows={2} value={gDef} onChange={(e) => setGDef(e.target.value)} placeholder="Short English Definition *" />
            <Textarea rows={2} value={gGuDef} onChange={(e) => setGGuDef(e.target.value)} placeholder="ગુજરાતી સમજૂતી (optional)" />
            <Textarea rows={2} value={gBizMeaning} onChange={(e) => setGBizMeaning(e.target.value)} placeholder="How Revotek uses this term in ERP *" />
          </div>
          <DialogFooter>
            <Button onClick={() => createGlossaryMutation.mutate()} disabled={!gTerm.trim() || !gDef.trim() || !gBizMeaning.trim()}>
              Save Term
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
