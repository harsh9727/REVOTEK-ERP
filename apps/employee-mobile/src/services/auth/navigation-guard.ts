export type GuardAuthStatus =
  | 'initializing'
  | 'unauthenticated'
  | 'authenticating'
  | 'authenticated'
  | 'refreshing'
  | 'loggingOut'
  | 'error';

export type NavigationGuardDecision =
  | { action: 'wait_bootstrap' }
  | { action: 'show_init_error' }
  | { action: 'redirect'; href: '/(auth)/login' | '/(tabs)' | '/settings/change-password' }
  | { action: 'allow' };

export function isAuthRouteSegment(segments: readonly string[]): boolean {
  return segments[0] === '(auth)';
}

export function isProtectedRouteSegment(segments: readonly string[]): boolean {
  const root = segments[0];
  return root === '(tabs)' || root === 'settings' || root === 'ess';
}

export function isChangePasswordRoute(segments: readonly string[]): boolean {
  return segments[0] === 'settings' && segments[1] === 'change-password';
}

export function resolveAuthNavigationDecision(input: {
  status: GuardAuthStatus;
  segments: readonly string[];
  mustChangePassword?: boolean;
}): NavigationGuardDecision {
  const { status, segments, mustChangePassword = false } = input;

  if (status === 'initializing' || status === 'loggingOut') {
    return { action: 'wait_bootstrap' };
  }

  if (status === 'error') {
    return { action: 'show_init_error' };
  }

  const inAuthGroup = isAuthRouteSegment(segments);
  const isRootEmpty = segments.length === 0;

  if (status === 'unauthenticated' || status === 'authenticating') {
    if (inAuthGroup) {
      return { action: 'allow' };
    }
    return { action: 'redirect', href: '/(auth)/login' };
  }

  // status === 'authenticated' | 'refreshing'
  if (mustChangePassword) {
    if (isChangePasswordRoute(segments)) {
      return { action: 'allow' };
    }
    return { action: 'redirect', href: '/settings/change-password' };
  }

  if (inAuthGroup || isRootEmpty) {
    return { action: 'redirect', href: '/(tabs)' };
  }

  return { action: 'allow' };
}
