import { Router } from 'express';
import { requireAnyPermission, requireAuth, requirePermission } from '../../middleware/auth.js';
import { withMobileIdempotency } from '../../middleware/idempotency.js';
import {
  adjustLeaveBalanceController,
  cancelLeaveRequestController,
  checkInAttendanceController,
  checkInMeAttendanceController,
  checkOutAttendanceController,
  checkOutMeAttendanceController,
  correctAttendanceController,
  createCorrectionRequestController,
  createHolidayController,
  createLeaveRequestController,
  createLeaveTypeController,
  createMyCorrectionRequestController,
  createShiftChangeRequestController,
  createShiftController,
  getMyScheduleController,
  getMyTodayAttendanceController,
  listAttendanceController,
  listCorrectionRequestsController,
  listHolidaysController,
  listLeaveBalanceTransactionsController,
  listLeaveBalancesController,
  listLeaveRequestsController,
  listLeaveTypesController,
  listMyAttendanceController,
  listMyCorrectionRequestsController,
  listShiftChangeRequestsController,
  listShiftsController,
  reviewCorrectionRequestController,
  reviewLeaveRequestController,
  reviewShiftChangeRequestController,
  updateShiftController,
} from './attendance.controller.js';

export function createAttendanceRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // Shifts & Shift Changes
  router.get('/shifts', requirePermission('shifts.read'), listShiftsController);
  router.post('/shifts', requirePermission('shifts.create'), createShiftController);
  router.patch('/shifts/:shiftId', requirePermission('shifts.update'), updateShiftController);
  router.get(
    '/shift-change-requests',
    requirePermission('shifts.read'),
    listShiftChangeRequestsController,
  );
  router.post(
    '/shift-change-requests',
    requireAnyPermission(['shifts.read', 'shifts.update', 'attendance.create']),
    createShiftChangeRequestController,
  );
  router.post(
    '/shift-change-requests/:requestId/review',
    requirePermission('shifts.update'),
    reviewShiftChangeRequestController,
  );

  // Holidays
  router.get('/holidays', requirePermission('holidays.read'), listHolidaysController);
  router.post('/holidays', requirePermission('holidays.create'), createHolidayController);

  // Attendance Records & Corrections
  router.get('/me/today', getMyTodayAttendanceController);
  router.get('/me/records', listMyAttendanceController);
  router.get('/me/schedule', getMyScheduleController);
  router.get('/me/correction-requests', listMyCorrectionRequestsController);
  router.post('/me/correction-requests', createMyCorrectionRequestController);
  router.post('/me/check-in', withMobileIdempotency(), checkInMeAttendanceController);
  router.post('/me/check-out', withMobileIdempotency(), checkOutMeAttendanceController);
  router.get('/records', requirePermission('attendance.read'), listAttendanceController);
  router.post(
    '/records/check-in',
    requirePermission('attendance.create'),
    withMobileIdempotency(),
    checkInAttendanceController,
  );
  router.post(
    '/records/:recordId/check-out',
    requireAnyPermission(['attendance.create', 'attendance.update']),
    withMobileIdempotency(),
    checkOutAttendanceController,
  );
  router.patch(
    '/records/:recordId/correct',
    requirePermission('attendance.update'),
    correctAttendanceController,
  );
  router.get(
    '/correction-requests',
    requirePermission('attendance.read'),
    listCorrectionRequestsController,
  );
  router.post(
    '/correction-requests',
    requireAnyPermission(['attendance.create', 'attendance.update']),
    createCorrectionRequestController,
  );
  router.post(
    '/correction-requests/:requestId/review',
    requirePermission('attendance.update'),
    reviewCorrectionRequestController,
  );

  // Leave Types, Balances & Requests
  router.get('/leave-types', requirePermission('leave.read'), listLeaveTypesController);
  router.post('/leave-types', requirePermission('leave.types.manage'), createLeaveTypeController);
  router.get('/leave-balances', requirePermission('leave.read'), listLeaveBalancesController);
  router.get(
    '/leave-balances/transactions',
    requirePermission('leave.read'),
    listLeaveBalanceTransactionsController,
  );
  router.post(
    '/leave-balances/adjust',
    requirePermission('leave.types.manage'),
    adjustLeaveBalanceController,
  );
  router.get('/leave-requests', requirePermission('leave.read'), listLeaveRequestsController);
  router.post('/leave-requests', requirePermission('leave.create'), createLeaveRequestController);
  router.post(
    '/leave-requests/:requestId/review',
    requirePermission('leave.approve'),
    reviewLeaveRequestController,
  );
  router.post(
    '/leave-requests/:requestId/cancel',
    requireAnyPermission(['leave.create', 'leave.approve']),
    cancelLeaveRequestController,
  );

  return router;
}
