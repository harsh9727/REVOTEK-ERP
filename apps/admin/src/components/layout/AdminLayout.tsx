import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { Outlet } from 'react-router-dom';
import { ErrorBoundary } from '@/components/shared/ErrorBoundary';
import { PageLoadingState } from '@/components/shared/StateViews';
import { filterNavigationByPermissions, NAV_MODULES } from '@/config/navigation';
import { apiGet } from '@/lib/api/client';
import { usePermissions } from '@/lib/auth/permissions';
import { GlobalSearchModal } from './GlobalSearchModal';
import { Header } from './Header';
import { Sidebar } from './Sidebar';

interface PublicConfigResponse {
  maintenanceBanner?: string;
  maintenanceMode?: boolean;
  applicationName?: string;
}

export function AdminLayout() {
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [searchOpen, setSearchOpen] = React.useState(false);
  const { hasPermission } = usePermissions();

  const publicConfigQuery = useQuery({
    queryKey: ['admin', 'public-config'],
    queryFn: () => apiGet<PublicConfigResponse>('/admin/public-config'),
    staleTime: 60_000,
    retry: false,
  });

  const visibleModules = React.useMemo(
    () => filterNavigationByPermissions(NAV_MODULES, hasPermission),
    [hasPermission],
  );

  const rawCfg = publicConfigQuery.data?.data;
  const publicConfig =
    rawCfg && !Array.isArray(rawCfg) && typeof rawCfg === 'object' ? rawCfg : null;
  const showBanner = Boolean(publicConfig?.maintenanceMode || publicConfig?.maintenanceBanner?.trim());

  return (
    <div className="fixed inset-0 flex w-full overflow-hidden bg-background text-foreground">
      <Sidebar
        modules={visibleModules}
        collapsed={collapsed}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <Header
          collapsed={collapsed}
          onToggleCollapse={() => setCollapsed((prev) => !prev)}
          onOpenMobileMenu={() => setMobileOpen(true)}
          onOpenGlobalSearch={() => setSearchOpen(true)}
        />

        {showBanner ? (
          <div
            role="status"
            className="flex items-center gap-2 border-b border-amber-300 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-900"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <span>
              {publicConfig?.maintenanceBanner?.trim() ||
                'Maintenance mode notice: Scheduled system maintenance is active.'}
            </span>
          </div>
        ) : null}

        <main className="relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-6">
          <div className="mx-auto max-w-7xl">
            <ErrorBoundary>
              <React.Suspense fallback={<PageLoadingState rows={6} />}>
                <Outlet />
              </React.Suspense>
            </ErrorBoundary>
          </div>
        </main>
      </div>

      <GlobalSearchModal
        open={searchOpen}
        onOpenChange={setSearchOpen}
        modules={visibleModules}
      />
    </div>
  );
}
