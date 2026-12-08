import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import {
  adjustLeaveBalanceSchema,
  attendanceCheckInSchema,
  attendanceCheckOutSchema,
  attendanceCorrectionSchema,
  createAttendanceCorrectionRequestSchema,
  createMyAttendanceCorrectionRequestSchema,
  createHolidaySchema,
  createLeaveRequestSchema,
  createLeaveTypeSchema,
  createShiftChangeRequestSchema,
  createShiftSchema,
  isoDateSchema,
  listAttendanceQuerySchema,
  reviewAttendanceCorrectionRequestSchema,
  reviewLeaveRequestSchema,
  reviewShiftChangeRequestSchema,
  updateShiftSchema,
} from '@revotek/shared';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import { getRequestId } from '../../shared/http/request-context.js';
import { sendSuccess } from '../../shared/http/response.js';
import { getAuthContext } from '../auth/auth.context.js';
import { attendanceService } from './attendance.service.js';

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
    const { shiftId } = z.object({ shiftId: z.string().uuid() }).parse(req.params);
    const input = updateShiftSchema.parse(req.body);
    sendSuccess(req, res, await attendanceService.updateShift(shiftId, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listShiftChangeRequestsController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    sendSuccess(req, res, await attendanceService.listShiftChangeRequests(getRequiredAuth(req)));
  } catch (err) {
    next(err);
  }
}

export async function createShiftChangeRequestController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = createShiftChangeRequestSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await attendanceService.createShiftChangeRequest(
        input,
        getActorMeta(req),
        getRequiredAuth(req),
      ),
      201,
    );
  } catch (err) {
    next(err);
  }
}

export async function reviewShiftChangeRequestController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { requestId } = z.object({ requestId: z.string().uuid() }).parse(req.params);
    const input = reviewShiftChangeRequestSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await attendanceService.reviewShiftChangeRequest(
        requestId,
        input,
        getActorMeta(req),
        getRequiredAuth(req),
      ),
    );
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
    const result = await attendanceService.listAttendance(query, getRequiredAuth(req));
    sendSuccess(req, res, result.items, 200, result.pagination);
  } catch (err) {
    next(err);
  }
}

export async function getMyTodayAttendanceController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    sendSuccess(req, res, await attendanceService.getMyTodayAttendance(getRequiredAuth(req)));
  } catch (err) {
    next(err);
  }
}

export async function listMyAttendanceController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const query = listAttendanceQuerySchema.parse(req.query);
    const result = await attendanceService.listMyAttendance(query, getRequiredAuth(req));
    sendSuccess(req, res, result.items, 200, result.pagination);
  } catch (err) {
    next(err);
  }
}

export async function getMyScheduleController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    sendSuccess(req, res, await attendanceService.getMySchedule(getRequiredAuth(req)));
  } catch (err) {
    next(err);
  }
}

export async function listMyCorrectionRequestsController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    sendSuccess(req, res, await attendanceService.listMyCorrectionRequests(getRequiredAuth(req)));
  } catch (err) {
    next(err);
  }
}

export async function createMyCorrectionRequestController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = createMyAttendanceCorrectionRequestSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await attendanceService.createMyCorrectionRequest(
        input,
        getActorMeta(req),
        getRequiredAuth(req),
      ),
      201,
    );
  } catch (err) {
    next(err);
  }
}

export async function checkInMeAttendanceController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const selfSchema = attendanceCheckInSchema
      .omit({ employeeId: true })
      .extend({ attendanceDate: isoDateSchema.optional() });
    const input = selfSchema.parse(req.body ?? {});
    sendSuccess(
      req,
      res,
      await attendanceService.checkInMe(input, getActorMeta(req), getRequiredAuth(req)),
      201,
    );
  } catch (err) {
    next(err);
  }
}

export async function checkOutMeAttendanceController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = attendanceCheckOutSchema.parse(req.body ?? {});
    sendSuccess(
      req,
      res,
      await attendanceService.checkOutMe(input, getActorMeta(req), getRequiredAuth(req)),
    );
  } catch (err) {
    next(err);
  }
}

export async function checkInAttendanceController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = attendanceCheckInSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await attendanceService.checkIn(input, getActorMeta(req), getRequiredAuth(req)),
      201,
    );
  } catch (err) {
    next(err);
  }
}

export async function checkOutAttendanceController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { recordId } = z.object({ recordId: z.string().uuid() }).parse(req.params);
    const input = attendanceCheckOutSchema.parse(req.body ?? {});
    sendSuccess(
      req,
      res,
      await attendanceService.checkOut(recordId, input, getActorMeta(req), getRequiredAuth(req)),
    );
  } catch (err) {
    next(err);
  }
}

export async function correctAttendanceController(req: Request, res: Response, next: NextFunction) {
  try {
    const { recordId } = z.object({ recordId: z.string().uuid() }).parse(req.params);
    const input = attendanceCorrectionSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await attendanceService.correctAttendance(
        recordId,
        input,
        getActorMeta(req),
        getRequiredAuth(req),
      ),
    );
  } catch (err) {
    next(err);
  }
}

export async function listCorrectionRequestsController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    sendSuccess(req, res, await attendanceService.listCorrectionRequests(getRequiredAuth(req)));
  } catch (err) {
    next(err);
  }
}

export async function createCorrectionRequestController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = createAttendanceCorrectionRequestSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await attendanceService.createCorrectionRequest(
        input,
        getActorMeta(req),
        getRequiredAuth(req),
      ),
      201,
    );
  } catch (err) {
    next(err);
  }
}

export async function reviewCorrectionRequestController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { requestId } = z.object({ requestId: z.string().uuid() }).parse(req.params);
    const input = reviewAttendanceCorrectionRequestSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await attendanceService.reviewCorrectionRequest(
        requestId,
        input,
        getActorMeta(req),
        getRequiredAuth(req),
      ),
    );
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

export async function listLeaveBalancesController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const query = z
      .object({
        employeeId: z.string().uuid().optional(),
        year: z.coerce.number().int().min(2020).max(2100).optional(),
      })
      .parse(req.query);
    sendSuccess(
      req,
      res,
      await attendanceService.listLeaveBalances(query, getRequiredAuth(req)),
    );
  } catch (err) {
    next(err);
  }
}

export async function listLeaveBalanceTransactionsController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { employeeId } = z.object({ employeeId: z.string().uuid().optional() }).parse(req.query);
    sendSuccess(
      req,
      res,
      await attendanceService.listLeaveBalanceTransactions(employeeId, getRequiredAuth(req)),
    );
  } catch (err) {
    next(err);
  }
}

export async function adjustLeaveBalanceController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = adjustLeaveBalanceSchema.parse(req.body);
    sendSuccess(req, res, await attendanceService.adjustLeaveBalance(input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listLeaveRequestsController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const query = z
      .object({
        status: z.string().optional(),
        employeeId: z.string().uuid().optional(),
      })
      .parse(req.query);
    sendSuccess(
      req,
      res,
      await attendanceService.listLeaveRequests(query, getRequiredAuth(req)),
    );
  } catch (err) {
    next(err);
  }
}

export async function createLeaveRequestController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = createLeaveRequestSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await attendanceService.createLeaveRequest(input, getActorMeta(req), getRequiredAuth(req)),
      201,
    );
  } catch (err) {
    next(err);
  }
}

export async function reviewLeaveRequestController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { requestId } = z.object({ requestId: z.string().uuid() }).parse(req.params);
    const input = reviewLeaveRequestSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await attendanceService.reviewLeaveRequest(
        requestId,
        input,
        getActorMeta(req),
        getRequiredAuth(req),
      ),
    );
  } catch (err) {
    next(err);
  }
}

export async function cancelLeaveRequestController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { requestId } = z.object({ requestId: z.string().uuid() }).parse(req.params);
    sendSuccess(
      req,
      res,
      await attendanceService.cancelLeaveRequest(requestId, getActorMeta(req), getRequiredAuth(req)),
    );
  } catch (err) {
    next(err);
  }
}
