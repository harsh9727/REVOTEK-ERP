import type { NextFunction, Request, Response } from 'express';
import {
  attendanceCheckInSchema,
  attendanceCheckOutSchema,
  attendanceCorrectionSchema,
  createHolidaySchema,
  createLeaveRequestSchema,
  createLeaveTypeSchema,
  createShiftSchema,
  listAttendanceQuerySchema,
  reviewLeaveRequestSchema,
  updateShiftSchema,
} from '@revotek/shared';
import { z } from 'zod';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import { getRequestId } from '../../shared/http/request-context.js';
import { sendSuccess } from '../../shared/http/response.js';
import { getAuthContext } from '../auth/auth.context.js';
import { attendanceService } from './attendance.service.js';

const uuidParam = (field: string) => z.object({ [field]: z.string().uuid(`Invalid ${field}`) });

function getActorMeta(req: Request) {
  const auth = getAuthContext(req);
  if (!auth) throw new UnauthorizedError();
  return {
    actorUserId: auth.user.id,
    ipAddress: req.ip ?? null,
    requestId: getRequestId(req),
  };
}

export async function listShiftsController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await attendanceService.listShifts());
  } catch (err) {
    next(err);
  }
}

export async function createShiftController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createShiftSchema.parse(req.body);
    sendSuccess(req, res, await attendanceService.createShift(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function updateShiftController(req: Request, res: Response, next: NextFunction) {
  try {
    const { shiftId } = uuidParam('shiftId').parse(req.params);
    const input = updateShiftSchema.parse(req.body);
    sendSuccess(req, res, await attendanceService.updateShift(shiftId!, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listHolidaysController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await attendanceService.listHolidays());
  } catch (err) {
    next(err);
  }
}

export async function createHolidayController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createHolidaySchema.parse(req.body);
    sendSuccess(req, res, await attendanceService.createHoliday(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function listAttendanceController(req: Request, res: Response, next: NextFunction) {
  try {
    const query = listAttendanceQuerySchema.parse(req.query);
    const result = await attendanceService.listAttendance(query);
    sendSuccess(req, res, result.items, 200, result.pagination);
  } catch (err) {
    next(err);
  }
}

export async function checkInController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = attendanceCheckInSchema.parse(req.body);
    sendSuccess(req, res, await attendanceService.checkIn(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function checkOutController(req: Request, res: Response, next: NextFunction) {
  try {
    const { recordId } = uuidParam('recordId').parse(req.params);
    const input = attendanceCheckOutSchema.parse(req.body);
    sendSuccess(req, res, await attendanceService.checkOut(recordId!, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function correctAttendanceController(req: Request, res: Response, next: NextFunction) {
  try {
    const { recordId } = uuidParam('recordId').parse(req.params);
    const input = attendanceCorrectionSchema.parse(req.body);
    sendSuccess(req, res, await attendanceService.correctAttendance(recordId!, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listLeaveTypesController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await attendanceService.listLeaveTypes());
  } catch (err) {
    next(err);
  }
}

export async function createLeaveTypeController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createLeaveTypeSchema.parse(req.body);
    sendSuccess(req, res, await attendanceService.createLeaveType(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function listLeaveRequestsController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await attendanceService.listLeaveRequests());
  } catch (err) {
    next(err);
  }
}

export async function createLeaveRequestController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createLeaveRequestSchema.parse(req.body);
    sendSuccess(req, res, await attendanceService.createLeaveRequest(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function reviewLeaveRequestController(req: Request, res: Response, next: NextFunction) {
  try {
    const { requestId } = uuidParam('requestId').parse(req.params);
    const input = reviewLeaveRequestSchema.parse(req.body);
    sendSuccess(req, res, await attendanceService.reviewLeaveRequest(requestId!, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}
