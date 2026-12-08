import {
  ALLOWED_TASK_TRANSITIONS,
  APPROVAL_REQUIRED_TARGET_STATUSES,
  REMARK_REQUIRED_TASK_STATUSES,
  type AddTaskAttachmentInput,
  type AssignTaskInput,
  type ChangeTaskStatusInput,
  type CompleteWorkInput,
  type ConsumeReturnMaterialInput,
  type CreateChecklistTemplateInput,
  type CreateFieldTeamInput,
  type CreateRecurringTaskRuleInput,
  type CreateServiceComplaintInput,
  type CreateTaskCommentInput,
  type CreateTaskCustomTypeInput,
  type CreateTaskDependencyInput,
  type CreateTaskInput,
  type CustomerConfirmationInput,
  type DispatchTaskInput,
  type IssueMaterialRequestInput,
  type ListTasksQuery,
  type PaginationMeta,
  type ProgressUpdateInput,
  type RequestTaskMaterialInput,
  type RespondAssignmentInput,
  type ReviewMaterialRequestInput,
  type ScheduleTaskInput,
  type SiteCheckInInput,
  type SiteCheckOutInput,
  type StartWorkInput,
  type TaskDashboardQuery,
  type TaskDetailItem,
  type TaskItem,
  type TaskReportQuery,
  type TaskReviewDecisionInput,
  type UpdateChecklistItemInput,
  type UpdateServiceComplaintInput,
  type UpdateTaskCommentInput,
  type UpdateTaskInput,
} from '@revotek/shared';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../shared/errors/app-error.js';
import type { AuthContext } from '../auth/auth.context.js';
import { hrScopeRepository } from '../hr/hr.scope.js';
import { recordActionLocationEvent } from '../mobile/location.service.js';
import { tasksAnalyticsRepository } from './tasks-analytics.repository.js';
import { tasksFieldRepository } from './tasks-field.repository.js';
import { tasksRepository } from './tasks.repository.js';
import {
  assertAssigneeOrSupervisor,
  assertCanAccessTaskRecord,
  notifyUsersForTaskEvent,
  recordTaskAuditEntry,
  resolveTaskAccessScope,
  type TaskScopeCandidate,
} from './tasks.scope.js';

export interface ActorMeta {
  actorUserId: string;
  ipAddress: string | null;
  requestId: string;
  auth: AuthContext;
}

function detailToScopeCandidate(detail: TaskDetailItem): TaskScopeCandidate {
  return {
    id: detail.id,
    createdBy: null,
    departmentId: detail.departmentId ?? null,
    teamLeaderEmployeeId: detail.teamLeaderEmployeeId ?? null,
    supervisorEmployeeId: detail.supervisorEmployeeId ?? null,
    assigneeEmployeeIds: detail.assignees.map((a) => a.employeeId),
  };
}

function assertTaskNotStale(detail: TaskDetailItem, expectedUpdatedAt?: string) {
  if (
    expectedUpdatedAt &&
    detail.updatedAt &&
    new Date(expectedUpdatedAt).getTime() !== new Date(detail.updatedAt).getTime()
  ) {
    throw new ConflictError('Task was modified concurrently; refresh and retry.');
  }
}

export const tasksService = {
  async getDashboard(query: TaskDashboardQuery, auth: AuthContext) {
    const scope = await resolveTaskAccessScope(auth);
    return tasksAnalyticsRepository.getDashboard(query, scope);
  },

  async listTasks(
    query: ListTasksQuery,
    auth: AuthContext,
  ): Promise<{ items: TaskItem[]; pagination: PaginationMeta }> {
    const scope = await resolveTaskAccessScope(auth);
    const { items, totalItems } = await tasksRepository.list(query, scope);
    return {
      items,
      pagination: {
        page: query.page,
        pageSize: query.pageSize,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / query.pageSize)),
      },
    };
  },

  async listMyTasks(
    query: ListTasksQuery,
    auth: AuthContext,
  ): Promise<{ items: TaskItem[]; pagination: PaginationMeta }> {
    return this.listTasks({ ...query, scope: 'my' }, auth);
  },

  async getTaskDetail(taskId: string, auth?: AuthContext): Promise<TaskDetailItem> {
    const detail = await tasksRepository.findDetailById(taskId);
    if (!detail) throw new NotFoundError('Task not found');

    if (auth) {
      const scope = await resolveTaskAccessScope(auth);
      if (!scope.isFullTaskAdmin && !scope.permissions.has('tasks.materials.approve')) {
        const candidate = (await tasksRepository.findScopeCandidate(taskId)) ?? detailToScopeCandidate(detail);
        assertCanAccessTaskRecord(scope, candidate);
      }
    }
    return detail;
  },

  async createTask(input: CreateTaskInput, meta: ActorMeta): Promise<TaskDetailItem> {
    const taskId = await tasksRepository.createTaskWithAssignments(input, meta.actorUserId);
    const created = await this.getTaskDetail(taskId);

    await recordTaskAuditEntry({
      taskId,
      actorUserId: meta.actorUserId,
      action: 'tasks.create',
      newValue: {
        taskNumber: created.taskNumber,
        title: created.title,
        status: created.status,
        priority: created.priority,
        assigneeIds: input.assigneeIds,
      },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    if (input.assigneeIds.length > 0) {
      await notifyUsersForTaskEvent({
        employeeIds: input.assigneeIds,
        severity: created.isEmergency ? 'critical' : 'info',
        title: `${created.isEmergency ? 'Emergency Task Assigned' : 'New Task Assigned'}: ${created.taskNumber}`,
        message: `${created.title} (Due: ${created.dueDate})`,
        actionPath: `/tasks?taskId=${created.id}`,
        sendEmailForCritical: Boolean(created.isEmergency),
      });
    }

    return created;
  },

  async updateTask(taskId: string, input: UpdateTaskInput, meta: ActorMeta): Promise<TaskDetailItem> {
    const existing = await this.getTaskDetail(taskId, meta.auth);
    await tasksRepository.updateTask(taskId, input, meta.actorUserId);
    const updated = await this.getTaskDetail(taskId);

    await recordTaskAuditEntry({
      taskId,
      actorUserId: meta.actorUserId,
      action: 'tasks.update',
      previousValue: { title: existing.title, priority: existing.priority, dueDate: existing.dueDate },
      newValue: { title: updated.title, priority: updated.priority, dueDate: updated.dueDate },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async changeStatus(
    taskId: string,
    input: ChangeTaskStatusInput,
    meta: ActorMeta,
  ): Promise<TaskDetailItem> {
    const existing = await this.getTaskDetail(taskId, meta.auth);
    assertTaskNotStale(existing, input.expectedUpdatedAt);
    if (existing.status === input.status) {
      throw new BadRequestError(`Task is already in ${input.status} status`);
    }

    const allowed = ALLOWED_TASK_TRANSITIONS[existing.status] ?? [];
    if (!allowed.includes(input.status)) {
      throw new BadRequestError(
        `Invalid status transition from ${existing.status} to ${input.status}`,
      );
    }

    if (REMARK_REQUIRED_TASK_STATUSES.includes(input.status) && !input.remarks?.trim()) {
      throw new BadRequestError(`Remarks are required when moving a task to '${input.status}'.`);
    }

    if (APPROVAL_REQUIRED_TARGET_STATUSES.includes(input.status)) {
      const scope = await resolveTaskAccessScope(meta.auth);
      if (!scope.canApproveTasks) {
        throw new ForbiddenError('Only authorized managers or supervisors can approve, verify, or reopen tasks.');
      }
    }

    await tasksRepository.assertReadyForCompletionOrStart(taskId, input.status);

    await tasksRepository.changeStatusTransaction({
      taskId,
      fromStatus: existing.status,
      toStatus: input.status,
      remarks: input.remarks || null,
      actorUserId: meta.actorUserId,
    });

    const updated = await this.getTaskDetail(taskId);
    await recordTaskAuditEntry({
      taskId,
      actorUserId: meta.actorUserId,
      action: 'tasks.status_change',
      previousValue: { status: existing.status },
      newValue: { status: updated.status },
      reason: input.remarks || null,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    const assigneeIds = updated.assignees.map((a) => a.employeeId);
    if (input.status === 'submitted_for_review') {
      await notifyUsersForTaskEvent({
        roleCodes: ['service_manager', 'ceo_super_admin'],
        severity: 'info',
        title: `Task Submitted for Review: ${updated.taskNumber}`,
        message: `${updated.title} is awaiting supervisor review.`,
        actionPath: '/tasks/approvals',
      });
    } else if (['approved', 'verified', 'reopened', 'on_hold'].includes(input.status) && assigneeIds.length > 0) {
      await notifyUsersForTaskEvent({
        employeeIds: assigneeIds,
        severity: input.status === 'reopened' ? 'warning' : 'info',
        title: `Task ${input.status.replace(/_/g, ' ').toUpperCase()}: ${updated.taskNumber}`,
        message: input.remarks || updated.title,
        actionPath: `/tasks?taskId=${updated.id}`,
      });
    }

    return updated;
  },

  async assignTask(
    taskId: string,
    input: AssignTaskInput,
    meta: ActorMeta,
  ): Promise<TaskDetailItem> {
    const existing = await this.getTaskDetail(taskId, meta.auth);
    if (existing.assignees.length > 0 && !input.reason?.trim() && existing.status !== 'pending' && existing.status !== 'new') {
      // Allow initial assignment cleanly; require reason only if changing existing assignees via reassignment
      const prevSet = new Set(existing.assignees.map((a) => a.employeeId));
      const changed =
        prevSet.size !== input.assigneeIds.length ||
        input.assigneeIds.some((id) => !prevSet.has(id));
      if (changed && !input.reason?.trim()) {
        throw new BadRequestError('A reason is required when reassigning an existing task.');
      }
    }

    await tasksRepository.replaceAssignments(taskId, input, existing.status, meta.actorUserId);
    const updated = await this.getTaskDetail(taskId);

    await recordTaskAuditEntry({
      taskId,
      actorUserId: meta.actorUserId,
      action: 'tasks.assign',
      previousValue: { assigneeIds: existing.assignees.map((a) => a.employeeId) },
      newValue: { assigneeIds: input.assigneeIds, overrideConflict: input.overrideConflict },
      reason: input.reason || null,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    await notifyUsersForTaskEvent({
      employeeIds: input.assigneeIds,
      severity: updated.isEmergency ? 'critical' : 'info',
      title: `Task Assigned: ${updated.taskNumber}`,
      message: `${updated.title} (Due: ${updated.dueDate})`,
      actionPath: '/tasks/my',
      sendEmailForCritical: Boolean(updated.isEmergency),
    });

    return updated;
  },

  async respondToAssignment(
    taskId: string,
    input: RespondAssignmentInput,
    meta: ActorMeta,
  ): Promise<TaskDetailItem> {
    const existing = await this.getTaskDetail(taskId, meta.auth);
    const empScope = await hrScopeRepository.findUserEmployeeScope(meta.actorUserId);
    if (!empScope.ownEmployeeId) {
      throw new ForbiddenError('Your user account is not linked to an active employee profile.');
    }

    await tasksRepository.respondToAssignment(
      taskId,
      empScope.ownEmployeeId,
      input,
      existing.status,
      meta.actorUserId,
    );
    const updated = await this.getTaskDetail(taskId);

    await recordTaskAuditEntry({
      taskId,
      actorUserId: meta.actorUserId,
      action: `tasks.assignment_${input.decision}`,
      newValue: { employeeId: empScope.ownEmployeeId, decision: input.decision },
      reason: input.remarks || null,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    if (input.decision !== 'accepted') {
      await notifyUsersForTaskEvent({
        roleCodes: ['service_manager', 'service_coordinator'],
        severity: 'warning',
        title: `Task ${input.decision.replace(/_/g, ' ').toUpperCase()}: ${updated.taskNumber}`,
        message: `${meta.auth.user.fullName}: ${input.remarks}`,
        actionPath: `/tasks?taskId=${updated.id}`,
      });
    }

    return updated;
  },

  async reviewTask(
    taskId: string,
    input: TaskReviewDecisionInput,
    meta: ActorMeta,
  ): Promise<TaskDetailItem> {
    return this.changeStatus(
      taskId,
      { status: input.decision, remarks: input.remarks },
      meta,
    );
  },

  async addDependency(taskId: string, input: CreateTaskDependencyInput, meta: ActorMeta) {
    await this.getTaskDetail(taskId, meta.auth);
    const created = await tasksRepository.addDependency(taskId, input, meta.actorUserId);
    await recordTaskAuditEntry({
      taskId,
      actorUserId: meta.actorUserId,
      action: 'tasks.dependency_add',
      newValue: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async removeDependency(taskId: string, depId: string, meta: ActorMeta) {
    await this.getTaskDetail(taskId, meta.auth);
    await tasksRepository.removeDependency(taskId, depId);
  },

  async listSchedules(
    filters: { fromDate?: string; toDate?: string; employeeId?: string },
    auth?: AuthContext,
  ) {
    const scope = auth ? await resolveTaskAccessScope(auth) : undefined;
    return tasksFieldRepository.listSchedules(filters, scope);
  },

  async scheduleTask(taskId: string, input: ScheduleTaskInput, meta: ActorMeta) {
    const existing = await this.getTaskDetail(taskId, meta.auth);
    const schedule = await tasksFieldRepository.scheduleTask(
      taskId,
      input,
      existing.status,
      meta.actorUserId,
    );
    await recordTaskAuditEntry({
      taskId,
      actorUserId: meta.actorUserId,
      action: input.dispatchNow ? 'tasks.schedule_and_dispatch' : 'tasks.schedule',
      newValue: input,
      reason: input.remarks || null,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    const notifyIds = input.employeeId
      ? [input.employeeId]
      : existing.assignees.map((a) => a.employeeId);
    if (notifyIds.length > 0) {
      await notifyUsersForTaskEvent({
        employeeIds: notifyIds,
        severity: 'info',
        title: `Visit Scheduled: ${existing.taskNumber}`,
        message: `${existing.title} scheduled for ${input.scheduledDate} ${input.startTime ?? ''}`.trim(),
        actionPath: '/tasks/field-work',
      });
    }
    return schedule;
  },

  async dispatchTask(taskId: string, input: DispatchTaskInput, meta: ActorMeta) {
    const existing = await this.getTaskDetail(taskId, meta.auth);
    await tasksFieldRepository.dispatchTask(taskId, input, existing.status, meta.actorUserId);
    const updated = await this.getTaskDetail(taskId);
    await recordTaskAuditEntry({
      taskId,
      actorUserId: meta.actorUserId,
      action: 'tasks.dispatch',
      newValue: input,
      reason: input.remarks || null,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    await notifyUsersForTaskEvent({
      employeeIds: updated.assignees.map((a) => a.employeeId),
      severity: updated.isEmergency ? 'critical' : 'info',
      title: `Dispatched: ${updated.taskNumber}`,
      message: `${updated.siteName || updated.title} — proceed to site.`,
      actionPath: '/tasks/field-work',
      sendEmailForCritical: Boolean(updated.isEmergency),
    });
    return updated;
  },

  async siteCheckIn(taskId: string, input: SiteCheckInInput, meta: ActorMeta) {
    const detail = await this.getTaskDetail(taskId, meta.auth);
    assertTaskNotStale(detail, input.expectedUpdatedAt);
    const scope = await resolveTaskAccessScope(meta.auth);
    const empScope = scope.ownEmployeeId
      ? scope
      : { ...scope, ...(await hrScopeRepository.findUserEmployeeScope(meta.actorUserId)) };
    const employeeId = empScope.ownEmployeeId ?? detail.assignees[0]?.employeeId;
    if (!employeeId) {
      throw new BadRequestError('No employee profile linked for site check-in.');
    }
    assertAssigneeOrSupervisor(empScope, detailToScopeCandidate(detail));

    const visit = await tasksFieldRepository.siteCheckIn(
      taskId,
      employeeId,
      input,
      detail.status,
      meta.actorUserId,
    );
    const locationEvent = await recordActionLocationEvent({
      userId: meta.actorUserId,
      employeeId,
      actionType: 'VISIT_CHECK_IN',
      entityType: 'task',
      entityId: taskId,
      siteId: detail.siteId ?? null,
      latitude: input.latitude,
      longitude: input.longitude,
      accuracyMeters: input.accuracyMeters,
      altitudeMeters: input.altitudeMeters,
      isMockLocation: input.isMockLocation,
      capturedAt: input.capturedAt,
      deviceId: input.deviceId,
      appVersion: input.appVersion,
      metadata: { visitId: visit.id },
    });
    await recordTaskAuditEntry({
      taskId,
      actorUserId: meta.actorUserId,
      action: 'tasks.site_check_in',
      newValue: {
        visitId: visit.id,
        remarks: input.remarks,
        ...(locationEvent ? { geofenceStatus: locationEvent.geofenceStatus } : {}),
      },
      locationLat: input.latitude ?? null,
      locationLng: input.longitude ?? null,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    await notifyUsersForTaskEvent({
      roleCodes: ['service_coordinator', 'service_manager'],
      severity: 'info',
      title: `Technician Checked In: ${detail.taskNumber}`,
      message: `${meta.auth.user.fullName} arrived at ${detail.siteName || detail.title}.`,
      actionPath: `/tasks?taskId=${detail.id}`,
      relatedEntityType: 'task',
      relatedEntityId: detail.id,
    });
    return locationEvent ? { ...visit, locationEvent } : visit;
  },

  async startWork(taskId: string, input: StartWorkInput, meta: ActorMeta) {
    const detail = await this.getTaskDetail(taskId, meta.auth);
    assertTaskNotStale(detail, input.expectedUpdatedAt);
    const scope = await resolveTaskAccessScope(meta.auth);
    const empScope = scope.ownEmployeeId
      ? scope
      : { ...scope, ...(await hrScopeRepository.findUserEmployeeScope(meta.actorUserId)) };
    assertAssigneeOrSupervisor(empScope, detailToScopeCandidate(detail));
    const actorEmployeeId = empScope.ownEmployeeId ?? detail.assignees[0]?.employeeId ?? null;

    await tasksRepository.assertReadyForCompletionOrStart(taskId, 'in_progress');
    await tasksFieldRepository.startWork(
      taskId,
      actorEmployeeId,
      input,
      detail.status,
      meta.actorUserId,
      scope.isFullTaskAdmin || scope.canApproveTasks,
    );
    const locationEvent = await recordActionLocationEvent({
      userId: meta.actorUserId,
      employeeId: actorEmployeeId,
      actionType: 'TASK_START',
      entityType: 'task',
      entityId: taskId,
      siteId: detail.siteId ?? null,
      latitude: input.latitude,
      longitude: input.longitude,
      accuracyMeters: input.accuracyMeters,
      altitudeMeters: input.altitudeMeters,
      isMockLocation: input.isMockLocation,
      capturedAt: input.capturedAt,
      deviceId: input.deviceId,
      appVersion: input.appVersion,
    });
    await recordTaskAuditEntry({
      taskId,
      actorUserId: meta.actorUserId,
      action: 'tasks.work_started',
      newValue: {
        ...input,
        ...(locationEvent ? { geofenceStatus: locationEvent.geofenceStatus } : {}),
      },
      reason: input.exceptionOverrideReason || null,
      locationLat: input.latitude ?? null,
      locationLng: input.longitude ?? null,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return this.getTaskDetail(taskId);
  },

  async addProgressUpdate(taskId: string, input: ProgressUpdateInput, meta: ActorMeta) {
    const detail = await this.getTaskDetail(taskId, meta.auth);
    const scope = await resolveTaskAccessScope(meta.auth);
    assertAssigneeOrSupervisor(scope, detailToScopeCandidate(detail));
    if (['verified', 'cancelled'].includes(detail.status)) {
      throw new ConflictError(`Cannot log progress for a ${detail.status} task.`);
    }
    const actorEmployeeId = scope.ownEmployeeId ?? (scope.isFullTaskAdmin ? detail.assignees[0]?.employeeId ?? null : null);
    if (!scope.isFullTaskAdmin && !scope.ownEmployeeId) {
      throw new ForbiddenError('No linked employee profile found for progress update.');
    }
    const created = await tasksFieldRepository.addProgressUpdate(
      taskId,
      actorEmployeeId,
      input,
      meta.actorUserId,
    );
    await recordTaskAuditEntry({
      taskId,
      actorUserId: meta.actorUserId,
      action: 'tasks.progress_updated',
      newValue: { progressPercent: input.progressPercent, workDescription: input.workDescription },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async completeWork(taskId: string, input: CompleteWorkInput, meta: ActorMeta) {
    const detail = await this.getTaskDetail(taskId, meta.auth);
    assertTaskNotStale(detail, input.expectedUpdatedAt);
    const scope = await resolveTaskAccessScope(meta.auth);
    assertAssigneeOrSupervisor(scope, detailToScopeCandidate(detail));
    if (['completed', 'submitted_for_review', 'approved', 'verified', 'cancelled'].includes(detail.status)) {
      throw new ConflictError(`Work cannot be completed from '${detail.status}' status.`);
    }
    const actorEmployeeId = scope.ownEmployeeId ?? (scope.isFullTaskAdmin ? detail.assignees[0]?.employeeId ?? null : null);
    if (!scope.isFullTaskAdmin && !scope.ownEmployeeId) {
      throw new ForbiddenError('No linked employee profile found for completing work.');
    }
    await tasksRepository.assertReadyForCompletionOrStart(taskId, 'completed');
    await tasksFieldRepository.completeWork(
      taskId,
      actorEmployeeId,
      input,
      detail.status,
      meta.actorUserId,
    );
    const locationEvent = await recordActionLocationEvent({
      userId: meta.actorUserId,
      employeeId: actorEmployeeId,
      actionType: 'TASK_COMPLETION',
      entityType: 'task',
      entityId: taskId,
      siteId: detail.siteId ?? null,
      latitude: input.latitude,
      longitude: input.longitude,
      accuracyMeters: input.accuracyMeters,
      altitudeMeters: input.altitudeMeters,
      isMockLocation: input.isMockLocation,
      capturedAt: input.capturedAt,
      deviceId: input.deviceId,
      appVersion: input.appVersion,
    });
    await recordTaskAuditEntry({
      taskId,
      actorUserId: meta.actorUserId,
      action: 'tasks.work_completed',
      newValue: {
        workPerformed: input.workPerformed,
        submitForReview: input.submitForReview,
        ...(locationEvent ? { geofenceStatus: locationEvent.geofenceStatus } : {}),
      },
      reason: input.completionRemarks || null,
      locationLat: input.latitude ?? null,
      locationLng: input.longitude ?? null,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    if (input.submitForReview) {
      await notifyUsersForTaskEvent({
        roleCodes: ['service_manager', 'ceo_super_admin'],
        severity: 'info',
        title: `Work Report Submitted: ${detail.taskNumber}`,
        message: `${detail.title} completed and awaiting approval.`,
        actionPath: '/tasks/approvals',
        relatedEntityType: 'task',
        relatedEntityId: detail.id,
      });
    }
    return this.getTaskDetail(taskId);
  },

  async recordCustomerConfirmation(
    taskId: string,
    input: CustomerConfirmationInput,
    meta: ActorMeta,
  ) {
    const detail = await this.getTaskDetail(taskId, meta.auth);
    const scope = await resolveTaskAccessScope(meta.auth);
    assertAssigneeOrSupervisor(scope, detailToScopeCandidate(detail));
    if (['verified', 'cancelled'].includes(detail.status)) {
      throw new ConflictError(`Customer confirmation cannot be recorded for a ${detail.status} task.`);
    }
    const created = await tasksFieldRepository.recordCustomerConfirmation(
      taskId,
      input,
      meta.actorUserId,
    );
    await recordTaskAuditEntry({
      taskId,
      actorUserId: meta.actorUserId,
      action: 'tasks.customer_confirmation',
      newValue: {
        customerName: input.customerName,
        confirmed: input.confirmed,
        rating: input.rating,
      },
      reason: input.unavailableOrRefusedReason || input.remarks || null,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async siteCheckOut(taskId: string, input: SiteCheckOutInput, meta: ActorMeta) {
    const detail = await this.getTaskDetail(taskId, meta.auth);
    assertTaskNotStale(detail, input.expectedUpdatedAt);
    const scope = await resolveTaskAccessScope(meta.auth);
    assertAssigneeOrSupervisor(scope, detailToScopeCandidate(detail));
    if (['verified', 'cancelled'].includes(detail.status)) {
      throw new ConflictError(`Site check-out is not allowed for a ${detail.status} task.`);
    }
    const employeeId = scope.ownEmployeeId ?? (scope.isFullTaskAdmin ? detail.assignees[0]?.employeeId : undefined);
    if (!employeeId) throw new BadRequestError('No employee linked for site check-out.');
    const visit = await tasksFieldRepository.siteCheckOut(taskId, employeeId, input);
    const locationEvent = await recordActionLocationEvent({
      userId: meta.actorUserId,
      employeeId,
      actionType: 'VISIT_CHECK_OUT',
      entityType: 'task',
      entityId: taskId,
      siteId: detail.siteId ?? null,
      latitude: input.latitude,
      longitude: input.longitude,
      accuracyMeters: input.accuracyMeters,
      altitudeMeters: input.altitudeMeters,
      isMockLocation: input.isMockLocation,
      capturedAt: input.capturedAt,
      deviceId: input.deviceId,
      appVersion: input.appVersion,
      metadata: { visitId: visit.id },
    });
    await recordTaskAuditEntry({
      taskId,
      actorUserId: meta.actorUserId,
      action: 'tasks.site_check_out',
      newValue: {
        visitId: visit.id,
        siteDurationMinutes: visit.siteDurationMinutes,
        ...(locationEvent ? { geofenceStatus: locationEvent.geofenceStatus } : {}),
      },
      locationLat: input.latitude ?? null,
      locationLng: input.longitude ?? null,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return locationEvent ? { ...visit, locationEvent } : visit;
  },

  async listChecklistTemplates() {
    return tasksFieldRepository.listChecklistTemplates();
  },

  async createChecklistTemplate(input: CreateChecklistTemplateInput, meta: ActorMeta) {
    return tasksFieldRepository.createChecklistTemplate(input, meta.actorUserId);
  },

  async attachChecklistToTask(taskId: string, templateId: string, meta: ActorMeta) {
    const detail = await this.getTaskDetail(taskId, meta.auth);
    await tasksFieldRepository.attachChecklistToTask(taskId, detail.taskType, templateId);
    return this.getTaskDetail(taskId);
  },

  async updateChecklistItem(itemId: string, input: UpdateChecklistItemInput, meta: ActorMeta) {
    const ctx = await tasksFieldRepository.findChecklistItemTaskContext(itemId);
    if (!ctx) throw new NotFoundError('Checklist item not found.');
    if (['verified', 'cancelled'].includes(ctx.taskStatus)) {
      throw new ConflictError(`Checklist items cannot be edited on a ${ctx.taskStatus} task.`);
    }
    const detail = await this.getTaskDetail(ctx.taskId, meta.auth);
    const scope = await resolveTaskAccessScope(meta.auth);
    assertAssigneeOrSupervisor(scope, detailToScopeCandidate(detail));
    const res = await tasksFieldRepository.updateChecklistItem(
      itemId,
      input,
      scope.ownEmployeeId,
    );
    await recordTaskAuditEntry({
      taskId: res.taskId,
      actorUserId: meta.actorUserId,
      action: 'tasks.checklist_item_updated',
      newValue: { itemId, status: input.status },
      reason: input.remarks || null,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return res.updated;
  },

  async requestMaterial(taskId: string, input: RequestTaskMaterialInput, meta: ActorMeta) {
    const detail = await this.getTaskDetail(taskId, meta.auth);
    const scope = await resolveTaskAccessScope(meta.auth);
    assertAssigneeOrSupervisor(scope, detailToScopeCandidate(detail));
    if (['verified', 'cancelled'].includes(detail.status)) {
      throw new ConflictError(`Materials cannot be requested for a ${detail.status} task.`);
    }
    const created = await tasksFieldRepository.requestMaterial(
      taskId,
      scope.ownEmployeeId,
      input,
      meta.actorUserId,
    );
    await recordTaskAuditEntry({
      taskId,
      actorUserId: meta.actorUserId,
      action: 'tasks.material_requested',
      newValue: input,
      reason: input.remarks || null,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    await notifyUsersForTaskEvent({
      roleCodes: ['inventory_manager', 'service_manager'],
      severity: 'warning',
      title: `Material Request: ${detail.taskNumber}`,
      message: `Spare part quantity ${input.requestedQty} requested for ${detail.title}.`,
      actionPath: `/tasks?taskId=${detail.id}`,
    });
    return created;
  },

  async reviewMaterialRequest(requestId: string, input: ReviewMaterialRequestInput, meta: ActorMeta) {
    const updated = await tasksFieldRepository.reviewMaterialRequest(
      requestId,
      input,
      meta.actorUserId,
    );
    await recordTaskAuditEntry({
      taskId: updated.taskId,
      actorUserId: meta.actorUserId,
      action: `tasks.material_${input.decision}`,
      newValue: { requestId, status: updated.status },
      reason: input.remarks || null,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async issueMaterialRequest(requestId: string, input: IssueMaterialRequestInput, meta: ActorMeta) {
    const updated = await tasksFieldRepository.issueMaterialRequest(
      requestId,
      input,
      meta.actorUserId,
    );
    await recordTaskAuditEntry({
      taskId: updated.taskId,
      actorUserId: meta.actorUserId,
      action: 'tasks.material_issued',
      newValue: { requestId, issuedQty: updated.issuedQty, movementId: updated.issueMovementId },
      reason: input.remarks || null,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async consumeReturnMaterial(
    requestId: string,
    input: ConsumeReturnMaterialInput,
    meta: ActorMeta,
  ) {
    const ctx = await tasksFieldRepository.findMaterialRequestTaskContext(requestId);
    if (!ctx) throw new NotFoundError('Material request not found.');
    const detail = await this.getTaskDetail(ctx.taskId, meta.auth);
    const scope = await resolveTaskAccessScope(meta.auth);
    assertAssigneeOrSupervisor(scope, detailToScopeCandidate(detail));
    const updated = await tasksFieldRepository.consumeAndReturnMaterial(
      requestId,
      input,
      meta.actorUserId,
    );
    await recordTaskAuditEntry({
      taskId: updated.taskId,
      actorUserId: meta.actorUserId,
      action: 'tasks.material_consumed',
      newValue: {
        requestId,
        consumedQty: updated.consumedQty,
        returnedQty: updated.returnedQty,
        damagedQty: updated.damagedQty,
      },
      reason: input.remarks || null,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async listTeams() {
    return tasksFieldRepository.listTeams();
  },

  async createTeam(input: CreateFieldTeamInput, meta: ActorMeta) {
    return tasksFieldRepository.createTeam(input, meta.actorUserId);
  },

  async listCustomTypes() {
    return tasksFieldRepository.listCustomTypes();
  },

  async createCustomType(input: CreateTaskCustomTypeInput, meta: ActorMeta) {
    return tasksFieldRepository.createCustomType(input, meta.actorUserId);
  },

  async listRecurringRules() {
    return tasksFieldRepository.listRecurringRules();
  },

  async createRecurringRule(input: CreateRecurringTaskRuleInput, meta: ActorMeta) {
    return tasksFieldRepository.createRecurringRule(input, meta.actorUserId);
  },

  async runDueRecurringTasks(meta: ActorMeta) {
    return tasksFieldRepository.generateDueRecurringAndAmcTasks(meta.actorUserId);
  },

  async listComplaints(auth?: AuthContext) {
    const scope = auth ? await resolveTaskAccessScope(auth) : undefined;
    return tasksFieldRepository.listComplaints(scope);
  },

  async createComplaint(input: CreateServiceComplaintInput, meta: ActorMeta) {
    const res = await tasksFieldRepository.createComplaint(input, meta.actorUserId);
    if (res.linkedTaskId) {
      await recordTaskAuditEntry({
        taskId: res.linkedTaskId,
        actorUserId: meta.actorUserId,
        action: 'tasks.created_from_complaint',
        newValue: { complaintId: res.complaint.id, complaintNumber: res.complaint.complaintNumber },
        ipAddress: meta.ipAddress,
        requestId: meta.requestId,
      });
      if (input.severity === 'emergency' || input.severity === 'urgent') {
        await notifyUsersForTaskEvent({
          roleCodes: ['service_manager', 'service_coordinator'],
          employeeIds: input.assignedEmployeeId ? [input.assignedEmployeeId] : undefined,
          severity: 'critical',
          title: `EMERGENCY COMPLAINT: ${res.complaint.complaintNumber}`,
          message: input.complaintTitle,
          actionPath: `/tasks?taskId=${res.linkedTaskId}`,
          sendEmailForCritical: true,
        });
      }
    }
    return res;
  },

  async updateComplaint(complaintId: string, input: UpdateServiceComplaintInput, meta: ActorMeta) {
    return tasksFieldRepository.updateComplaint(complaintId, input, meta.actorUserId);
  },

  async escalateTask(taskId: string, reason: string, meta: ActorMeta) {
    await this.getTaskDetail(taskId, meta.auth);
    const escalated = await tasksFieldRepository.escalateTask(taskId, reason, meta.actorUserId);
    await recordTaskAuditEntry({
      taskId,
      actorUserId: meta.actorUserId,
      action: 'tasks.escalated',
      newValue: { escalationLevel: escalated.escalationLevel },
      reason,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    await notifyUsersForTaskEvent({
      roleCodes: ['service_manager', 'ceo_super_admin'],
      severity: 'critical',
      title: `Task Escalated (L${escalated.escalationLevel}): ${escalated.taskNumber}`,
      message: reason,
      actionPath: `/tasks?taskId=${taskId}`,
      sendEmailForCritical: true,
    });
    return escalated;
  },

  async addComment(taskId: string, input: CreateTaskCommentInput, meta: ActorMeta) {
    await this.getTaskDetail(taskId, meta.auth);
    const comment = await tasksRepository.addComment(
      taskId,
      input.comment,
      meta.actorUserId,
      input.parentCommentId,
      input.isInternal,
    );
    await recordTaskAuditEntry({
      taskId,
      actorUserId: meta.actorUserId,
      action: 'tasks.comment_added',
      newValue: { isInternal: input.isInternal },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return comment;
  },

  async listComments(taskId: string, auth: AuthContext) {
    await this.getTaskDetail(taskId, auth);
    return tasksRepository.listComments(taskId);
  },

  async updateComment(
    taskId: string,
    commentId: string,
    input: UpdateTaskCommentInput,
    meta: ActorMeta,
  ) {
    await this.getTaskDetail(taskId, meta.auth);
    const existing = await tasksRepository.findCommentById(taskId, commentId);
    if (!existing) throw new NotFoundError('Task comment not found');
    const scope = await resolveTaskAccessScope(meta.auth);
    if (!scope.isFullTaskAdmin && existing.authorUserId !== meta.actorUserId) {
      throw new ForbiddenError('You can only edit your own comments.');
    }
    const updated = await tasksRepository.updateComment(commentId, input.comment, input.isInternal);
    await recordTaskAuditEntry({
      taskId,
      actorUserId: meta.actorUserId,
      action: 'tasks.comment_updated',
      previousValue: { comment: existing.comment },
      newValue: { commentId, comment: input.comment },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async deleteComment(taskId: string, commentId: string, meta: ActorMeta) {
    await this.getTaskDetail(taskId, meta.auth);
    const existing = await tasksRepository.findCommentById(taskId, commentId);
    if (!existing) throw new NotFoundError('Task comment not found');
    const scope = await resolveTaskAccessScope(meta.auth);
    if (!scope.isFullTaskAdmin && existing.authorUserId !== meta.actorUserId) {
      throw new ForbiddenError('You can only delete your own comments.');
    }
    await tasksRepository.deleteComment(commentId);
    await recordTaskAuditEntry({
      taskId,
      actorUserId: meta.actorUserId,
      action: 'tasks.comment_deleted',
      previousValue: { commentId, comment: existing.comment },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return { deleted: true, commentId };
  },

  async addAttachment(taskId: string, input: AddTaskAttachmentInput, meta: ActorMeta) {
    await this.getTaskDetail(taskId, meta.auth);
    const attachment = await tasksRepository.addAttachment(taskId, input, meta.actorUserId);
    await recordTaskAuditEntry({
      taskId,
      actorUserId: meta.actorUserId,
      action: 'tasks.attachment_added',
      newValue: { mediaAssetId: input.mediaAssetId, category: input.attachmentCategory },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return attachment;
  },

  async archiveTask(taskId: string, meta: ActorMeta) {
    const existing = await this.getTaskDetail(taskId, meta.auth);
    if (['approved', 'verified'].includes(existing.status)) {
      const scope = await resolveTaskAccessScope(meta.auth);
      if (!scope.canApproveTasks) {
        throw new ForbiddenError('Approved/verified tasks cannot be deleted without approval authority.');
      }
    }
    await tasksRepository.archiveTask(taskId, meta.actorUserId);
    await recordTaskAuditEntry({
      taskId,
      actorUserId: meta.actorUserId,
      action: 'tasks.archive',
      previousValue: { status: existing.status, taskNumber: existing.taskNumber },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
  },

  async getAuditLogs(taskId: string, auth: AuthContext) {
    await this.getTaskDetail(taskId, auth);
    return tasksRepository.getAuditLogs(taskId);
  },

  async generateReport(query: TaskReportQuery, auth: AuthContext) {
    const scope = await resolveTaskAccessScope(auth);
    return tasksAnalyticsRepository.generateTaskReport(query, scope);
  },

  async getPerformanceAnalytics(auth: AuthContext) {
    const scope = await resolveTaskAccessScope(auth);
    return tasksAnalyticsRepository.getEmployeePerformanceAnalytics(scope);
  },
};
