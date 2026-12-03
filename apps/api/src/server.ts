import { createApp } from './app.js';
import { getEnv } from './config/env.js';
import { closeDatabase } from './db/index.js';
import { notificationsRepository } from './modules/notifications/notifications.repository.js';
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

  // Periodic background reminder sync (DMS document expiries, AMC & HR expirations)
  const REMINDER_INTERVAL_MS = 6 * 60 * 60 * 1000;
  const reminderTimer = setInterval(() => {
    void notificationsRepository.syncSystemReminders().catch((err) => {
      logger.warn({ err }, 'Scheduled reminder sync skipped or failed');
    });
  }, REMINDER_INTERVAL_MS);
  reminderTimer.unref();

  const shutdown = (signal: string) => {
    clearInterval(reminderTimer);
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
