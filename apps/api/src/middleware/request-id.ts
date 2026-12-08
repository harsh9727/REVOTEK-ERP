import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { runWithRequestContext, setRequestId } from '../shared/http/request-context.js';

function resolveRequestModule(req: Request): string | null {
  const rawPath = (req.originalUrl || req.url || '').split('?')[0] ?? '';
  const match = /^\/api\/v\d+\/([a-z0-9_-]+)/i.exec(rawPath);
  return match?.[1] ? match[1].toLowerCase().slice(0, 64) : null;
}

export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header('x-request-id');
  const requestId = incoming && incoming.trim().length > 0 ? incoming.trim() : randomUUID();
  const userAgent = req.header('user-agent')?.trim().slice(0, 500) || null;
  const ipAddress = req.ip || req.socket?.remoteAddress || null;
  const moduleName = resolveRequestModule(req);

  setRequestId(req, requestId);
  res.setHeader('X-Request-Id', requestId);
  runWithRequestContext(
    {
      requestId,
      ipAddress,
      userAgent,
      module: moduleName,
    },
    () => next(),
  );
}
