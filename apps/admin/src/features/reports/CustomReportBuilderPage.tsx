import * as React from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  REPORT_AGGREGATIONS,
  REPORT_CATEGORIES,
  REPORT_CATEGORY_LABELS,
  REPORT_FILTER_OPERATORS,
  REPORT_VISIBILITIES,
  type BuilderDataSourceMeta,
  type CustomReportColumnConfig,
  type CustomReportDefinition,
  type ReportAggregation,
  type ReportCategory,
  type ReportDefinitionItem,
  type ReportExecuteResponse,
  type ReportFilterCondition,
  type ReportFilterGroup,
  type ReportVisibility,
} from '@revotek/shared';
import {
  ArrowDown,
  ArrowUp,
  Play,
  Plus,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { ErrorState, PageHeader, PageLoadingState } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { apiGet, apiPatch, apiPost } from '@/lib/api/client';

type PreviewRow = Record<string, unknown> & { id: string };

export function CustomReportBuilderPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const editId = searchParams.get('editId');
  const templateId = searchParams.get('templateId');
  const { toast } = useToast();

  const [name, setName] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [category, setCategory] = React.useState<ReportCategory>('custom');
  const [visibility, setVisibility] = React.useState<ReportVisibility>('private');
  const [isTemplate, setIsTemplate] = React.useState(false);
  const [isConfidential, setIsConfidential] = React.useState(false);

  const [selectedSourceKey, setSelectedSourceKey] = React.useState<string>('');
  const [columnsConfig, setColumnsConfig] = React.useState<CustomReportColumnConfig[]>([]);
  const [groupBy, setGroupBy] = React.useState<string>('none');
  const [groupByMonthField, setGroupByMonthField] = React.useState<string>('none');
  const [includeGrandTotals, setIncludeGrandTotals] = React.useState(true);
  const [filterGroup, setFilterGroup] = React.useState<ReportFilterGroup>({
    conjunction: 'AND',
    conditions: [],
  });

  const [previewData, setPreviewData] = React.useState<Omit<ReportExecuteResponse, 'report'> | null>(null);

  const sourcesQuery = useQuery({
    queryKey: ['reports', 'builder', 'sources'],
    queryFn: () => apiGet<BuilderDataSourceMeta[]>('/reports/builder/sources'),
  });

  const existingQuery = useQuery({
    queryKey: ['reports', 'builder', 'existing', editId || templateId],
    enabled: Boolean(editId || templateId),
    queryFn: () => apiGet<ReportDefinitionItem>(`/reports/library/${editId || templateId}`),
  });

  const sources = React.useMemo(
    () => sourcesQuery.data?.data ?? [],
    [sourcesQuery.data?.data],
  );
  const activeSource = sources.find((s) => s.key === selectedSourceKey) ?? sources[0];

  const initColumnsFromSource = React.useCallback((src: BuilderDataSourceMeta) => {
    setSelectedSourceKey(src.key);
    setColumnsConfig(
      src.fields.map((f, idx) => ({
        field: f.key,
        label: f.label,
        format: f.format,
        visible: idx < 6,
        aggregation: f.aggregatable ? 'sum' : 'none',
        order: idx,
      })),
    );
    setGroupBy('none');
    setGroupByMonthField('none');
    setFilterGroup({ conjunction: 'AND', conditions: [] });
  }, []);

  React.useEffect(() => {
    if (existingQuery.data?.data) {
      const rep = existingQuery.data.data;
      setName(editId ? rep.name : `${rep.name} (From Template)`);
      setDescription(rep.description ?? '');
      setCategory(rep.category);
      setVisibility(rep.visibility);
      setIsTemplate(editId ? rep.isTemplate : false);
      setIsConfidential(rep.isConfidential);
      if (rep.definitionJson) {
        setSelectedSourceKey(rep.definitionJson.dataSourceKey);
        setColumnsConfig(rep.definitionJson.columns);
        setGroupBy(rep.definitionJson.groupBy ?? 'none');
        setGroupByMonthField(rep.definitionJson.groupByMonthField ?? 'none');
        setIncludeGrandTotals(rep.definitionJson.includeGrandTotals);
        if (rep.definitionJson.filterGroup) {
          setFilterGroup(rep.definitionJson.filterGroup);
        }
        return;
      }
    }
    if (!selectedSourceKey && sources.length > 0 && sources[0]) {
      initColumnsFromSource(sources[0]);
    }
  }, [existingQuery.data, editId, selectedSourceKey, sources, initColumnsFromSource]);

  const buildDefinitionPayload = (): CustomReportDefinition => {
    const visibleCols = columnsConfig.filter((c) => c.visible);
    return {
      dataSourceKey: selectedSourceKey,
      joins: [],
      columns: visibleCols.length > 0 ? columnsConfig : columnsConfig.slice(0, 1).map((c) => ({ ...c, visible: true })),
      filterGroup: filterGroup.conditions.length > 0 ? filterGroup : undefined,
      groupBy: groupBy === 'none' ? null : groupBy,
      groupByMonthField: groupByMonthField === 'none' ? null : groupByMonthField,
      includeSubtotals: false,
      includeGrandTotals,
      defaultSortOrder: 'desc',
    };
  };

  const previewMutation = useMutation({
    mutationFn: () =>
      apiPost<Omit<ReportExecuteResponse, 'report'>>('/reports/builder/preview', {
        definition: buildDefinitionPayload(),
        executeInput: { page: 1, pageSize: 25, sortOrder: 'desc' },
      }),
    onSuccess: (res) => {
      setPreviewData(res.data);
      toast.success('Preview refreshed', `${res.data.pagination.totalItems} records evaluated.`);
    },
    onError: (err) => {
      toast.error('Preview failed', err.message);
    },
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        name: name.trim(),
        description: description.trim() || undefined,
        category,
        reportType: groupBy !== 'none' || groupByMonthField !== 'none' ? 'summary' : 'custom',
        isTemplate,
        visibility,
        isConfidential,
        definition: buildDefinitionPayload(),
      };
      if (editId) {
        return apiPatch<ReportDefinitionItem>(`/reports/library/${editId}`, payload);
      }
      return apiPost<ReportDefinitionItem>('/reports/library', payload);
    },
    onSuccess: (res) => {
      toast.success(editId ? 'Custom report updated' : 'Custom report saved');
      navigate(`/reports/view/${res.data.id}`);
    },
    onError: (err) => {
      toast.error('Failed to save report', err.message);
    },
  });

  const moveColumn = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= columnsConfig.length) return;
    const copy = [...columnsConfig];
    const tmp = copy[idx]!;
    copy[idx] = copy[nextIdx]!;
    copy[nextIdx] = tmp;
    setColumnsConfig(copy.map((c, i) => ({ ...c, order: i })));
  };

  const updateColumn = (idx: number, patch: Partial<CustomReportColumnConfig>) => {
    setColumnsConfig((prev) => prev.map((c, i) => (i === idx ? { ...c, ...patch } : c)));
  };

  if (sourcesQuery.isLoading) {
    return <PageLoadingState rows={6} />;
  }

  if (sourcesQuery.isError) {
    return (
      <ErrorState
        message={sourcesQuery.error?.message ?? 'Unable to load builder data sources'}
        onRetry={() => void sourcesQuery.refetch()}
      />
    );
  }

  const previewRows: PreviewRow[] = (previewData?.rows ?? []).map((r, i) => ({
    ...r,
    id: typeof r.id === 'string' && r.id ? r.id : `prev-${i}`,
  }));

  const previewColumns: DataTableColumn<PreviewRow>[] = (previewData?.columns ?? []).map((col) => ({
    key: col.key,
    header: col.header,
    exportValue: (r) => String(r[col.key] ?? ''),
    render: (r) => <span>{String(r[col.key] ?? '—')}</span>,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title={editId ? 'Edit Custom Report' : 'No-Code Custom Report Builder'}
        description="Select a permission-approved ERP data source, configure columns, filters, and groupings with live preview."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={!selectedSourceKey || previewMutation.isPending}
              onClick={() => previewMutation.mutate()}
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              {previewMutation.isPending ? 'Running Preview...' : 'Run Live Preview'}
            </Button>
            <Button
              type="button"
              disabled={name.trim().length < 3 || !selectedSourceKey || saveMutation.isPending}
              onClick={() => saveMutation.mutate()}
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              {saveMutation.isPending ? 'Saving...' : editId ? 'Update Report' : 'Save Report'}
            </Button>
          </div>
        }
      />

      {/* Step 1: Details & Data Source */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">1. Report Details &amp; Access</CardTitle>
            <CardDescription>Configure report naming, category, and sharing visibility.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Report Name *</label>
              <Input
                placeholder="e.g. Monthly Service SLA Performance by Customer"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Description</label>
              <Input
                placeholder="Purpose of this custom report..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-xs font-medium">Category</label>
                <Select value={category} onValueChange={(v) => setCategory(v as ReportCategory)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {REPORT_CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {REPORT_CATEGORY_LABELS[c]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Visibility</label>
                <Select value={visibility} onValueChange={(v) => setVisibility(v as ReportVisibility)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {REPORT_VISIBILITIES.map((v) => (
                      <SelectItem key={v} value={v}>
                        {v.toUpperCase()}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex flex-wrap gap-6 pt-1">
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <Checkbox
                  checked={includeGrandTotals}
                  onCheckedChange={(c) => setIncludeGrandTotals(Boolean(c))}
                />
                Show Grand Totals
              </label>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <Checkbox checked={isTemplate} onCheckedChange={(c) => setIsTemplate(Boolean(c))} />
                Save as Reusable Template
              </label>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <Checkbox
                  checked={isConfidential}
                  onCheckedChange={(c) => setIsConfidential(Boolean(c))}
                />
                Mark Confidential
              </label>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">2. Data Source &amp; Grouping</CardTitle>
            <CardDescription>
              Zero raw SQL — backed strictly by schema-validated, RBAC-scoped ERP sources.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">ERP Data Source</label>
              <Select
                value={selectedSourceKey}
                onValueChange={(val) => {
                  const found = sources.find((s) => s.key === val);
                  if (found) initColumnsFromSource(found);
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Choose data source..." />
                </SelectTrigger>
                <SelectContent>
                  {sources.map((s) => (
                    <SelectItem key={s.key} value={s.key}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {activeSource ? (
              <div className="rounded-md border border-border bg-muted/30 p-3 text-xs space-y-1">
                <p className="text-muted-foreground">{activeSource.description}</p>
                <div className="flex flex-wrap gap-1 pt-1">
                  {activeSource.requiredPermissions.map((p) => (
                    <Badge key={p} variant="outline" className="font-mono text-[10px]">
                      {p}
                    </Badge>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-xs font-medium">Group Rows By Field</label>
                <Select value={groupBy} onValueChange={setGroupBy}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No Grouping (Detailed Rows)</SelectItem>
                    {(activeSource?.fields ?? [])
                      .filter((f) => f.groupable)
                      .map((f) => (
                        <SelectItem key={f.key} value={f.key}>
                          {f.label}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Or Group By Month (YYYY-MM)</label>
                <Select value={groupByMonthField} onValueChange={setGroupByMonthField}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None</SelectItem>
                    {(activeSource?.fields ?? [])
                      .filter((f) => f.type === 'date')
                      .map((f) => (
                        <SelectItem key={f.key} value={f.key}>
                          {f.label}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Step 3: Columns & Aggregations */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">3. Columns, Labels &amp; Aggregations</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {columnsConfig.map((col, idx) => (
            <div
              key={col.field}
              className="flex flex-wrap items-center gap-2 rounded-md border border-border px-3 py-2"
            >
              <Checkbox
                checked={col.visible}
                onCheckedChange={(c) => updateColumn(idx, { visible: Boolean(c) })}
              />
              <span className="w-40 text-xs font-mono text-muted-foreground">{col.field}</span>
              <Input
                className="h-8 w-52 text-xs"
                value={col.label}
                onChange={(e) => updateColumn(idx, { label: e.target.value })}
              />
              <Select
                value={col.aggregation}
                onValueChange={(v) => updateColumn(idx, { aggregation: v as ReportAggregation })}
              >
                <SelectTrigger className="h-8 w-32 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {REPORT_AGGREGATIONS.map((agg) => (
                    <SelectItem key={agg} value={agg}>
                      {agg.toUpperCase()}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="ml-auto flex gap-1">
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7"
                  onClick={() => moveColumn(idx, -1)}
                  aria-label="Move column up"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7"
                  onClick={() => moveColumn(idx, 1)}
                  aria-label="Move column down"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Step 4: Filter Conditions */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base">4. Built-In Filter Conditions</CardTitle>
            <div className="flex items-center gap-2">
              <Select
                value={filterGroup.conjunction}
                onValueChange={(v) =>
                  setFilterGroup((prev) => ({ ...prev, conjunction: v as 'AND' | 'OR' }))
                }
              >
                <SelectTrigger className="h-8 w-36 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="AND">Match ALL (AND)</SelectItem>
                  <SelectItem value="OR">Match ANY (OR)</SelectItem>
                </SelectContent>
              </Select>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  const first = activeSource?.fields[0]?.key ?? 'status';
                  setFilterGroup((prev) => ({
                    ...prev,
                    conditions: [...prev.conditions, { field: first, operator: 'contains', value: '' }],
                  }));
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                Add Condition
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-2">
          {filterGroup.conditions.length === 0 ? (
            <p className="text-xs text-muted-foreground">No default filter rules attached.</p>
          ) : (
            filterGroup.conditions.map((cond, idx) => (
              <div key={idx} className="flex flex-wrap items-center gap-2">
                <Select
                  value={cond.field}
                  onValueChange={(val) =>
                    setFilterGroup((prev) => ({
                      ...prev,
                      conditions: prev.conditions.map((c, i) => (i === idx ? { ...c, field: val } : c)),
                    }))
                  }
                >
                  <SelectTrigger className="h-8 w-44 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(activeSource?.fields ?? []).map((f) => (
                      <SelectItem key={f.key} value={f.key}>
                        {f.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select
                  value={cond.operator}
                  onValueChange={(val) =>
                    setFilterGroup((prev) => ({
                      ...prev,
                      conditions: prev.conditions.map((c, i) =>
                        i === idx
                          ? { ...c, operator: val as ReportFilterCondition['operator'] }
                          : c,
                      ),
                    }))
                  }
                >
                  <SelectTrigger className="h-8 w-40 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {REPORT_FILTER_OPERATORS.map((op) => (
                      <SelectItem key={op} value={op}>
                        {op}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input
                  className="h-8 w-44 text-xs"
                  placeholder="Value"
                  value={String(cond.value ?? '')}
                  onChange={(e) =>
                    setFilterGroup((prev) => ({
                      ...prev,
                      conditions: prev.conditions.map((c, i) =>
                        i === idx ? { ...c, value: e.target.value } : c,
                      ),
                    }))
                  }
                />
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8 text-destructive"
                  onClick={() =>
                    setFilterGroup((prev) => ({
                      ...prev,
                      conditions: prev.conditions.filter((_, i) => i !== idx),
                    }))
                  }
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Step 5: Live Preview */}
      {previewData ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Sparkles className="h-4 w-4 text-primary" />
              Live Preview ({previewData.pagination.totalItems} matching records)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <DataTable
              data={previewRows}
              columns={previewColumns}
              exportFilename="custom-report-preview"
              emptyTitle="No matching preview rows"
              emptyDescription="Try loosening your filter rules."
            />
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
