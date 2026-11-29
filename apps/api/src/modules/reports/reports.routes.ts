import { Router } from 'express';
import { z } from 'zod';
import { REPORT_DOMAINS, type ReportDomain } from '@revotek/shared';
import { requireAuth } from '../../middleware/auth.js';
import { ForbiddenError, UnauthorizedError } from '../../shared/errors/app-error.js';
import { getRequestId } from '../../shared/http/request-context.js';
import { sendSuccess } from '../../shared/http/response.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import { getAuthContext } from '../auth/auth.context.js';
import { renderReportPdf } from './report-pdf.js';
import { reportsRepository } from './reports.repository.js';

const domainParamsSchema = z.object({
  domain: z.enum(REPORT_DOMAINS),
});

function assertReportPermission(permissions: string[], domain: ReportDomain): void {
  const permSet = new Set(permissions);
  if (domain === 'payroll') {
    if (!permSet.has('payroll.read') || !permSet.has('reports.export')) {
      throw new ForbiddenError('Missing payroll.read or reports.export permission');
    }
    return;
  }
  if (domain === 'finance') {
    if (!permSet.has('finance.read') || !permSet.has('finance.export')) {
      throw new ForbiddenError('Missing finance.read or finance.export permission');
    }
    return;
  }
  if (domain === 'hr') {
    if (!permSet.has('employees.read')) {
      throw new ForbiddenError('Missing employees.read permission for HR reports');
    }
    return;
  }
  if (domain === 'attendance') {
    if (!permSet.has('attendance.read') && !permSet.has('leave.read')) {
      throw new ForbiddenError('Missing attendance.read or leave.read permission');
    }
    return;
  }
  if (!permSet.has('reports.read') && !permSet.has(`${domain}.read`)) {
    throw new ForbiddenError(`Missing reports.read or ${domain}.read permission`);
  }
}

export function createReportsRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/:domain', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      if (!auth) throw new UnauthorizedError();
      const { domain } = domainParamsSchema.parse(req.params);
      const subType =
        typeof req.query.subType === 'string' && req.query.subType.trim()
          ? req.query.subType.trim()
          : undefined;

      assertReportPermission(auth.permissions, domain);
      const dataset = await reportsRepository.generate(domain, subType);

      await recordAuditEvent({
        actorUserId: auth.user.id,
        action: 'reports.view',
        entityType: 'report',
        entityId: subType ? `${domain}:${subType}` : domain,
        ipAddress: req.ip ?? null,
        requestId: getRequestId(req),
      });

      sendSuccess(req, res, dataset);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:domain/pdf', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      if (!auth) throw new UnauthorizedError();
      const { domain } = domainParamsSchema.parse(req.params);
      const subType =
        typeof req.query.subType === 'string' && req.query.subType.trim()
          ? req.query.subType.trim()
          : undefined;

      assertReportPermission(auth.permissions, domain);
      const dataset = await reportsRepository.generate(domain, subType);
      const buffer = await renderReportPdf(dataset);

      await recordAuditEvent({
        actorUserId: auth.user.id,
        action: 'reports.export_pdf',
        entityType: 'report',
        entityId: subType ? `${domain}:${subType}` : domain,
        ipAddress: req.ip ?? null,
        requestId: getRequestId(req),
      });

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="revotek-${subType || domain}-report.pdf"`,
      );
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
