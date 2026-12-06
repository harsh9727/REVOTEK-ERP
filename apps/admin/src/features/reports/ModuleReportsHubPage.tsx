import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  REPORT_CATEGORY_LABELS,
  type ReportCategory,
  type ReportDefinitionItem,
} from '@revotek/shared';
import { ArrowRight, FileBarChart2, Lock, Play } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ErrorState, PageHeader, PageLoadingState } from '@/components/shared/StateViews';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { apiGet } from '@/lib/api/client';

export function ModuleReportsHubPage({ category }: { category: ReportCategory }) {
  const label = REPORT_CATEGORY_LABELS[category] ?? category.toUpperCase();

  const listQuery = useQuery({
    queryKey: ['reports', 'library', 'category', category],
    queryFn: () =>
      apiGet<ReportDefinitionItem[]>('/reports/library', {
        category,
        pageSize: 100,
      }),
  });

  if (listQuery.isLoading) {
    return <PageLoadingState rows={6} />;
  }

  if (listQuery.isError) {
    return (
      <ErrorState
        message={listQuery.error?.message ?? 'Failed to load module reports'}
        onRetry={() => void listQuery.refetch()}
      />
    );
  }

  const reports = listQuery.data?.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${label}`}
        description={`Browse and execute live ${label.toLowerCase()} with global filters, exports, and drill-down records.`}
        actions={
          <Button asChild variant="outline">
            <Link to="/reports/library">
              Full Report Library
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </Button>
        }
      />

      {reports.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <FileBarChart2 className="mb-3 h-10 w-10 text-muted-foreground/60" />
            <p className="text-sm font-medium text-foreground">
              No reports available in {label}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Check your module read permissions or create a custom report.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {reports.map((rep) => (
            <Card key={rep.id} className="flex flex-col justify-between">
              <CardHeader className="space-y-2 pb-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-[11px] font-medium text-muted-foreground">
                    {rep.code}
                  </span>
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
                <CardTitle className="text-base">{rep.name}</CardTitle>
                <CardDescription className="text-xs">
                  {rep.description ?? 'Live database report with filter presets and export options.'}
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-0">
                <div className="mb-3 flex items-center justify-between text-xs text-muted-foreground">
                  <span>{rep.availableColumns.length} columns</span>
                  <span>{rep.executionCount} runs</span>
                </div>
                <Button asChild size="sm" className="w-full">
                  <Link to={`/reports/view/${rep.id}`}>
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    Run Report
                  </Link>
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
