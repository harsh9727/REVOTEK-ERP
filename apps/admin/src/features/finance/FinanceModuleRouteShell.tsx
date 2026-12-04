import { ArrowRight, Layers } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PageHeader } from '@/components/shared/StateViews';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

interface FinanceModuleRouteShellProps {
  title: string;
  phaseLabel: string;
  description: string;
  schemaTables: string[];
  activeLinks: Array<{ label: string; to: string }>;
}

export function FinanceModuleRouteShell({
  title,
  phaseLabel,
  description,
  schemaTables,
  activeLinks,
}: FinanceModuleRouteShellProps) {
  return (
    <div className="space-y-6">
      <PageHeader
        title={title}
        description={description}
        actions={<Badge variant="outline">{phaseLabel}</Badge>}
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Layers className="h-4 w-4 text-primary" />
            Database Schema Ready — Scheduled for {phaseLabel} UI & Service Delivery
          </CardTitle>
          <CardDescription>
            Phase 1 laid out the sidebar route, RBAC permissions, shared validators, and additive PostgreSQL schema tables. No dummy metrics or placeholder transactions are displayed.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <p className="mb-1.5 text-xs font-medium text-muted-foreground">
              Provisioned Backend Schema Entities:
            </p>
            <div className="flex flex-wrap gap-2">
              {schemaTables.map((t) => (
                <Badge key={t} variant="outline" className="font-mono text-xs">
                  {t}
                </Badge>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-2">
            {activeLinks.map((lnk) => (
              <Button key={lnk.to} asChild variant="outline" size="sm">
                <Link to={lnk.to}>
                  {lnk.label}
                  <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                </Link>
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
