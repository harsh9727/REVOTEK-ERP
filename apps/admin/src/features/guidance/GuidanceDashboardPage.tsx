import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  BookOpen,
  Clock,
  Compass,
  FileCode2,
  GitBranch,
  HelpCircle,
  Layers,
  Network,
  Rocket,
  ShieldAlert,
  Sparkles,
  Star,
  Wrench,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { EmptyState, ErrorState, PageLoadingState } from '@/components/shared/StateViews';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/lib/auth/permissions';
import { GuidanceSearchBar } from './components/GuidanceSearchBar';
import { GuidanceVerificationBadge } from './components/GuidanceVerificationBadge';
import { guidanceApi } from './guidance.api';

export function GuidanceDashboardPage() {
  const navigate = useNavigate();
  const { user, hasPermission } = useAuth();
  const dashboardQuery = useQuery({
    queryKey: ['guidance', 'dashboard'],
    queryFn: guidanceApi.getDashboard,
  });

  if (dashboardQuery.isLoading) {
    return <PageLoadingState rows={6} />;
  }
  if (dashboardQuery.isError || !dashboardQuery.data) {
    return (
      <ErrorState
        message="Unable to load Guidance Center dashboard."
        onRetry={() => dashboardQuery.refetch()}
      />
    );
  }

  const data = dashboardQuery.data;

  const quickShortcuts = [
    { label: 'All ERP Modules', desc: `${data.counts.totalModules} documented modules`, path: '/guidance/modules', icon: Layers },
    { label: 'Field Dictionary', desc: `${data.counts.totalFields} documented fields`, path: '/guidance/fields', icon: FileCode2 },
    { label: 'Feature & Function Guide', desc: `${data.counts.totalFeatures} features & APIs`, path: '/guidance/features', icon: Sparkles },
    { label: 'Workflow Guide', desc: `${data.counts.totalWorkflows} end-to-end flows`, path: '/guidance/workflows', icon: GitBranch },
    { label: 'Module Connections', desc: `${data.counts.totalRelationships} cross-module links`, path: '/guidance/connections', icon: Network },
    { label: 'Impact Analysis', desc: 'Create, Approve, Archive & Delete impacts', path: '/guidance/impact', icon: ShieldAlert },
    { label: 'Troubleshooting', desc: 'Common errors & exact fixes', path: '/guidance/troubleshooting', icon: Wrench },
    { label: 'Bilingual Glossary', desc: `${data.counts.totalGlossaryTerms} EN / ગુજરાતી terms`, path: '/guidance/glossary', icon: BookOpen },
  ];

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <div className="rounded-2xl border bg-gradient-to-br from-primary/10 via-background to-accent/20 p-6 shadow-xs">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl space-y-2">
            <div className="inline-flex items-center gap-2 rounded-full border bg-background/80 px-3 py-1 text-xs font-medium text-primary">
              <Compass className="h-3.5 w-3.5" />
              Revotek ERP Guidance & Knowledge Center
            </div>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              Welcome{user?.fullName ? `, ${user.fullName.split(' ')[0]}` : ''}. Learn every module, field, and business workflow.
            </h1>
            <p className="text-sm text-muted-foreground">
              Code-verified guides explaining why each module exists, what every form field means, how records flow across Finance, AMC, Inventory, HR & Tasks, and what impacts occur before you act.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => navigate('/guidance/tutorials')}>
              <Rocket className="mr-1.5 h-4 w-4" /> Step-by-Step Tutorials
            </Button>
            {hasPermission('guidance.manage') && (
              <Button onClick={() => navigate('/guidance/admin')}>
                Manage Knowledge Base
              </Button>
            )}
          </div>
        </div>

        <div className="mt-5 max-w-3xl">
          <GuidanceSearchBar />
        </div>
      </div>

      {/* Announcements */}
      {data.announcements.length > 0 && (
        <div className="space-y-2">
          {data.announcements.map((ann) => (
            <div
              key={ann.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/25 bg-primary/5 px-4 py-3 text-sm"
            >
              <div>
                <span className="font-semibold text-foreground">{ann.title}: </span>
                <span className="text-muted-foreground">{ann.message}</span>
              </div>
              {ann.relatedArticleSlug && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => navigate(`/guidance/guides/${ann.relatedArticleSlug}`)}
                >
                  Read Guide <ArrowRight className="ml-1 h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>ERP Modules Documented</CardDescription>
            <CardTitle className="text-2xl">{data.counts.totalModules}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Mapped cleanly with verified implementation badges
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Published Guides & Tutorials</CardDescription>
            <CardTitle className="text-2xl">{data.counts.publishedArticles}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Role-aware SOPs & daily workflows
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Field Dictionary & Features</CardDescription>
            <CardTitle className="text-2xl">
              {data.counts.totalFields} <span className="text-sm font-normal text-muted-foreground">fields</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            + {data.counts.totalFeatures} documented functions & APIs
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>FAQs & Bilingual Glossary</CardDescription>
            <CardTitle className="text-2xl">
              {data.counts.totalFaqs + data.counts.totalGlossaryTerms}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Includes Gujarati & English terminology
          </CardContent>
        </Card>
      </div>

      {/* Navigation Tiles */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {quickShortcuts.map((tile) => {
          const Icon = tile.icon;
          return (
            <button
              key={tile.path}
              type="button"
              onClick={() => navigate(tile.path)}
              className="group flex items-start gap-3 rounded-xl border bg-card p-4 text-left transition-all hover:border-primary/40 hover:shadow-sm"
            >
              <div className="rounded-lg bg-primary/10 p-2.5 text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                <Icon className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{tile.label}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{tile.desc}</p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Role Recommendations & Feeds */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <Tabs defaultValue="quick" className="space-y-4">
            <TabsList>
              <TabsTrigger value="quick">
                <Rocket className="mr-1.5 h-3.5 w-3.5" /> Quick Starts
              </TabsTrigger>
              <TabsTrigger value="recent">
                <Clock className="mr-1.5 h-3.5 w-3.5" /> Recently Updated
              </TabsTrigger>
              <TabsTrigger value="popular">
                <Sparkles className="mr-1.5 h-3.5 w-3.5" /> Popular
              </TabsTrigger>
              <TabsTrigger value="favorites">
                <Star className="mr-1.5 h-3.5 w-3.5" /> My Favorites ({data.favoriteArticles.length})
              </TabsTrigger>
            </TabsList>

            {(
              [
                ['quick', data.quickStarts],
                ['recent', data.recentlyUpdated],
                ['popular', data.popularArticles],
                ['favorites', data.favoriteArticles],
              ] as const
            ).map(([tabKey, list]) => (
              <TabsContent key={tabKey} value={tabKey} className="space-y-3">
                {list.length === 0 ? (
                  <EmptyState
                    title="No guides in this section yet"
                    description="Bookmark helpful articles with the Star icon to keep them ready here."
                  />
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {list.map((art) => (
                      <Card
                        key={art.id}
                        className="cursor-pointer transition-colors hover:border-primary/40"
                        onClick={() => navigate(`/guidance/guides/${art.slug}`)}
                      >
                        <CardHeader className="pb-2">
                          <div className="flex items-start justify-between gap-2">
                            <Badge variant="secondary" className="text-[11px]">
                              {art.moduleName ?? art.articleType}
                            </Badge>
                            <GuidanceVerificationBadge status={art.verificationStatus} />
                          </div>
                          <CardTitle className="mt-1.5 line-clamp-2 text-sm">{art.title}</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-2 pt-0">
                          <p className="line-clamp-2 text-xs text-muted-foreground">{art.summary}</p>
                          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                            <span>{art.estimatedReadMinutes} min read</span>
                            <span>{art.viewCount} views</span>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}
              </TabsContent>
            ))}
          </Tabs>
        </div>

        {/* Right Column: Role Playlists + Top FAQs */}
        <div className="space-y-4 lg:col-span-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Recommended Starting Points by Role</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {data.roleRecommendations.map((rec) => (
                <div key={rec.roleCode} className="rounded-lg border p-3">
                  <p className="text-xs font-semibold text-foreground">{rec.label}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {rec.recommendedSlugs.map((slug) => (
                      <button
                        key={slug}
                        type="button"
                        onClick={() => navigate(`/guidance/guides/${slug}`)}
                        className="rounded-md bg-accent px-2 py-1 text-[11px] font-medium text-accent-foreground hover:bg-primary hover:text-primary-foreground"
                      >
                        {slug.replace(/^(guide-|tutorial-)/, '')}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-1.5 text-sm">
                <HelpCircle className="h-4 w-4 text-primary" /> Top Quick Answers
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {data.topFaqs.map((faq) => (
                <button
                  key={faq.id}
                  type="button"
                  onClick={() =>
                    navigate(
                      faq.entryKind === 'troubleshooting'
                        ? '/guidance/troubleshooting'
                        : '/guidance/faqs',
                    )
                  }
                  className="block w-full rounded-lg border p-2.5 text-left transition-colors hover:bg-accent/40"
                >
                  <p className="text-xs font-semibold">{faq.questionOrProblem}</p>
                  <p className="mt-1 line-clamp-2 text-[11px] text-muted-foreground">
                    {faq.answerOrResolution}
                  </p>
                </button>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
