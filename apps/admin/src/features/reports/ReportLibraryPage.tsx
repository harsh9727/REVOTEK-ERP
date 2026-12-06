import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  REPORT_CATEGORIES,
  REPORT_CATEGORY_LABELS,
  REPORT_TYPES,
  type ReportCategory,
  type ReportDefinitionItem,
  type ReportType,
} from '@revotek/shared';
import { Clock, Copy, Eye, Lock, Play, Plus, Search, Star } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ErrorState, PageHeader, PageLoadingState } from '@/components/shared/StateViews';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { apiGet, apiPost } from '@/lib/api/client';

const CATEGORY_TO_LEGACY_ROUTE: Record<string, string> = {
  hr: '/reports/hr',
  attendance: '/reports/attendance',
  payroll: '/reports/payroll',
  tasks: '/reports/tasks',
  crm: '/reports/crm',
  customers: '/reports/sales',
  amc: '/reports/amc',
  inventory: '/reports/inventory',
  purchases: '/reports/purchases',
  finance: '/reports/finance',
};

export function ReportLibraryPage({
  mode = 'all',
}: {
  mode?: 'all' | 'my' | 'favorites';
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [search, setSearch] = React.useState('');
  const [category, setCategory] = React.useState<'all' | ReportCategory>('all');
  const [reportType, setReportType] = React.useState<'all' | ReportType>('all');
  const [recentOnly, setRecentOnly] = React.useState(false);
  const [inspecting, setInspecting] = React.useState<ReportDefinitionItem | null>(null);

  const libraryQuery = useQuery({
    queryKey: ['reports', 'library', mode, search, category, reportType, recentOnly],
    queryFn: () =>
      apiGet<ReportDefinitionItem[]>('/reports/library', {
        search: search.trim() || undefined,
        category: category !== 'all' ? category : undefined,
        reportType: reportType !== 'all' ? reportType : undefined,
        onlyFavorites: mode === 'favorites' ? true : undefined,
        onlyMine: mode === 'my' ? true : undefined,
        onlyRecent: recentOnly ? true : undefined,
        pageSize: 200,
      }),
  });

  const favoriteMutation = useMutation({
    mutationFn: (reportId: string) =>
      apiPost<{ reportId: string; isFavorite: boolean }>(`/reports/library/${reportId}/favorite`),
    onSuccess: (res) => {
      toast.success(res.data.isFavorite ? 'Added to favorites' : 'Removed from favorites');
      void queryClient.invalidateQueries({ queryKey: ['reports', 'library'] });
    },
    onError: (err) => toast.error('Unable to update favorite', err.message),
  });

  const items = libraryQuery.data?.data ?? [];

  const title =
    mode === 'favorites'
      ? 'Favorite Reports'
      : mode === 'my'
        ? 'My Custom Reports'
        : 'Centralized Report Library';

  const description =
    mode === 'favorites'
      ? 'Quick-access starred reports tailored to your operational role.'
      : mode === 'my'
        ? 'Custom reports created or owned by your user account.'
        : 'Unified directory of standardized ERP module reports, CEO comparisons, and custom reports.';

  return (
    <div className="space-y-6">
      <PageHeader
        title={title}
        description={description}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm">
              <Link to="/reports/builder">
                <Plus className="h-4 w-4" aria-hidden="true" />
                Custom Builder
              </Link>
            </Button>
            <Button
              type="button"
              variant={recentOnly ? 'default' : 'outline'}
              size="sm"
              onClick={() => setRecentOnly((v) => !v)}
            >
              <Clock className="h-4 w-4" aria-hidden="true" />
              Recently Used
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link to="/reports/dashboard">Report Dashboard</Link>
            </Button>
          </div>
        }
      />

      {/* Search & Filter Toolbar */}
      <Card>
        <CardContent className="grid gap-3 pt-5 md:grid-cols-4">
          <div className="relative md:col-span-2">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by report name, code (e.g. REP-HR-001), or module..."
              className="pl-9"
              aria-label="Search report library"
            />
          </div>

          <Select
            value={category}
            onValueChange={(v) => setCategory(v as 'all' | ReportCategory)}
          >
            <SelectTrigger aria-label="Filter by report category">
              <SelectValue placeholder="All Categories" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Categories</SelectItem>
              {REPORT_CATEGORIES.map((c) => (
                <SelectItem key={c} value={c}>
                  {REPORT_CATEGORY_LABELS[c]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={reportType}
            onValueChange={(v) => setReportType(v as 'all' | ReportType)}
          >
            <SelectTrigger aria-label="Filter by report type">
              <SelectValue placeholder="All Report Types" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Types</SelectItem>
              {REPORT_TYPES.map((t) => (
                <SelectItem key={t} value={t}>
                  {t.toUpperCase()}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      {libraryQuery.isLoading ? (
        <PageLoadingState rows={6} />
      ) : libraryQuery.isError ? (
        <ErrorState
          message={libraryQuery.error.message}
          onRetry={() => void libraryQuery.refetch()}
        />
      ) : items.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <p className="text-sm font-medium text-foreground">No reports matched your filters</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {mode === 'favorites'
                ? 'Star any report from All Reports to pin it here.'
                : mode === 'my'
                  ? 'Custom reports you create will appear in this list.'
                  : 'Try clearing your search or category filter.'}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {items.map((rep) => {
            const legacyRoute = CATEGORY_TO_LEGACY_ROUTE[rep.category];
            return (
              <Card key={rep.id} className="flex flex-col justify-between">
                <CardHeader className="space-y-2 pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs font-semibold text-primary">
                          {rep.code}
                        </span>
                        <Badge variant="outline" className="text-[10px]">
                          {REPORT_CATEGORY_LABELS[rep.category] ?? rep.category}
                        </Badge>
                        <Badge variant="secondary" className="text-[10px]">
                          {rep.reportType.toUpperCase()}
                        </Badge>
                        {rep.isConfidential ? (
                          <Badge variant="warning" className="text-[10px]">
                            <Lock className="mr-1 h-2.5 w-2.5" aria-hidden="true" />
                            Confidential
                          </Badge>
                        ) : null}
                      </div>
                      <CardTitle className="text-base leading-snug">{rep.name}</CardTitle>
                    </div>

                    <button
                      type="button"
                      onClick={() => favoriteMutation.mutate(rep.id)}
                      aria-label={rep.isFavorite ? 'Remove favorite' : 'Add favorite'}
                      className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-amber-500"
                    >
                      <Star
                        className={`h-4 w-4 ${
                          rep.isFavorite ? 'fill-amber-400 text-amber-500' : ''
                        }`}
                      />
                    </button>
                  </div>
                  <CardDescription className="line-clamp-2 text-xs">
                    {rep.description ?? 'Operational analytics and reporting dataset.'}
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-3 pt-0">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>{rep.availableColumns.length} columns</span>
                    <span>{rep.executionCount} runs</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button asChild size="sm" className="flex-1">
                      <Link to={`/reports/view/${rep.id}`}>
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        Run Report
                      </Link>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setInspecting(rep)}
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      Metadata
                    </Button>
                    <Button asChild variant="outline" size="sm" title="Use as Builder Template">
                      <Link to={`/reports/builder?templateId=${rep.id}`}>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </Button>
                    {legacyRoute ? (
                      <Button asChild variant="ghost" size="sm">
                        <Link to={legacyRoute}>Module</Link>
                      </Button>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Report Metadata Inspection Modal */}
      <Dialog open={Boolean(inspecting)} onOpenChange={(o) => !o && setInspecting(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{inspecting?.name}</DialogTitle>
            <DialogDescription>
              <span className="font-mono">{inspecting?.code}</span> •{' '}
              {inspecting ? REPORT_CATEGORY_LABELS[inspecting.category] : ''} • Status:{' '}
              {inspecting?.isActive ? 'ACTIVE' : 'INACTIVE'}
            </DialogDescription>
          </DialogHeader>

          {inspecting ? (
            <div className="space-y-4 text-sm">
              <p className="text-muted-foreground">{inspecting.description}</p>

              <div>
                <p className="mb-1.5 text-xs font-semibold uppercase text-muted-foreground">
                  Required Permissions
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {inspecting.requiredPermissions.map((p) => (
                    <Badge key={p} variant="outline" className="font-mono text-xs">
                      {p}
                    </Badge>
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-xs font-semibold uppercase text-muted-foreground">
                  Available Filters ({inspecting.availableFilters.length})
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {inspecting.availableFilters.map((f) => (
                    <Badge key={f} variant="secondary" className="text-xs">
                      {f}
                    </Badge>
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-xs font-semibold uppercase text-muted-foreground">
                  Available Columns ({inspecting.availableColumns.length})
                </p>
                <div className="grid gap-1.5 rounded-md border border-border p-3 sm:grid-cols-2">
                  {inspecting.availableColumns.map((c) => (
                    <div key={c.key} className="flex items-center justify-between text-xs">
                      <span className="font-medium">{c.header}</span>
                      <span className="font-mono text-muted-foreground">{c.format ?? 'text'}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setInspecting(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
