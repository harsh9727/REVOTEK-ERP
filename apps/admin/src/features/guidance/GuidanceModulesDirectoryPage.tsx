import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, BookOpen, FileCode2, GitBranch, Search, ShieldAlert } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { EmptyState, ErrorState, PageLoadingState } from '@/components/shared/StateViews';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { GuidanceVerificationBadge } from './components/GuidanceVerificationBadge';
import { guidanceApi } from './guidance.api';

export function GuidanceModulesDirectoryPage() {
  const navigate = useNavigate();
  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('all');

  const modulesQuery = useQuery({
    queryKey: ['guidance', 'modules'],
    queryFn: guidanceApi.listModules,
  });

  if (modulesQuery.isLoading) {
    return <PageLoadingState rows={6} />;
  }
  if (modulesQuery.isError || !modulesQuery.data) {
    return (
      <ErrorState
        message="Unable to load ERP modules directory."
        onRetry={() => modulesQuery.refetch()}
      />
    );
  }

  const filtered = modulesQuery.data.filter((m) => {
    if (statusFilter !== 'all' && m.implementationStatus !== statusFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        m.name.toLowerCase().includes(q) ||
        m.summary.toLowerCase().includes(q) ||
        m.slug.toLowerCase().includes(q) ||
        m.targetRoles.some((r) => r.toLowerCase().includes(q))
      );
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">All Revotek ERP Modules</h1>
          <p className="text-sm text-muted-foreground">
            Browse all {modulesQuery.data.length} functional domains with verified implementation badges, target roles, fields, workflows, and cross-module impact links.
          </p>
        </div>
        <Button variant="outline" onClick={() => navigate('/guidance/connections')}>
          View Dependency Graph <ArrowRight className="ml-1.5 h-4 w-4" />
        </Button>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by module name, purpose, or role (e.g. technician, finance_manager)..."
            className="pl-9"
          />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-full sm:w-56">
            <SelectValue placeholder="All Statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Verification Statuses</SelectItem>
            <SelectItem value="verified_implemented">Verified Implemented</SelectItem>
            <SelectItem value="partially_implemented">Partially Implemented</SelectItem>
            <SelectItem value="planned">Planned</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No matching modules"
          description="Try clearing your search or status filter."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((mod) => (
            <Card key={mod.id} className="flex flex-col justify-between">
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-2">
                  <Badge variant="outline" className="font-mono text-[11px]">
                    {mod.slug}
                  </Badge>
                  <GuidanceVerificationBadge status={mod.implementationStatus} />
                </div>
                <CardTitle className="mt-2 text-base">{mod.name}</CardTitle>
                <CardDescription className="line-clamp-2">{mod.summary}</CardDescription>
              </CardHeader>

              <CardContent className="space-y-4 pt-0">
                <div className="rounded-lg bg-muted/40 p-2.5 text-xs">
                  <span className="font-semibold">Business Owner: </span>
                  <span>{mod.businessOwnerRole ?? 'Admin'}</span>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {mod.targetRoles.slice(0, 4).map((role) => (
                      <Badge key={role} variant="secondary" className="text-[10px]">
                        {role}
                      </Badge>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <BookOpen className="h-3.5 w-3.5" /> {mod.articleCount ?? 0} guides
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <FileCode2 className="h-3.5 w-3.5" /> {mod.fieldCount ?? 0} fields
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <GitBranch className="h-3.5 w-3.5" /> {mod.workflowCount ?? 0} flows
                  </span>
                </div>

                <div className="flex flex-wrap gap-2 border-t pt-3">
                  <Button
                    size="sm"
                    onClick={() => navigate(`/guidance/guides/guide-${mod.slug}`)}
                  >
                    Read Guide
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => navigate(`/guidance/fields?moduleSlug=${mod.slug}`)}
                  >
                    Fields
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => navigate(`/guidance/impact?moduleSlug=${mod.slug}`)}
                  >
                    <ShieldAlert className="mr-1 h-3.5 w-3.5" /> Impact
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
