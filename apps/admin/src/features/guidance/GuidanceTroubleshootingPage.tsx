import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Search, UserCheck, Wrench } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { EmptyState, ErrorState, PageLoadingState } from '@/components/shared/StateViews';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { guidanceApi } from './guidance.api';

export function GuidanceTroubleshootingPage() {
  const [searchParams] = useSearchParams();
  const [search, setSearch] = React.useState(searchParams.get('search') ?? '');
  const [moduleSlug, setModuleSlug] = React.useState(searchParams.get('moduleSlug') ?? 'all');

  const modulesQuery = useQuery({
    queryKey: ['guidance', 'modules'],
    queryFn: guidanceApi.listModules,
  });

  const tsQuery = useQuery({
    queryKey: ['guidance', 'troubleshooting', moduleSlug, search],
    queryFn: () =>
      guidanceApi.listFaqs({
        entryKind: 'troubleshooting',
        moduleSlug: moduleSlug !== 'all' ? moduleSlug : undefined,
        search: search.trim() || undefined,
        page: 1,
        pageSize: 100,
      }),
  });

  if (tsQuery.isLoading) return <PageLoadingState rows={5} />;
  if (tsQuery.isError || !tsQuery.data) {
    return (
      <ErrorState
        message="Unable to load troubleshooting guides."
        onRetry={() => tsQuery.refetch()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
          <Wrench className="h-6 w-6 text-primary" /> Troubleshooting & Common Errors
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Practical diagnostics for common ERP blocks — disabled buttons, permission errors, masked KYC fields, stock locks, and legal holds.
        </p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Describe error or symptom (e.g. insufficient stock, disabled, masked PAN)..."
            className="pl-9"
          />
        </div>
        <Select value={moduleSlug} onValueChange={setModuleSlug}>
          <SelectTrigger className="w-full sm:w-64">
            <SelectValue placeholder="All Modules" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Modules</SelectItem>
            {(modulesQuery.data ?? []).map((m) => (
              <SelectItem key={m.slug} value={m.slug}>
                {m.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {tsQuery.data.items.length === 0 ? (
        <EmptyState
          title="No troubleshooting entries match"
          description="Try fewer keywords or select All Modules."
        />
      ) : (
        <div className="space-y-4">
          {tsQuery.data.items.map((item) => (
            <Card key={item.id}>
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary">{item.moduleName ?? 'General ERP'}</Badge>
                  <Badge variant="outline">{item.category}</Badge>
                </div>
                <CardTitle className="mt-2 text-base">{item.questionOrProblem}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <p className="text-foreground/90">{item.answerOrResolution}</p>

                {item.possibleReason && (
                  <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs">
                    <p className="flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-300">
                      <AlertTriangle className="h-3.5 w-3.5" /> Likely Cause
                    </p>
                    <p className="mt-1">{item.possibleReason}</p>
                  </div>
                )}

                {item.resolutionSteps.length > 0 && (
                  <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-3 text-xs">
                    <p className="flex items-center gap-1.5 font-semibold text-emerald-800 dark:text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Step-by-Step Resolution
                    </p>
                    <ol className="mt-1.5 list-decimal space-y-1 pl-5">
                      {item.resolutionSteps.map((s, idx) => (
                        <li key={idx}>{s}</li>
                      ))}
                    </ol>
                  </div>
                )}

                {item.escalationRole && (
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <UserCheck className="h-3.5 w-3.5 text-primary" />
                    <span>
                      Still blocked? Escalate to: <strong>{item.escalationRole}</strong>
                    </span>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
