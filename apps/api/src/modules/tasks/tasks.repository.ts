import {
  and,
  asc,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  lt,
  lte,
  notInArray,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import type {
  CreateTaskInput,
  ListTasksQuery,
  TaskDetailItem,
  TaskItem,
  TaskStatus,
  UpdateTaskInput,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  employees,
  mediaAssets,
  taskAssignments,
  taskAttachments,
  taskComments,
  taskStatusHistory,
  tasks,
  users,
} from '../../db/schema/index.js';

const TASK_SORT_MAP = {
  taskNumber: tasks.taskNumber,
  title: tasks.title,
  priority: tasks.priority,
  status: tasks.status,
  dueDate: tasks.dueDate,
  createdAt: tasks.createdAt,
} as const;

function computeIsOverdue(status: TaskStatus, dueDate: string): boolean {
  if (status === 'completed' || status === 'verified' || status === 'cancelled') {
    return false;
  }
  const todayStr = new Date().toISOString().slice(0, 10);
  return dueDate < todayStr;
}

export const tasksRepository = {
  async list(query: ListTasksQuery): Promise<{ items: TaskItem[]; totalItems: number }> {
    const db = getDb();
    const todayStr = new Date().toISOString().slice(0, 10);
    const conditions: SQL[] = [isNull(tasks.deletedAt)];

    if (query.status !== 'all') conditions.push(eq(tasks.status, query.status));
    if (query.priority !== 'all') conditions.push(eq(tasks.priority, query.priority));
    if (query.taskType && query.taskType !== 'all') conditions.push(eq(tasks.taskType, query.taskType));
    if (query.dueFrom) conditions.push(gte(tasks.dueDate, query.dueFrom));
    if (query.dueTo) conditions.push(lte(tasks.dueDate, query.dueTo));
    if (query.overdueOnly) {
      conditions.push(lt(tasks.dueDate, todayStr));
      conditions.push(notInArray(tasks.status, ['completed', 'verified', 'cancelled']));
    }
    if (query.search) {
      const pattern = `%${query.search}%`;
      const cond = or(
        ilike(tasks.title, pattern),
        ilike(tasks.taskNumber, pattern),
        ilike(tasks.siteName, pattern),
      );
      if (cond) conditions.push(cond);
    }

    const whereClause = and(...conditions);

    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(tasks)
      .where(whereClause);

    const totalItems = countRow?.count ?? 0;
    if (totalItems === 0) return { items: [], totalItems: 0 };

    const sortCol =
      query.sortBy && query.sortBy in TASK_SORT_MAP
        ? TASK_SORT_MAP[query.sortBy as keyof typeof TASK_SORT_MAP]
        : tasks.createdAt;
    const orderExpr = query.sortOrder === 'asc' ? asc(sortCol) : desc(sortCol);

    const rows = await db
      .select()
      .from(tasks)
      .where(whereClause)
      .orderBy(orderExpr)
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);

    const taskIds = rows.map((r) => r.id);
    const assigneeRows = await db
      .select({
        taskId: taskAssignments.taskId,
        employeeId: employees.id,
        employeeCode: employees.employeeCode,
        fullName: employees.fullName,
        role: taskAssignments.role,
      })
      .from(taskAssignments)
      .innerJoin(employees, eq(taskAssignments.employeeId, employees.id))
      .where(inArray(taskAssignments.taskId, taskIds));

    const assigneesByTask = new Map<string, TaskItem['assignees']>();
    for (const a of assigneeRows) {
      const list = assigneesByTask.get(a.taskId) ?? [];
      list.push({
        employeeId: a.employeeId,
        employeeCode: a.employeeCode,
        fullName: a.fullName,
        role: a.role,
      });
      assigneesByTask.set(a.taskId, list);
    }

    return {
      totalItems,
      items: rows.map((r) => ({
        id: r.id,
        taskNumber: r.taskNumber,
        title: r.title,
        description: r.description,
        taskType: r.taskType,
        priority: r.priority,
        status: r.status,
        dueDate: r.dueDate,
        isOverdue: computeIsOverdue(r.status, r.dueDate),
        completedAt: r.completedAt ? r.completedAt.toISOString() : null,
        siteName: r.siteName,
        estimatedMinutes: r.estimatedMinutes,
        assignees: assigneesByTask.get(r.id) ?? [],
        createdAt: r.createdAt.toISOString(),
      })),
    };
  },

  async findDetailById(taskId: string): Promise<TaskDetailItem | null> {
    const db = getDb();
    const [row] = await db
      .select()
      .from(tasks)
      .where(and(eq(tasks.id, taskId), isNull(tasks.deletedAt)))
      .limit(1);

    if (!row) return null;

    const [assigneeRows, historyRows, commentRows, attachmentRows] = await Promise.all([
      db
        .select({
          employeeId: employees.id,
          employeeCode: employees.employeeCode,
          fullName: employees.fullName,
          role: taskAssignments.role,
        })
        .from(taskAssignments)
        .innerJoin(employees, eq(taskAssignments.employeeId, employees.id))
        .where(eq(taskAssignments.taskId, taskId)),
      db
        .select({
          id: taskStatusHistory.id,
          fromStatus: taskStatusHistory.fromStatus,
          toStatus: taskStatusHistory.toStatus,
          remarks: taskStatusHistory.remarks,
          changedByName: users.fullName,
          createdAt: taskStatusHistory.createdAt,
        })
        .from(taskStatusHistory)
        .leftJoin(users, eq(taskStatusHistory.changedByUserId, users.id))
        .where(eq(taskStatusHistory.taskId, taskId))
        .orderBy(desc(taskStatusHistory.createdAt)),
      db
        .select({
          id: taskComments.id,
          comment: taskComments.comment,
          authorName: users.fullName,
          createdAt: taskComments.createdAt,
        })
        .from(taskComments)
        .leftJoin(users, eq(taskComments.authorUserId, users.id))
        .where(eq(taskComments.taskId, taskId))
        .orderBy(desc(taskComments.createdAt)),
      db
        .select({
          id: taskAttachments.id,
          mediaAssetId: taskAttachments.mediaAssetId,
          originalFilename: mediaAssets.originalFilename,
          secureUrl: mediaAssets.secureUrl,
          caption: taskAttachments.caption,
          createdAt: taskAttachments.createdAt,
        })
        .from(taskAttachments)
        .innerJoin(mediaAssets, eq(taskAttachments.mediaAssetId, mediaAssets.id))
        .where(eq(taskAttachments.taskId, taskId))
        .orderBy(desc(taskAttachments.createdAt)),
    ]);

    return {
      id: row.id,
      taskNumber: row.taskNumber,
      title: row.title,
      description: row.description,
      taskType: row.taskType,
      priority: row.priority,
      status: row.status,
      dueDate: row.dueDate,
      isOverdue: computeIsOverdue(row.status, row.dueDate),
      completedAt: row.completedAt ? row.completedAt.toISOString() : null,
      siteName: row.siteName,
      estimatedMinutes: row.estimatedMinutes,
      assignees: assigneeRows,
      createdAt: row.createdAt.toISOString(),
      history: historyRows.map((h) => ({
        ...h,
        changedByName: h.changedByName ?? null,
        createdAt: h.createdAt.toISOString(),
      })),
      comments: commentRows.map((c) => ({
        ...c,
        authorName: c.authorName ?? null,
        createdAt: c.createdAt.toISOString(),
      })),
      attachments: attachmentRows.map((a) => ({
        ...a,
        secureUrl: a.secureUrl ?? null,
        createdAt: a.createdAt.toISOString(),
      })),
    };
  },

  async createTaskWithAssignments(input: CreateTaskInput, actorUserId: string): Promise<string> {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [countRow] = await tx.select({ count: sql<number>`count(*)::int` }).from(tasks);
      const taskNumber = `TASK-${String((countRow?.count ?? 0) + 1).padStart(4, '0')}`;
      const initialStatus: TaskStatus = input.assigneeIds.length > 0 ? 'assigned' : 'pending';

      const [created] = await tx
        .insert(tasks)
        .values({
          taskNumber,
          title: input.title,
          description: input.description || null,
          taskType: input.taskType,
          priority: input.priority,
          status: initialStatus,
          dueDate: input.dueDate,
          siteName: input.siteName || null,
          estimatedMinutes: input.estimatedMinutes ?? null,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning({ id: tasks.id });

      if (!created) throw new Error('Failed to create task');

      if (input.assigneeIds.length > 0) {
        await tx.insert(taskAssignments).values(
          input.assigneeIds.map((employeeId, idx) => ({
            taskId: created.id,
            employeeId,
            role: idx === 0 ? 'lead' : 'assistant',
            assignedBy: actorUserId,
          })),
        );
      }

      await tx.insert(taskStatusHistory).values({
        taskId: created.id,
        fromStatus: null,
        toStatus: initialStatus,
        remarks: 'Task created',
        changedByUserId: actorUserId,
      });

      return created.id;
    });
  },

  async updateTask(taskId: string, input: UpdateTaskInput, actorUserId: string): Promise<void> {
    const db = getDb();
    await db
      .update(tasks)
      .set({
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.taskType !== undefined ? { taskType: input.taskType } : {}),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
        ...(input.dueDate !== undefined ? { dueDate: input.dueDate } : {}),
        ...(input.siteName !== undefined ? { siteName: input.siteName } : {}),
        ...(input.estimatedMinutes !== undefined ? { estimatedMinutes: input.estimatedMinutes } : {}),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(tasks.id, taskId));
  },

  async changeStatusTransaction(input: {
    taskId: string;
    fromStatus: TaskStatus;
    toStatus: TaskStatus;
    remarks: string | null;
    actorUserId: string;
  }): Promise<void> {
    const db = getDb();
    await db.transaction(async (tx) => {
      const now = new Date();
      await tx
        .update(tasks)
        .set({
          status: input.toStatus,
          completedAt: input.toStatus === 'completed' ? now : undefined,
          updatedBy: input.actorUserId,
          updatedAt: now,
        })
        .where(eq(tasks.id, input.taskId));

      await tx.insert(taskStatusHistory).values({
        taskId: input.taskId,
        fromStatus: input.fromStatus,
        toStatus: input.toStatus,
        remarks: input.remarks,
        changedByUserId: input.actorUserId,
      });
    });
  },

  async replaceAssignments(
    taskId: string,
    assigneeIds: string[],
    currentStatus: TaskStatus,
    actorUserId: string,
  ): Promise<void> {
    const db = getDb();
    await db.transaction(async (tx) => {
      await tx.delete(taskAssignments).where(eq(taskAssignments.taskId, taskId));
      await tx.insert(taskAssignments).values(
        assigneeIds.map((employeeId, idx) => ({
          taskId,
          employeeId,
          role: idx === 0 ? 'lead' : 'assistant',
          assignedBy: actorUserId,
        })),
      );

      if (currentStatus === 'pending') {
        await tx
          .update(tasks)
          .set({ status: 'assigned', updatedBy: actorUserId, updatedAt: new Date() })
          .where(eq(tasks.id, taskId));
        await tx.insert(taskStatusHistory).values({
          taskId,
          fromStatus: 'pending',
          toStatus: 'assigned',
          remarks: 'Task assigned',
          changedByUserId: actorUserId,
        });
      }
    });
  },

  async addComment(taskId: string, comment: string, authorUserId: string) {
    const db = getDb();
    const [created] = await db
      .insert(taskComments)
      .values({ taskId, comment, authorUserId })
      .returning();
    return created;
  },

  async addAttachment(taskId: string, mediaAssetId: string, caption: string | null, userId: string) {
    const db = getDb();
    const [created] = await db
      .insert(taskAttachments)
      .values({ taskId, mediaAssetId, caption, uploadedByUserId: userId })
      .returning();
    return created;
  },

  async archiveTask(taskId: string, actorUserId: string): Promise<void> {
    const db = getDb();
    await db
      .update(tasks)
      .set({ deletedAt: new Date(), updatedBy: actorUserId, updatedAt: new Date() })
      .where(eq(tasks.id, taskId));
  },
};
