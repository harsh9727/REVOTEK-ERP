import { describe, expect, it } from 'vitest';
import {
  bulkNotificationActionSchema,
  listNotificationsQuerySchema,
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_PRIORITIES,
  updateNotificationPreferencesSchema,
} from '@revotek/shared';
import { INITIAL_ROLES, PERMISSION_CATALOG } from '../db/seed/rbac-catalog.js';
import {
  canAccessNotificationTarget,
  getAllowedNotificationCategories,
  normalizePriorityAndSeverity,
  resolveAmcLeadBucket,
  resolveCooldownBucketKey,
} from '../modules/notifications/notifications.utils.js';

describe('Notifications Phase 1 — Core Rules, RBAC & Validation', () => {
  it('resolves allowed categories cleanly including purchases, crm, payroll, and complaints', () => {
    const adminAllowed = getAllowedNotificationCategories([], ['ceo_super_admin']);
    expect(adminAllowed.has('purchases')).toBe(true);
    expect(adminAllowed.has('crm')).toBe(true);
    expect(adminAllowed.has('payroll')).toBe(true);
    expect(adminAllowed.has('complaints')).toBe(true);
    expect(adminAllowed.size).toBe(NOTIFICATION_CATEGORIES.length);

    const purchaseAllowed = getAllowedNotificationCategories(['purchase.view'], ['purchase_executive']);
    expect(purchaseAllowed.has('purchases')).toBe(true);
    expect(purchaseAllowed.has('finance')).toBe(false);

    const empAllowed = getAllowedNotificationCategories(['employees.read', 'payslips.read'], ['employee']);
    expect(empAllowed.has('hr')).toBe(true);
    expect(empAllowed.has('payroll')).toBe(true);
    expect(empAllowed.has('purchases')).toBe(false);
  });

  it('enforces target actionPath permissions & rejects unsafe external redirects', () => {
    expect(
      canAccessNotificationTarget({
        actionPath: '/finance/receivables',
        requiredPermission: 'finance.read',
        permissions: ['employees.read'],
        roleCodes: ['employee'],
      }),
    ).toBe(false);

    expect(
      canAccessNotificationTarget({
        actionPath: '/finance/receivables',
        requiredPermission: 'finance.read',
        permissions: ['finance.read'],
        roleCodes: ['finance_manager'],
      }),
    ).toBe(true);

    expect(
      canAccessNotificationTarget({
        actionPath: '//evil.example.com/phish',
        permissions: ['*'],
        roleCodes: ['ceo_super_admin'],
      }),
    ).toBe(false);
  });

  it('normalizes 5-level priority and 3-level legacy severity consistently', () => {
    expect(normalizePriorityAndSeverity({ priority: 'critical' })).toEqual({
      priority: 'critical',
      severity: 'critical',
    });
    expect(normalizePriorityAndSeverity({ priority: 'high' })).toEqual({
      priority: 'high',
      severity: 'warning',
    });
    expect(normalizePriorityAndSeverity({ priority: 'medium' })).toEqual({
      priority: 'medium',
      severity: 'warning',
    });
    expect(normalizePriorityAndSeverity({ priority: 'low' })).toEqual({
      priority: 'low',
      severity: 'info',
    });
    expect(normalizePriorityAndSeverity({ severity: 'warning' })).toEqual({
      priority: 'high',
      severity: 'warning',
    });
  });

  it('resolves AMC lead-day buckets (including 60d threshold) and cooldown buckets accurately', () => {
    const leadDays = [60, 30, 15, 7, 1];
    expect(resolveAmcLeadBucket(65, leadDays)).toBeNull();
    expect(resolveAmcLeadBucket(60, leadDays)).toBe(60);
    expect(resolveAmcLeadBucket(59, leadDays)).toBe(60);
    expect(resolveAmcLeadBucket(30, leadDays)).toBe(30);
    expect(resolveAmcLeadBucket(14, leadDays)).toBe(15);
    expect(resolveAmcLeadBucket(5, leadDays)).toBe(7);
    expect(resolveAmcLeadBucket(1, leadDays)).toBe(1);
    expect(resolveAmcLeadBucket(0, leadDays)).toBe(0);

    const now = new Date('2026-12-04T10:00:00Z');
    const bucket24 = resolveCooldownBucketKey(now, 24);
    const bucketLaterSameWindow = resolveCooldownBucketKey(new Date('2026-12-04T18:00:00Z'), 24);
    expect(bucket24).toBe(bucketLaterSameWindow);
  });

  it('includes Phase 1 RBAC permissions and excludes notifications.view_all from readonly_user', () => {
    const codes = new Set(PERMISSION_CATALOG.map((p) => p.code));
    for (const perm of [
      'notifications.read',
      'notifications.view_all',
      'notifications.sync',
      'notifications.manage',
      'notifications.settings.manage',
    ]) {
      expect(codes.has(perm)).toBe(true);
    }

    const readonly = INITIAL_ROLES.find((r) => r.code === 'readonly_user');
    expect(readonly).toBeDefined();
    expect(readonly?.permissionCodes).toContain('notifications.read');
    expect(readonly?.permissionCodes).not.toContain('notifications.view_all');
    expect(readonly?.permissionCodes).not.toContain('notifications.sync');
  });

  it('validates notification query, bulk actions, and all 12 synchronized preferences', () => {
    const q = listNotificationsQuerySchema.parse({
      page: '2',
      pageSize: '25',
      priority: 'high',
      category: 'purchases',
      isRead: 'false',
      scope: 'my',
    });
    expect(q.page).toBe(2);
    expect(q.priority).toBe('high');
    expect(q.isRead).toBe(false);
    expect(q.scope).toBe('my');
    expect(NOTIFICATION_PRIORITIES).toHaveLength(5);

    const bulk = bulkNotificationActionSchema.parse({
      ids: ['11111111-1111-4111-8111-111111111111'],
      action: 'archive',
    });
    expect(bulk.action).toBe('archive');

    const prefs = updateNotificationPreferencesSchema.parse({
      amcExpiryAlerts: true,
      amcVisitAlerts: false,
      overdueTaskAlerts: true,
      lowStockAlerts: true,
      inventoryWorkflowAlerts: false,
      purchaseWorkflowAlerts: true,
      paymentDueAlerts: true,
      hrLeaveAlerts: true,
      hrExpiryAlerts: false,
      payrollAlerts: true,
      documentAlerts: false,
      emailDigestEnabled: true,
    });
    expect(prefs.amcVisitAlerts).toBe(false);
    expect(prefs.documentAlerts).toBe(false);
  });
});
