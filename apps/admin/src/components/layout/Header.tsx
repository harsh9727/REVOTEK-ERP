import { useQuery } from '@tanstack/react-query';
import type { NotificationFeedResponse } from '@revotek/shared';
import {
  Bell,
  ChevronDown,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  User,
} from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useToast } from '@/components/shared/ToastProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { findBreadcrumbTrail } from '@/config/navigation';
import { apiGet } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import { Breadcrumbs } from './Breadcrumbs';

interface HeaderProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  onOpenMobileMenu: () => void;
  onOpenGlobalSearch: () => void;
}

export function Header({
  collapsed,
  onToggleCollapse,
  onOpenMobileMenu,
  onOpenGlobalSearch,
}: HeaderProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { toast } = useToast();
  const breadcrumbs = findBreadcrumbTrail(location.pathname);

  const notificationsQuery = useQuery({
    queryKey: ['notifications', 'header'],
    queryFn: () => apiGet<NotificationFeedResponse>('/notifications?unreadOnly=true'),
    enabled: Boolean(user),
    staleTime: 30_000,
  });
  const unreadCount = notificationsQuery.data?.data?.unreadCount ?? 0;
  const recentAlerts = notificationsQuery.data?.data?.items?.slice(0, 4) ?? [];

  const handleSignOut = async () => {
    try {
      await logout();
      toast.info('Signed out', 'Your session has been closed.');
      navigate('/login', { replace: true });
    } catch (err) {
      toast.error('Sign out failed', err instanceof Error ? err.message : 'Try again.');
    }
  };

  return (
    <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-border bg-card px-4 lg:px-6">
      <div className="flex items-center gap-3">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onToggleCollapse}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="hidden lg:inline-flex"
        >
          {collapsed ? (
            <PanelLeftOpen className="h-5 w-5" />
          ) : (
            <PanelLeftClose className="h-5 w-5" />
          )}
        </Button>

        <Breadcrumbs items={breadcrumbs} />
      </div>

      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onOpenGlobalSearch}
          className="h-9 gap-2 text-muted-foreground sm:w-64 sm:justify-between"
        >
          <span className="flex items-center gap-2">
            <Search className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Search modules...</span>
          </span>
          <kbd className="hidden rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline">
            Ctrl+K
          </kbd>
        </Button>

        <Popover>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Notifications"
              className="relative"
            >
              <Bell className="h-5 w-5" />
              {unreadCount > 0 ? (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              ) : null}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-80 p-0">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <p className="text-sm font-semibold text-foreground">Notifications</p>
              <Badge variant={unreadCount > 0 ? 'destructive' : 'secondary'}>
                {unreadCount} unread
              </Badge>
            </div>
            {recentAlerts.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-muted-foreground">
                You have no unread alerts.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {recentAlerts.map((alert) => (
                  <button
                    key={alert.id}
                    type="button"
                    className="w-full px-4 py-2.5 text-left transition-colors hover:bg-muted/60"
                    onClick={() => navigate(alert.actionPath ?? '/notifications')}
                  >
                    <p className="text-xs font-semibold text-foreground">{alert.title}</p>
                    <p className="mt-0.5 line-clamp-2 text-[11px] text-muted-foreground">
                      {alert.message}
                    </p>
                  </button>
                ))}
              </div>
            )}
            <div className="border-t border-border p-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-full justify-center text-xs"
                onClick={() => navigate('/notifications')}
              >
                View Notification Center
              </Button>
            </div>
          </PopoverContent>
        </Popover>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="ghost" size="sm" className="gap-2 px-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                {user ? user.fullName.slice(0, 2).toUpperCase() : 'RE'}
              </div>
              <div className="hidden text-left md:block">
                <p className="text-xs font-semibold leading-tight text-foreground">
                  {user ? user.fullName : 'Guest'}
                </p>
                <p className="text-[11px] leading-tight text-muted-foreground">
                  {user?.roles[0]?.name ?? 'Unauthenticated'}
                </p>
              </div>
              <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel>{user ? user.email : 'Not signed in'}</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => navigate('/admin/users')}>
              <User className="h-4 w-4" aria-hidden="true" />
              User Management
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => navigate('/admin/company-settings')}>
              <Settings className="h-4 w-4" aria-hidden="true" />
              Company Settings
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => void handleSignOut()} disabled={!user}>
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Sign Out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
