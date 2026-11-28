import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { updateNotificationPreferencesSchema } from '@revotek/shared';
import { requireAuth } from '../../middleware/auth.js';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import { sendSuccess } from '../../shared/http/response.js';
import { getAuthContext } from '../auth/auth.context.js';
import { notificationsRepository } from './notifications.repository.js';

export function createNotificationsRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const auth = getAuthContext(req);
      if (!auth) throw new UnauthorizedError();
      const unreadOnly = req.query.unreadOnly === 'true';
      sendSuccess(req, res, await notificationsRepository.listFeed(auth.user.id, unreadOnly));
    } catch (err) {
      next(err);
    }
  });

  router.post('/sync-reminders', async (req: Request, res: Response, next: NextFunction) => {
    try {
      sendSuccess(req, res, await notificationsRepository.syncSystemReminders());
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id/read', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const auth = getAuthContext(req);
      if (!auth) throw new UnauthorizedError();
      const id = z.string().uuid().parse(req.params.id);
      sendSuccess(req, res, await notificationsRepository.markRead(id, auth.user.id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/read-all', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const auth = getAuthContext(req);
      if (!auth) throw new UnauthorizedError();
      await notificationsRepository.markAllRead(auth.user.id);
      sendSuccess(req, res, { updated: true });
    } catch (err) {
      next(err);
    }
  });

  router.get('/preferences', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const auth = getAuthContext(req);
      if (!auth) throw new UnauthorizedError();
      sendSuccess(req, res, await notificationsRepository.getPreferences(auth.user.id));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/preferences', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const auth = getAuthContext(req);
      if (!auth) throw new UnauthorizedError();
      const input = updateNotificationPreferencesSchema.parse(req.body);
      sendSuccess(req, res, await notificationsRepository.upsertPreferences(auth.user.id, input));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
