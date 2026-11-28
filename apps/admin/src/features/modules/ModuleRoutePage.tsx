import { ArrowLeft, Construction } from 'lucide-react';
import { Link } from 'react-router-dom';
import { EmptyState, PageHeader } from '@/components/shared/StateViews';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

export function ModuleRoutePage({
  moduleName,
  pageTitle,
  phaseLabel = 'Upcoming Phase',
}: {
  moduleName: string;
  pageTitle: string;
  phaseLabel?: string;
}) {
  return (
    <div className="space-y-6">
      <PageHeader
        title={pageTitle}
        description={`${moduleName} module — Revotek Elevators ERP`}
        actions={<Badge variant="outline">{phaseLabel}</Badge>}
      />

      <EmptyState
        icon={Construction}
        title={`${pageTitle} Scheduled for ${phaseLabel}`}
        description={`This ${moduleName} view is registered in the navigation shell and will connect to PostgreSQL and REST API endpoints during ${phaseLabel}.`}
        action={
          <Button asChild variant="outline" size="sm">
            <Link to="/">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to Overview
            </Link>
          </Button>
        }
      />
    </div>
  );
}
