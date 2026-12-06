import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { FeatureFlagItem } from '@revotek/shared';
import { ToggleRight } from 'lucide-react';
import { ErrorState, PageHeader, PageLoadingState } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { apiGet, apiPatch } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

export function FeatureManagementPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const canEdit = hasPermission('settings.update');

  const flagsQuery = useQuery({
    queryKey: ['admin', 'features'],
    queryFn: () => apiGet<FeatureFlagItem[]>('/admin/features'),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ key, isEnabled }: { key: string; isEnabled: boolean }) =>
      apiPatch<FeatureFlagItem, { isEnabled: boolean }>(`/admin/features/${key}`, { isEnabled }),
    onSuccess: (res) => {
      toast.success(
        `${res.data.name} ${res.data.isEnabled ? 'enabled' : 'disabled'}`,
        'Feature capability toggle saved and audited.',
      );
      void queryClient.invalidateQueries({ queryKey: ['admin', 'features'] });
    },
    onError: (err) => toast.error('Dependency constraint', err.message),
  });

  if (flagsQuery.isLoading) {
    return <PageLoadingState rows={5} />;
  }

  if (flagsQuery.isError) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Feature Management"
          description="Enable or disable modular ERP capabilities with built-in dependency protection."
        />
        <ErrorState message={flagsQuery.error.message} onRetry={() => void flagsQuery.refetch()} />
      </div>
    );
  }

  const flags = flagsQuery.data?.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Feature Management"
        description="Control Revotek ERP module feature flags with safe dependency checks and full audit logging."
      />

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {flags.map((flag) => (
          <Card key={flag.id}>
            <CardHeader className="pb-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <ToggleRight className="h-4 w-4 text-primary" aria-hidden="true" />
                    {flag.name}
                  </CardTitle>
                  <CardDescription className="mt-0.5 font-mono text-[11px]">
                    {flag.module} • {flag.featureKey}
                  </CardDescription>
                </div>
                <Badge variant={flag.isEnabled ? 'success' : 'secondary'}>
                  {flag.isEnabled ? 'Enabled' : 'Disabled'}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <p className="text-muted-foreground">{flag.description || 'No description.'}</p>

              {flag.dependsOnKeys.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-muted-foreground">Depends on:</span>
                  {flag.dependsOnKeys.map((dep) => (
                    <Badge key={dep} variant="outline" className="font-mono text-[10px]">
                      {dep}
                    </Badge>
                  ))}
                </div>
              ) : null}

              {canEdit ? (
                <Button
                  type="button"
                  size="sm"
                  variant={flag.isEnabled ? 'outline' : 'default'}
                  disabled={toggleMutation.isPending}
                  onClick={() =>
                    toggleMutation.mutate({ key: flag.featureKey, isEnabled: !flag.isEnabled })
                  }
                >
                  {flag.isEnabled ? 'Disable Feature' : 'Enable Feature'}
                </Button>
              ) : null}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
