import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  companySettingsSchema,
  createWorkflowSchema,
  listAuditLogsQuerySchema,
  systemSettingsConfigSchema,
} from '@revotek/shared';
import { requireAuth, requirePermission } from '../../middleware/auth.js';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import { getRequestId } from '../../shared/http/request-context.js';
import { sendSuccess } from '../../shared/http/response.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import { getAuthContext } from '../auth/auth.context.js';
import { adminRepository } from './admin.repository.js';

function getActorMeta(req: Request) {
  const auth = getAuthContext(req);
  if (!auth) throw new UnauthorizedError();
  return {
    actorUserId: auth.user.id,
    ipAddress: req.ip ?? null,
    requestId: getRequestId(req),
  };
}

export function createAdminRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/workflows', requirePermission('workflows.read'), async (req: Request, res: Response, next: NextFunction) => {
    try {
      sendSuccess(req, res, await adminRepository.listWorkflows());
    } catch (err) {
      next(err);
    }
  });

  router.post('/workflows', requirePermission('workflows.update'), async (req: Request, res: Response, next: NextFunction) => {
    try {
      const meta = getActorMeta(req);
      const input = createWorkflowSchema.parse(req.body);
      const created = await adminRepository.createWorkflow(input, meta.actorUserId);
      await recordAuditEvent({
        ...meta,
        action: 'admin.workflow_create',
        entityType: 'approval_workflow',
        entityId: created?.id ?? null,
        afterData: created,
      });
      sendSuccess(req, res, created, 201);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/workflows/:id', requirePermission('workflows.update'), async (req: Request, res: Response, next: NextFunction) => {
    try {
      const meta = getActorMeta(req);
      const id = z.string().uuid().parse(req.params.id);
      const { isActive } = z.object({ isActive: z.boolean() }).parse(req.body);
      const updated = await adminRepository.toggleWorkflow(id, isActive, meta.actorUserId);
      await recordAuditEvent({
        ...meta,
        action: 'admin.workflow_toggle',
        entityType: 'approval_workflow',
        entityId: id,
        afterData: updated,
      });
      sendSuccess(req, res, updated);
    } catch (err) {
      next(err);
    }
  });

  router.get('/audit-logs', requirePermission('audit_logs.read'), async (req: Request, res: Response, next: NextFunction) => {
    try {
      const query = listAuditLogsQuerySchema.parse(req.query);
      const result = await adminRepository.listAuditLogs(query);
      sendSuccess(req, res, result.items, 200, {
        page: query.page,
        pageSize: query.pageSize,
        totalItems: result.totalItems,
        totalPages: Math.max(1, Math.ceil(result.totalItems / query.pageSize)),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/company-settings', requirePermission('settings.read'), async (req: Request, res: Response, next: NextFunction) => {
    try {
      sendSuccess(req, res, await adminRepository.getCompanySettings());
    } catch (err) {
      next(err);
    }
  });

  router.patch('/company-settings', requirePermission('settings.update'), async (req: Request, res: Response, next: NextFunction) => {
    try {
      const meta = getActorMeta(req);
      const input = companySettingsSchema.parse(req.body);
      const updated = await adminRepository.updateCompanySettings(input, meta.actorUserId);
      await recordAuditEvent({
        ...meta,
        action: 'admin.company_settings_update',
        entityType: 'system_setting',
        entityId: 'company_profile',
        afterData: updated,
      });
      sendSuccess(req, res, updated);
    } catch (err) {
      next(err);
    }
  });

  router.get('/system-settings', requirePermission('settings.read'), async (req: Request, res: Response, next: NextFunction) => {
    try {
      sendSuccess(req, res, await adminRepository.getSystemConfig());
    } catch (err) {
      next(err);
    }
  });

  router.patch('/system-settings', requirePermission('settings.update'), async (req: Request, res: Response, next: NextFunction) => {
    try {
      const meta = getActorMeta(req);
      const input = systemSettingsConfigSchema.parse(req.body);
      const updated = await adminRepository.updateSystemConfig(input, meta.actorUserId);
      await recordAuditEvent({
        ...meta,
        action: 'admin.system_settings_update',
        entityType: 'system_setting',
        entityId: 'system_config',
        afterData: updated,
      });
      sendSuccess(req, res, updated);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
