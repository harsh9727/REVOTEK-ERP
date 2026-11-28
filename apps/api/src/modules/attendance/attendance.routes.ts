import { Router } from 'express';
import { requireAuth, requirePermission } from '../../middleware/auth.js';
import {
  checkInController,
  checkOutController,
  correctAttendanceController,
  createHolidayController,
  createLeaveRequestController,
  createLeaveTypeController,
  createShiftController,
  listAttendanceController,
  listHolidaysController,
  listLeaveRequestsController,
  listLeaveTypesController,
  listShiftsController,
  reviewLeaveRequestController,
  updateShiftController,
} from './attendance.controller.js';

export function createAttendanceRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // Shifts
  router.get('/shifts', requirePermission('shifts.read'), listShiftsController);
  router.post('/shifts', requirePermission('shifts.create'), createShiftController);
  router.patch('/shifts/:shiftId', requirePermission('shifts.create'), updateShiftController);

  // Holidays
  router.get('/holidays', requirePermission('holidays.read'), listHolidaysController);
  router.post('/holidays', requirePermission('holidays.create'), createHolidayController);

  // Daily Attendance
  router.get('/records', requirePermission('attendance.read'), listAttendanceController);
  router.post('/records/check-in', requirePermission('attendance.create'), checkInController);
  router.post('/records/:recordId/check-out', requirePermission('attendance.create'), checkOutController);
  router.post('/records/:recordId/correct', requirePermission('attendance.update'), correctAttendanceController);

  // Leave
  router.get('/leave-types', requirePermission('leave.read'), listLeaveTypesController);
  router.post('/leave-types', requirePermission('leave.create'), createLeaveTypeController);
  router.get('/leave-requests', requirePermission('leave.read'), listLeaveRequestsController);
  router.post('/leave-requests', requirePermission('leave.create'), createLeaveRequestController);
  router.post('/leave-requests/:requestId/review', requirePermission('leave.approve'), reviewLeaveRequestController);

  return router;
}
