import * as React from 'react';
import { Building2, ChevronDown, ChevronRight, X } from 'lucide-react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { type NavModule } from '@/config/navigation';
import { cn } from '@/lib/utils';

interface SidebarProps {
  modules: NavModule[];
  collapsed: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({ modules, collapsed, mobileOpen, onCloseMobile }: SidebarProps) {
  const location = useLocation();
  const navigate = useNavigate();

  const activeModuleId = React.useMemo(() => {
    const match = modules.find((mod) =>
      mod.items.some((item) => item.path === location.pathname),
    );
    return match?.id ?? 'dashboard';
  }, [modules, location.pathname]);

  const [expandedGroups, setExpandedGroups] = React.useState<Record<string, boolean>>({
    [activeModuleId]: true,
  });

  React.useEffect(() => {
    setExpandedGroups((prev) => ({ ...prev, [activeModuleId]: true }));
  }, [activeModuleId]);

  const toggleGroup = (moduleId: string, firstPath?: string) => {
    if (collapsed && firstPath) {
      navigate(firstPath);
      return;
    }
    setExpandedGroups((prev) => ({ ...prev, [moduleId]: !prev[moduleId] }));
  };

  const renderNavContent = (isCollapsed: boolean) => (
    <div className="flex h-full flex-col bg-card">
      <div
        className={cn(
          'flex h-16 shrink-0 items-center border-b border-border px-4',
          isCollapsed ? 'justify-center px-2' : 'justify-between',
        )}
      >
        <NavLink to="/" className="flex items-center gap-2.5" onClick={onCloseMobile}>
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <Building2 className="h-5 w-5" aria-hidden="true" />
          </div>
          {!isCollapsed ? (
            <div className="min-w-0">
              <p className="truncate text-sm font-bold tracking-tight text-foreground">
                REVOTEK
              </p>
              <p className="truncate text-[11px] font-medium text-muted-foreground">
                Elevators ERP
              </p>
            </div>
          ) : null}
        </NavLink>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav
        aria-label="Primary ERP navigation"
        className="flex-1 space-y-1 overflow-y-auto px-2.5 py-3"
      >
        {modules.map((mod) => {
          const Icon = mod.icon;
          const isModuleActive = mod.items.some((item) => item.path === location.pathname);
          const isExpanded = Boolean(expandedGroups[mod.id]);

          return (
            <div key={mod.id} className="space-y-0.5">
              <button
                type="button"
                onClick={() => toggleGroup(mod.id, mod.items[0]?.path)}
                title={isCollapsed ? mod.label : undefined}
                aria-expanded={!isCollapsed ? isExpanded : undefined}
                className={cn(
                  'flex w-full items-center rounded-md px-2.5 py-2 text-sm font-medium transition-colors',
                  isCollapsed ? 'justify-center' : 'justify-between',
                  isModuleActive
                    ? 'bg-primary/10 text-primary'
                    : 'text-foreground/80 hover:bg-muted hover:text-foreground',
                )}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {!isCollapsed ? <span className="truncate">{mod.label}</span> : null}
                </span>
                {!isCollapsed ? (
                  isExpanded ? (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  )
                ) : null}
              </button>

              {!isCollapsed && isExpanded ? (
                <div className="ml-4 space-y-0.5 border-l border-border pl-2.5">
                  {mod.items.map((item) => (
                    <NavLink
                      key={item.id}
                      to={item.path}
                      end
                      onClick={onCloseMobile}
                      className={({ isActive }) =>
                        cn(
                          'flex items-center justify-between rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
                          isActive
                            ? 'bg-primary text-primary-foreground'
                            : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                        )
                      }
                    >
                      <span className="truncate">{item.label}</span>
                    </NavLink>
                  ))}
                </div>
              ) : null}
            </div>
          );
        })}
      </nav>

      {!isCollapsed ? (
        <div className="border-t border-border px-4 py-3 text-xs text-muted-foreground">
          <p className="font-medium text-foreground">Revotek Elevators</p>
          <p>Admin Panel v0.1.0</p>
        </div>
      ) : null}
    </div>
  );

  return (
    <>
      <aside
        className={cn(
          'hidden shrink-0 border-r border-border bg-card transition-all duration-200 lg:block',
          collapsed ? 'w-[68px]' : 'w-64',
        )}
      >
        {renderNavContent(collapsed)}
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-72 border-r border-border bg-card shadow-xl">
            {renderNavContent(false)}
          </aside>
        </div>
      ) : null}
    </>
  );
}
