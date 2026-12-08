import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { APP_CONSTANTS } from '@revotek/shared';
import { getEnv } from './config/env.js';
import { openApiSpec } from './docs/openapi.js';
import { errorHandler } from './middleware/error-handler.js';
import { createHttpLogger } from './middleware/http-logger.js';
import { requireAuth } from './middleware/auth.js';
import { notFoundHandler } from './middleware/not-found.js';
import { createApiRateLimiter } from './middleware/rate-limit.js';
import { requestIdMiddleware } from './middleware/request-id.js';
import { createAdminRouter } from './modules/admin/admin.routes.js';
import { createAmcRouter } from './modules/amc/amc.routes.js';
import { createAttendanceRouter } from './modules/attendance/attendance.routes.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { createCrmRouter } from './modules/crm/crm.routes.js';
import {
  createAdminCrudRouter,
  createAmcCrudRouter,
  createAttendanceCrudRouter,
  createCrmCrudRouter,
  createCustomersCrudRouter,
  createDocumentsCrudRouter,
  createFinanceCrudRouter,
  createHrCrudRouter,
  createInventoryCrudRouter,
  createPayrollCrudRouter,
  createPurchasesCrudRouter,
} from './modules/crud-ops/crud-ops.routes.js';
import { createCustomersRouter } from './modules/customers/customers.routes.js';
import { createDashboardRouter } from './modules/dashboard/dashboard.routes.js';
import { createDmsRouter } from './modules/dms/dms.routes.js';
import { createDocumentsRouter } from './modules/documents/documents.routes.js';
import { createAnnouncementsRouter } from './modules/ess/ess.routes.js';
import { createRecordExportRouter } from './modules/exports/record-export.routes.js';
import { createFinanceRouter } from './modules/finance/finance.routes.js';
import { createGuidanceRouter } from './modules/guidance/guidance.routes.js';
import { createHealthRouter } from './modules/health/health.routes.js';
import { createHrRouter } from './modules/hr/hr.routes.js';
import { createInventoryRouter } from './modules/inventory/inventory.routes.js';
import { createMediaRouter } from './modules/media/media.routes.js';
import { createNotificationsRouter } from './modules/notifications/notifications.routes.js';
import { createPayrollRouter } from './modules/payroll/payroll.routes.js';
import { createPurchasesRouter } from './modules/purchases/purchases.routes.js';
import { createReportsRouter } from './modules/reports/reports.routes.js';
import { createRolesRouter } from './modules/roles/roles.routes.js';
import { createTasksRouter } from './modules/tasks/tasks.routes.js';
import { createUsersRouter } from './modules/users/users.routes.js';

export function createApp(): Express {
  const env = getEnv();
  const app = express();

  app.disable('x-powered-by');
  if (env.TRUST_PROXY) {
    const hops = Number(env.TRUST_PROXY);
    app.set('trust proxy', Number.isFinite(hops) && hops >= 0 ? hops : env.TRUST_PROXY === 'true' ? 1 : env.TRUST_PROXY);
  }
  app.use(requestIdMiddleware);
  app.use(createHttpLogger());
  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN,
      credentials: true,
    }),
  );
  app.use(cookieParser());
  app.use(APP_CONSTANTS.apiBasePath, createApiRateLimiter());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  const apiRouter = express.Router();
  apiRouter.use('/health', createHealthRouter());
  apiRouter.use('/admin', createAdminRouter());
  apiRouter.use('/admin', createAdminCrudRouter());
  apiRouter.use('/amc', createAmcRouter());
  apiRouter.use('/amc', createAmcCrudRouter());
  apiRouter.use('/announcements', createAnnouncementsRouter());
  apiRouter.use('/auth', createAuthRouter());
  apiRouter.use('/attendance', createAttendanceRouter());
  apiRouter.use('/attendance', createAttendanceCrudRouter());
  apiRouter.use('/crm', createCrmRouter());
  apiRouter.use('/crm', createCrmCrudRouter());
  apiRouter.use('/customers', createCustomersRouter());
  apiRouter.use('/customers', createCustomersCrudRouter());
  apiRouter.use('/dashboard', createDashboardRouter());
  apiRouter.use('/dms', createDmsRouter());
  apiRouter.use('/documents', createDocumentsRouter());
  apiRouter.use('/documents', createDocumentsCrudRouter());
  apiRouter.use('/exports', createRecordExportRouter());
  apiRouter.use('/finance', createFinanceRouter());
  apiRouter.use('/finance', createFinanceCrudRouter());
  apiRouter.use('/guidance', createGuidanceRouter());
  apiRouter.use('/hr', createHrRouter());
  apiRouter.use('/hr', createHrCrudRouter());
  apiRouter.use('/inventory', createInventoryRouter());
  apiRouter.use('/inventory', createInventoryCrudRouter());
  apiRouter.use('/media', createMediaRouter());
  apiRouter.use('/notifications', createNotificationsRouter());
  apiRouter.use('/payroll', createPayrollRouter());
  apiRouter.use('/payroll', createPayrollCrudRouter());
  apiRouter.use('/purchases', createPurchasesRouter());
  apiRouter.use('/purchases', createPurchasesCrudRouter());
  apiRouter.use('/purchase', createPurchasesRouter());
  apiRouter.use('/reports', createReportsRouter());
  apiRouter.use('/tasks', createTasksRouter());
  apiRouter.use('/users', createUsersRouter());
  apiRouter.use('/roles', createRolesRouter());

  if (env.NODE_ENV === 'production') {
    apiRouter.get('/openapi.json', requireAuth, (_req, res) => {
      res.json(openApiSpec);
    });
    apiRouter.use('/docs', requireAuth, swaggerUi.serve, swaggerUi.setup(openApiSpec));
  } else {
    apiRouter.get('/openapi.json', (_req, res) => {
      res.json(openApiSpec);
    });
    apiRouter.use('/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));
  }

  app.use(APP_CONSTANTS.apiBasePath, apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
