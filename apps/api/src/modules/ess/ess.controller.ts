import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import {
  addEmployeeRequestCommentSchema,
  createAnnouncementSchema,
  createEmployeeRequestSchema,
  listAnnouncementsQuerySchema,
  listEmployeeRequestsQuerySchema,
  reviewEmployeeRequestSchema,
  updateAnnouncementSchema,
} from '@revotek/shared';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import { getRequestId } from '../../shared/http/request-context.js';
import { sendSuccess } from '../../shared/http/response.js';
import { getAuthContext } from '../auth/auth.context.js';
import { essService } from './ess.service.js';

function getActorMeta(req: Request) {
  const auth = getAuthContext(req);
  if (!auth) throw new UnauthorizedError();
  return {
    actorUserId: auth.user.id,
    ipAddress: req.ip ?? null,
    requestId: getRequestId(req),
  };
}

function getRequiredAuth(req: Request) {
  const auth = getAuthContext(req);
  if (!auth) throw new UnauthorizedError();
  return auth;
}

export async function listEmployeeRequestsController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const query = listEmployeeRequestsQuerySchema.parse(req.query);
    const result = await essService.listEmployeeRequests(query, getRequiredAuth(req));
    sendSuccess(req, res, result.items, 200, result.pagination);
  } catch (err) {
    next(err);
  }
}

export async function createEmployeeRequestController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = createEmployeeRequestSchema.parse(req.body);
    const created = await essService.createEmployeeRequest(
      input,
      getActorMeta(req),
      getRequiredAuth(req),
    );
    sendSuccess(req, res, created, 201);
  } catch (err) {
    next(err);
  }
}

export async function getEmployeeRequestDetailController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { requestId } = z.object({ requestId: z.string().uuid() }).parse(req.params);
    const bundle = await essService.getEmployeeRequestDetail(requestId, getRequiredAuth(req));
    sendSuccess(req, res, bundle);
  } catch (err) {
    next(err);
  }
}

export async function addEmployeeRequestCommentController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { requestId } = z.object({ requestId: z.string().uuid() }).parse(req.params);
    const input = addEmployeeRequestCommentSchema.parse(req.body);
    const created = await essService.addEmployeeRequestComment(
      requestId,
      input,
      getActorMeta(req),
      getRequiredAuth(req),
    );
    sendSuccess(req, res, created, 201);
  } catch (err) {
    next(err);
  }
}

export async function cancelEmployeeRequestController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { requestId } = z.object({ requestId: z.string().uuid() }).parse(req.params);
    const cancelled = await essService.cancelEmployeeRequest(
      requestId,
      getActorMeta(req),
      getRequiredAuth(req),
    );
    sendSuccess(req, res, cancelled);
  } catch (err) {
    next(err);
  }
}

export async function reviewEmployeeRequestController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { requestId } = z.object({ requestId: z.string().uuid() }).parse(req.params);
    const input = reviewEmployeeRequestSchema.parse(req.body);
    const updated = await essService.reviewEmployeeRequest(
      requestId,
      input,
      getActorMeta(req),
      getRequiredAuth(req),
    );
    sendSuccess(req, res, updated);
  } catch (err) {
    next(err);
  }
}

export async function listAnnouncementsController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const query = listAnnouncementsQuerySchema.parse(req.query);
    const result = await essService.listAnnouncements(query, getRequiredAuth(req));
    sendSuccess(
      req,
      res,
      { items: result.items, unreadCount: result.unreadCount },
      200,
      result.pagination,
    );
  } catch (err) {
    next(err);
  }
}

export async function getAnnouncementDetailController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { announcementId } = z.object({ announcementId: z.string().uuid() }).parse(req.params);
    const item = await essService.getAnnouncementDetail(announcementId, getRequiredAuth(req));
    sendSuccess(req, res, item);
  } catch (err) {
    next(err);
  }
}

export async function markAnnouncementReadController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { announcementId } = z.object({ announcementId: z.string().uuid() }).parse(req.params);
    const result = await essService.markAnnouncementRead(announcementId, getRequiredAuth(req));
    sendSuccess(req, res, result);
  } catch (err) {
    next(err);
  }
}

export async function createAnnouncementController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = createAnnouncementSchema.parse(req.body);
    const created = await essService.createAnnouncement(
      input,
      getActorMeta(req),
      getRequiredAuth(req),
    );
    sendSuccess(req, res, created, 201);
  } catch (err) {
    next(err);
  }
}

export async function updateAnnouncementController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { announcementId } = z.object({ announcementId: z.string().uuid() }).parse(req.params);
    const input = updateAnnouncementSchema.parse(req.body);
    const updated = await essService.updateAnnouncement(
      announcementId,
      input,
      getActorMeta(req),
      getRequiredAuth(req),
    );
    sendSuccess(req, res, updated);
  } catch (err) {
    next(err);
  }
}

export async function publishAnnouncementController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { announcementId } = z.object({ announcementId: z.string().uuid() }).parse(req.params);
    const updated = await essService.publishAnnouncement(
      announcementId,
      getActorMeta(req),
      getRequiredAuth(req),
    );
    sendSuccess(req, res, updated);
  } catch (err) {
    next(err);
  }
}

export async function archiveAnnouncementController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { announcementId } = z.object({ announcementId: z.string().uuid() }).parse(req.params);
    const updated = await essService.archiveAnnouncement(
      announcementId,
      getActorMeta(req),
      getRequiredAuth(req),
    );
    sendSuccess(req, res, updated);
  } catch (err) {
    next(err);
  }
}
