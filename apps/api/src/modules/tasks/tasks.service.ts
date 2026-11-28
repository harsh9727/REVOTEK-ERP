import {
  ALLOWED_TASK_TRANSITIONS,
  type AddTaskAttachmentInput,
  type AssignTaskInput,
  type ChangeTaskStatusInput,
  type CreateTaskCommentInput,
  type CreateTaskInput,
  type ListTasksQuery,
  type PaginationMeta,
  type TaskDetailItem,
  type TaskItem,
  type UpdateTaskInput,
} from '@revotek/shared';
import { BadRequestError, NotFoundError } from '../../shared/errors/app-error.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import { tasksRepository } from './tasks.repository.js';

interface ActorMeta {
  actorUserId: string;
  ipAddress: string | null;
  requestId: string;
}

export const tasksService = {
  async listTasks(
    query: ListTasksQuery,
  ): Promise<{ items: TaskItem[]; pagination: PaginationMeta }> {
    const { items, totalItems } = await tasksRepository.list(query);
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

  async getTaskDetail(taskId: string): Promise<TaskDetailItem> {
    const detail = await tasksRepository.findDetailById(taskId);
    if (!detail) throw new NotFoundError('Task not found');
    return detail;
  },

  async createTask(input: CreateTaskInput, meta: ActorMeta): Promise<TaskDetailItem> {
    const taskId = await tasksRepository.createTaskWithAssignments(input, meta.actorUserId);
    const created = await this.getTaskDetail(taskId);

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'tasks.create',
      entityType: 'task',
      entityId: taskId,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async updateTask(taskId: string, input: UpdateTaskInput, meta: ActorMeta): Promise<TaskDetailItem> {
    const existing = await this.getTaskDetail(taskId);
    await tasksRepository.updateTask(taskId, input, meta.actorUserId);
    const updated = await this.getTaskDetail(taskId);

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'tasks.update',
      entityType: 'task',
      entityId: taskId,
      beforeData: existing,
      afterData: updated,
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
    const existing = await this.getTaskDetail(taskId);
    if (existing.status === input.status) {
      throw new BadRequestError(`Task is already in ${input.status} status`);
    }

    const allowed = ALLOWED_TASK_TRANSITIONS[existing.status] ?? [];
    if (!allowed.includes(input.status)) {
      throw new BadRequestError(
        `Invalid status transition from ${existing.status} to ${input.status}`,
      );
    }

    await tasksRepository.changeStatusTransaction({
      taskId,
      fromStatus: existing.status,
      toStatus: input.status,
      remarks: input.remarks || null,
      actorUserId: meta.actorUserId,
    });

    const updated = await this.getTaskDetail(taskId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'tasks.status_change',
      entityType: 'task',
      entityId: taskId,
      beforeData: { status: existing.status },
      afterData: { status: updated.status, remarks: input.remarks },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async assignTask(
    taskId: string,
    input: AssignTaskInput,
    meta: ActorMeta,
  ): Promise<TaskDetailItem> {
    const existing = await this.getTaskDetail(taskId);
    await tasksRepository.replaceAssignments(
      taskId,
      input.assigneeIds,
      existing.status,
      meta.actorUserId,
    );
    const updated = await this.getTaskDetail(taskId);

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'tasks.assign',
      entityType: 'task',
      entityId: taskId,
      afterData: { assigneeIds: input.assigneeIds },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async addComment(taskId: string, input: CreateTaskCommentInput, meta: ActorMeta) {
    await this.getTaskDetail(taskId);
    return tasksRepository.addComment(taskId, input.comment, meta.actorUserId);
  },

  async addAttachment(taskId: string, input: AddTaskAttachmentInput, meta: ActorMeta) {
    await this.getTaskDetail(taskId);
    return tasksRepository.addAttachment(
      taskId,
      input.mediaAssetId,
      input.caption || null,
      meta.actorUserId,
    );
  },

  async archiveTask(taskId: string, meta: ActorMeta) {
    const existing = await this.getTaskDetail(taskId);
    await tasksRepository.archiveTask(taskId, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'tasks.archive',
      entityType: 'task',
      entityId: taskId,
      beforeData: existing,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
  },
};
