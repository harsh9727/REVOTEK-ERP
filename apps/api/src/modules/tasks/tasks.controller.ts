import type { NextFunction, Request, Response } from 'express';
import {
  addTaskAttachmentSchema,
  assignTaskSchema,
  changeTaskStatusSchema,
  completeWorkSchema,
  consumeReturnMaterialSchema,
  createChecklistTemplateSchema,
  createFieldTeamSchema,
  createRecurringTaskRuleSchema,
  createServiceComplaintSchema,
  createTaskCommentSchema,
  createTaskCustomTypeSchema,
  createTaskDependencySchema,
  createTaskSchema,
  customerConfirmationSchema,
  dispatchTaskSchema,
  issueMaterialRequestSchema,
  listTasksQuerySchema,
  progressUpdateSchema,
  requestTaskMaterialSchema,
  respondAssignmentSchema,
  reviewMaterialRequestSchema,
  scheduleTaskSchema,
  siteCheckInSchema,
  siteCheckOutSchema,
  startWorkSchema,
  taskDashboardQuerySchema,
  taskReportQuerySchema,
  taskReviewDecisionSchema,
  updateChecklistItemSchema,
  updateServiceComplaintSchema,
  updateTaskCommentSchema,
  updateTaskSchema,
} from '@revotek/shared';
import { z } from 'zod';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import { getRequestId } from '../../shared/http/request-context.js';
import { sendSuccess } from '../../shared/http/response.js';
import { getAuthContext } from '../auth/auth.context.js';
import { tasksService } from './tasks.service.js';

const taskIdSchema = z.object({ taskId: z.string().uuid('Invalid task ID') });
const uuidParam = (name: string) => z.object({ [name]: z.string().uuid(`Invalid ${name}`) });

function getActorMeta(req: Request) {
  const auth = getAuthContext(req);
  if (!auth) throw new UnauthorizedError();
  return {
    actorUserId: auth.user.id,
    ipAddress: req.ip ?? null,
    requestId: getRequestId(req),
    auth,
  };
}

export async function getTaskDashboardController(req: Request, res: Response, next: NextFunction) {
  try {
    const query = taskDashboardQuerySchema.parse(req.query);
    const meta = getActorMeta(req);
    sendSuccess(req, res, await tasksService.getDashboard(query, meta.auth));
  } catch (err) {
    next(err);
  }
}

export async function listTasksController(req: Request, res: Response, next: NextFunction) {
  try {
    const query = listTasksQuerySchema.parse(req.query);
    const meta = getActorMeta(req);
    const result = await tasksService.listTasks(query, meta.auth);
    sendSuccess(req, res, result.items, 200, result.pagination);
  } catch (err) {
    next(err);
  }
}

export async function getTaskDetailController(req: Request, res: Response, next: NextFunction) {
  try {
    const { taskId } = taskIdSchema.parse(req.params);
    const meta = getActorMeta(req);
    sendSuccess(req, res, await tasksService.getTaskDetail(taskId, meta.auth));
  } catch (err) {
    next(err);
  }
}

export async function createTaskController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createTaskSchema.parse(req.body);
    sendSuccess(req, res, await tasksService.createTask(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function updateTaskController(req: Request, res: Response, next: NextFunction) {
  try {
    const { taskId } = taskIdSchema.parse(req.params);
    const input = updateTaskSchema.parse(req.body);
    sendSuccess(req, res, await tasksService.updateTask(taskId, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function changeTaskStatusController(req: Request, res: Response, next: NextFunction) {
  try {
    const { taskId } = taskIdSchema.parse(req.params);
    const input = changeTaskStatusSchema.parse(req.body);
    sendSuccess(req, res, await tasksService.changeStatus(taskId, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function assignTaskController(req: Request, res: Response, next: NextFunction) {
  try {
    const { taskId } = taskIdSchema.parse(req.params);
    const input = assignTaskSchema.parse(req.body);
    sendSuccess(req, res, await tasksService.assignTask(taskId, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function respondAssignmentController(req: Request, res: Response, next: NextFunction) {
  try {
    const { taskId } = taskIdSchema.parse(req.params);
    const input = respondAssignmentSchema.parse(req.body);
    sendSuccess(req, res, await tasksService.respondToAssignment(taskId, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function reviewTaskController(req: Request, res: Response, next: NextFunction) {
  try {
    const { taskId } = taskIdSchema.parse(req.params);
    const input = taskReviewDecisionSchema.parse(req.body);
    sendSuccess(req, res, await tasksService.reviewTask(taskId, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function addDependencyController(req: Request, res: Response, next: NextFunction) {
  try {
    const { taskId } = taskIdSchema.parse(req.params);
    const input = createTaskDependencySchema.parse(req.body);
    sendSuccess(req, res, await tasksService.addDependency(taskId, input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function removeDependencyController(req: Request, res: Response, next: NextFunction) {
  try {
    const { taskId } = taskIdSchema.parse(req.params);
    const { depId } = z.object({ depId: z.string().uuid() }).parse(req.params);
    await tasksService.removeDependency(taskId, depId, getActorMeta(req));
    sendSuccess(req, res, { removed: true });
  } catch (err) {
    next(err);
  }
}

export async function listSchedulesController(req: Request, res: Response, next: NextFunction) {
  try {
    const meta = getActorMeta(req);
    const q = z
      .object({
        fromDate: z.string().optional(),
        toDate: z.string().optional(),
        employeeId: z.string().uuid().optional(),
      })
      .parse(req.query);
    sendSuccess(req, res, await tasksService.listSchedules(q, meta.auth));
  } catch (err) {
    next(err);
  }
}

export async function scheduleTaskController(req: Request, res: Response, next: NextFunction) {
  try {
    const { taskId } = taskIdSchema.parse(req.params);
    const input = scheduleTaskSchema.parse(req.body);
    sendSuccess(req, res, await tasksService.scheduleTask(taskId, input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function dispatchTaskController(req: Request, res: Response, next: NextFunction) {
  try {
    const { taskId } = taskIdSchema.parse(req.params);
    const input = dispatchTaskSchema.parse(req.body);
    sendSuccess(req, res, await tasksService.dispatchTask(taskId, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function siteCheckInController(req: Request, res: Response, next: NextFunction) {
  try {
    const { taskId } = taskIdSchema.parse(req.params);
    const input = siteCheckInSchema.parse(req.body);
    sendSuccess(req, res, await tasksService.siteCheckIn(taskId, input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function startWorkController(req: Request, res: Response, next: NextFunction) {
  try {
    const { taskId } = taskIdSchema.parse(req.params);
    const input = startWorkSchema.parse(req.body);
    sendSuccess(req, res, await tasksService.startWork(taskId, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function progressUpdateController(req: Request, res: Response, next: NextFunction) {
  try {
    const { taskId } = taskIdSchema.parse(req.params);
    const input = progressUpdateSchema.parse(req.body);
    sendSuccess(req, res, await tasksService.addProgressUpdate(taskId, input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function completeWorkController(req: Request, res: Response, next: NextFunction) {
  try {
    const { taskId } = taskIdSchema.parse(req.params);
    const input = completeWorkSchema.parse(req.body);
    sendSuccess(req, res, await tasksService.completeWork(taskId, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function customerConfirmationController(req: Request, res: Response, next: NextFunction) {
  try {
    const { taskId } = taskIdSchema.parse(req.params);
    const input = customerConfirmationSchema.parse(req.body);
    sendSuccess(req, res, await tasksService.recordCustomerConfirmation(taskId, input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function siteCheckOutController(req: Request, res: Response, next: NextFunction) {
  try {
    const { taskId } = taskIdSchema.parse(req.params);
    const input = siteCheckOutSchema.parse(req.body);
    sendSuccess(req, res, await tasksService.siteCheckOut(taskId, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listChecklistTemplatesController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await tasksService.listChecklistTemplates());
  } catch (err) {
    next(err);
  }
}

export async function createChecklistTemplateController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createChecklistTemplateSchema.parse(req.body);
    sendSuccess(req, res, await tasksService.createChecklistTemplate(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function attachChecklistController(req: Request, res: Response, next: NextFunction) {
  try {
    const { taskId } = taskIdSchema.parse(req.params);
    const { templateId } = z.object({ templateId: z.string().uuid() }).parse(req.body);
    sendSuccess(req, res, await tasksService.attachChecklistToTask(taskId, templateId, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function updateChecklistItemController(req: Request, res: Response, next: NextFunction) {
  try {
    const { itemId } = uuidParam('itemId').parse(req.params);
    const input = updateChecklistItemSchema.parse(req.body);
    sendSuccess(req, res, await tasksService.updateChecklistItem(itemId!, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function requestMaterialController(req: Request, res: Response, next: NextFunction) {
  try {
    const { taskId } = taskIdSchema.parse(req.params);
    const input = requestTaskMaterialSchema.parse(req.body);
    sendSuccess(req, res, await tasksService.requestMaterial(taskId, input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function reviewMaterialRequestController(req: Request, res: Response, next: NextFunction) {
  try {
    const { requestId } = uuidParam('requestId').parse(req.params);
    const input = reviewMaterialRequestSchema.parse(req.body);
    sendSuccess(req, res, await tasksService.reviewMaterialRequest(requestId!, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function issueMaterialRequestController(req: Request, res: Response, next: NextFunction) {
  try {
    const { requestId } = uuidParam('requestId').parse(req.params);
    const input = issueMaterialRequestSchema.parse(req.body);
    sendSuccess(req, res, await tasksService.issueMaterialRequest(requestId!, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function consumeReturnMaterialController(req: Request, res: Response, next: NextFunction) {
  try {
    const { requestId } = uuidParam('requestId').parse(req.params);
    const input = consumeReturnMaterialSchema.parse(req.body);
    sendSuccess(req, res, await tasksService.consumeReturnMaterial(requestId!, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listTeamsController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await tasksService.listTeams());
  } catch (err) {
    next(err);
  }
}

export async function createTeamController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createFieldTeamSchema.parse(req.body);
    sendSuccess(req, res, await tasksService.createTeam(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function listCustomTypesController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await tasksService.listCustomTypes());
  } catch (err) {
    next(err);
  }
}

export async function createCustomTypeController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createTaskCustomTypeSchema.parse(req.body);
    sendSuccess(req, res, await tasksService.createCustomType(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function listRecurringRulesController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await tasksService.listRecurringRules());
  } catch (err) {
    next(err);
  }
}

export async function createRecurringRuleController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createRecurringTaskRuleSchema.parse(req.body);
    sendSuccess(req, res, await tasksService.createRecurringRule(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function runRecurringRulesController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await tasksService.runDueRecurringTasks(getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listComplaintsController(req: Request, res: Response, next: NextFunction) {
  try {
    const meta = getActorMeta(req);
    sendSuccess(req, res, await tasksService.listComplaints(meta.auth));
  } catch (err) {
    next(err);
  }
}

export async function createComplaintController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createServiceComplaintSchema.parse(req.body);
    sendSuccess(req, res, await tasksService.createComplaint(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function updateComplaintController(req: Request, res: Response, next: NextFunction) {
  try {
    const { complaintId } = uuidParam('complaintId').parse(req.params);
    const input = updateServiceComplaintSchema.parse(req.body);
    sendSuccess(req, res, await tasksService.updateComplaint(complaintId!, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function escalateTaskController(req: Request, res: Response, next: NextFunction) {
  try {
    const { taskId } = taskIdSchema.parse(req.params);
    const { reason } = z.object({ reason: z.string().trim().min(3).max(500) }).parse(req.body);
    sendSuccess(req, res, await tasksService.escalateTask(taskId, reason, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listMyTasksController(req: Request, res: Response, next: NextFunction) {
  try {
    const query = listTasksQuerySchema.parse(req.query);
    const meta = getActorMeta(req);
    const result = await tasksService.listMyTasks(query, meta.auth);
    sendSuccess(req, res, result.items, 200, result.pagination);
  } catch (err) {
    next(err);
  }
}

export async function addTaskCommentController(req: Request, res: Response, next: NextFunction) {
  try {
    const { taskId } = taskIdSchema.parse(req.params);
    const input = createTaskCommentSchema.parse(req.body);
    sendSuccess(req, res, await tasksService.addComment(taskId, input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function listTaskCommentsController(req: Request, res: Response, next: NextFunction) {
  try {
    const { taskId } = taskIdSchema.parse(req.params);
    const meta = getActorMeta(req);
    sendSuccess(req, res, await tasksService.listComments(taskId, meta.auth));
  } catch (err) {
    next(err);
  }
}

export async function updateTaskCommentController(req: Request, res: Response, next: NextFunction) {
  try {
    const { taskId } = taskIdSchema.parse(req.params);
    const { commentId } = uuidParam('commentId').parse(req.params);
    const input = updateTaskCommentSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await tasksService.updateComment(taskId, commentId!, input, getActorMeta(req)),
    );
  } catch (err) {
    next(err);
  }
}

export async function deleteTaskCommentController(req: Request, res: Response, next: NextFunction) {
  try {
    const { taskId } = taskIdSchema.parse(req.params);
    const { commentId } = uuidParam('commentId').parse(req.params);
    sendSuccess(req, res, await tasksService.deleteComment(taskId, commentId!, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function addTaskAttachmentController(req: Request, res: Response, next: NextFunction) {
  try {
    const { taskId } = taskIdSchema.parse(req.params);
    const input = addTaskAttachmentSchema.parse(req.body);
    sendSuccess(req, res, await tasksService.addAttachment(taskId, input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function archiveTaskController(req: Request, res: Response, next: NextFunction) {
  try {
    const { taskId } = taskIdSchema.parse(req.params);
    await tasksService.archiveTask(taskId, getActorMeta(req));
    sendSuccess(req, res, { archived: true });
  } catch (err) {
    next(err);
  }
}

export async function getTaskAuditLogsController(req: Request, res: Response, next: NextFunction) {
  try {
    const { taskId } = taskIdSchema.parse(req.params);
    const meta = getActorMeta(req);
    sendSuccess(req, res, await tasksService.getAuditLogs(taskId, meta.auth));
  } catch (err) {
    next(err);
  }
}

export async function getTaskReportsController(req: Request, res: Response, next: NextFunction) {
  try {
    const query = taskReportQuerySchema.parse(req.query);
    const meta = getActorMeta(req);
    sendSuccess(req, res, await tasksService.generateReport(query, meta.auth));
  } catch (err) {
    next(err);
  }
}

export async function getTaskPerformanceAnalyticsController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const meta = getActorMeta(req);
    sendSuccess(req, res, await tasksService.getPerformanceAnalytics(meta.auth));
  } catch (err) {
    next(err);
  }
}
