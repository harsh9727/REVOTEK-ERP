import type { GuidancePublicationStatus } from '@revotek/shared';
import type { AuthContext } from '../auth/auth.context.js';

export function isSuperAdminGuidance(auth: AuthContext): boolean {
  return (
    auth.roles.some((r) => r.code === 'ceo_super_admin') ||
    auth.permissions.includes('*')
  );
}

export function isGuidanceManager(auth: AuthContext): boolean {
  return (
    isSuperAdminGuidance(auth) ||
    auth.permissions.includes('guidance.manage') ||
    auth.permissions.includes('guidance.publish')
  );
}

export function canPublishGuidance(auth: AuthContext): boolean {
  return (
    isSuperAdminGuidance(auth) ||
    auth.permissions.includes('guidance.publish')
  );
}

export function canDeleteGuidance(auth: AuthContext): boolean {
  return (
    isSuperAdminGuidance(auth) ||
    auth.permissions.includes('guidance.delete')
  );
}

export function isGuidanceItemVisible(
  auth: AuthContext,
  item: {
    status: GuidancePublicationStatus | string;
    visibleRoleCodes?: string[] | null;
  },
  includeDrafts = false,
): boolean {
  if (!includeDrafts && item.status !== 'published') {
    return false;
  }

  if (isSuperAdminGuidance(auth) || isGuidanceManager(auth)) {
    return true;
  }

  const roles = item.visibleRoleCodes ?? [];
  if (roles.length === 0) {
    return true;
  }

  const userRoleCodes = new Set(auth.roles.map((r) => r.code));
  return roles.some((code) => userRoleCodes.has(code));
}

export function isAnnouncementVisible(
  auth: AuthContext,
  targetRoleCodes: string[] | null | undefined,
): boolean {
  if (isSuperAdminGuidance(auth) || isGuidanceManager(auth)) {
    return true;
  }
  const targets = targetRoleCodes ?? [];
  if (targets.length === 0) return true;
  const userRoles = new Set(auth.roles.map((r) => r.code));
  return targets.some((code) => userRoles.has(code));
}
