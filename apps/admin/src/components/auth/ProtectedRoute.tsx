import type { ReactNode } from 'react';
import { ShieldAlert } from 'lucide-react';
import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import { EmptyState, PageLoadingState } from '@/components/shared/StateViews';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/auth/permissions';

export function ProtectedRoute() {
  const { user, isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background p-6">
        <PageLoadingState rows={6} />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  // The API refuses every other request until the password is changed.
  if (user?.mustChangePassword) {
    return <Navigate to="/change-password" replace />;
  }

  return <Outlet />;
}

export function RequirePermission({
  permission,
  children,
}: {
  permission?: string;
  children: ReactNode;
}) {
  const { hasPermission } = useAuth();

  if (!hasPermission(permission)) {
    const safeHome = hasPermission('dashboard.read')
      ? '/'
      : hasPermission('tasks.read')
        ? '/tasks/my'
        : hasPermission('employees.read')
          ? '/hr/employees'
          : hasPermission('attendance.read')
            ? '/hr/attendance'
            : '/notifications';

    return (
      <EmptyState
        icon={ShieldAlert}
        title="Access Restricted"
        description={`You do not have permission (${permission}) to view this module. Contact your System Administrator if you need access.`}
        action={
          <Button asChild variant="outline" size="sm">
            <Link to={safeHome}>Go to Authorized Workspace</Link>
          </Button>
        }
      />
    );
  }

  return <>{children}</>;
}
