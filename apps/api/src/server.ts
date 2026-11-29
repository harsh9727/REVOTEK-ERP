import { createApp } from './app.js';
import { getEnv } from './config/env.js';
import { closeDatabase } from './db/index.js';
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

  const shutdown = (signal: string) => {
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
