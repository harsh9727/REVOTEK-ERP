import React, {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  type ReactNode,
} from 'react';
import { setAuthInterceptorHandlers } from '@/services/api/api-client';
import { ApiClientError, parseAxiosError } from '@/services/api/api-errors';
import { authService, toAuthUserState } from '@/services/auth/auth.service';
import type {
  AuthLifecycleStatus,
  AuthUserState,
  LogoutResult,
  MyHrProfileResponse,
  UserDeviceSessionItem,
} from '@/services/auth/auth.types';
import { mobileQueryClient } from '@/services/query/query-client';
import {
  clearTokens,
  getAccessToken,
  getRefreshToken,
  hasStoredSession,
} from '@/services/storage/secure-storage';

interface AuthInternalState {
  status: AuthLifecycleStatus;
  user: AuthUserState | null;
  hrProfile: MyHrProfileResponse | null;
  error: ApiClientError | null;
  authNotice: string | null;
}

type AuthAction =
  | { type: 'BOOTSTRAP_START' }
  | { type: 'LOGIN_START' }
  | { type: 'REFRESH_START' }
  | { type: 'LOGOUT_START' }
  | {
      type: 'SET_AUTHENTICATED';
      user: AuthUserState;
      hrProfile: MyHrProfileResponse | null;
    }
  | { type: 'UPDATE_USER'; user: AuthUserState }
  | { type: 'UPDATE_HR_PROFILE'; hrProfile: MyHrProfileResponse | null }
  | {
      type: 'SET_UNAUTHENTICATED';
      error?: ApiClientError | null;
      authNotice?: string | null;
    }
  | { type: 'SET_BOOTSTRAP_ERROR'; error: ApiClientError }
  | { type: 'CLEAR_FEEDBACK' };

const INITIAL_STATE: AuthInternalState = {
  status: 'initializing',
  user: null,
  hrProfile: null,
  error: null,
  authNotice: null,
};

function authReducer(
  state: AuthInternalState,
  action: AuthAction,
): AuthInternalState {
  switch (action.type) {
    case 'BOOTSTRAP_START':
      return {
        ...state,
        status: 'initializing',
        error: null,
      };
    case 'LOGIN_START':
      return {
        ...state,
        status: 'authenticating',
        error: null,
        authNotice: null,
      };
    case 'REFRESH_START':
      return {
        ...state,
        status: state.user ? 'refreshing' : 'initializing',
        error: null,
      };
    case 'LOGOUT_START':
      return {
        ...state,
        status: 'loggingOut',
        error: null,
      };
    case 'SET_AUTHENTICATED':
      return {
        status: 'authenticated',
        user: action.user,
        hrProfile: action.hrProfile,
        error: null,
        authNotice: null,
      };
    case 'UPDATE_USER':
      return {
        ...state,
        user: action.user,
      };
    case 'UPDATE_HR_PROFILE':
      return {
        ...state,
        hrProfile: action.hrProfile,
      };
    case 'SET_UNAUTHENTICATED':
      return {
        status: 'unauthenticated',
        user: null,
        hrProfile: null,
        error: action.error ?? null,
        authNotice: action.authNotice ?? null,
      };
    case 'SET_BOOTSTRAP_ERROR':
      return {
        status: 'error',
        user: null,
        hrProfile: null,
        error: action.error,
        authNotice: null,
      };
    case 'CLEAR_FEEDBACK':
      return {
        ...state,
        error: null,
        authNotice: null,
      };
  }
}

export interface AuthContextValue {
  status: AuthLifecycleStatus;
  isAuthenticated: boolean;
  user: AuthUserState | null;
  hrProfile: MyHrProfileResponse | null;
  roles: AuthUserState['roles'];
  permissions: string[];
  error: ApiClientError | null;
  authNotice: string | null;
  login: (identifier: string, password: string) => Promise<void>;
  logout: () => Promise<LogoutResult>;
  logoutAll: () => Promise<LogoutResult>;
  retrySessionRestore: () => Promise<void>;
  resetToLogin: (authNotice?: string) => Promise<void>;
  refreshProfile: () => Promise<void>;
  listSessions: () => Promise<UserDeviceSessionItem[]>;
  revokeSession: (sessionId: string) => Promise<void>;
  clearAuthFeedback: () => void;
  hasPermission: (permission: string) => boolean;
  hasAnyPermission: (permissions: readonly string[]) => boolean;
  hasRole: (roleCode: string) => boolean;
}

export const AuthContext = createContext<AuthContextValue | undefined>(
  undefined,
);

interface AuthProviderProps {
  children: ReactNode;
  skipInitialRestore?: boolean;
}

export function AuthProvider({
  children,
  skipInitialRestore = false,
}: AuthProviderProps): React.JSX.Element {
  const [state, dispatch] = useReducer(authReducer, INITIAL_STATE);

  const handleSessionInvalidated = useCallback(async () => {
    await clearTokens();
    mobileQueryClient.clear();
    dispatch({
      type: 'SET_UNAUTHENTICATED',
      authNotice: 'Your session has expired. Please sign in again.',
    });
  }, []);

  const handleRefreshAccessToken = useCallback(async (): Promise<string> => {
    const refreshed = await authService.refreshSession();
    dispatch({
      type: 'UPDATE_USER',
      user: toAuthUserState(refreshed),
    });
    return refreshed.session!.accessToken;
  }, []);

  useEffect(() => {
    setAuthInterceptorHandlers({
      getAccessToken,
      onRefreshSession: handleRefreshAccessToken,
      onSessionInvalidated: handleSessionInvalidated,
    });

    return () => {
      setAuthInterceptorHandlers(null);
    };
  }, [handleRefreshAccessToken, handleSessionInvalidated]);

  const restoreSession = useCallback(async () => {
    dispatch({ type: 'BOOTSTRAP_START' });

    const stored = await hasStoredSession();
    if (!stored) {
      dispatch({ type: 'SET_UNAUTHENTICATED' });
      return;
    }

    try {
      const existingAccess = await getAccessToken();
      let summary;
      if (existingAccess) {
        summary = await authService.getMe();
      } else {
        const refreshTok = await getRefreshToken();
        if (!refreshTok) {
          await clearTokens();
          dispatch({ type: 'SET_UNAUTHENTICATED' });
          return;
        }
        summary = await authService.refreshSession();
      }

      const hrProfile = await authService.getMyHrProfile().catch(() => null);
      dispatch({
        type: 'SET_AUTHENTICATED',
        user: toAuthUserState(summary),
        hrProfile,
      });
    } catch (err) {
      const normalized = parseAxiosError(err);
      if (
        normalized.kind === 'unauthorized' ||
        normalized.kind === 'forbidden'
      ) {
        await clearTokens();
        mobileQueryClient.clear();
        dispatch({
          type: 'SET_UNAUTHENTICATED',
          authNotice: 'Your session has expired. Please sign in again.',
        });
        return;
      }

      // Network/server outage during cold restore: do not grant unverified access or lose valid tokens.
      dispatch({
        type: 'SET_BOOTSTRAP_ERROR',
        error: normalized,
      });
    }
  }, []);

  useEffect(() => {
    if (!skipInitialRestore) {
      void restoreSession();
    }
  }, [restoreSession, skipInitialRestore]);

  const login = useCallback(
    async (identifier: string, password: string): Promise<void> => {
      if (state.status === 'authenticating') {
        return;
      }

      dispatch({ type: 'LOGIN_START' });
      try {
        const summary = await authService.login({ identifier, password });
        const hrProfile = await authService.getMyHrProfile().catch(() => null);
        dispatch({
          type: 'SET_AUTHENTICATED',
          user: toAuthUserState(summary),
          hrProfile,
        });
      } catch (err) {
        const normalized = parseAxiosError(err);
        dispatch({
          type: 'SET_UNAUTHENTICATED',
          error: normalized,
        });
        throw normalized;
      }
    },
    [state.status],
  );

  const logout = useCallback(async (): Promise<LogoutResult> => {
    if (state.status === 'loggingOut') {
      return {
        serverRevoked: false,
        localCleared: false,
        warningMessage: null,
      };
    }

    dispatch({ type: 'LOGOUT_START' });
    const result = await authService.logout();
    dispatch({
      type: 'SET_UNAUTHENTICATED',
      authNotice: result.warningMessage,
    });
    return result;
  }, [state.status]);

  const logoutAll = useCallback(async (): Promise<LogoutResult> => {
    if (state.status === 'loggingOut') {
      return {
        serverRevoked: false,
        localCleared: false,
        warningMessage: null,
      };
    }

    dispatch({ type: 'LOGOUT_START' });
    const result = await authService.logoutAll();
    dispatch({
      type: 'SET_UNAUTHENTICATED',
      authNotice: result.warningMessage,
    });
    return result;
  }, [state.status]);

  const resetToLogin = useCallback(async (authNotice?: string): Promise<void> => {
    await clearTokens();
    mobileQueryClient.clear();
    dispatch({
      type: 'SET_UNAUTHENTICATED',
      authNotice: authNotice ?? null,
    });
  }, []);

  const refreshProfile = useCallback(async (): Promise<void> => {
    const [summary, hrProfile] = await Promise.all([
      authService.getMe(),
      authService.getMyHrProfile().catch(() => null),
    ]);
    dispatch({
      type: 'SET_AUTHENTICATED',
      user: toAuthUserState(summary),
      hrProfile,
    });
  }, []);

  const listSessions = useCallback(async (): Promise<UserDeviceSessionItem[]> => {
    return authService.listMySessions();
  }, []);

  const revokeSession = useCallback(async (sessionId: string): Promise<void> => {
    await authService.revokeMySession(sessionId);
  }, []);

  const clearAuthFeedback = useCallback(() => {
    dispatch({ type: 'CLEAR_FEEDBACK' });
  }, []);

  const hasPermission = useCallback(
    (permission: string): boolean => {
      return Boolean(state.user?.permissions.includes(permission));
    },
    [state.user],
  );

  const hasAnyPermission = useCallback(
    (permissions: readonly string[]): boolean => {
      if (!state.user) return false;
      return permissions.some((p) => state.user!.permissions.includes(p));
    },
    [state.user],
  );

  const hasRole = useCallback(
    (roleCode: string): boolean => {
      return Boolean(state.user?.roles.some((r) => r.code === roleCode));
    },
    [state.user],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      status: state.status,
      isAuthenticated:
        state.status === 'authenticated' || state.status === 'refreshing',
      user: state.user,
      hrProfile: state.hrProfile,
      roles: state.user?.roles ?? [],
      permissions: state.user?.permissions ?? [],
      error: state.error,
      authNotice: state.authNotice,
      login,
      logout,
      logoutAll,
      retrySessionRestore: restoreSession,
      resetToLogin,
      refreshProfile,
      listSessions,
      revokeSession,
      clearAuthFeedback,
      hasPermission,
      hasAnyPermission,
      hasRole,
    }),
    [
      state.status,
      state.user,
      state.hrProfile,
      state.error,
      state.authNotice,
      login,
      logout,
      logoutAll,
      restoreSession,
      resetToLogin,
      refreshProfile,
      listSessions,
      revokeSession,
      clearAuthFeedback,
      hasPermission,
      hasAnyPermission,
      hasRole,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
