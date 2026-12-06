import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { type GuidanceModuleRelationshipItem } from '@revotek/shared';
import { Network } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { ErrorState, PageHeader, PageLoadingState } from '@/components/shared/StateViews';
import { Badge } from '@/components/ui/badge';
import { GuidanceModuleGraph } from './components/GuidanceModuleGraph';
import { GuidanceVerificationBadge } from './components/GuidanceVerificationBadge';
import { guidanceApi } from './guidance.api';

export function GuidanceConnectionsPage() {
  const [searchParams] = useSearchParams();
  const [selectedSlug, setSelectedSlug] = React.useState(
    searchParams.get('moduleSlug') ?? 'amc',
  );

  const graphQuery = useQuery({
    queryKey: ['guidance', 'connections'],
    queryFn: () => guidanceApi.getConnections(),
  });

  if (graphQuery.isLoading) return <PageLoadingState rows={6} />;
  if (graphQuery.isError || !graphQuery.data) {
    return (
      <ErrorState
        message="Unable to load Module Connections graph."
        onRetry={() => graphQuery.refetch()}
      />
    );
  }

  const columns: DataTableColumn<GuidanceModuleRelationshipItem>[] = [
    {
      key: 'sourceModuleName',
      header: 'Source -> Target',
      render: (row) => (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <Badge variant="secondary">{row.sourceModuleName}</Badge>
          <span className="font-bold text-muted-foreground">→</span>
          <Badge variant="outline">{row.targetModuleName}</Badge>
        </div>
      ),
    },
    {
      key: 'relationshipLabel',
      header: 'Relationship & Purpose',
      render: (row) => (
        <div>
          <p className="text-xs font-semibold">{row.relationshipLabel}</p>
          <p className="text-xs text-muted-foreground">{row.purpose}</p>
        </div>
      ),
    },
    {
      key: 'dataTransferred',
      header: 'Data Transferred',
      render: (row) => <span className="text-xs text-muted-foreground">{row.dataTransferred}</span>,
    },
    {
      key: 'triggerAction',
      header: 'Trigger',
      render: (row) =>
        row.triggerAction ? (
          <Badge variant="secondary" className="text-[11px]">
            {row.triggerAction}
          </Badge>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        ),
    },
    {
      key: 'verificationStatus',
      header: 'Verified',
      render: (row) => <GuidanceVerificationBadge status={row.verificationStatus} />,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Module Connections & Dependency Map"
        description="Interactive cross-module relationship map grounded in Revotek ERP foreign keys and transactional workflows."
      />

      <GuidanceModuleGraph
        nodes={graphQuery.data.nodes}
        edges={graphQuery.data.edges}
        selectedSlug={selectedSlug}
        onSelectSlug={setSelectedSlug}
      />

      <div className="space-y-3 pt-2">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <Network className="h-4 w-4 text-primary" /> Complete Cross-Module Relationship Matrix
        </h2>
        <DataTable
          data={graphQuery.data.edges}
          columns={columns}
          searchPlaceholder="Search relationship, data transferred, or trigger action..."
          exportFilename="revotek-module-connections"
        />
      </div>
    </div>
  );
}
