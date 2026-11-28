import { Router } from 'express';
import { requireAuth, requirePermission } from '../../middleware/auth.js';
import {
  createAdvanceController,
  createLoanController,
  downloadPayslipPdfController,
  listAdvancesController,
  listLoansController,
  listPayslipsController,
  listRunsController,
  listStructuresController,
  runMonthlyController,
  updateRunStatusController,
  upsertStructureController,
} from './payroll.controller.js';

export function createPayrollRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/structures', requirePermission('payroll.read'), listStructuresController);
  router.post('/structures', requirePermission('payroll.create'), upsertStructureController);

  router.get('/advances', requirePermission('payroll.read'), listAdvancesController);
  router.post('/advances', requirePermission('payroll.create'), createAdvanceController);

  router.get('/loans', requirePermission('payroll.read'), listLoansController);
  router.post('/loans', requirePermission('payroll.create'), createLoanController);

  router.get('/runs', requirePermission('payroll.read'), listRunsController);
  router.post('/runs', requirePermission('payroll.create'), runMonthlyController);
  router.patch('/runs/:id/status', requirePermission('payroll.approve'), updateRunStatusController);

  router.get('/payslips', requirePermission('payslips.read'), listPayslipsController);
  router.get('/payslips/:id/pdf', requirePermission('payslips.read'), downloadPayslipPdfController);

  return router;
}
