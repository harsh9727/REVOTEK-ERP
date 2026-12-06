import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Bookmark, Clock, GraduationCap, Search, Star } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { EmptyState, ErrorState, PageLoadingState } from '@/components/shared/StateViews';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { GuidanceVerificationBadge } from './components/GuidanceVerificationBadge';
import { guidanceApi } from './guidance.api';

export function GuidanceArticlesFeedPage({
  mode,
}: {
  mode: 'recent' | 'favorites' | 'tutorials';
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [search, setSearch] = React.useState('');

  const query = useQuery({
    queryKey: ['guidance', 'feed', mode],
    queryFn: () =>
      guidanceApi.listArticles({
        mode: mode === 'tutorials' ? 'all' : mode,
        articleType: mode === 'tutorials' ? 'tutorial' : undefined,
        page: 1,
        pageSize: 100,
      }),
  });

  const favMutation = useMutation({
    mutationFn: (id: string) => guidanceApi.toggleFavorite(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['guidance', 'feed'] });
      void queryClient.invalidateQueries({ queryKey: ['guidance', 'dashboard'] });
    },
  });

  const meta = {
    recent: {
      title: 'Recently Updated Guides',
      desc: 'Latest ERP documentation updates, new feature SOPs, and workflow changes.',
      icon: Clock,
    },
    favorites: {
      title: 'My Favorite Guides & Bookmarks',
      desc: 'Quickly jump to your bookmarked ERP module guides, tutorials, and field references.',
      icon: Star,
    },
    tutorials: {
      title: 'Step-by-Step User Tutorials',
      desc: 'Practical role-specific walkthroughs for Employee onboarding, Attendance, Leave, AMC, Tasks, Purchases, Payroll & Finance.',
      icon: GraduationCap,
    },
  }[mode];

  if (query.isLoading) return <PageLoadingState rows={6} />;
  if (query.isError || !query.data) {
    return (
      <ErrorState message="Unable to load guides." onRetry={() => query.refetch()} />
    );
  }

  const filtered = query.data.items.filter((a) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      a.title.toLowerCase().includes(q) ||
      a.summary.toLowerCase().includes(q) ||
      (a.moduleName ?? '').toLowerCase().includes(q) ||
      a.searchTags.some((t) => t.toLowerCase().includes(q))
    );
  });

  const Icon = meta.icon;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
          <Icon className="h-6 w-6 text-primary" /> {meta.title}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">{meta.desc}</p>
      </div>

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search titles, modules, or keywords..."
          className="pl-9"
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title={mode === 'favorites' ? 'No bookmarked guides yet' : 'No guides match your filter'}
          description={
            mode === 'favorites'
              ? 'Click Bookmark on any guide or tutorial to save it here.'
              : 'Try adjusting your search keywords.'
          }
          action={
            mode === 'favorites' ? (
              <Button onClick={() => navigate('/guidance/modules')}>Browse All Modules</Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((item) => (
            <Card key={item.id} className="flex flex-col justify-between">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="secondary">{item.moduleName ?? item.articleType}</Badge>
                  <GuidanceVerificationBadge status={item.verificationStatus} />
                </div>
                <CardTitle className="mt-2 text-base">{item.title}</CardTitle>
                <CardDescription className="line-clamp-2">{item.summary}</CardDescription>
              </CardHeader>
              <CardContent className="flex items-center justify-between gap-2 border-t pt-3">
                <Button
                  size="sm"
                  onClick={() => navigate(`/guidance/guides/${item.slug}`)}
                >
                  Open <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                </Button>
                <Button
                  size="sm"
                  variant={item.isFavorited ? 'default' : 'ghost'}
                  onClick={() => favMutation.mutate(item.id)}
                  title="Toggle bookmark"
                >
                  <Bookmark className="h-4 w-4" />
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
