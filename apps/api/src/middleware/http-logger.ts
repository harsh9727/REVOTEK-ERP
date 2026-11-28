import { pinoHttp, type HttpLogger } from 'pino-http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { getRequestId } from '../shared/http/request-context.js';
import { getLogger } from '../shared/logger/logger.js';

export function createHttpLogger(): HttpLogger {
  return pinoHttp({
    logger: getLogger(),
    genReqId: (req: IncomingMessage) => getRequestId(req),
    customLogLevel: (_req: IncomingMessage, res: ServerResponse, err?: Error) => {
      if (err || res.statusCode >= 500) return 'error';
      if (res.statusCode >= 400) return 'warn';
      return 'info';
    },
    customSuccessMessage: (req: IncomingMessage, res: ServerResponse) =>
      `${req.method ?? 'UNKNOWN'} ${req.url ?? ''} -> ${res.statusCode}`,
    customErrorMessage: (req: IncomingMessage, res: ServerResponse, err: Error) =>
      `${req.method ?? 'UNKNOWN'} ${req.url ?? ''} -> ${res.statusCode}: ${err.message}`,
  });
}
