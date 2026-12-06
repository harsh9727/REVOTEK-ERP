import type { Request } from 'express';
import type { PaginationMeta } from '@revotek/shared';
import { getAuthContext } from '../../modules/auth/auth.context.js';
import { UnauthorizedError } from '../errors/app-error.js';
import { getRequestId } from './request-context.js';

export interface RequestActorMeta {
  actorUserId: string;
  ipAddress: string | null;
  requestId: string;
}

/** Extract authenticated actor metadata and request audit context. */
export function getActorMeta(req: Request): RequestActorMeta {
  const auth = getAuthContext(req);
  if (!auth) throw new UnauthorizedError();
  return {
    actorUserId: auth.user.id,
    ipAddress: req.ip ?? null,
    requestId: getRequestId(req),
  };
}

/** Build consistent API pagination metadata from query params and total record count. */
export function buildPaginationMeta(
  page: number,
  pageSize: number,
  totalItems: number,
): PaginationMeta {
  return {
    page,
    pageSize,
    totalItems,
    totalPages: Math.max(1, Math.ceil(totalItems / pageSize)),
  };
}
