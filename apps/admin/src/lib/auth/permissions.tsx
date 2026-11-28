import * as React from 'react';
import type { AuthenticatedUserSummary, LoginInput } from '@revotek/shared';
import { ApiClientError, apiGet, apiPost, setCsrfToken } from '@/lib/api/client';

interface AuthContextValue {
  user: AuthenticatedUserSummary | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (input: LoginInput) => Promise<AuthenticatedUserSummary>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
  hasPermission: (permission?: string) => boolean;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

export function PermissionProvider({
  children,
  initialUser,
  skipInitialFetch = false,
}: {
  children: React.ReactNode;
  initialUser?: AuthenticatedUserSummary | null;
  skipInitialFetch?: boolean;
}) {
  const [user, setUser] = React.useState<AuthenticatedUserSummary | null>(initialUser ?? null);
  const [isLoading, setIsLoading] = React.useState(!skipInitialFetch && initialUser === undefined);

  const applyUser = React.useCallback((nextUser: AuthenticatedUserSummary | null) => {
    setUser(nextUser);
    setCsrfToken(nextUser?.csrfToken ?? null);
  }, []);

  const refreshSession = React.useCallback(async () => {
    setIsLoading(true);
    try {
      const response = await apiGet<AuthenticatedUserSummary>('/auth/me');
      applyUser(response.data);
    } catch (err) {
      if (err instanceof ApiClientError && err.statusCode === 401) {
        applyUser(null);
      } else {
        applyUser(null);
      }
    } finally {
      setIsLoading(false);
    }
  }, [applyUser]);

  React.useEffect(() => {
    if (!skipInitialFetch && initialUser === undefined) {
      void refreshSession();
    } else if (initialUser) {
      setCsrfToken(initialUser.csrfToken);
    }
  }, [skipInitialFetch, initialUser, refreshSession]);

  const login = React.useCallback(
    async (input: LoginInput) => {
      const response = await apiPost<AuthenticatedUserSummary, LoginInput>('/auth/login', input);
      applyUser(response.data);
      return response.data;
    },
    [applyUser],
  );

  const logout = React.useCallback(async () => {
    try {
      await apiPost('/auth/logout');
    } finally {
      applyUser(null);
    }
  }, [applyUser]);

  const hasPermission = React.useCallback(
    (permission?: string) => {
      if (!permission) return true;
      if (!user) return false;
      const isSuperAdmin = user.roles.some((r) => r.code === 'ceo_super_admin');
      return isSuperAdmin || user.permissions.includes(permission);
    },
    [user],
  );

  const value = React.useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      isAuthenticated: Boolean(user),
      login,
      logout,
      refreshSession,
      hasPermission,
    }),
    [user, isLoading, login, logout, refreshSession, hasPermission],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = React.useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within a PermissionProvider');
  }
  return ctx;
}

export const usePermissions = useAuth;
