import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  adminModuleSettingsSchema,
  adminSecurityPolicySchema,
  companySettingsSchema,
  createAccessRequestSchema,
  createBackupRecordSchema,
  createWorkflowSchema,
  decideAccessRequestSchema,
  listAuditLogsQuerySchema,
  requestRestoreSchema,
  systemSettingsConfigSchema,
  updateWorkflowSchema,
} from '@revotek/shared';
import { requireAnyPermission, requireAuth, requirePermission } from '../../middleware/auth.js';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import { getRequestId } from '../../shared/http/request-context.js';
import { sendSuccess } from '../../shared/http/response.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import { getAuthContext } from '../auth/auth.context.js';
import { accessRequestsService } from './access-requests.service.js';
import { adminDashboardService } from './admin-dashboard.service.js';
import { adminOperationsService } from './admin-operations.service.js';
import { adminOrganizationService } from './admin-organization.service.js';
import { adminSecurityService } from './admin-security.service.js';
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

  // Dashboard
  router.get('/dashboard', requirePermission('admin.read'), async (req: Request, res: Response, next: NextFunction) => {
    try {
      const summary = await adminDashboardService.getDashboardSummary();
      sendSuccess(req, res, summary);
    } catch (err) {
      next(err);
    }
  });

  // Safe Public Config & Branding Banner (available to any signed-in ERP user)
  router.get('/public-config', async (req: Request, res: Response, next: NextFunction) => {
    try {
      sendSuccess(req, res, await adminRepository.getPublicConfig());
    } catch (err) {
      next(err);
    }
  });

  // Organization & Hierarchy Integration (Phase 3)
  router.get(
    '/departments-summary',
    requireAnyPermission(['admin.read', 'departments.read']),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        sendSuccess(req, res, await adminOrganizationService.getDepartmentsSummary());
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/org-hierarchy',
    requireAnyPermission(['admin.read', 'departments.read', 'employees.read']),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        sendSuccess(req, res, await adminOrganizationService.getOrgHierarchy());
      } catch (err) {
        next(err);
      }
    },
  );

  // Approval Workflows (Phase 4)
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
        entityId: created?.id,
        afterData: created,
      });
      sendSuccess(req, res, created, 201);
    } catch (err) {
      next(err);
    }
  });

  const updateWorkflowHandler = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const meta = getActorMeta(req);
      const id = z.string().uuid().parse(req.params.id);
      const input = updateWorkflowSchema.parse(req.body);
      const updated = await adminRepository.updateWorkflow(id, input, meta.actorUserId);
      await recordAuditEvent({
        ...meta,
        action: 'admin.workflow_update',
        entityType: 'approval_workflow',
        entityId: id,
        afterData: updated,
      });
      sendSuccess(req, res, updated);
    } catch (err) {
      next(err);
    }
  };
  router.patch('/workflows/:id', requirePermission('workflows.update'), updateWorkflowHandler);
  router.put('/workflows/:id', requirePermission('workflows.update'), updateWorkflowHandler);

  router.delete('/workflows/:id', requirePermission('workflows.update'), async (req: Request, res: Response, next: NextFunction) => {
    try {
      const meta = getActorMeta(req);
      const id = z.string().uuid().parse(req.params.id);
      const deleted = await adminRepository.deleteWorkflow(id);
      await recordAuditEvent({
        ...meta,
        action: 'admin.workflow_delete',
        entityType: 'approval_workflow',
        entityId: id,
        beforeData: deleted,
      });
      sendSuccess(req, res, { deleted: true });
    } catch (err) {
      next(err);
    }
  });

  // Audit Logs (Phase 6: SQL pagination + multi-field filter + export + JSON diff detail)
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

  router.get('/audit-logs/export', requirePermission('audit_logs.read'), async (req: Request, res: Response, next: NextFunction) => {
    try {
      const query = listAuditLogsQuerySchema.parse({ ...req.query, page: 1, pageSize: 100 });
      const result = await adminRepository.listAuditLogs({ ...query, pageSize: 100 });
      const escapeCsv = (val: unknown) => {
        const s = String(val ?? '');
        const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
        return `"${safe.replace(/"/g, '""')}"`;
      };
      const headers = ['Timestamp', 'Actor', 'Email', 'Module', 'Action', 'Entity Type', 'Entity ID', 'IP Address', 'Result', 'Request ID'];
      const lines = [
        headers.join(','),
        ...result.items.map((item) =>
          [
            item.createdAt,
            item.actorName ?? 'System',
            item.actorEmail ?? '',
            item.module ?? '',
            item.action,
            item.entityType,
            item.entityId ?? '',
            item.ipAddress ?? '',
            item.result ?? 'success',
            item.requestId ?? '',
          ]
            .map(escapeCsv)
            .join(','),
        ),
      ];
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="revotek-audit-logs.csv"');
      res.status(200).send(lines.join('\r\n'));
    } catch (err) {
      next(err);
    }
  });

  router.get('/audit-logs/:id', requirePermission('audit_logs.read'), async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = z.string().uuid().parse(req.params.id);
      sendSuccess(req, res, await adminRepository.getAuditLogById(id));
    } catch (err) {
      next(err);
    }
  });

  // Company & System Settings (Phase 4)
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

  // Security Policy, Login Events, Security Alerts & Active Sessions (Phase 5)
  router.get(
    '/security-policy',
    requireAnyPermission(['security.manage', 'settings.read', 'admin.read']),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        sendSuccess(req, res, await adminSecurityService.getSecurityPolicy());
      } catch (err) {
        next(err);
      }
    },
  );

  const updateSecurityPolicyHandler = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const meta = getActorMeta(req);
      const input = adminSecurityPolicySchema.parse(req.body);
      sendSuccess(req, res, await adminSecurityService.updateSecurityPolicy(input, meta));
    } catch (err) {
      next(err);
    }
  };
  router.put(
    '/security-policy',
    requireAnyPermission(['security.manage', 'settings.update']),
    updateSecurityPolicyHandler,
  );
  router.patch(
    '/security-policy',
    requireAnyPermission(['security.manage', 'settings.update']),
    updateSecurityPolicyHandler,
  );

  router.get(
    '/login-events',
    requireAnyPermission(['login_events.read', 'audit_logs.read', 'admin.read']),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = z
          .object({
            page: z.coerce.number().int().min(1).default(1),
            pageSize: z.coerce.number().int().min(1).max(100).default(25),
            eventType: z.string().trim().max(40).optional(),
            search: z.string().trim().max(120).optional(),
            fromDate: z.string().optional(),
            toDate: z.string().optional(),
          })
          .parse(req.query);
        const result = await adminSecurityService.listLoginEvents(query);
        sendSuccess(req, res, result.items, 200, {
          page: query.page,
          pageSize: query.pageSize,
          totalItems: result.totalItems,
          totalPages: Math.max(1, Math.ceil(result.totalItems / query.pageSize)),
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/security-events',
    requireAnyPermission(['login_events.read', 'security.manage', 'admin.read']),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = z
          .object({
            page: z.coerce.number().int().min(1).default(1),
            pageSize: z.coerce.number().int().min(1).max(100).default(25),
            severity: z.string().trim().max(24).optional(),
            isResolved: z.string().trim().max(10).optional(),
          })
          .parse(req.query);
        const result = await adminSecurityService.listSecurityEvents(query);
        sendSuccess(req, res, result.items, 200, {
          page: query.page,
          pageSize: query.pageSize,
          totalItems: result.totalItems,
          totalPages: Math.max(1, Math.ceil(result.totalItems / query.pageSize)),
        });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/security-events/:id/resolve',
    requireAnyPermission(['security.manage', 'settings.update']),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const meta = getActorMeta(req);
        const id = z.string().uuid().parse(req.params.id);
        sendSuccess(req, res, await adminSecurityService.resolveSecurityEvent(id, meta));
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/sessions',
    requireAnyPermission(['sessions.read', 'users.read', 'admin.read']),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const auth = getAuthContext(req);
        const query = z
          .object({
            page: z.coerce.number().int().min(1).default(1),
            pageSize: z.coerce.number().int().min(1).max(100).default(25),
            includeRevoked: z.coerce.boolean().optional().default(false),
            search: z.string().trim().max(120).optional(),
          })
          .parse(req.query);
        const result = await adminSecurityService.listSessions(query, auth?.sessionId);
        sendSuccess(req, res, result.items, 200, {
          page: query.page,
          pageSize: query.pageSize,
          totalItems: result.totalItems,
          totalPages: Math.max(1, Math.ceil(result.totalItems / query.pageSize)),
        });
      } catch (err) {
        next(err);
      }
    },
  );

  const revokeSessionHandler = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const auth = getAuthContext(req);
      if (!auth) throw new UnauthorizedError();
      const meta = getActorMeta(req);
      const sessionId = z.string().uuid().parse(req.params.sessionId);
      await adminSecurityService.revokeSession(
        sessionId,
        meta,
        auth.roles.map((r) => r.code),
      );
      sendSuccess(req, res, { revoked: true });
    } catch (err) {
      next(err);
    }
  };
  router.delete(
    '/sessions/:sessionId',
    requireAnyPermission(['sessions.revoke', 'users.update']),
    revokeSessionHandler,
  );
  router.post(
    '/sessions/:sessionId/revoke',
    requireAnyPermission(['sessions.revoke', 'users.update']),
    revokeSessionHandler,
  );

  // Access Requests (Phase 6)
  router.get('/access-requests', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const auth = getAuthContext(req);
      if (!auth) throw new UnauthorizedError();
      const query = z
        .object({
          page: z.coerce.number().int().min(1).default(1),
          pageSize: z.coerce.number().int().min(1).max(100).default(25),
          status: z.string().trim().max(32).optional(),
          search: z.string().trim().max(120).optional(),
        })
        .parse(req.query);
      const isSuperAdmin = auth.roles.some((r) => r.code === 'ceo_super_admin');
      const canViewAll =
        isSuperAdmin ||
        auth.permissions.includes('access_requests.approve') ||
        auth.permissions.includes('admin.read');
      const result = await accessRequestsService.listRequests(query, {
        userId: auth.user.id,
        canViewAll,
      });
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

  router.post('/access-requests', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const auth = getAuthContext(req);
      if (!auth) throw new UnauthorizedError();
      const meta = getActorMeta(req);
      const input = createAccessRequestSchema.parse(req.body);
      const created = await accessRequestsService.createRequest(input, {
        ...meta,
        actorRoleCodes: auth.roles.map((r) => r.code),
      });
      sendSuccess(req, res, created, 201);
    } catch (err) {
      next(err);
    }
  });

  router.post('/access-requests/:id/decide/:stage', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const auth = getAuthContext(req);
      if (!auth) throw new UnauthorizedError();
      const meta = getActorMeta(req);
      const id = z.string().uuid().parse(req.params.id);
      const stage = z.enum(['manager', 'admin', 'ceo']).parse(req.params.stage);
      if (stage === 'admin' || stage === 'ceo') {
        const isSuperAdmin = auth.roles.some((r) => r.code === 'ceo_super_admin');
        if (
          !isSuperAdmin &&
          !auth.permissions.includes('access_requests.approve') &&
          !auth.permissions.includes('users.update')
        ) {
          throw new UnauthorizedError('Missing approval permission');
        }
      }
      const input = decideAccessRequestSchema.parse(req.body);
      const updated = await accessRequestsService.decideRequest(id, stage, input, {
        ...meta,
        actorRoleCodes: auth.roles.map((r) => r.code),
      });
      sendSuccess(req, res, updated);
    } catch (err) {
      next(err);
    }
  });

  router.post('/access-requests/:id/cancel', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const auth = getAuthContext(req);
      if (!auth) throw new UnauthorizedError();
      const meta = getActorMeta(req);
      const id = z.string().uuid().parse(req.params.id);
      const updated = await accessRequestsService.cancelRequest(id, {
        ...meta,
        actorRoleCodes: auth.roles.map((r) => r.code),
      });
      sendSuccess(req, res, updated);
    } catch (err) {
      next(err);
    }
  });

  // Backups & Dual-Control Recovery (Phase 7)
  router.get(
    '/backups',
    requireAnyPermission(['admin.backup.manage', 'admin.read']),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        sendSuccess(req, res, await adminOperationsService.listBackups());
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/backups',
    requirePermission('admin.backup.manage'),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const meta = getActorMeta(req);
        const input = createBackupRecordSchema.parse(req.body);
        const created = await adminOperationsService.createBackupRecord(input, {
          ...meta,
          actorRoleCodes: auth.roles.map((r) => r.code),
        });
        sendSuccess(req, res, created, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/backups/:id/verify',
    requirePermission('admin.backup.manage'),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const meta = getActorMeta(req);
        const id = z.string().uuid().parse(req.params.id);
        sendSuccess(
          req,
          res,
          await adminOperationsService.verifyBackup(id, {
            ...meta,
            actorRoleCodes: auth.roles.map((r) => r.code),
          }),
        );
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/backups/:id/restore-request',
    requirePermission('admin.backup.manage'),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const meta = getActorMeta(req);
        const id = z.string().uuid().parse(req.params.id);
        const { notes } = requestRestoreSchema.parse(req.body);
        sendSuccess(
          req,
          res,
          await adminOperationsService.requestRestore(id, notes, {
            ...meta,
            actorRoleCodes: auth.roles.map((r) => r.code),
          }),
        );
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/backups/:id/restore-approve',
    requirePermission('admin.backup.manage'),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const meta = getActorMeta(req);
        const id = z.string().uuid().parse(req.params.id);
        sendSuccess(
          req,
          res,
          await adminOperationsService.approveRestore(id, {
            ...meta,
            actorRoleCodes: auth.roles.map((r) => r.code),
          }),
        );
      } catch (err) {
        next(err);
      }
    },
  );

  // System Health (Phase 7)
  router.get(
    '/system-health',
    requireAnyPermission(['admin.health.view', 'admin.read']),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        sendSuccess(req, res, await adminOperationsService.getSystemHealth());
      } catch (err) {
        next(err);
      }
    },
  );

  // Feature Flags (Phase 7)
  router.get(
    '/features',
    requireAnyPermission(['settings.read', 'admin.read']),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        sendSuccess(req, res, await adminOperationsService.listFeatureFlags());
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/features/:featureKey',
    requirePermission('settings.update'),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const meta = getActorMeta(req);
        const featureKey = z.string().trim().min(2).max(64).parse(req.params.featureKey);
        const { isEnabled } = z.object({ isEnabled: z.boolean() }).parse(req.body);
        sendSuccess(
          req,
          res,
          await adminOperationsService.toggleFeatureFlag(featureKey, isEnabled, {
            ...meta,
            actorRoleCodes: auth.roles.map((r) => r.code),
          }),
        );
      } catch (err) {
        next(err);
      }
    },
  );

  // Import/Export Monitor (Phase 7)
  router.get(
    '/import-export',
    requireAnyPermission(['admin.import_export.view', 'audit_logs.read', 'admin.read']),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = z
          .object({
            page: z.coerce.number().int().min(1).default(1),
            pageSize: z.coerce.number().int().min(1).max(100).default(25),
            search: z.string().trim().max(120).optional(),
          })
          .parse(req.query);
        const result = await adminOperationsService.listImportExportActivity(query);
        sendSuccess(req, res, result.items, 200, {
          page: query.page,
          pageSize: query.pageSize,
          totalItems: result.totalItems,
          totalPages: Math.max(1, Math.ceil(result.totalItems / query.pageSize)),
        });
      } catch (err) {
        next(err);
      }
    },
  );

  // Administration Module Settings (Phase 7)
  router.get('/settings', requirePermission('settings.read'), async (req: Request, res: Response, next: NextFunction) => {
    try {
      sendSuccess(req, res, await adminOperationsService.getAdminSettings());
    } catch (err) {
      next(err);
    }
  });

  const updateAdminModuleSettingsHandler = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const auth = getAuthContext(req);
      if (!auth) throw new UnauthorizedError();
      const meta = getActorMeta(req);
      const input = adminModuleSettingsSchema.parse(req.body);
      sendSuccess(
        req,
        res,
        await adminOperationsService.updateAdminSettings(input, {
          ...meta,
          actorRoleCodes: auth.roles.map((r) => r.code),
        }),
      );
    } catch (err) {
      next(err);
    }
  };
  router.put('/settings', requirePermission('settings.update'), updateAdminModuleSettingsHandler);
  router.patch('/settings', requirePermission('settings.update'), updateAdminModuleSettingsHandler);

  return router;
}
