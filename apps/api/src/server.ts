import { createApp } from './app.js';
import { getEnv } from './config/env.js';
import { closeDatabase } from './db/index.js';
import { notificationSchedulerService } from './modules/notifications/notification-scheduler.service.js';
import { accessRequestsService } from './modules/admin/access-requests.service.js';
import { adminSecurityService } from './modules/admin/admin-security.service.js';
import { reportSchedulerService } from './modules/reports/report-scheduler.service.js';
import { tasksFieldRepository } from './modules/tasks/tasks-field.repository.js';
import { getLogger } from './shared/logger/logger.js';
import { validateSmtpStartup } from './shared/mail/mailer.js';

function startServer(): void {
  const env = getEnv();
  const logger = getLogger();
  validateSmtpStartup();
  const app = createApp();

  const server = app.listen(env.PORT, () => {
    logger.info(
      { port: env.PORT, env: env.NODE_ENV },
      `Revotek ERP API listening on http://localhost:${env.PORT}/api/v1`,
    );
  });

  // Persistent Notification & Report Scheduler Tick (60s polling)
  const SCHEDULER_TICK_MS = 60 * 1000;
  let lastRecurringTaskRunAt = 0;
  const schedulerTimer = setInterval(() => {
    void notificationSchedulerService.runTick().catch((err) => {
      logger.warn({ err }, 'Notification scheduler tick skipped or failed');
    });
    void reportSchedulerService.runTick().catch((err) => {
      logger.warn({ err }, 'Report scheduler tick skipped or failed');
    });
    void adminSecurityService.cleanupExpiredAuthRecords().catch((err) => {
      logger.warn({ err }, 'Auth session/OTP cleanup skipped or failed');
    });
    void accessRequestsService.expireTemporaryAccessGrants().catch((err) => {
      logger.warn({ err }, 'Temporary access grant expiry check skipped or failed');
    });
    const nowMs = Date.now();
    if (nowMs - lastRecurringTaskRunAt >= 15 * 60 * 1000) {
      lastRecurringTaskRunAt = nowMs;
      void tasksFieldRepository.generateDueRecurringAndAmcTasks(null).catch((err) => {
        logger.warn({ err }, 'Recurring task & AMC visit scheduler tick skipped or failed');
      });
    }
  }, SCHEDULER_TICK_MS);
  schedulerTimer.unref();

  const shutdown = (signal: string) => {
    clearInterval(schedulerTimer);
    logger.info({ signal }, 'Graceful shutdown initiated');
    server.close(async (closeErr) => {
      if (closeErr) {
        logger.error({ err: closeErr }, 'Error closing HTTP server');
        process.exit(1);
      }
      await closeDatabase();
      logger.info('Server and database pool closed cleanly');
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer();
