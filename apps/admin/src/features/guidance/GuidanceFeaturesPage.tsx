import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { GUIDANCE_VERIFICATION_STATUSES, type GuidanceFeatureItem } from '@revotek/shared';
import { Eye, Sparkles } from 'lucide-react';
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
import { GuidanceVerificationBadge } from './components/GuidanceVerificationBadge';
import { guidanceApi } from './guidance.api';

export function GuidanceFeaturesPage() {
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
    implementationStatus: 'all',
  });
  const [selected, setSelected] = React.useState<GuidanceFeatureItem | null>(null);

  const modulesQuery = useQuery({
    queryKey: ['guidance', 'modules'],
    queryFn: guidanceApi.listModules,
  });

  const featuresQuery = useQuery({
    queryKey: ['guidance', 'features', queryState, filterValues],
    queryFn: () =>
      guidanceApi.listFeatures({
        page: queryState.page,
        pageSize: queryState.pageSize,
        search: queryState.search || undefined,
        moduleSlug:
          typeof filterValues.moduleSlug === 'string' && filterValues.moduleSlug !== 'all'
            ? filterValues.moduleSlug
            : undefined,
        implementationStatus:
          typeof filterValues.implementationStatus === 'string' &&
          filterValues.implementationStatus !== 'all'
            ? filterValues.implementationStatus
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
        key: 'implementationStatus',
        label: 'Verification Status',
        type: 'select',
        options: GUIDANCE_VERIFICATION_STATUSES.map((s) => ({ label: s.replace(/_/g, ' '), value: s })),
      },
    ],
    [modulesQuery.data],
  );

  const columns: DataTableColumn<GuidanceFeatureItem>[] = [
    {
      key: 'name',
      header: 'Feature / Function',
      render: (row) => (
        <div>
          <p className="font-semibold">{row.name}</p>
          <code className="text-[11px] text-muted-foreground">{row.featureCode}</code>
        </div>
      ),
    },
    {
      key: 'moduleName',
      header: 'Module',
      render: (row) => <Badge variant="secondary">{row.moduleName}</Badge>,
    },
    {
      key: 'apiEndpoint',
      header: 'API & Permissions',
      render: (row) => (
        <div className="space-y-1 text-xs">
          {row.apiEndpoint && <code className="block text-[11px]">{row.apiEndpoint}</code>}
          <div className="flex flex-wrap gap-1">
            {row.requiredPermissions.map((p) => (
              <Badge key={p} variant="outline" className="text-[10px]">
                {p}
              </Badge>
            ))}
          </div>
        </div>
      ),
    },
    {
      key: 'implementationStatus',
      header: 'Verification',
      render: (row) => <GuidanceVerificationBadge status={row.implementationStatus} />,
    },
    {
      key: 'actions',
      header: 'Inspect',
      render: (row) => (
        <Button size="sm" variant="outline" onClick={() => setSelected(row)}>
          <Eye className="mr-1.5 h-3.5 w-3.5" /> View
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Feature & Function Guide"
        description="Explore verified ERP capabilities — business use case, step-by-step usage, permissions, API endpoints, error scenarios & cross-module effects."
      />

      <DataTable
        data={featuresQuery.data?.items ?? []}
        columns={columns}
        isLoading={featuresQuery.isLoading}
        isFetching={featuresQuery.isFetching}
        isError={featuresQuery.isError}
        errorMessage="Unable to load features guide."
        onRetry={() => featuresQuery.refetch()}
        searchPlaceholder="Search feature name, feature code, or API route..."
        filterConfig={filterConfig}
        filterValues={filterValues}
        onFilterValuesChange={(next) => {
          setFilterValues(next);
          setQueryState((p) => ({ ...p, page: 1 }));
        }}
        totalItems={featuresQuery.data?.pagination?.totalItems ?? 0}
        queryState={queryState}
        onQueryChange={setQueryState}
      />

      <Dialog open={Boolean(selected)} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
          {selected && (
            <>
              <DialogHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary">{selected.moduleName}</Badge>
                  <GuidanceVerificationBadge status={selected.implementationStatus} />
                </div>
                <DialogTitle className="mt-2 flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-primary" /> {selected.name}
                </DialogTitle>
                <DialogDescription>{selected.purpose}</DialogDescription>
              </DialogHeader>
              <div className="space-y-4 text-sm">
                <div className="rounded-lg border p-3">
                  <p className="text-xs font-semibold uppercase text-muted-foreground">Business Use Case</p>
                  <p className="mt-1">{selected.businessUseCase}</p>
                </div>
                <div className="rounded-lg border p-3">
                  <p className="text-xs font-semibold uppercase text-muted-foreground">How To Use</p>
                  <ol className="mt-1 list-decimal space-y-1 pl-5 text-xs">
                    {selected.howToUseSteps.map((s, idx) => (
                      <li key={idx}>{s}</li>
                    ))}
                  </ol>
                </div>
                {(selected.dbOperationsText || selected.crossModuleEffectsText) && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {selected.dbOperationsText && (
                      <div className="rounded-lg border p-3 text-xs">
                        <p className="font-semibold uppercase text-muted-foreground">Database Impact</p>
                        <p className="mt-1">{selected.dbOperationsText}</p>
                      </div>
                    )}
                    {selected.crossModuleEffectsText && (
                      <div className="rounded-lg border p-3 text-xs">
                        <p className="font-semibold uppercase text-muted-foreground">Cross-Module Effects</p>
                        <p className="mt-1">{selected.crossModuleEffectsText}</p>
                      </div>
                    )}
                  </div>
                )}
                {selected.errorScenariosText && (
                  <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs">
                    <p className="font-semibold uppercase text-amber-800 dark:text-amber-300">
                      Error Scenarios
                    </p>
                    <p className="mt-1">{selected.errorScenariosText}</p>
                  </div>
                )}
                <div className="rounded-lg bg-muted/40 p-3 text-xs">
                  {selected.apiEndpoint && (
                    <p>
                      <span className="font-semibold">API: </span>
                      <code>{selected.apiEndpoint}</code>
                    </p>
                  )}
                  {selected.frontendComponent && (
                    <p className="mt-1">
                      <span className="font-semibold">UI Component: </span>
                      <code>{selected.frontendComponent}</code>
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
