import { Router } from 'express';
import { requireAnyPermission, requireAuth, requirePermission } from '../../middleware/auth.js';
import {
  approveAllMonthAttendanceController,
  createAdvanceController,
  createLoanController,
  downloadPayslipPdfController,
  getAttendancePreviewController,
  getMySalaryStructureController,
  getPayrollPolicyController,
  getRunDetailsController,
  getStatutorySummaryController,
  listAdvancesController,
  listLoansController,
  listMyAdvancesController,
  listMyLoansController,
  listPayslipsController,
  listRunsController,
  listStructuresController,
  recalculateRunController,
  runMonthlyController,
  updatePayrollPolicyController,
  updateRunStatusController,
  upsertAttendanceReviewController,
  upsertStructureController,
} from './payroll.controller.js';

export function createPayrollRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/policy', requirePermission('payroll.read'), getPayrollPolicyController);
  router.put(
    '/policy',
    requireAnyPermission(['payroll.approve', 'settings.update']),
    updatePayrollPolicyController,
  );
  router.get('/structures', requirePermission('payroll.read'), listStructuresController);
  router.get('/my-structure', getMySalaryStructureController);
  router.post('/structures', requirePermission('payroll.create'), upsertStructureController);
  router.get('/advances', requirePermission('payroll.read'), listAdvancesController);
  router.get('/my-advances', listMyAdvancesController);
  router.post('/advances', requirePermission('payroll.create'), createAdvanceController);
  router.get('/loans', requirePermission('payroll.read'), listLoansController);
  router.get('/my-loans', listMyLoansController);
  router.post('/loans', requirePermission('payroll.create'), createLoanController);
  router.get(
    '/attendance-preview',
    requirePermission('payroll.read'),
    getAttendancePreviewController,
  );
  router.post(
    '/attendance-review',
    requireAnyPermission(['payroll.create', 'attendance.update']),
    upsertAttendanceReviewController,
  );
  router.post(
    '/attendance-approve-all',
    requireAnyPermission(['payroll.approve', 'attendance.update']),
    approveAllMonthAttendanceController,
  );
  router.get('/runs', requirePermission('payroll.read'), listRunsController);
  router.get('/runs/:id', requirePermission('payroll.read'), getRunDetailsController);
  router.post('/runs', requirePermission('payroll.create'), runMonthlyController);
  router.post('/runs/:id/recalculate', requirePermission('payroll.create'), recalculateRunController);
  router.patch('/runs/:id/status', requirePermission('payroll.approve'), updateRunStatusController);
  router.get('/reports/statutory', requirePermission('payroll.read'), getStatutorySummaryController);
  router.get(
    '/payslips',
    requireAnyPermission(['payslips.read', 'payroll.read']),
    listPayslipsController,
  );
  router.get(
    '/payslips/:id/pdf',
    requireAnyPermission(['payslips.read', 'payroll.read']),
    downloadPayslipPdfController,
  );

  return router;
}
