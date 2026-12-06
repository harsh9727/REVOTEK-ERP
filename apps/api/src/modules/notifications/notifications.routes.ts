import { timingSafeEqual } from 'node:crypto';
import PDFDocument from 'pdfkit';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import {
  bulkNotificationActionSchema,
  listDeliveryLogsQuerySchema,
  listNotificationsQuerySchema,
  notificationReportQuerySchema,
  previewNotificationTemplateSchema,
  registerNotificationDeviceSchema,
  testSendNotificationTemplateSchema,
  updateNotificationPreferencesSchema,
  updateNotificationSettingsSchema,
  upsertNotificationRuleSchema,
  upsertNotificationScheduleSchema,
  upsertNotificationTemplateSchema,
} from '@revotek/shared';
import { getEnv } from '../../config/env.js';
import { requireAnyPermission, requireAuth, requirePermission } from '../../middleware/auth.js';
import { ForbiddenError, NotFoundError, UnauthorizedError } from '../../shared/errors/app-error.js';
import { getRequestId } from '../../shared/http/request-context.js';
import { sendSuccess } from '../../shared/http/response.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import { getAuthContext } from '../auth/auth.context.js';
import { notificationAnalyticsRepository } from './notification-analytics.repository.js';
import {
  listDeliveryLogs,
  processProviderWebhook,
  retryDeliveryLog,
} from './notification-dispatcher.service.js';
import { dispatchEmailChannel, dispatchSmsChannel, dispatchWhatsAppChannel } from './notification-providers.js';
import { notificationSchedulerService } from './notification-scheduler.service.js';
import { notificationStreamHub } from './notification-stream.hub.js';
import {
  renderSafeEmailHtmlFromText,
  renderSafeTemplateText,
} from './notification-template.service.js';
import { notificationsOpsRepository } from './notifications-ops.repository.js';
import { notificationsRepository } from './notifications.repository.js';
import { getAllowedNotificationCategories, isPrivilegedAdmin } from './notifications.utils.js';

const archiveBodySchema = z
  .object({
    archived: z.boolean().default(true),
  })
  .optional();

const pauseBodySchema = z.object({
  isPaused: z.boolean(),
});

const webhookBodySchema = z.object({
  providerMessageId: z.string().min(1),
  status: z.enum(['sent', 'delivered', 'read', 'failed']),
  failureReason: z.string().optional(),
});

export function createNotificationsRouter(): Router {
  const router = Router();

  // Authenticated external delivery callback webhook (uses shared secret header)
  router.post('/webhooks/delivery', async (req, res, next) => {
    try {
      const env = getEnv();
      const configuredSecret = env.NOTIFICATION_WEBHOOK_SECRET;
      const providedSecret = req.header('x-webhook-secret') ?? '';
      const configuredBuf = Buffer.from(configuredSecret, 'utf8');
      const providedBuf = Buffer.from(providedSecret, 'utf8');
      if (
        !configuredSecret ||
        configuredBuf.length === 0 ||
        configuredBuf.length !== providedBuf.length ||
        !timingSafeEqual(configuredBuf, providedBuf)
      ) {
        throw new ForbiddenError('Invalid webhook authentication secret.');
      }
      const payload = webhookBodySchema.parse(req.body);
      const result = await processProviderWebhook({
        providerMessageId: payload.providerMessageId,
        status: payload.status,
        failureReason: payload.failureReason,
        rawPayload: req.body as Record<string, unknown>,
      });
      sendSuccess(req, res, result);
    } catch (err) {
      next(err);
    }
  });

  router.use(requireAuth);

  // Real-time Server-Sent Events stream (strictly user-scoped)
  router.get('/stream', (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      if (!auth) throw new UnauthorizedError();
      notificationStreamHub.addClient(auth.user.id, res);
    } catch (err) {
      next(err);
    }
  });

  // Dashboard & Reports
  router.get(
    '/dashboard',
    requireAnyPermission(['notifications.reports.view', 'notifications.view_all', 'notifications.read', 'reports.read']),
    async (req, res, next) => {
      try {
        sendSuccess(req, res, await notificationAnalyticsRepository.getDashboard());
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/reports',
    requireAnyPermission(['notifications.reports.view', 'notifications.view_all', 'reports.read']),
    async (req, res, next) => {
      try {
        const query = notificationReportQuerySchema.parse(req.query);
        sendSuccess(req, res, await notificationAnalyticsRepository.generateReport(query));
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/reports/pdf',
    requireAnyPermission(['notifications.reports.view', 'notifications.view_all', 'reports.read']),
    async (req, res, next) => {
      try {
        const query = notificationReportQuerySchema.parse(req.query);
        const dataset = await notificationAnalyticsRepository.generateReport(query);

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="revotek-${query.reportType}.pdf"`,
        );

        const doc = new PDFDocument({ margin: 40, size: 'A4' });
        doc.pipe(res);
        doc.fontSize(16).fillColor('#123B70').text('Revotek Elevators ERP', { align: 'left' });
        doc.moveDown(0.3);
        doc.fontSize(13).fillColor('#111827').text(dataset.title);
        doc.fontSize(9).fillColor('#64748B').text(dataset.description);
        doc.moveDown(0.8);

        for (const s of dataset.summary) {
          doc.fontSize(9).fillColor('#111827').text(`${s.label}: ${s.value}`);
        }
        doc.moveDown(0.6);

        const headerLine = dataset.columns.map((c) => c.header).join('  |  ');
        doc.fontSize(8.5).fillColor('#123B70').text(headerLine);
        doc.moveDown(0.2);

        for (const row of dataset.rows.slice(0, 150)) {
          const line = dataset.columns.map((c) => String(row[c.key] ?? '—')).join('  |  ');
          doc.fontSize(8).fillColor('#111827').text(line);
        }
        doc.end();
      } catch (err) {
        next(err);
      }
    },
  );

  // Notification Feed & Unread Count
  router.get('/', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      if (!auth) throw new UnauthorizedError();
      const query = listNotificationsQuerySchema.parse(req.query);
      const roleCodes = auth.roles.map((r) => r.code);
      const allowedCategories = getAllowedNotificationCategories(auth.permissions, roleCodes);
      const canViewAll =
        isPrivilegedAdmin(roleCodes) || auth.permissions.includes('notifications.view_all');

      const effectiveScope = query.scope === 'all' && !canViewAll ? 'my' : query.scope;

      sendSuccess(
        req,
        res,
        await notificationsRepository.listFeed(auth.user.id, {
          ...query,
          scope: effectiveScope,
          allowedCategories,
          permissions: auth.permissions,
          roleCodes,
          canViewAll,
        }),
      );
    } catch (err) {
      next(err);
    }
  });

  router.get('/unread-count', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      if (!auth) throw new UnauthorizedError();
      const roleCodes = auth.roles.map((r) => r.code);
      sendSuccess(
        req,
        res,
        await notificationsRepository.getUnreadCount(auth.user.id, auth.permissions, roleCodes),
      );
    } catch (err) {
      next(err);
    }
  });

  // User Preferences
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
      const before = await notificationsRepository.getPreferences(auth.user.id);
      const input = updateNotificationPreferencesSchema.parse(req.body);
      const updated = await notificationsRepository.upsertPreferences(auth.user.id, input);
      await recordAuditEvent({
        actorUserId: auth.user.id,
        action: 'notifications.preferences_updated',
        entityType: 'notification_preferences',
        entityId: auth.user.id,
        beforeData: before as unknown as Record<string, unknown>,
        afterData: updated as unknown as Record<string, unknown>,
        ipAddress: req.ip,
        requestId: getRequestId(req),
      });
      sendSuccess(req, res, updated);
    } catch (err) {
      next(err);
    }
  });

  // Global Admin Notification Settings
  router.get(
    '/settings',
    requireAnyPermission(['notifications.settings.manage', 'notifications.view_all', 'settings.read']),
    async (req, res, next) => {
      try {
        sendSuccess(req, res, await notificationsOpsRepository.getSettings());
      } catch (err) {
        next(err);
      }
    },
  );

  router.put(
    '/settings',
    requireAnyPermission(['notifications.settings.manage', 'settings.update']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const input = updateNotificationSettingsSchema.parse(req.body);
        const before = await notificationsOpsRepository.getSettings();
        const updated = await notificationsOpsRepository.updateSettings(input, auth.user.id);
        await recordAuditEvent({
          actorUserId: auth.user.id,
          action: 'notifications.settings_updated',
          entityType: 'notification_settings',
          entityId: 'default',
          beforeData: before as unknown as Record<string, unknown>,
          afterData: updated as unknown as Record<string, unknown>,
          ipAddress: req.ip,
          requestId: getRequestId(req),
        });
        sendSuccess(req, res, updated);
      } catch (err) {
        next(err);
      }
    },
  );

  // Templates Management
  router.get(
    '/templates',
    requireAnyPermission(['notifications.templates.manage', 'notifications.view_all', 'notifications.manage']),
    async (req, res, next) => {
      try {
        sendSuccess(req, res, await notificationsOpsRepository.listTemplates());
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/templates',
    requireAnyPermission(['notifications.templates.manage', 'notifications.manage']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const input = upsertNotificationTemplateSchema.parse(req.body);
        const saved = await notificationsOpsRepository.upsertTemplate(input, auth.user.id);
        await recordAuditEvent({
          actorUserId: auth.user.id,
          action: 'notifications.template_saved',
          entityType: 'notification_templates',
          entityId: saved.id,
          afterData: { templateKey: saved.templateKey, channel: saved.channel, language: saved.language },
          ipAddress: req.ip,
          requestId: getRequestId(req),
        });
        sendSuccess(req, res, saved, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/templates/:id',
    requireAnyPermission(['notifications.templates.manage', 'notifications.manage']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const id = z.string().uuid().parse(req.params.id);
        const input = upsertNotificationTemplateSchema.parse({ ...req.body, id });
        const saved = await notificationsOpsRepository.upsertTemplate(input, auth.user.id);
        sendSuccess(req, res, saved);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/templates/preview',
    requireAnyPermission(['notifications.templates.manage', 'notifications.manage', 'notifications.view_all']),
    async (req, res, next) => {
      try {
        const input = previewNotificationTemplateSchema.parse(req.body);
        const subject = renderSafeTemplateText(input.subject, input.variables);
        const text = renderSafeTemplateText(input.body, input.variables);
        const html = renderSafeEmailHtmlFromText(subject || 'Revotek Notification', text);
        sendSuccess(req, res, { subject, text, html });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/templates/test-send',
    requireAnyPermission(['notifications.send', 'notifications.templates.manage', 'notifications.manage']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const input = testSendNotificationTemplateSchema.parse(req.body);
        const templates = await notificationsOpsRepository.listTemplates();
        const tpl = templates.find((t) => t.id === input.templateId);
        if (!tpl) throw new NotFoundError('Notification template not found.');

        const subject = renderSafeTemplateText(tpl.subject || tpl.name, input.variables);
        const text = renderSafeTemplateText(tpl.body, input.variables);

        let outcome;
        if (tpl.channel === 'email') {
          outcome = await dispatchEmailChannel({
            toEmail: input.recipientEmail ?? auth.user.email,
            subject: `[TEST] ${subject}`,
            text,
            html: renderSafeEmailHtmlFromText(subject, text),
          });
        } else if (tpl.channel === 'whatsapp') {
          outcome = await dispatchWhatsAppChannel({
            toPhone: input.recipientPhone ?? auth.user.phone,
            messageBody: `${subject}\n\n${text}`,
            templateName: tpl.templateKey,
          });
        } else if (tpl.channel === 'sms') {
          outcome = await dispatchSmsChannel({
            toPhone: input.recipientPhone ?? auth.user.phone,
            messageBody: `${subject}: ${text}`,
          });
        } else {
          await notificationsRepository.emitForUsers({
            userIds: [auth.user.id],
            category: tpl.module,
            module: tpl.module,
            eventType: tpl.eventType,
            title: `[TEST] ${subject}`,
            message: text,
            createdByUserId: auth.user.id,
          });
          outcome = { ok: true, status: 'delivered', providerName: 'revotek_sse_in_app', isPermanentFailure: false };
        }
        sendSuccess(req, res, outcome);
      } catch (err) {
        next(err);
      }
    },
  );

  // Dynamic Notification Rules
  router.get(
    '/rules',
    requireAnyPermission(['notifications.rules.manage', 'notifications.view_all', 'notifications.manage']),
    async (req, res, next) => {
      try {
        sendSuccess(req, res, await notificationsOpsRepository.listRules());
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/rules',
    requireAnyPermission(['notifications.rules.manage', 'notifications.manage']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const input = upsertNotificationRuleSchema.parse(req.body);
        const saved = await notificationsOpsRepository.upsertRule(input, auth.user.id);
        sendSuccess(req, res, saved, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/rules/:id',
    requireAnyPermission(['notifications.rules.manage', 'notifications.manage']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const id = z.string().uuid().parse(req.params.id);
        const input = upsertNotificationRuleSchema.parse({ ...req.body, id });
        const saved = await notificationsOpsRepository.upsertRule(input, auth.user.id);
        sendSuccess(req, res, saved);
      } catch (err) {
        next(err);
      }
    },
  );

  // Scheduled & Recurring Notifications + Job Logs
  router.get(
    '/schedules',
    requireAnyPermission(['notifications.manage', 'notifications.view_all', 'notifications.sync']),
    async (req, res, next) => {
      try {
        sendSuccess(req, res, await notificationsOpsRepository.listSchedules());
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/schedules',
    requireAnyPermission(['notifications.manage', 'notifications.send']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const input = upsertNotificationScheduleSchema.parse(req.body);
        const saved = await notificationsOpsRepository.upsertSchedule(input, auth.user.id);
        sendSuccess(req, res, saved, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/schedules/:id',
    requireAnyPermission(['notifications.manage', 'notifications.send']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const id = z.string().uuid().parse(req.params.id);
        const input = upsertNotificationScheduleSchema.parse({ ...req.body, id });
        const saved = await notificationsOpsRepository.upsertSchedule(input, auth.user.id);
        sendSuccess(req, res, saved);
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/schedules/:id/pause',
    requireAnyPermission(['notifications.manage', 'notifications.send']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const id = z.string().uuid().parse(req.params.id);
        const { isPaused } = pauseBodySchema.parse(req.body);
        const updated = await notificationsOpsRepository.toggleSchedulePause(id, isPaused, auth.user.id);
        if (!updated) throw new NotFoundError('Notification schedule not found.');
        sendSuccess(req, res, updated);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/schedules/:id/run-now',
    requireAnyPermission(['notifications.manage', 'notifications.send', 'notifications.sync']),
    async (req, res, next) => {
      try {
        const id = z.string().uuid().parse(req.params.id);
        sendSuccess(req, res, await notificationSchedulerService.runScheduleNow(id));
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/job-runs',
    requireAnyPermission(['notifications.manage', 'notifications.view_all', 'notifications.sync']),
    async (req, res, next) => {
      try {
        sendSuccess(req, res, await notificationSchedulerService.listJobRuns(50));
      } catch (err) {
        next(err);
      }
    },
  );

  // Delivery Logs & Retry Mechanism
  router.get(
    '/delivery-logs',
    requireAnyPermission(['notifications.manage', 'notifications.view_all', 'notifications.reports.view']),
    async (req, res, next) => {
      try {
        const query = listDeliveryLogsQuerySchema.parse(req.query);
        sendSuccess(req, res, await listDeliveryLogs(query));
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/delivery-logs/:id/retry',
    requireAnyPermission(['notifications.manage', 'notifications.send']),
    async (req, res, next) => {
      try {
        const id = z.string().uuid().parse(req.params.id);
        sendSuccess(req, res, await retryDeliveryLog(id));
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:id/retry',
    requireAnyPermission(['notifications.manage', 'notifications.send']),
    async (req, res, next) => {
      try {
        const id = z.string().uuid().parse(req.params.id);
        const logs = await listDeliveryLogs({ page: 1, pageSize: 20, failedOnly: true });
        const match = logs.items.find((l) => l.id === id || l.notificationId === id);
        if (!match) {
          throw new NotFoundError('No failed delivery log found for retry.');
        }
        sendSuccess(req, res, await retryDeliveryLog(match.id));
      } catch (err) {
        next(err);
      }
    },
  );

  // User Device Push Registrations (Browser Web Push & Future Mobile App Push Tokens)
  router.get('/devices', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      if (!auth) throw new UnauthorizedError();
      sendSuccess(req, res, await notificationsOpsRepository.listDevicesForUser(auth.user.id));
    } catch (err) {
      next(err);
    }
  });

  router.post('/devices', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      if (!auth) throw new UnauthorizedError();
      const input = registerNotificationDeviceSchema.parse(req.body);
      const device = await notificationsOpsRepository.registerDevice(auth.user.id, input);
      await recordAuditEvent({
        actorUserId: auth.user.id,
        action: 'notifications.device_registered',
        entityType: 'notification_user_devices',
        entityId: device.id,
        afterData: { platform: device.platform, deviceLabel: device.deviceLabel },
        ipAddress: req.ip,
        requestId: getRequestId(req),
      });
      sendSuccess(req, res, device, 201);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/devices/:id', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      if (!auth) throw new UnauthorizedError();
      const id = z.string().uuid().parse(req.params.id);
      const roleCodes = auth.roles.map((r) => r.code);
      const canManage =
        isPrivilegedAdmin(roleCodes) || auth.permissions.includes('notifications.manage');
      const revoked = await notificationsOpsRepository.revokeDevice(id, auth.user.id, canManage);
      if (!revoked) {
        throw new ForbiddenError('Device registration not found or access denied.');
      }
      sendSuccess(req, res, revoked);
    } catch (err) {
      next(err);
    }
  });

  const handleMarkAllRead: RequestHandler = async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      if (!auth) throw new UnauthorizedError();
      const roleCodes = auth.roles.map((r) => r.code);
      const allowedCategories = getAllowedNotificationCategories(auth.permissions, roleCodes);
      await notificationsRepository.markAllRead(auth.user.id, allowedCategories);
      sendSuccess(req, res, { updated: true });
    } catch (err) {
      next(err);
    }
  };

  router.post('/read-all', handleMarkAllRead);
  router.patch('/read-all', handleMarkAllRead);

  router.post('/bulk-action', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      if (!auth) throw new UnauthorizedError();
      const input = bulkNotificationActionSchema.parse(req.body);
      const roleCodes = auth.roles.map((r) => r.code);
      const allowedCategories = getAllowedNotificationCategories(auth.permissions, roleCodes);
      const result = await notificationsRepository.bulkAction(
        auth.user.id,
        input,
        allowedCategories,
      );
      await recordAuditEvent({
        actorUserId: auth.user.id,
        action: `notifications.bulk_${input.action}`,
        entityType: 'notifications',
        entityId: auth.user.id,
        afterData: { count: result.updatedCount, idsCount: input.ids.length },
        ipAddress: req.ip,
        requestId: getRequestId(req),
      });
      sendSuccess(req, res, result);
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/sync-reminders',
    requirePermission('notifications.sync'),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const result = await notificationsRepository.syncSystemReminders();
        await recordAuditEvent({
          actorUserId: auth.user.id,
          action: 'notifications.sync_reminders',
          entityType: 'notifications',
          entityId: 'system_sync',
          afterData: result,
          ipAddress: req.ip,
          requestId: getRequestId(req),
        });
        sendSuccess(req, res, result);
      } catch (err) {
        next(err);
      }
    },
  );

  // Single Notification Read/Detail/Archive/Delete (placed after static subpaths)
  router.get('/:id', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      if (!auth) throw new UnauthorizedError();
      const id = z.string().uuid().parse(req.params.id);
      const roleCodes = auth.roles.map((r) => r.code);
      const canManage =
        isPrivilegedAdmin(roleCodes) || auth.permissions.includes('notifications.manage');
      const item = await notificationsRepository.getById(
        id,
        auth.user.id,
        auth.permissions,
        roleCodes,
        canManage,
      );
      if (!item) {
        throw new NotFoundError('Notification not found or you do not have access to it.');
      }
      sendSuccess(req, res, item);
    } catch (err) {
      next(err);
    }
  });

  const handleMarkRead: RequestHandler = async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      if (!auth) throw new UnauthorizedError();
      const id = z.string().uuid().parse(req.params.id);
      const roleCodes = auth.roles.map((r) => r.code);
      const allowedCategories = getAllowedNotificationCategories(auth.permissions, roleCodes);
      const updated = await notificationsRepository.markRead(id, auth.user.id, allowedCategories);
      if (!updated) {
        throw new NotFoundError('Notification not found or you do not have access to it.');
      }
      sendSuccess(req, res, updated);
    } catch (err) {
      next(err);
    }
  };

  router.post('/:id/read', handleMarkRead);
  router.patch('/:id/read', handleMarkRead);

  router.patch('/:id/unread', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      if (!auth) throw new UnauthorizedError();
      const id = z.string().uuid().parse(req.params.id);
      const roleCodes = auth.roles.map((r) => r.code);
      const allowedCategories = getAllowedNotificationCategories(auth.permissions, roleCodes);
      const updated = await notificationsRepository.markUnread(id, auth.user.id, allowedCategories);
      if (!updated) {
        throw new NotFoundError('Notification not found or you do not have access to it.');
      }
      sendSuccess(req, res, updated);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id/archive', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      if (!auth) throw new UnauthorizedError();
      const id = z.string().uuid().parse(req.params.id);
      const parsed = archiveBodySchema.parse(req.body);
      const archived = parsed?.archived ?? true;
      const roleCodes = auth.roles.map((r) => r.code);
      const allowedCategories = getAllowedNotificationCategories(auth.permissions, roleCodes);
      const updated = await notificationsRepository.setArchiveState(
        id,
        auth.user.id,
        archived,
        allowedCategories,
      );
      if (!updated) {
        throw new NotFoundError('Notification not found or you do not have access to it.');
      }
      sendSuccess(req, res, updated);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      if (!auth) throw new UnauthorizedError();
      const id = z.string().uuid().parse(req.params.id);
      const roleCodes = auth.roles.map((r) => r.code);
      const canManage =
        isPrivilegedAdmin(roleCodes) || auth.permissions.includes('notifications.manage');
      const allowedCategories = getAllowedNotificationCategories(auth.permissions, roleCodes);
      const deleted = await notificationsRepository.softDeleteNotification(
        id,
        auth.user.id,
        canManage,
        allowedCategories,
      );
      if (!deleted) {
        throw new ForbiddenError('Notification not found or you lack permission to delete it.');
      }
      await recordAuditEvent({
        actorUserId: auth.user.id,
        action: 'notifications.deleted',
        entityType: 'notifications',
        entityId: id,
        ipAddress: req.ip,
        requestId: getRequestId(req),
      });
      sendSuccess(req, res, deleted);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
