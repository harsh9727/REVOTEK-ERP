import * as React from 'react';
import { Outlet } from 'react-router-dom';
import { filterNavigationByPermissions, NAV_MODULES } from '@/config/navigation';
import { usePermissions } from '@/lib/auth/permissions';
import { GlobalSearchModal } from './GlobalSearchModal';
import { Header } from './Header';
import { Sidebar } from './Sidebar';

export function AdminLayout() {
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [searchOpen, setSearchOpen] = React.useState(false);
  const { hasPermission } = usePermissions();

  const visibleModules = React.useMemo(
    () => filterNavigationByPermissions(NAV_MODULES, hasPermission),
    [hasPermission],
  );

  return (
    <div className="flex h-screen w-full overflow-hidden bg-background text-foreground">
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

        <main className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-6">
          <div className="mx-auto max-w-7xl">
            <Outlet />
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
