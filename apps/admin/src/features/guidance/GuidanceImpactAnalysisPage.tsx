import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  GUIDANCE_IMPACT_LEVELS,
  GUIDANCE_OPERATION_TYPES,
  type GuidanceImpactRuleItem,
} from '@revotek/shared';
import { CheckCircle2, Eye, RotateCcw, ShieldAlert } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import {
  DataTable,
  type DataTableColumn,
  type DataTableQueryState,
  type FilterFieldConfig,
  type FilterValuesMap,
} from '@/components/shared/DataTable';
import { PageHeader } from '@/components/shared/StateViews';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  GuidanceImpactBadge,
  GuidanceVerificationBadge,
} from './components/GuidanceVerificationBadge';
import { guidanceApi } from './guidance.api';

export function GuidanceImpactAnalysisPage() {
  const [searchParams] = useSearchParams();
  const [queryState, setQueryState] = React.useState<DataTableQueryState>({
    page: 1,
    pageSize: 25,
    search: searchParams.get('search') ?? '',
    status: 'all',
    fromDate: '',
    toDate: '',
    sortOrder: 'asc',
  });
  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({
    moduleSlug: searchParams.get('moduleSlug') ?? 'all',
    operationType: 'all',
    overallImpactLevel: 'all',
  });
  const [selected, setSelected] = React.useState<GuidanceImpactRuleItem | null>(null);

  const modulesQuery = useQuery({
    queryKey: ['guidance', 'modules'],
    queryFn: guidanceApi.listModules,
  });

  const impactsQuery = useQuery({
    queryKey: ['guidance', 'impacts', queryState, filterValues],
    queryFn: () =>
      guidanceApi.listImpactRules({
        page: queryState.page,
        pageSize: queryState.pageSize,
        search: queryState.search || undefined,
        moduleSlug:
          typeof filterValues.moduleSlug === 'string' && filterValues.moduleSlug !== 'all'
            ? filterValues.moduleSlug
            : undefined,
        operationType:
          typeof filterValues.operationType === 'string' && filterValues.operationType !== 'all'
            ? filterValues.operationType
            : undefined,
        overallImpactLevel:
          typeof filterValues.overallImpactLevel === 'string' &&
          filterValues.overallImpactLevel !== 'all'
            ? filterValues.overallImpactLevel
            : undefined,
      }),
  });

  const filterConfig: FilterFieldConfig[] = React.useMemo(
    () => [
      {
        key: 'moduleSlug',
        label: 'Module',
        type: 'select',
        options: (modulesQuery.data ?? []).map((m) => ({ label: m.name, value: m.slug })),
      },
      {
        key: 'operationType',
        label: 'Operation Type',
        type: 'select',
        options: GUIDANCE_OPERATION_TYPES.map((op) => ({ label: op.replace('_', ' '), value: op })),
      },
      {
        key: 'overallImpactLevel',
        label: 'Impact Severity',
        type: 'select',
        options: GUIDANCE_IMPACT_LEVELS.map((lvl) => ({ label: lvl.toUpperCase(), value: lvl })),
      },
    ],
    [modulesQuery.data],
  );

  const columns: DataTableColumn<GuidanceImpactRuleItem>[] = [
    {
      key: 'operationTitle',
      header: 'Operation',
      render: (row) => (
        <div>
          <p className="font-semibold">{row.operationTitle}</p>
          <Badge variant="outline" className="mt-1 text-[10px] uppercase">
            {row.operationType.replace('_', ' ')}
          </Badge>
        </div>
      ),
    },
    {
      key: 'moduleName',
      header: 'Source Module',
      render: (row) => <Badge variant="secondary">{row.moduleName}</Badge>,
    },
    {
      key: 'overallImpactLevel',
      header: 'Impact Level',
      render: (row) => <GuidanceImpactBadge level={row.overallImpactLevel} />,
    },
    {
      key: 'isReversible',
      header: 'Reversible?',
      render: (row) =>
        row.isReversible ? (
          <Badge className="bg-emerald-600 text-white">Reversible</Badge>
        ) : (
          <Badge variant="destructive">Irreversible</Badge>
        ),
    },
    {
      key: 'currentModuleChanges',
      header: 'What Happens',
      render: (row) => (
        <p className="line-clamp-2 max-w-md text-xs text-muted-foreground">
          {row.currentModuleChanges}
        </p>
      ),
    },
    {
      key: 'actions',
      header: 'Inspect',
      render: (row) => (
        <Button size="sm" variant="outline" onClick={() => setSelected(row)}>
          <Eye className="mr-1.5 h-3.5 w-3.5" /> Matrix
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Operation-Wise Impact Analysis"
        description="Inspect what happens in the current module, database tables, notifications, reports, and other ERP modules when you Create, Approve, Archive, Renew, or Delete."
      />

      <DataTable
        data={impactsQuery.data?.items ?? []}
        columns={columns}
        isLoading={impactsQuery.isLoading}
        isFetching={impactsQuery.isFetching}
        isError={impactsQuery.isError}
        errorMessage="Unable to load impact rules."
        onRetry={() => impactsQuery.refetch()}
        searchPlaceholder="Search operation (e.g. Create AMC, Approve Leave, Archive Customer)..."
        filterConfig={filterConfig}
        filterValues={filterValues}
        onFilterValuesChange={(next) => {
          setFilterValues(next);
          setQueryState((p) => ({ ...p, page: 1 }));
        }}
        totalItems={impactsQuery.data?.pagination?.totalItems ?? 0}
        queryState={queryState}
        onQueryChange={setQueryState}
        exportFilename="revotek-impact-analysis"
      />

      <Dialog open={Boolean(selected)} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent className="max-h-[85vh] max-w-3xl overflow-y-auto">
          {selected && (
            <>
              <DialogHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary">{selected.moduleName}</Badge>
                  <GuidanceImpactBadge level={selected.overallImpactLevel} />
                  <GuidanceVerificationBadge status={selected.verificationStatus} />
                </div>
                <DialogTitle className="mt-2 flex items-center gap-2">
                  <ShieldAlert className="h-5 w-5 text-primary" /> {selected.operationTitle}
                </DialogTitle>
                <DialogDescription>{selected.currentModuleChanges}</DialogDescription>
              </DialogHeader>

              <div className="space-y-4 text-sm">
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase text-muted-foreground">
                    Module-by-Module Impact Classification
                  </p>
                  <div className="space-y-2">
                    {selected.affectedModules.map((mod, idx) => (
                      <div
                        key={idx}
                        className="flex flex-col gap-1.5 rounded-lg border p-3 sm:flex-row sm:items-start sm:justify-between"
                      >
                        <div>
                          <p className="text-xs font-semibold">{mod.moduleName}</p>
                          <p className="mt-0.5 text-xs text-muted-foreground">{mod.detail}</p>
                        </div>
                        <div className="shrink-0">
                          <GuidanceImpactBadge level={mod.impactLevel} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border p-3 text-xs">
                    <p className="font-semibold uppercase text-muted-foreground">Affected DB Tables</p>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {selected.affectedDbTables.map((t) => (
                        <code key={t} className="rounded bg-muted px-1.5 py-0.5 text-[11px]">
                          {t}
                        </code>
                      ))}
                    </div>
                  </div>
                  <div className="rounded-lg border p-3 text-xs">
                    <p className="font-semibold uppercase text-muted-foreground">Required Permissions</p>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {selected.requiredPermissions.map((p) => (
                        <Badge key={p} variant="outline">
                          {p}
                        </Badge>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="rounded-lg border p-3 text-xs">
                  <p className="flex items-center gap-1.5 font-semibold uppercase text-muted-foreground">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Historical Audit & Preservation
                  </p>
                  <p className="mt-1">{selected.historicalRecordBehavior}</p>
                  {selected.restrictionsText && (
                    <p className="mt-1.5 text-amber-800 dark:text-amber-300">
                      <span className="font-semibold">Restrictions: </span>
                      {selected.restrictionsText}
                    </p>
                  )}
                </div>

                <div className="rounded-lg bg-muted/40 p-3 text-xs">
                  <p className="flex items-center gap-1.5 font-semibold">
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reversibility: {selected.isReversible ? 'Reversible' : 'Non-Reversible / Locked'}
                  </p>
                  {selected.reversalInstructions && (
                    <p className="mt-1 text-muted-foreground">{selected.reversalInstructions}</p>
                  )}
                  {selected.failureHandlingText && (
                    <p className="mt-1 text-muted-foreground">
                      <span className="font-semibold">On Failure: </span>
                      {selected.failureHandlingText}
                    </p>
                  )}
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
