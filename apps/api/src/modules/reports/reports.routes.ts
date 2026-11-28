import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { REPORT_DOMAINS, type ReportDomain } from '@revotek/shared';
import { requireAuth } from '../../middleware/auth.js';
import { ForbiddenError, UnauthorizedError } from '../../shared/errors/app-error.js';
import { sendSuccess } from '../../shared/http/response.js';
import { getAuthContext } from '../auth/auth.context.js';
import { renderReportPdf } from './report-pdf.js';
import { reportsRepository } from './reports.repository.js';

function assertReportPermission(req: Request, domain: ReportDomain) {
  const auth = getAuthContext(req);
  if (!auth) throw new UnauthorizedError();
  if (auth.roles.some((r) => r.code === 'ceo_super_admin')) return;

  const requiredPerm =
    domain === 'payroll'
      ? 'payroll.export'
      : domain === 'finance'
        ? 'finance.export'
        : 'reports.read';

  if (!auth.permissions.includes(requiredPerm)) {
    throw new ForbiddenError(`Missing permission '${requiredPerm}' for ${domain} report`);
  }
}

export function createReportsRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/:domain', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const domain = z.enum(REPORT_DOMAINS).parse(req.params.domain);
      assertReportPermission(req, domain);
      sendSuccess(req, res, await reportsRepository.generate(domain));
    } catch (err) {
      next(err);
    }
  });

  router.get('/:domain/pdf', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const domain = z.enum(REPORT_DOMAINS).parse(req.params.domain);
      assertReportPermission(req, domain);
      const dataset = await reportsRepository.generate(domain);
      const buffer = await renderReportPdf(dataset);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="revotek-${domain}-report.pdf"`);
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
