import { Router } from 'express';
import { requireAnyPermission, requireAuth, requirePermission } from '../../middleware/auth.js';
import {
  addDependencyController,
  addTaskAttachmentController,
  addTaskCommentController,
  archiveTaskController,
  assignTaskController,
  attachChecklistController,
  changeTaskStatusController,
  completeWorkController,
  consumeReturnMaterialController,
  createChecklistTemplateController,
  createComplaintController,
  createCustomTypeController,
  createRecurringRuleController,
  createTaskController,
  createTeamController,
  customerConfirmationController,
  dispatchTaskController,
  escalateTaskController,
  getTaskAuditLogsController,
  getTaskDashboardController,
  getTaskDetailController,
  getTaskPerformanceAnalyticsController,
  getTaskReportsController,
  issueMaterialRequestController,
  listChecklistTemplatesController,
  listComplaintsController,
  listCustomTypesController,
  listRecurringRulesController,
  listSchedulesController,
  listTasksController,
  listTeamsController,
  progressUpdateController,
  removeDependencyController,
  requestMaterialController,
  respondAssignmentController,
  reviewMaterialRequestController,
  reviewTaskController,
  runRecurringRulesController,
  scheduleTaskController,
  siteCheckInController,
  siteCheckOutController,
  startWorkController,
  updateChecklistItemController,
  updateComplaintController,
  updateTaskController,
} from './tasks.controller.js';

export function createTasksRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // Static routes MUST come before /:taskId parameter routes
  router.get('/dashboard', requirePermission('tasks.read'), getTaskDashboardController);
  router.get('/schedules', requirePermission('tasks.read'), listSchedulesController);
  router.get('/teams', requirePermission('tasks.read'), listTeamsController);
  router.post('/teams', requirePermission('tasks.assign'), createTeamController);
  router.get('/custom-types', requirePermission('tasks.read'), listCustomTypesController);
  router.post('/custom-types', requirePermission('tasks.checklists.manage'), createCustomTypeController);
  router.get('/checklist-templates', requirePermission('tasks.read'), listChecklistTemplatesController);
  router.post('/checklist-templates', requirePermission('tasks.checklists.manage'), createChecklistTemplateController);
  router.patch('/checklist-items/:itemId', requirePermission('tasks.update'), updateChecklistItemController);

  router.post('/materials/:requestId/review', requirePermission('tasks.materials.approve'), reviewMaterialRequestController);
  router.post('/materials/:requestId/issue', requirePermission('tasks.materials.approve'), issueMaterialRequestController);
  router.post('/materials/:requestId/consume-return', requirePermission('tasks.update'), consumeReturnMaterialController);

  router.get('/recurring-rules', requirePermission('tasks.read'), listRecurringRulesController);
  router.post('/recurring-rules', requirePermission('tasks.recurring.manage'), createRecurringRuleController);
  router.post('/recurring-rules/run', requirePermission('tasks.recurring.manage'), runRecurringRulesController);

  router.get('/complaints', requirePermission('complaints.read'), listComplaintsController);
  router.post('/complaints', requirePermission('complaints.create'), createComplaintController);
  router.patch('/complaints/:complaintId', requirePermission('complaints.update'), updateComplaintController);

  router.get('/reports/summary', requirePermission('tasks.read'), getTaskReportsController);
  router.get('/analytics/performance', requirePermission('tasks.read'), getTaskPerformanceAnalyticsController);

  // Core CRUD & Workflow
  router.get('/', requirePermission('tasks.read'), listTasksController);
  router.post('/', requirePermission('tasks.create'), createTaskController);
  router.get('/:taskId', requirePermission('tasks.read'), getTaskDetailController);
  router.patch('/:taskId', requirePermission('tasks.update'), updateTaskController);
  router.post('/:taskId/status', requirePermission('tasks.update'), changeTaskStatusController);
  router.post('/:taskId/assign', requirePermission('tasks.assign'), assignTaskController);
  router.post('/:taskId/respond', requirePermission('tasks.update'), respondAssignmentController);
  router.post('/:taskId/review', requirePermission('tasks.approve'), reviewTaskController);
  router.post('/:taskId/escalate', requirePermission('tasks.dispatch'), escalateTaskController);
  router.post('/:taskId/dependencies', requirePermission('tasks.update'), addDependencyController);
  router.delete('/:taskId/dependencies/:depId', requirePermission('tasks.update'), removeDependencyController);

  // Field Scheduling & Dispatch
  router.post('/:taskId/schedule', requirePermission('tasks.dispatch'), scheduleTaskController);
  router.post('/:taskId/dispatch', requirePermission('tasks.dispatch'), dispatchTaskController);

  // Field Execution Lifecycle
  router.post('/:taskId/site-check-in', requirePermission('tasks.update'), siteCheckInController);
  router.post('/:taskId/start-work', requirePermission('tasks.update'), startWorkController);
  router.post('/:taskId/progress', requirePermission('tasks.update'), progressUpdateController);
  router.post('/:taskId/complete-work', requirePermission('tasks.update'), completeWorkController);
  router.post('/:taskId/customer-confirmation', requirePermission('tasks.update'), customerConfirmationController);
  router.post('/:taskId/site-check-out', requirePermission('tasks.update'), siteCheckOutController);

  // Checklists, Materials, Comments, Attachments & Audit
  router.post('/:taskId/checklists', requirePermission('tasks.update'), attachChecklistController);
  router.post('/:taskId/materials/request', requirePermission('tasks.update'), requestMaterialController);
  router.post('/:taskId/comments', requirePermission('tasks.update'), addTaskCommentController);
  router.post('/:taskId/attachments', requirePermission('tasks.update'), addTaskAttachmentController);
  router.get('/:taskId/audit-logs', requirePermission('tasks.read'), getTaskAuditLogsController);
  router.post('/:taskId/archive', requireAnyPermission(['tasks.delete', 'tasks.approve', 'tasks.dispatch']), archiveTaskController);

  return router;
}
