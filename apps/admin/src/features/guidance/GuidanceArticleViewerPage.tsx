import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookOpen,
  Clock,
  Eye,
  FileCode2,
  Languages,
  ListTree,
  Search,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { EmptyState, ErrorState, PageLoadingState } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { GuidanceBlockRenderer } from './components/GuidanceBlockRenderer';
import { GuidanceVerificationBadge } from './components/GuidanceVerificationBadge';
import { guidanceApi } from './guidance.api';

export function GuidanceArticleViewerPage() {
  const { slug } = useParams<{ slug?: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [sidebarSearch, setSidebarSearch] = React.useState('');
  const [showGujarati, setShowGujarati] = React.useState(true);
  const [feedbackComment, setFeedbackComment] = React.useState('');
  const [voted, setVoted] = React.useState<'up' | 'down' | null>(null);

  const listQuery = useQuery({
    queryKey: ['guidance', 'articles', 'sidebar'],
    queryFn: () => guidanceApi.listArticles({ page: 1, pageSize: 100 }),
  });

  const activeSlug = slug || listQuery.data?.items[0]?.slug || 'guide-amc';

  const articleQuery = useQuery({
    queryKey: ['guidance', 'article', activeSlug],
    queryFn: () => guidanceApi.getArticleDetail(activeSlug),
    enabled: Boolean(activeSlug),
  });

  const favMutation = useMutation({
    mutationFn: (articleId: string) => guidanceApi.toggleFavorite(articleId),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['guidance', 'article', activeSlug] });
      void queryClient.invalidateQueries({ queryKey: ['guidance', 'dashboard'] });
      toast({
        title: res.isFavorited ? 'Saved to Favorites' : 'Removed from Favorites',
      });
    },
  });

  const feedbackMutation = useMutation({
    mutationFn: (isHelpful: boolean) =>
      guidanceApi.submitFeedback({
        targetType: 'article',
        targetId: articleQuery.data!.id,
        isHelpful,
        comment: feedbackComment.trim() || undefined,
      }),
    onSuccess: (_, isHelpful) => {
      setVoted(isHelpful ? 'up' : 'down');
      setFeedbackComment('');
      void queryClient.invalidateQueries({ queryKey: ['guidance', 'article', activeSlug] });
      toast({ title: 'Thank you for your feedback!' });
    },
  });

  React.useEffect(() => {
    setVoted(null);
  }, [activeSlug]);

  const headings = React.useMemo(() => {
    const blocks = articleQuery.data?.contentBlocks ?? [];
    return blocks
      .map((b, idx) =>
        b.type === 'heading'
          ? { level: b.level, text: b.text, anchorId: b.anchorId || `section-${idx}` }
          : null,
      )
      .filter((x): x is { level: 2 | 3 | 4; text: string; anchorId: string } => x !== null);
  }, [articleQuery.data]);

  const sidebarItems = (listQuery.data?.items ?? []).filter((item) => {
    if (!sidebarSearch.trim()) return true;
    const q = sidebarSearch.toLowerCase();
    return (
      item.title.toLowerCase().includes(q) ||
      (item.moduleName ?? '').toLowerCase().includes(q)
    );
  });

  if (articleQuery.isLoading) {
    return <PageLoadingState rows={7} />;
  }

  if (articleQuery.isError || !articleQuery.data) {
    return (
      <ErrorState
        message="Unable to load requested guide."
        onRetry={() => articleQuery.refetch()}
      />
    );
  }

  const art = articleQuery.data;

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Left Pane: Documentation Index */}
      <aside className="space-y-3 lg:col-span-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <BookOpen className="h-4 w-4 text-primary" /> Module & Tutorial Guides
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={sidebarSearch}
                onChange={(e) => setSidebarSearch(e.target.value)}
                placeholder="Filter guides..."
                className="h-8 pl-8 text-xs"
              />
            </div>
            <div className="max-h-[600px] space-y-1 overflow-y-auto pr-1">
              {sidebarItems.length === 0 ? (
                <p className="py-4 text-center text-xs text-muted-foreground">No matching guides</p>
              ) : (
                sidebarItems.map((item) => {
                  const selected = item.slug === art.slug;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigate(`/guidance/guides/${item.slug}`)}
                      className={`block w-full rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                        selected
                          ? 'bg-primary font-semibold text-primary-foreground'
                          : 'hover:bg-accent text-foreground/90'
                      }`}
                    >
                      <div className="line-clamp-1">{item.title}</div>
                      <div
                        className={`mt-0.5 text-[10px] ${
                          selected ? 'text-primary-foreground/80' : 'text-muted-foreground'
                        }`}
                      >
                        {item.moduleName ?? item.articleType}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </CardContent>
        </Card>
      </aside>

      {/* Center Reading Pane */}
      <main className="space-y-6 lg:col-span-6">
        <Card>
          <CardHeader className="space-y-3 border-b pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {art.moduleName && <Badge variant="secondary">{art.moduleName}</Badge>}
                <GuidanceVerificationBadge status={art.verificationStatus} />
                <Badge variant="outline">v{art.currentVersion}</Badge>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setShowGujarati((v) => !v)}
                  title="Toggle Gujarati notes"
                >
                  <Languages className="mr-1.5 h-3.5 w-3.5" />
                  {showGujarati ? 'EN + ગુજરાતી' : 'English Only'}
                </Button>
                <Button
                  size="sm"
                  variant={art.isFavorited ? 'default' : 'outline'}
                  onClick={() => favMutation.mutate(art.id)}
                  disabled={favMutation.isPending}
                >
                  <Bookmark className="mr-1.5 h-3.5 w-3.5" />
                  {art.isFavorited ? 'Bookmarked' : 'Bookmark'}
                </Button>
              </div>
            </div>

            <div>
              <h1 className="text-2xl font-bold tracking-tight">{art.title}</h1>
              <p className="mt-1.5 text-sm text-muted-foreground">{art.summary}</p>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" /> {art.estimatedReadMinutes} min read
              </span>
              <span className="inline-flex items-center gap-1">
                <Eye className="h-3.5 w-3.5" /> {art.viewCount} views
              </span>
              {art.requiredPermissionCode && (
                <span>
                  Permission: <code className="rounded bg-muted px-1 py-0.5">{art.requiredPermissionCode}</code>
                </span>
              )}
            </div>
          </CardHeader>

          <CardContent className="pt-6">
            {art.contentBlocks.length === 0 ? (
              <EmptyState title="No sections yet" description="This guide currently has no content blocks." />
            ) : (
              <GuidanceBlockRenderer blocks={art.contentBlocks} showGujarati={showGujarati} />
            )}

            {art.sourceReferences.length > 0 && (
              <div className="mt-6 rounded-xl border bg-muted/30 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Verified Code References
                </p>
                <ul className="mt-2 space-y-1 text-xs">
                  {art.sourceReferences.map((ref, idx) => (
                    <li key={idx}>
                      <span className="font-medium">{ref.label}: </span>
                      <code className="rounded bg-muted px-1.5 py-0.5">{ref.filePath}</code>
                      {ref.symbol && <span className="text-muted-foreground"> ({ref.symbol})</span>}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Feedback Bar */}
            <div className="mt-8 rounded-xl border bg-card p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-semibold">Was this guide helpful?</p>
                  <p className="text-xs text-muted-foreground">
                    {art.helpfulCount} helpful · {art.notHelpfulCount} needs improvement
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant={voted === 'up' ? 'default' : 'outline'}
                    onClick={() => feedbackMutation.mutate(true)}
                    disabled={feedbackMutation.isPending}
                  >
                    <ThumbsUp className="mr-1.5 h-3.5 w-3.5" /> Yes
                  </Button>
                  <Button
                    size="sm"
                    variant={voted === 'down' ? 'destructive' : 'outline'}
                    onClick={() => feedbackMutation.mutate(false)}
                    disabled={feedbackMutation.isPending}
                  >
                    <ThumbsDown className="mr-1.5 h-3.5 w-3.5" /> Needs Clarity
                  </Button>
                </div>
              </div>
              <div className="mt-3 flex gap-2">
                <Input
                  value={feedbackComment}
                  onChange={(e) => setFeedbackComment(e.target.value)}
                  placeholder="Optional suggestion to improve this guide..."
                  className="h-8 text-xs"
                />
              </div>
            </div>

            {/* Prev / Next */}
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
              {art.previousArticle ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => navigate(`/guidance/guides/${art.previousArticle!.slug}`)}
                >
                  <ArrowLeft className="mr-1.5 h-3.5 w-3.5" /> {art.previousArticle.title}
                </Button>
              ) : (
                <span />
              )}
              {art.nextArticle && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => navigate(`/guidance/guides/${art.nextArticle!.slug}`)}
                >
                  {art.nextArticle.title} <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </main>

      {/* Right Pane: Sticky TOC + Linked Fields */}
      <aside className="space-y-4 lg:col-span-3">
        <div className="space-y-4 lg:sticky lg:top-20">
          {headings.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-1.5 text-xs uppercase tracking-wide text-muted-foreground">
                  <ListTree className="h-3.5 w-3.5" /> On This Page
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1">
                {headings.map((h) => (
                  <a
                    key={h.anchorId}
                    href={`#${h.anchorId}`}
                    className={`block rounded px-2 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground ${
                      h.level > 2 ? 'pl-4' : ''
                    }`}
                  >
                    {h.text}
                  </a>
                ))}
              </CardContent>
            </Card>
          )}

          {art.linkedFields.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-1.5 text-xs uppercase tracking-wide text-muted-foreground">
                  <FileCode2 className="h-3.5 w-3.5" /> Key Form Fields
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5">
                {art.linkedFields.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() =>
                      navigate(`/guidance/fields?search=${encodeURIComponent(f.fieldName)}`)
                    }
                    className="flex w-full items-center justify-between rounded-md border px-2.5 py-1.5 text-left text-xs hover:bg-accent"
                  >
                    <span className="font-medium">{f.displayLabel}</span>
                    <Badge variant={f.isRequired ? 'default' : 'outline'} className="text-[10px]">
                      {f.isRequired ? 'Req' : 'Opt'}
                    </Badge>
                  </button>
                ))}
              </CardContent>
            </Card>
          )}

          {art.relatedArticles.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-xs uppercase tracking-wide text-muted-foreground">
                  Related Guides
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5">
                {art.relatedArticles.map((rel) => (
                  <button
                    key={rel.id}
                    type="button"
                    onClick={() => navigate(`/guidance/guides/${rel.slug}`)}
                    className="block w-full rounded-md px-2 py-1.5 text-left text-xs font-medium text-primary hover:bg-accent"
                  >
                    {rel.title}
                  </button>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      </aside>
    </div>
  );
}
