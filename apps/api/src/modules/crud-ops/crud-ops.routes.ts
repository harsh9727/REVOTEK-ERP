import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  createTrainingProgramSchema,
  updateAmcContractSchema,
  updateCustomerContactSchema,
  updateCustomerSchema,
  updateElevatorSchema,
  updateExpenseCategorySchema,
  updateExpenseSchema,
  updateFollowUpSchema,
  updateHolidaySchema,
  updateInventoryItemSchema,
  updateItemCategorySchema,
  updateLeadSchema,
  updateLeadSourceSchema,
  updateLeaveTypeSchema,
  updatePurchaseOrderSchema,
  updatePurchaseRequestSchema,
  updateServiceHistorySchema,
  updateSiteSchema,
  updateSkillSchema,
  updateSupplierSchema,
  updateUnitSchema,
  updateWarehouseSchema,
} from '@revotek/shared';
import { requireAnyPermission, requireAuth, requirePermission } from '../../middleware/auth.js';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import { getRequestId } from '../../shared/http/request-context.js';
import { sendSuccess } from '../../shared/http/response.js';
import { getAuthContext } from '../auth/auth.context.js';
import { crudOpsService, type CrudActorMeta } from './crud-ops.service.js';

const uuid = z.string().uuid('Invalid record identifier');

function getMeta(req: Request): CrudActorMeta {
  const auth = getAuthContext(req);
  if (!auth) throw new UnauthorizedError();
  return {
    actorUserId: auth.user.id,
    ipAddress: req.ip ?? null,
    requestId: getRequestId(req),
    auth,
  };
}

function getAuth(req: Request) {
  const auth = getAuthContext(req);
  if (!auth) throw new UnauthorizedError();
  return auth;
}

const wrap =
  (fn: (req: Request, res: Response) => Promise<void>) =>
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      await fn(req, res);
    } catch (err) {
      next(err);
    }
  };

export function createHrCrudRouter(): Router {
  const r = Router();
  r.use(requireAuth);

  r.delete(
    '/employees/:employeeId',
    requirePermission('employees.delete'),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.employeeId);
      sendSuccess(req, res, await crudOpsService.safeDeleteEmployee(id, getMeta(req)));
    }),
  );

  r.delete(
    '/documents/:documentId',
    requireAnyPermission(['employee_documents.verify', 'employees.delete']),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.documentId);
      sendSuccess(req, res, await crudOpsService.softDeleteEmployeeDocument(id, getMeta(req)));
    }),
  );

  r.patch(
    '/skills/:skillId',
    requireAnyPermission(['training.create', 'training.update']),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.skillId);
      const input = updateSkillSchema.parse(req.body);
      sendSuccess(req, res, await crudOpsService.updateSkill(id, input, getMeta(req)));
    }),
  );

  r.delete(
    '/skills/:skillId',
    requireAnyPermission(['training.create', 'training.update']),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.skillId);
      sendSuccess(req, res, await crudOpsService.safeDeleteSkill(id, getMeta(req)));
    }),
  );

  r.patch(
    '/training/programs/:programId',
    requireAnyPermission(['training.create', 'training.update']),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.programId);
      const input = createTrainingProgramSchema.partial().parse(req.body);
      sendSuccess(req, res, await crudOpsService.updateTrainingProgram(id, input, getMeta(req)));
    }),
  );

  r.delete(
    '/training/programs/:programId',
    requireAnyPermission(['training.create', 'training.update']),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.programId);
      sendSuccess(req, res, await crudOpsService.safeDeleteTrainingProgram(id, getMeta(req)));
    }),
  );

  r.delete(
    '/performance-reviews/:reviewId',
    requirePermission('performance.update'),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.reviewId);
      sendSuccess(req, res, await crudOpsService.safeDeletePerformanceReview(id, getMeta(req)));
    }),
  );

  r.delete(
    '/goals/:goalId',
    requirePermission('performance.update'),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.goalId);
      sendSuccess(req, res, await crudOpsService.safeDeletePerformanceGoal(id, getMeta(req)));
    }),
  );

  r.delete(
    '/recruitment/jobs/:jobId',
    requirePermission('recruitment.update'),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.jobId);
      sendSuccess(req, res, await crudOpsService.safeDeleteRecruitmentJob(id, getMeta(req)));
    }),
  );

  r.delete(
    '/recruitment/candidates/:candidateId',
    requirePermission('recruitment.update'),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.candidateId);
      sendSuccess(req, res, await crudOpsService.safeDeleteCandidate(id, getMeta(req)));
    }),
  );

  r.delete(
    '/exits/:exitId',
    requireAnyPermission(['employees.delete', 'exit.create']),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.exitId);
      sendSuccess(req, res, await crudOpsService.safeDeleteEmployeeExit(id, getMeta(req)));
    }),
  );

  return r;
}

export function createAttendanceCrudRouter(): Router {
  const r = Router();
  r.use(requireAuth);

  r.get(
    '/records/:recordId',
    requirePermission('attendance.read'),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.recordId);
      sendSuccess(req, res, await crudOpsService.getAttendanceRecordById(id, getAuth(req)));
    }),
  );

  r.delete(
    '/records/:recordId',
    requirePermission('attendance.update'),
    wrap(async () => {
      await crudOpsService.blockDeleteAttendanceRecord();
    }),
  );

  r.patch(
    '/holidays/:holidayId',
    requirePermission('holidays.create'),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.holidayId);
      const input = updateHolidaySchema.parse(req.body);
      sendSuccess(req, res, await crudOpsService.updateHoliday(id, input, getMeta(req)));
    }),
  );

  r.delete(
    '/holidays/:holidayId',
    requirePermission('holidays.create'),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.holidayId);
      sendSuccess(req, res, await crudOpsService.safeDeleteHoliday(id, getMeta(req)));
    }),
  );

  r.patch(
    '/leave-types/:leaveTypeId',
    requirePermission('leave.types.manage'),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.leaveTypeId);
      const input = updateLeaveTypeSchema.parse(req.body);
      sendSuccess(req, res, await crudOpsService.updateLeaveType(id, input, getMeta(req)));
    }),
  );

  r.delete(
    '/leave-types/:leaveTypeId',
    requirePermission('leave.types.manage'),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.leaveTypeId);
      sendSuccess(req, res, await crudOpsService.safeDeleteLeaveType(id, getMeta(req)));
    }),
  );

  r.delete(
    '/shifts/:shiftId',
    requirePermission('shifts.update'),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.shiftId);
      sendSuccess(req, res, await crudOpsService.safeDeleteShift(id, getMeta(req)));
    }),
  );

  r.delete(
    '/leave-requests/:requestId',
    requireAnyPermission(['leave.create', 'leave.approve']),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.requestId);
      sendSuccess(
        req,
        res,
        await crudOpsService.safeDeleteLeaveRequest(id, getMeta(req), getAuth(req)),
      );
    }),
  );

  return r;
}

export function createCrmCrudRouter(): Router {
  const r = Router();
  r.use(requireAuth);

  r.patch(
    '/sources/:sourceId',
    requireAnyPermission(['crm.settings.manage', 'leads.create']),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.sourceId);
      const input = updateLeadSourceSchema.parse(req.body);
      sendSuccess(req, res, await crudOpsService.updateLeadSource(id, input, getMeta(req)));
    }),
  );

  r.delete(
    '/sources/:sourceId',
    requireAnyPermission(['crm.settings.manage', 'leads.create']),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.sourceId);
      sendSuccess(req, res, await crudOpsService.safeDeleteLeadSource(id, getMeta(req)));
    }),
  );

  r.get(
    '/leads/:leadId',
    requirePermission('leads.read'),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.leadId);
      sendSuccess(
        req,
        res,
        await crudOpsService.getLeadById(id, getAuthContext(req) ?? undefined),
      );
    }),
  );

  r.patch(
    '/leads/:leadId',
    requirePermission('leads.update'),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.leadId);
      const input = updateLeadSchema.parse(req.body);
      sendSuccess(req, res, await crudOpsService.updateLead(id, input, getMeta(req)));
    }),
  );

  r.delete(
    '/leads/:leadId',
    requireAnyPermission(['leads.delete', 'leads.update']),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.leadId);
      sendSuccess(req, res, await crudOpsService.safeDeleteLead(id, getMeta(req)));
    }),
  );

  r.patch(
    '/follow-ups/:followUpId',
    requirePermission('leads.update'),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.followUpId);
      const input = updateFollowUpSchema.parse(req.body);
      sendSuccess(req, res, await crudOpsService.updateFollowUp(id, input, getMeta(req)));
    }),
  );

  r.delete(
    '/follow-ups/:followUpId',
    requirePermission('leads.update'),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.followUpId);
      sendSuccess(req, res, await crudOpsService.safeDeleteFollowUp(id, getMeta(req)));
    }),
  );

  return r;
}

export function createCustomersCrudRouter(): Router {
  const r = Router();
  r.use(requireAuth);

  r.patch(
    '/contacts/:contactId',
    requireAnyPermission(['customers.update', 'customers.create']),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.contactId);
      const input = updateCustomerContactSchema.parse(req.body);
      sendSuccess(req, res, await crudOpsService.updateContact(id, input, getMeta(req)));
    }),
  );

  r.delete(
    '/contacts/:contactId',
    requireAnyPermission(['customers.update', 'customers.create']),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.contactId);
      sendSuccess(req, res, await crudOpsService.deleteContact(id, getMeta(req)));
    }),
  );

  r.patch(
    '/sites/:siteId',
    requireAnyPermission(['sites.update', 'sites.create']),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.siteId);
      const input = updateSiteSchema.parse(req.body);
      sendSuccess(req, res, await crudOpsService.updateSite(id, input, getMeta(req)));
    }),
  );

  r.delete(
    '/sites/:siteId',
    requireAnyPermission(['sites.update', 'sites.create']),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.siteId);
      sendSuccess(req, res, await crudOpsService.safeDeleteSite(id, getMeta(req)));
    }),
  );

  r.patch(
    '/elevators/:elevatorId',
    requireAnyPermission(['elevators.update', 'elevators.create']),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.elevatorId);
      const input = updateElevatorSchema.parse(req.body);
      sendSuccess(req, res, await crudOpsService.updateElevator(id, input, getMeta(req)));
    }),
  );

  r.delete(
    '/elevators/:elevatorId',
    requireAnyPermission(['elevators.update', 'elevators.create']),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.elevatorId);
      sendSuccess(req, res, await crudOpsService.safeDeleteElevator(id, getMeta(req)));
    }),
  );

  r.patch(
    '/service-history/:historyId',
    requireAnyPermission(['elevators.update', 'elevators.create']),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.historyId);
      const input = updateServiceHistorySchema.parse(req.body);
      sendSuccess(req, res, await crudOpsService.updateServiceHistory(id, input, getMeta(req)));
    }),
  );

  r.get(
    '/:customerId',
    requirePermission('customers.read'),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.customerId);
      sendSuccess(req, res, await crudOpsService.getCustomerById(id));
    }),
  );

  r.patch(
    '/:customerId',
    requireAnyPermission(['customers.update', 'customers.create']),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.customerId);
      const input = updateCustomerSchema.parse(req.body);
      sendSuccess(req, res, await crudOpsService.updateCustomer(id, input, getMeta(req)));
    }),
  );

  r.delete(
    '/:customerId',
    requireAnyPermission(['customers.delete', 'customers.create']),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.customerId);
      sendSuccess(req, res, await crudOpsService.safeDeleteCustomer(id, getMeta(req)));
    }),
  );

  return r;
}

export function createAmcCrudRouter(): Router {
  const r = Router();
  r.use(requireAuth);

  r.patch(
    '/contracts/:contractId',
    requirePermission('amc.update'),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.contractId);
      const input = updateAmcContractSchema.parse(req.body);
      sendSuccess(req, res, await crudOpsService.updateAmcContract(id, input, getMeta(req)));
    }),
  );

  r.delete(
    '/contracts/:contractId',
    requirePermission('amc.update'),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.contractId);
      sendSuccess(req, res, await crudOpsService.safeDeleteAmcContract(id, getMeta(req)));
    }),
  );

  return r;
}

export function createInventoryCrudRouter(): Router {
  const r = Router();
  r.use(requireAuth);

  r.patch(
    '/categories/:id',
    requirePermission('inventory.write'),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.id);
      const input = updateItemCategorySchema.parse(req.body);
      sendSuccess(req, res, await crudOpsService.updateCategory(id, input, getMeta(req)));
    }),
  );

  r.delete(
    '/categories/:id',
    requirePermission('inventory.write'),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.id);
      sendSuccess(req, res, await crudOpsService.safeDeleteCategory(id, getMeta(req)));
    }),
  );

  r.patch(
    '/units/:id',
    requirePermission('inventory.write'),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.id);
      const input = updateUnitSchema.parse(req.body);
      sendSuccess(req, res, await crudOpsService.updateUnit(id, input, getMeta(req)));
    }),
  );

  r.delete(
    '/units/:id',
    requirePermission('inventory.write'),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.id);
      sendSuccess(req, res, await crudOpsService.safeDeleteUnit(id, getMeta(req)));
    }),
  );

  r.patch(
    '/warehouses/:id',
    requirePermission('inventory.write'),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.id);
      const input = updateWarehouseSchema.parse(req.body);
      sendSuccess(req, res, await crudOpsService.updateWarehouse(id, input, getMeta(req)));
    }),
  );

  r.delete(
    '/warehouses/:id',
    requirePermission('inventory.write'),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.id);
      sendSuccess(req, res, await crudOpsService.safeDeleteWarehouse(id, getMeta(req)));
    }),
  );

  r.patch(
    '/items/:id',
    requirePermission('inventory.write'),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.id);
      const input = updateInventoryItemSchema.parse(req.body);
      sendSuccess(req, res, await crudOpsService.updateItem(id, input, getMeta(req)));
    }),
  );

  r.delete(
    '/items/:id',
    requirePermission('inventory.write'),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.id);
      sendSuccess(req, res, await crudOpsService.safeDeleteItem(id, getMeta(req)));
    }),
  );

  return r;
}

export function createPurchasesCrudRouter(): Router {
  const r = Router();
  r.use(requireAuth);

  r.patch(
    '/suppliers/:id',
    requirePermission('purchases.approve'),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.id);
      const input = updateSupplierSchema.parse(req.body);
      sendSuccess(req, res, await crudOpsService.updateSupplier(id, input, getMeta(req)));
    }),
  );

  r.delete(
    '/suppliers/:id',
    requirePermission('purchases.approve'),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.id);
      sendSuccess(req, res, await crudOpsService.safeDeleteSupplier(id, getMeta(req)));
    }),
  );

  r.patch(
    '/requests/:id',
    requirePermission('purchases.approve'),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.id);
      const input = updatePurchaseRequestSchema.parse(req.body);
      sendSuccess(req, res, await crudOpsService.updatePurchaseRequest(id, input, getMeta(req)));
    }),
  );

  r.delete(
    '/requests/:id',
    requirePermission('purchases.approve'),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.id);
      sendSuccess(req, res, await crudOpsService.safeDeletePurchaseRequest(id, getMeta(req)));
    }),
  );

  r.patch(
    '/orders/:id',
    requirePermission('purchases.approve'),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.id);
      const input = updatePurchaseOrderSchema.parse(req.body);
      sendSuccess(req, res, await crudOpsService.updatePurchaseOrder(id, input, getMeta(req)));
    }),
  );

  r.delete(
    '/orders/:id',
    requirePermission('purchases.approve'),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.id);
      sendSuccess(req, res, await crudOpsService.safeDeletePurchaseOrder(id, getMeta(req)));
    }),
  );

  return r;
}

export function createFinanceCrudRouter(): Router {
  const r = Router();
  r.use(requireAuth);

  r.patch(
    '/expense-categories/:id',
    requirePermission('expenses.approve'),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.id);
      const input = updateExpenseCategorySchema.parse(req.body);
      sendSuccess(req, res, await crudOpsService.updateExpenseCategory(id, input, getMeta(req)));
    }),
  );

  r.delete(
    '/expense-categories/:id',
    requirePermission('expenses.approve'),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.id);
      sendSuccess(req, res, await crudOpsService.safeDeleteExpenseCategory(id, getMeta(req)));
    }),
  );

  r.patch(
    '/expenses/:id',
    requirePermission('expenses.approve'),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.id);
      const input = updateExpenseSchema.parse(req.body);
      sendSuccess(req, res, await crudOpsService.updateExpense(id, input, getMeta(req)));
    }),
  );

  r.delete(
    '/expenses/:id',
    requirePermission('expenses.approve'),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.id);
      sendSuccess(req, res, await crudOpsService.safeDeleteExpense(id, getMeta(req)));
    }),
  );

  return r;
}

export function createDocumentsCrudRouter(): Router {
  const r = Router();
  r.use(requireAuth);

  r.delete(
    '/:documentId',
    requirePermission('documents.create'),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.documentId);
      sendSuccess(req, res, await crudOpsService.safeDeleteCommercialDocument(id, getMeta(req)));
    }),
  );

  return r;
}

export function createPayrollCrudRouter(): Router {
  const r = Router();
  r.use(requireAuth);

  r.delete(
    '/runs/:id',
    requirePermission('payroll.approve'),
    wrap(async (req) => {
      const id = uuid.parse(req.params.id);
      await crudOpsService.blockDeletePayrollRun(id);
    }),
  );

  return r;
}

export function createAdminCrudRouter(): Router {
  const r = Router();
  r.use(requireAuth);

  r.delete(
    '/workflows/:id',
    requirePermission('workflows.update'),
    wrap(async (req, res) => {
      const id = uuid.parse(req.params.id);
      sendSuccess(req, res, await crudOpsService.safeDeleteWorkflow(id, getMeta(req)));
    }),
  );

  return r;
}
