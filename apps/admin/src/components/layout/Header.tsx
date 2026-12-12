import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { NotificationFeedResponse, NotificationItem } from '@revotek/shared';
import {
  Archive,
  Bell,
  Check,
  CheckCheck,
  ChevronDown,
  KeyRound,
  Loader2,
  LogOut,
  MailOpen,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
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
import {
  broadcastNotificationSync,
  formatNotificationTime,
  getCategoryLabel,
  getEffectivePriority,
  getPriorityBadgeVariant,
  getPriorityDotClass,
  subscribeNotificationSync,
} from '@/features/notifications/notification-helpers';
import { useNotificationStream } from '@/features/notifications/useNotificationStream';
import { apiGet, apiPatch } from '@/lib/api/client';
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
  const queryClient = useQueryClient();
  const { user, logout, hasPermission } = useAuth();
  const { toast } = useToast();
  const [popoverOpen, setPopoverOpen] = React.useState(false);
  const breadcrumbs = findBreadcrumbTrail(location.pathname);

  useNotificationStream(Boolean(user), true);

  const notificationsQuery = useQuery({
    queryKey: ['notifications', 'header'],
    queryFn: () => apiGet<NotificationFeedResponse>('/notifications?unreadOnly=true&pageSize=8'),
    enabled: Boolean(user),
    staleTime: 60_000,
    refetchInterval: 180_000,
  });

  React.useEffect(() => {
    return subscribeNotificationSync(() => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    });
  }, [queryClient]);

  const markReadMutation = useMutation({
    mutationFn: ({ id, isRead }: { id: string; isRead: boolean }) =>
      apiPatch(`/notifications/${id}/${isRead ? 'read' : 'unread'}`, {}),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      broadcastNotificationSync();
    },
    onError: (err) => toast.error('Action failed', err.message),
  });

  const markAllMutation = useMutation({
    mutationFn: () => apiPatch('/notifications/read-all', {}),
    onSuccess: () => {
      toast.success('All notifications marked read');
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      broadcastNotificationSync();
    },
    onError: (err) => toast.error('Failed to mark all read', err.message),
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => apiPatch(`/notifications/${id}/archive`, { archived: true }),
    onSuccess: () => {
      toast.info('Notification archived');
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      broadcastNotificationSync();
    },
    onError: (err) => toast.error('Archive failed', err.message),
  });

  const unreadCount = notificationsQuery.data?.data?.unreadCount ?? 0;
  const recentAlerts = notificationsQuery.data?.data?.items?.slice(0, 6) ?? [];

  const handleOpenNotification = (alert: NotificationItem) => {
    if (!alert.isRead) {
      markReadMutation.mutate({ id: alert.id, isRead: true });
    }
    setPopoverOpen(false);
    if (alert.actionPath && alert.canOpenRelatedRecord !== false) {
      navigate(alert.actionPath);
    } else {
      navigate(`/notifications?detail=${encodeURIComponent(alert.id)}`);
    }
  };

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

        <Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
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
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              ) : null}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-96 p-0">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <div className="flex items-center gap-2">
                <p className="text-sm font-semibold text-foreground">Notifications</p>
                <Badge variant={unreadCount > 0 ? 'destructive' : 'secondary'}>
                  {unreadCount} unread
                </Badge>
              </div>
              {unreadCount > 0 ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-[11px]"
                  disabled={markAllMutation.isPending}
                  onClick={() => markAllMutation.mutate()}
                >
                  <CheckCheck className="mr-1 h-3.5 w-3.5" /> Mark all read
                </Button>
              ) : null}
            </div>

            {notificationsQuery.isLoading ? (
              <div className="flex items-center justify-center gap-2 px-4 py-8 text-xs text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading alerts...
              </div>
            ) : notificationsQuery.isError ? (
              <div className="space-y-2 px-4 py-6 text-center text-xs text-destructive">
                <p>Unable to load notifications.</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void notificationsQuery.refetch()}
                >
                  <RefreshCw className="mr-1 h-3.5 w-3.5" /> Retry
                </Button>
              </div>
            ) : recentAlerts.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-muted-foreground">
                All caught up — you have no unread alerts.
              </div>
            ) : (
              <div className="max-h-80 divide-y divide-border overflow-y-auto">
                {recentAlerts.map((alert) => {
                  const priority = getEffectivePriority(alert);
                  return (
                    <div
                      key={alert.id}
                      className="flex items-start gap-2 px-3 py-2.5 transition-colors hover:bg-muted/50"
                    >
                      <span
                        className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${getPriorityDotClass(priority)}`}
                        aria-hidden="true"
                      />
                      <button
                        type="button"
                        className="min-w-0 flex-1 text-left"
                        onClick={() => handleOpenNotification(alert)}
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge
                            variant={getPriorityBadgeVariant(priority)}
                            className="px-1.5 py-0 text-[10px]"
                          >
                            {priority.toUpperCase()}
                          </Badge>
                          <span className="text-[10px] font-medium uppercase text-muted-foreground">
                            {getCategoryLabel(alert.module ?? alert.category)}
                          </span>
                          <span className="ml-auto text-[10px] text-muted-foreground">
                            {formatNotificationTime(alert.createdAt)}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-xs font-semibold text-foreground">
                          {alert.title}
                        </p>
                        <p className="mt-0.5 line-clamp-2 text-[11px] text-muted-foreground">
                          {alert.message}
                        </p>
                      </button>
                      <div className="flex shrink-0 flex-col gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6"
                          title={alert.isRead ? 'Mark as unread' : 'Mark as read'}
                          aria-label={alert.isRead ? 'Mark as unread' : 'Mark as read'}
                          onClick={() =>
                            markReadMutation.mutate({ id: alert.id, isRead: !alert.isRead })
                          }
                        >
                          {alert.isRead ? (
                            <MailOpen className="h-3.5 w-3.5 text-muted-foreground" />
                          ) : (
                            <Check className="h-3.5 w-3.5 text-primary" />
                          )}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6"
                          title="Archive notification"
                          aria-label="Archive notification"
                          onClick={() => archiveMutation.mutate(alert.id)}
                        >
                          <Archive className="h-3.5 w-3.5 text-muted-foreground" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 border-t border-border p-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="flex-1 justify-center text-xs"
                onClick={() => {
                  setPopoverOpen(false);
                  navigate('/notifications/my');
                }}
              >
                My Notifications
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="flex-1 justify-center text-xs font-medium text-primary"
                onClick={() => {
                  setPopoverOpen(false);
                  navigate('/notifications');
                }}
              >
                View All Notifications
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
            {hasPermission('users.read') ? (
              <DropdownMenuItem onClick={() => navigate('/admin/users')}>
                <User className="h-4 w-4" aria-hidden="true" />
                User Management
              </DropdownMenuItem>
            ) : null}
            {hasPermission('settings.read') ? (
              <DropdownMenuItem onClick={() => navigate('/admin/company-settings')}>
                <Settings className="h-4 w-4" aria-hidden="true" />
                Company Settings
              </DropdownMenuItem>
            ) : null}
            {hasPermission('users.read') || hasPermission('settings.read') ? (
              <DropdownMenuSeparator />
            ) : null}
            <DropdownMenuItem onClick={() => navigate('/change-password')} disabled={!user}>
              <KeyRound className="h-4 w-4" aria-hidden="true" />
              Change Password
            </DropdownMenuItem>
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
