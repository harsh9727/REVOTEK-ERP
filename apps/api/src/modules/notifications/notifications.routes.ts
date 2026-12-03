import { Router } from 'express';
import { z } from 'zod';
import { updateNotificationPreferencesSchema } from '@revotek/shared';
import { requireAuth } from '../../middleware/auth.js';
import { ForbiddenError, UnauthorizedError } from '../../shared/errors/app-error.js';
import { sendSuccess } from '../../shared/http/response.js';
import { getAuthContext } from '../auth/auth.context.js';
import { notificationsRepository } from './notifications.repository.js';

function getAllowedNotificationCategories(permissions: string[], roleCodes: string[]): Set<string> {
  if (
    roleCodes.includes('ceo_super_admin') ||
    roleCodes.includes('system_admin') ||
    roleCodes.includes('super_admin') ||
    roleCodes.includes('admin')
  ) {
    return new Set(['amc', 'customer', 'documents', 'task', 'inventory', 'finance', 'hr', 'system']);
  }
  const allowed = new Set<string>(['system']);
  const p = new Set(permissions);
  if (p.has('amc.read')) allowed.add('amc');
  if (p.has('customers.read')) allowed.add('customer');
  if (p.has('dms.read') || p.has('documents.read')) allowed.add('documents');
  if (p.has('tasks.read')) allowed.add('task');
  if (p.has('inventory.read')) allowed.add('inventory');
  if (p.has('finance.read') || p.has('expenses.read')) allowed.add('finance');
  if (
    p.has('employees.read') ||
    p.has('leave.read') ||
    p.has('attendance.read') ||
    p.has('payroll.read') ||
    p.has('employee_documents.read')
  ) {
    allowed.add('hr');
  }
  return allowed;
}

export function createNotificationsRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      if (!auth) throw new UnauthorizedError();
      const unreadOnly = String(req.query.unreadOnly) === 'true';
      const allowedCategories = getAllowedNotificationCategories(
        auth.permissions,
        auth.roles.map((r) => r.code),
      );
      sendSuccess(
        req,
        res,
        await notificationsRepository.listFeed(auth.user.id, unreadOnly, allowedCategories),
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/read', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      if (!auth) throw new UnauthorizedError();
      const id = z.string().uuid().parse(req.params.id);
      sendSuccess(req, res, await notificationsRepository.markRead(id, auth.user.id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/read-all', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      if (!auth) throw new UnauthorizedError();
      await notificationsRepository.markAllRead(auth.user.id);
      sendSuccess(req, res, { updated: true });
    } catch (err) {
      next(err);
    }
  });

  router.get('/preferences', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      if (!auth) throw new UnauthorizedError();
      sendSuccess(req, res, await notificationsRepository.getPreferences(auth.user.id));
    } catch (err) {
      next(err);
    }
  });

  router.put('/preferences', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      if (!auth) throw new UnauthorizedError();
      const input = updateNotificationPreferencesSchema.parse(req.body);
      sendSuccess(req, res, await notificationsRepository.upsertPreferences(auth.user.id, input));
    } catch (err) {
      next(err);
    }
  });

  router.post('/sync-reminders', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      if (!auth) throw new UnauthorizedError();
      const isReadOnlyOnly =
        auth.roles.length > 0 && auth.roles.every((r) => r.code === 'readonly_user');
      if (isReadOnlyOnly) {
        throw new ForbiddenError('Read-only users cannot trigger system reminder sync.');
      }
      sendSuccess(req, res, await notificationsRepository.syncSystemReminders());
    } catch (err) {
      next(err);
    }
  });

  return router;
}
