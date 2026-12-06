import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, GitBranch, Search } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { EmptyState, ErrorState, PageLoadingState } from '@/components/shared/StateViews';
import { Badge } from '@/components/ui/badge';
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

export function GuidanceWorkflowsPage() {
  const [searchParams] = useSearchParams();
  const [search, setSearch] = React.useState(searchParams.get('search') ?? '');
  const [moduleSlug, setModuleSlug] = React.useState(searchParams.get('moduleSlug') ?? 'all');

  const modulesQuery = useQuery({
    queryKey: ['guidance', 'modules'],
    queryFn: guidanceApi.listModules,
  });

  const workflowsQuery = useQuery({
    queryKey: ['guidance', 'workflows', moduleSlug, search],
    queryFn: () =>
      guidanceApi.listWorkflows({
        moduleSlug: moduleSlug !== 'all' ? moduleSlug : undefined,
        search: search.trim() || undefined,
        page: 1,
        pageSize: 50,
      }),
  });

  if (workflowsQuery.isLoading) return <PageLoadingState rows={5} />;
  if (workflowsQuery.isError || !workflowsQuery.data) {
    return (
      <ErrorState
        message="Unable to load workflow guides."
        onRetry={() => workflowsQuery.refetch()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
          <GitBranch className="h-6 w-6 text-primary" /> End-to-End ERP Workflow Guide
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Understand exact sequential approval stages, responsible roles, required permissions, business rules, and operational pitfalls.
        </p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter workflows by name, trigger, or code..."
            className="pl-9"
          />
        </div>
        <Select value={moduleSlug} onValueChange={setModuleSlug}>
          <SelectTrigger className="w-full sm:w-64">
            <SelectValue placeholder="All Modules" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All ERP Modules</SelectItem>
            {(modulesQuery.data ?? []).map((m) => (
              <SelectItem key={m.slug} value={m.slug}>
                {m.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {workflowsQuery.data.items.length === 0 ? (
        <EmptyState title="No workflows found" description="Try adjusting the module filter or search query." />
      ) : (
        <div className="space-y-6">
          {workflowsQuery.data.items.map((wf) => (
            <Card key={wf.id}>
              <CardHeader className="border-b pb-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="secondary">{wf.moduleName}</Badge>
                    <code className="text-xs text-muted-foreground">{wf.workflowCode}</code>
                  </div>
                  <GuidanceVerificationBadge status={wf.implementationStatus} />
                </div>
                <CardTitle className="mt-2 text-lg">{wf.name}</CardTitle>
                <CardDescription>
                  {wf.summary} · <span className="font-medium text-foreground">Trigger:</span>{' '}
                  {wf.triggerEvent}
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-5 pt-5">
                <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
                  {wf.steps.map((step) => (
                    <div
                      key={step.stepOrder}
                      className="flex flex-col justify-between rounded-xl border bg-muted/20 p-3.5"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                            {step.stepOrder}
                          </span>
                          {step.statusAfter && <Badge variant="outline">{step.statusAfter}</Badge>}
                        </div>
                        <p className="mt-2 text-sm font-semibold">{step.title}</p>
                        <p className="mt-1 text-xs text-muted-foreground">{step.actionDescription}</p>
                      </div>
                      <div className="mt-3 border-t pt-2 text-[11px]">
                        <span className="font-semibold">Role: </span>
                        {step.actorRole}
                        {step.permissionCode && (
                          <code className="ml-1 rounded bg-muted px-1 py-0.5">
                            {step.permissionCode}
                          </code>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  {wf.businessRules.length > 0 && (
                    <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3.5 text-xs">
                      <p className="flex items-center gap-1.5 font-semibold text-emerald-800 dark:text-emerald-300">
                        <CheckCircle2 className="h-4 w-4" /> Business Rules
                      </p>
                      <ul className="mt-2 list-disc space-y-1 pl-5">
                        {wf.businessRules.map((rule, i) => (
                          <li key={i}>{rule}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {wf.commonMistakes.length > 0 && (
                    <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs">
                      <p className="flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-300">
                        <AlertTriangle className="h-4 w-4" /> Common Mistakes
                      </p>
                      <ul className="mt-2 list-disc space-y-1 pl-5">
                        {wf.commonMistakes.map((m, i) => (
                          <li key={i}>{m}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
