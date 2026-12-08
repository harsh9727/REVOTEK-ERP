import {
  and,
  asc,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  lte,
  ne,
  or,
  sql,
} from 'drizzle-orm';
import {
  CLOSED_TASK_STATUSES,
  TASK_TYPE_CATEGORY_MAP,
  type AddTaskAttachmentInput,
  type AssignTaskInput,
  type CreateTaskDependencyInput,
  type CreateTaskInput,
  type ListTasksQuery,
  type RespondAssignmentInput,
  type TaskDetailItem,
  type TaskItem,
  type TaskStatus,
  type UpdateTaskInput,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  amcContracts,
  amcVisits,
  customers,
  departments,
  elevators,
  employees,
  fieldTeams,
  items,
  mediaAssets,
  serviceComplaints,
  sites,
  taskApprovals,
  taskAssignmentHistory,
  taskAssignments,
  taskAttachments,
  taskAuditLogs,
  taskChecklistItems,
  taskChecklists,
  taskChecklistTemplateItems,
  taskChecklistTemplates,
  taskComments,
  taskCustomerConfirmations,
  taskCustomTypes,
  taskDependencies,
  taskMaterialRequests,
  taskProgressUpdates,
  tasks,
  taskSchedules,
  taskSiteVisits,
  taskStatusHistory,
  units,
  users,
  warehouses,
} from '../../db/schema/index.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../shared/errors/app-error.js';
import type { TaskAccessScope } from './tasks.scope.js';

const TASK_SORT_MAP = {
  taskNumber: tasks.taskNumber,
  title: tasks.title,
  priority: tasks.priority,
  status: tasks.status,
  dueDate: tasks.dueDate,
  createdAt: tasks.createdAt,
} as const;

export function getIstTodayIsoDate(): string {
  const istMs = Date.now() + 330 * 60_000;
  return new Date(istMs).toISOString().slice(0, 10);
}

export function computeIsOverdue(status: string, dueDate: string): boolean {
  if ((CLOSED_TASK_STATUSES as readonly string[]).includes(status)) {
    return false;
  }
  return dueDate < getIstTodayIsoDate();
}

export async function generateNextTaskNumber(
  tx: Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0],
): Promise<string> {
  const [maxRow] = await tx
    .select({
      maxSeq: sql<number>`COALESCE(MAX(NULLIF(regexp_replace(${tasks.taskNumber}, '^TASK-', ''), '')::int), 0)`,
    })
    .from(tasks)
    .where(sql`${tasks.taskNumber} ~ '^TASK-[0-9]+$'`);
  const nextSeq = (maxRow?.maxSeq ?? 0) + 1;
  return `TASK-${String(nextSeq).padStart(4, '0')}`;
}

export async function instantiateTaskChecklistInTx(
  tx: Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0],
  taskId: string,
  taskType: string,
  templateId?: string | null,
): Promise<void> {
  let template: typeof taskChecklistTemplates.$inferSelect | undefined;
  if (templateId) {
    const [found] = await tx
      .select()
      .from(taskChecklistTemplates)
      .where(and(eq(taskChecklistTemplates.id, templateId), eq(taskChecklistTemplates.isActive, true)))
      .limit(1);
    template = found;
  } else {
    const [def] = await tx
      .select()
      .from(taskChecklistTemplates)
      .where(
        and(
          eq(taskChecklistTemplates.taskType, taskType as typeof tasks.$inferInsert.taskType & string),
          eq(taskChecklistTemplates.isDefault, true),
          eq(taskChecklistTemplates.isActive, true),
        ),
      )
      .limit(1);
    template = def;
  }

  if (!template) return;

  const tplItems = await tx
    .select()
    .from(taskChecklistTemplateItems)
    .where(eq(taskChecklistTemplateItems.templateId, template.id))
    .orderBy(asc(taskChecklistTemplateItems.sortOrder));

  const [createdChecklist] = await tx
    .insert(taskChecklists)
    .values({
      taskId,
      templateId: template.id,
      title: template.name,
    })
    .returning();

  if (createdChecklist && tplItems.length > 0) {
    await tx.insert(taskChecklistItems).values(
      tplItems.map((item) => ({
        checklistId: createdChecklist.id,
        title: item.title,
        sortOrder: item.sortOrder,
        isRequired: item.isRequired,
        requiresPhoto: item.requiresPhoto,
      })),
    );
  }
}

export const tasksRepository = {
  async list(
    query: ListTasksQuery,
    scope?: TaskAccessScope,
  ): Promise<{ items: TaskItem[]; totalItems: number }> {
    const db = getDb();
    const todayStr = getIstTodayIsoDate();
    const conds = [isNull(tasks.deletedAt)];

    if (query.status !== 'all') conds.push(eq(tasks.status, query.status));
    if (query.priority !== 'all') conds.push(eq(tasks.priority, query.priority));
    if (query.taskCategory !== 'all') conds.push(eq(tasks.taskCategory, query.taskCategory));
    if (query.taskType !== 'all') conds.push(eq(tasks.taskType, query.taskType));
    if (query.source !== 'all') conds.push(eq(tasks.source, query.source));
    if (query.departmentId) conds.push(eq(tasks.departmentId, query.departmentId));
    if (query.customerId) conds.push(eq(tasks.customerId, query.customerId));
    if (query.siteId) conds.push(eq(tasks.siteId, query.siteId));
    if (query.elevatorId) conds.push(eq(tasks.elevatorId, query.elevatorId));
    if (query.dueFrom) conds.push(gte(tasks.dueDate, query.dueFrom));
    if (query.dueTo) conds.push(lte(tasks.dueDate, query.dueTo));
    if (query.scheduledFrom) conds.push(gte(tasks.scheduledVisitDate, query.scheduledFrom));
    if (query.scheduledTo) conds.push(lte(tasks.scheduledVisitDate, query.scheduledTo));
    if (query.emergencyOnly) {
      conds.push(or(eq(tasks.isEmergency, true), eq(tasks.priority, 'emergency'))!);
    }
    if (query.overdueOnly) {
      conds.push(
        sql`${tasks.dueDate} < ${todayStr} AND ${tasks.status} NOT IN ('completed', 'submitted_for_review', 'approved', 'verified', 'cancelled')`,
      );
    }
    if (query.updatedAfter) {
      conds.push(gte(tasks.updatedAt, new Date(query.updatedAfter)));
    }

    if (query.scope === 'field') {
      conds.push(inArray(tasks.taskCategory, ['field_service', 'project_installation']));
    } else if (query.scope === 'office') {
      conds.push(eq(tasks.taskCategory, 'office'));
    } else if (query.scope === 'emergency') {
      conds.push(or(eq(tasks.isEmergency, true), eq(tasks.priority, 'emergency'))!);
    } else if (query.scope === 'amc') {
      conds.push(
        or(eq(tasks.source, 'amc_schedule'), sql`${tasks.amcContractId} IS NOT NULL`)!,
      );
    } else if (query.scope === 'approvals') {
      conds.push(inArray(tasks.status, ['completed', 'submitted_for_review']));
    } else if (query.scope === 'my' && scope) {
      if (scope.ownEmployeeId) {
        conds.push(
          or(
            eq(tasks.teamLeaderEmployeeId, scope.ownEmployeeId),
            eq(tasks.supervisorEmployeeId, scope.ownEmployeeId),
            sql`EXISTS (SELECT 1 FROM ${taskAssignments} ta WHERE ta.task_id = ${tasks.id} AND ta.employee_id = ${scope.ownEmployeeId})`,
          )!,
        );
      } else {
        conds.push(eq(tasks.createdBy, scope.userId));
      }
    } else if (query.scope === 'team' && scope) {
      const ids = Array.from(
        new Set([...(scope.ownEmployeeId ? [scope.ownEmployeeId] : []), ...scope.teamEmployeeIds]),
      );
      if (ids.length > 0) {
        conds.push(
          or(
            scope.managedDepartmentIds.length > 0
              ? inArray(tasks.departmentId, scope.managedDepartmentIds)
              : sql`false`,
            sql`EXISTS (SELECT 1 FROM ${taskAssignments} ta WHERE ta.task_id = ${tasks.id} AND ta.employee_id IN (${sql.join(
              ids.map((id) => sql`${id}`),
              sql`, `,
            )}))`,
          )!,
        );
      }
    }

    if (query.assigneeEmployeeId) {
      conds.push(
        sql`EXISTS (SELECT 1 FROM ${taskAssignments} ta WHERE ta.task_id = ${tasks.id} AND ta.employee_id = ${query.assigneeEmployeeId})`,
      );
    }

    // RBAC record-level scoping (prevents IDOR across unrelated employees/departments)
    if (scope && !scope.isFullTaskAdmin && !scope.permissions.has('tasks.materials.approve')) {
      const accessParts = [eq(tasks.createdBy, scope.userId)];
      if (scope.ownEmployeeId) {
        accessParts.push(
          eq(tasks.teamLeaderEmployeeId, scope.ownEmployeeId),
          eq(tasks.supervisorEmployeeId, scope.ownEmployeeId),
          sql`EXISTS (SELECT 1 FROM ${taskAssignments} ta WHERE ta.task_id = ${tasks.id} AND ta.employee_id = ${scope.ownEmployeeId})`,
        );
      }
      if (scope.isDepartmentManager) {
        if (scope.managedDepartmentIds.length > 0) {
          accessParts.push(inArray(tasks.departmentId, scope.managedDepartmentIds));
        }
        if (scope.teamEmployeeIds.length > 0) {
          accessParts.push(
            sql`EXISTS (SELECT 1 FROM ${taskAssignments} ta WHERE ta.task_id = ${tasks.id} AND ta.employee_id IN (${sql.join(
              scope.teamEmployeeIds.map((id) => sql`${id}`),
              sql`, `,
            )}))`,
          );
        }
      }
      conds.push(or(...accessParts)!);
    }

    if (query.search) {
      const pattern = `%${query.search}%`;
      conds.push(
        or(
          ilike(tasks.title, pattern),
          ilike(tasks.taskNumber, pattern),
          ilike(tasks.siteName, pattern),
          ilike(tasks.siteAddress, pattern),
        )!,
      );
    }

    const sortCol =
      TASK_SORT_MAP[query.sortBy as keyof typeof TASK_SORT_MAP] ?? tasks.createdAt;
    const orderExpr = query.sortOrder === 'asc' ? asc(sortCol) : desc(sortCol);
    const offset = (query.page - 1) * query.pageSize;

    const [rows, countRows] = await Promise.all([
      db
        .select({
          task: tasks,
          departmentName: departments.name,
          customerName: customers.companyName,
          siteRefName: sites.siteName,
          siteRefAddress: sites.address,
          elevatorCode: elevators.elevatorCode,
          elevatorName: elevators.elevatorName,
          amcContractNumber: amcContracts.contractNumber,
          teamName: fieldTeams.name,
        })
        .from(tasks)
        .leftJoin(departments, eq(tasks.departmentId, departments.id))
        .leftJoin(customers, eq(tasks.customerId, customers.id))
        .leftJoin(sites, eq(tasks.siteId, sites.id))
        .leftJoin(elevators, eq(tasks.elevatorId, elevators.id))
        .leftJoin(amcContracts, eq(tasks.amcContractId, amcContracts.id))
        .leftJoin(fieldTeams, eq(tasks.teamId, fieldTeams.id))
        .where(and(...conds))
        .orderBy(orderExpr)
        .limit(query.pageSize)
        .offset(offset),
      db.select({ count: sql<number>`count(*)::int` }).from(tasks).where(and(...conds)),
    ]);

    const taskIds = rows.map((r) => r.task.id);
    const assignMap = new Map<string, TaskItem['assignees']>();
    const subtaskCountMap = new Map<string, { total: number; done: number }>();

    if (taskIds.length > 0) {
      const [assignRows, subtaskRows] = await Promise.all([
        db
          .select({
            taskId: taskAssignments.taskId,
            employeeId: employees.id,
            employeeCode: employees.employeeCode,
            fullName: employees.fullName,
            role: taskAssignments.role,
            acceptanceStatus: taskAssignments.acceptanceStatus,
            acceptanceRemarks: taskAssignments.acceptanceRemarks,
            respondedAt: taskAssignments.respondedAt,
            isPrimary: taskAssignments.isPrimary,
          })
          .from(taskAssignments)
          .innerJoin(employees, eq(taskAssignments.employeeId, employees.id))
          .where(inArray(taskAssignments.taskId, taskIds)),
        db
          .select({
            parentTaskId: tasks.parentTaskId,
            status: tasks.status,
          })
          .from(tasks)
          .where(and(inArray(tasks.parentTaskId, taskIds), isNull(tasks.deletedAt))),
      ]);

      for (const a of assignRows) {
        const list = assignMap.get(a.taskId) ?? [];
        list.push({
          employeeId: a.employeeId,
          employeeCode: a.employeeCode,
          fullName: a.fullName,
          role: a.role,
          acceptanceStatus: a.acceptanceStatus,
          acceptanceRemarks: a.acceptanceRemarks,
          respondedAt: a.respondedAt ? a.respondedAt.toISOString() : null,
          isPrimary: a.isPrimary,
        });
        assignMap.set(a.taskId, list);
      }

      for (const st of subtaskRows) {
        if (!st.parentTaskId) continue;
        const cur = subtaskCountMap.get(st.parentTaskId) ?? { total: 0, done: 0 };
        cur.total += 1;
        if (['completed', 'submitted_for_review', 'approved', 'verified'].includes(st.status)) {
          cur.done += 1;
        }
        subtaskCountMap.set(st.parentTaskId, cur);
      }
    }

    return {
      items: rows.map(({ task: r, ...rel }) => {
        const stCounts = subtaskCountMap.get(r.id);
        return {
          id: r.id,
          taskNumber: r.taskNumber,
          title: r.title,
          description: r.description,
          taskCategory: r.taskCategory,
          taskType: r.taskType,
          customTaskTypeId: r.customTaskTypeId,
          priority: r.priority,
          status: r.status,
          source: r.source,
          departmentId: r.departmentId,
          departmentName: rel.departmentName ?? null,
          customerId: r.customerId,
          customerName: rel.customerName ?? null,
          siteId: r.siteId,
          siteName: rel.siteRefName ?? r.siteName,
          siteAddress: r.siteAddress ?? rel.siteRefAddress ?? null,
          elevatorId: r.elevatorId,
          elevatorCode: rel.elevatorCode ?? null,
          elevatorName: rel.elevatorName ?? null,
          amcContractId: r.amcContractId,
          amcContractNumber: rel.amcContractNumber ?? null,
          amcVisitId: r.amcVisitId,
          complaintId: r.complaintId,
          parentTaskId: r.parentTaskId,
          teamId: r.teamId,
          teamName: rel.teamName ?? null,
          teamLeaderEmployeeId: r.teamLeaderEmployeeId,
          supervisorEmployeeId: r.supervisorEmployeeId,
          dueDate: r.dueDate,
          expectedStartDate: r.expectedStartDate,
          expectedEndDate: r.expectedEndDate,
          scheduledVisitDate: r.scheduledVisitDate,
          expectedArrivalTime: r.expectedArrivalTime,
          isOverdue: computeIsOverdue(r.status, r.dueDate),
          isEmergency: r.isEmergency,
          escalationLevel: r.escalationLevel,
          completedAt: r.completedAt ? r.completedAt.toISOString() : null,
          submittedForReviewAt: r.submittedForReviewAt ? r.submittedForReviewAt.toISOString() : null,
          approvedAt: r.approvedAt ? r.approvedAt.toISOString() : null,
          estimatedMinutes: r.estimatedMinutes,
          contactPerson: r.contactPerson,
          contactPhone: r.contactPhone,
          internalRemarks: r.internalRemarks,
          assignees: assignMap.get(r.id) ?? [],
          subtaskCount: stCounts?.total ?? 0,
          subtasksCompletedCount: stCounts?.done ?? 0,
          createdAt: r.createdAt.toISOString(),
          updatedAt: r.updatedAt.toISOString(),
        };
      }),
      totalItems: countRows[0]?.count ?? 0,
    };
  },

  async findDetailById(taskId: string): Promise<TaskDetailItem | null> {
    const db = getDb();
    const [row] = await db
      .select({
        task: tasks,
        departmentName: departments.name,
        customerName: customers.companyName,
        siteRefName: sites.siteName,
        siteRefAddress: sites.address,
        elevatorCode: elevators.elevatorCode,
        elevatorName: elevators.elevatorName,
        amcContractNumber: amcContracts.contractNumber,
        teamName: fieldTeams.name,
        customTypeName: taskCustomTypes.name,
      })
      .from(tasks)
      .leftJoin(departments, eq(tasks.departmentId, departments.id))
      .leftJoin(customers, eq(tasks.customerId, customers.id))
      .leftJoin(sites, eq(tasks.siteId, sites.id))
      .leftJoin(elevators, eq(tasks.elevatorId, elevators.id))
      .leftJoin(amcContracts, eq(tasks.amcContractId, amcContracts.id))
      .leftJoin(fieldTeams, eq(tasks.teamId, fieldTeams.id))
      .leftJoin(taskCustomTypes, eq(tasks.customTaskTypeId, taskCustomTypes.id))
      .where(and(eq(tasks.id, taskId), isNull(tasks.deletedAt)))
      .limit(1);

    if (!row) return null;
    const t = row.task;

    const [
      assignRows,
      historyRows,
      assignHistRows,
      commentRows,
      attachmentRows,
      subtaskRows,
      depRows,
      scheduleRows,
      visitRows,
      progressRows,
      checklistRows,
      matRows,
      confRows,
      approvalRows,
      complaintRow,
      leaderRow,
      supervisorRow,
    ] = await Promise.all([
      db
        .select({
          employeeId: employees.id,
          employeeCode: employees.employeeCode,
          fullName: employees.fullName,
          role: taskAssignments.role,
          acceptanceStatus: taskAssignments.acceptanceStatus,
          acceptanceRemarks: taskAssignments.acceptanceRemarks,
          respondedAt: taskAssignments.respondedAt,
          isPrimary: taskAssignments.isPrimary,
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
          id: taskAssignmentHistory.id,
          employeeName: employees.fullName,
          role: taskAssignmentHistory.role,
          action: taskAssignmentHistory.action,
          reason: taskAssignmentHistory.reason,
          overrideFlag: taskAssignmentHistory.overrideFlag,
          actorName: users.fullName,
          createdAt: taskAssignmentHistory.createdAt,
        })
        .from(taskAssignmentHistory)
        .leftJoin(employees, eq(taskAssignmentHistory.employeeId, employees.id))
        .leftJoin(users, eq(taskAssignmentHistory.actorUserId, users.id))
        .where(eq(taskAssignmentHistory.taskId, taskId))
        .orderBy(desc(taskAssignmentHistory.createdAt)),
      db
        .select({
          id: taskComments.id,
          parentCommentId: taskComments.parentCommentId,
          comment: taskComments.comment,
          isInternal: taskComments.isInternal,
          authorName: users.fullName,
          editedAt: taskComments.editedAt,
          createdAt: taskComments.createdAt,
        })
        .from(taskComments)
        .leftJoin(users, eq(taskComments.authorUserId, users.id))
        .where(and(eq(taskComments.taskId, taskId), isNull(taskComments.deletedAt)))
        .orderBy(desc(taskComments.createdAt)),
      db
        .select({
          id: taskAttachments.id,
          mediaAssetId: taskAttachments.mediaAssetId,
          originalFilename: mediaAssets.originalFilename,
          secureUrl: mediaAssets.secureUrl,
          deliveryType: mediaAssets.deliveryType,
          attachmentCategory: taskAttachments.attachmentCategory,
          caption: taskAttachments.caption,
          createdAt: taskAttachments.createdAt,
        })
        .from(taskAttachments)
        .innerJoin(mediaAssets, eq(taskAttachments.mediaAssetId, mediaAssets.id))
        .where(eq(taskAttachments.taskId, taskId))
        .orderBy(desc(taskAttachments.createdAt)),
      db
        .select({
          id: tasks.id,
          taskNumber: tasks.taskNumber,
          title: tasks.title,
          status: tasks.status,
          priority: tasks.priority,
          dueDate: tasks.dueDate,
        })
        .from(tasks)
        .where(and(eq(tasks.parentTaskId, taskId), isNull(tasks.deletedAt)))
        .orderBy(asc(tasks.createdAt)),
      db
        .select({
          id: taskDependencies.id,
          dependsOnTaskId: taskDependencies.dependsOnTaskId,
          dependsOnTaskNumber: tasks.taskNumber,
          dependsOnTitle: tasks.title,
          dependsOnStatus: tasks.status,
          dependencyType: taskDependencies.dependencyType,
        })
        .from(taskDependencies)
        .innerJoin(tasks, eq(taskDependencies.dependsOnTaskId, tasks.id))
        .where(eq(taskDependencies.taskId, taskId)),
      db
        .select({
          id: taskSchedules.id,
          taskId: taskSchedules.taskId,
          scheduledDate: taskSchedules.scheduledDate,
          startTime: taskSchedules.startTime,
          endTime: taskSchedules.endTime,
          employeeId: taskSchedules.employeeId,
          employeeName: employees.fullName,
          dispatchStatus: taskSchedules.dispatchStatus,
          dispatchedAt: taskSchedules.dispatchedAt,
          rescheduleReason: taskSchedules.rescheduleReason,
          dispatchRemarks: taskSchedules.dispatchRemarks,
          createdAt: taskSchedules.createdAt,
        })
        .from(taskSchedules)
        .leftJoin(employees, eq(taskSchedules.employeeId, employees.id))
        .where(eq(taskSchedules.taskId, taskId))
        .orderBy(desc(taskSchedules.createdAt)),
      db
        .select({
          visit: taskSiteVisits,
          employeeCode: employees.employeeCode,
          employeeName: employees.fullName,
        })
        .from(taskSiteVisits)
        .innerJoin(employees, eq(taskSiteVisits.employeeId, employees.id))
        .where(eq(taskSiteVisits.taskId, taskId))
        .orderBy(desc(taskSiteVisits.checkInAt)),
      db
        .select({
          prog: taskProgressUpdates,
          employeeName: employees.fullName,
        })
        .from(taskProgressUpdates)
        .leftJoin(employees, eq(taskProgressUpdates.employeeId, employees.id))
        .where(eq(taskProgressUpdates.taskId, taskId))
        .orderBy(desc(taskProgressUpdates.createdAt)),
      db.select().from(taskChecklists).where(eq(taskChecklists.taskId, taskId)),
      db
        .select({
          req: taskMaterialRequests,
          itemSku: items.sku,
          itemName: items.name,
          unitCode: units.code,
          warehouseName: warehouses.name,
          requestedByName: users.fullName,
        })
        .from(taskMaterialRequests)
        .innerJoin(items, eq(taskMaterialRequests.itemId, items.id))
        .innerJoin(units, eq(items.unitId, units.id))
        .innerJoin(warehouses, eq(taskMaterialRequests.warehouseId, warehouses.id))
        .leftJoin(users, eq(taskMaterialRequests.requestedByUserId, users.id))
        .where(eq(taskMaterialRequests.taskId, taskId))
        .orderBy(desc(taskMaterialRequests.createdAt)),
      db
        .select()
        .from(taskCustomerConfirmations)
        .where(eq(taskCustomerConfirmations.taskId, taskId))
        .orderBy(desc(taskCustomerConfirmations.confirmedAt)),
      db
        .select({
          id: taskApprovals.id,
          action: taskApprovals.action,
          actorName: users.fullName,
          remarks: taskApprovals.remarks,
          createdAt: taskApprovals.createdAt,
        })
        .from(taskApprovals)
        .leftJoin(users, eq(taskApprovals.actorUserId, users.id))
        .where(eq(taskApprovals.taskId, taskId))
        .orderBy(desc(taskApprovals.createdAt)),
      t.complaintId
        ? db
            .select({ complaintNumber: serviceComplaints.complaintNumber })
            .from(serviceComplaints)
            .where(eq(serviceComplaints.id, t.complaintId))
            .limit(1)
        : Promise.resolve([]),
      t.teamLeaderEmployeeId
        ? db
            .select({ fullName: employees.fullName })
            .from(employees)
            .where(eq(employees.id, t.teamLeaderEmployeeId))
            .limit(1)
        : Promise.resolve([]),
      t.supervisorEmployeeId
        ? db
            .select({ fullName: employees.fullName })
            .from(employees)
            .where(eq(employees.id, t.supervisorEmployeeId))
            .limit(1)
        : Promise.resolve([]),
    ]);

    const checklistIds = checklistRows.map((c) => c.id);
    const checklistItemsByChecklist = new Map<
      string,
      NonNullable<TaskDetailItem['checklists']>[number]['items']
    >();
    if (checklistIds.length > 0) {
      const ciRows = await db
        .select({
          item: taskChecklistItems,
          completedByName: employees.fullName,
          photoUrl: mediaAssets.secureUrl,
        })
        .from(taskChecklistItems)
        .leftJoin(employees, eq(taskChecklistItems.completedByEmployeeId, employees.id))
        .leftJoin(mediaAssets, eq(taskChecklistItems.photoMediaId, mediaAssets.id))
        .where(inArray(taskChecklistItems.checklistId, checklistIds))
        .orderBy(asc(taskChecklistItems.sortOrder));

      for (const ci of ciRows) {
        const list = checklistItemsByChecklist.get(ci.item.checklistId) ?? [];
        list.push({
          id: ci.item.id,
          title: ci.item.title,
          status: ci.item.status,
          isRequired: ci.item.isRequired,
          requiresPhoto: ci.item.requiresPhoto,
          remarks: ci.item.remarks,
          photoMediaId: ci.item.photoMediaId,
          photoUrl: ci.photoUrl ?? null,
          completedByName: ci.completedByName ?? null,
          completedAt: ci.item.completedAt ? ci.item.completedAt.toISOString() : null,
        });
        checklistItemsByChecklist.set(ci.item.checklistId, list);
      }
    }

    return {
      id: t.id,
      taskNumber: t.taskNumber,
      title: t.title,
      description: t.description,
      taskCategory: t.taskCategory,
      taskType: t.taskType,
      customTaskTypeId: t.customTaskTypeId,
      customTaskTypeName: row.customTypeName ?? null,
      priority: t.priority,
      status: t.status,
      source: t.source,
      departmentId: t.departmentId,
      departmentName: row.departmentName ?? null,
      customerId: t.customerId,
      customerName: row.customerName ?? null,
      siteId: t.siteId,
      siteName: row.siteRefName ?? t.siteName,
      siteAddress: t.siteAddress ?? row.siteRefAddress ?? null,
      elevatorId: t.elevatorId,
      elevatorCode: row.elevatorCode ?? null,
      elevatorName: row.elevatorName ?? null,
      amcContractId: t.amcContractId,
      amcContractNumber: row.amcContractNumber ?? null,
      amcVisitId: t.amcVisitId,
      complaintId: t.complaintId,
      complaintNumber: complaintRow[0]?.complaintNumber ?? null,
      parentTaskId: t.parentTaskId,
      teamId: t.teamId,
      teamName: row.teamName ?? null,
      teamLeaderEmployeeId: t.teamLeaderEmployeeId,
      teamLeaderName: leaderRow[0]?.fullName ?? null,
      supervisorEmployeeId: t.supervisorEmployeeId,
      supervisorName: supervisorRow[0]?.fullName ?? null,
      dueDate: t.dueDate,
      expectedStartDate: t.expectedStartDate,
      expectedEndDate: t.expectedEndDate,
      scheduledVisitDate: t.scheduledVisitDate,
      expectedArrivalTime: t.expectedArrivalTime,
      isOverdue: computeIsOverdue(t.status, t.dueDate),
      isEmergency: t.isEmergency,
      escalationLevel: t.escalationLevel,
      completedAt: t.completedAt ? t.completedAt.toISOString() : null,
      submittedForReviewAt: t.submittedForReviewAt ? t.submittedForReviewAt.toISOString() : null,
      approvedAt: t.approvedAt ? t.approvedAt.toISOString() : null,
      firstAssignedAt: t.firstAssignedAt ? t.firstAssignedAt.toISOString() : null,
      dispatchedAt: t.dispatchedAt ? t.dispatchedAt.toISOString() : null,
      firstCheckedInAt: t.firstCheckedInAt ? t.firstCheckedInAt.toISOString() : null,
      workStartedAt: t.workStartedAt ? t.workStartedAt.toISOString() : null,
      slaResponseMinutes: t.slaResponseMinutes,
      slaResolutionMinutes: t.slaResolutionMinutes,
      estimatedMinutes: t.estimatedMinutes,
      contactPerson: t.contactPerson,
      contactPhone: t.contactPhone,
      internalRemarks: t.internalRemarks,
      assignees: assignRows.map((a) => ({
        ...a,
        respondedAt: a.respondedAt ? a.respondedAt.toISOString() : null,
      })),
      subtaskCount: subtaskRows.length,
      subtasksCompletedCount: subtaskRows.filter((s) =>
        ['completed', 'submitted_for_review', 'approved', 'verified'].includes(s.status),
      ).length,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
      history: historyRows.map((h) => ({
        ...h,
        createdAt: h.createdAt.toISOString(),
      })),
      assignmentHistory: assignHistRows.map((ah) => ({
        ...ah,
        createdAt: ah.createdAt.toISOString(),
      })),
      comments: commentRows.map((c) => ({
        ...c,
        editedAt: c.editedAt ? c.editedAt.toISOString() : null,
        createdAt: c.createdAt.toISOString(),
      })),
      attachments: attachmentRows.map((at) => ({
        id: at.id,
        mediaAssetId: at.mediaAssetId,
        originalFilename: at.originalFilename,
        secureUrl: at.deliveryType === 'authenticated' ? null : at.secureUrl,
        attachmentCategory: at.attachmentCategory,
        caption: at.caption,
        createdAt: at.createdAt.toISOString(),
      })),
      subtasks: subtaskRows,
      dependencies: depRows,
      schedules: scheduleRows.map((s) => ({
        ...s,
        dispatchedAt: s.dispatchedAt ? s.dispatchedAt.toISOString() : null,
        createdAt: s.createdAt.toISOString(),
      })),
      siteVisits: visitRows.map(({ visit: v, employeeCode, employeeName }) => ({
        id: v.id,
        taskId: v.taskId,
        employeeId: v.employeeId,
        employeeCode,
        employeeName,
        checkInAt: v.checkInAt.toISOString(),
        checkInLat: v.checkInLat,
        checkInLng: v.checkInLng,
        checkInRemarks: v.checkInRemarks,
        workStartedAt: v.workStartedAt ? v.workStartedAt.toISOString() : null,
        initialElevatorCondition: v.initialElevatorCondition,
        initialInspectionNotes: v.initialInspectionNotes,
        problemObserved: v.problemObserved,
        safetyInspectionPassed: v.safetyInspectionPassed,
        exceptionOverrideReason: v.exceptionOverrideReason,
        workCompletedAt: v.workCompletedAt ? v.workCompletedAt.toISOString() : null,
        workPerformed: v.workPerformed,
        testingResults: v.testingResults,
        elevatorFinalCondition: v.elevatorFinalCondition,
        pendingIssues: v.pendingIssues,
        followUpRequired: v.followUpRequired,
        nextVisitRequired: v.nextVisitRequired,
        completionRemarks: v.completionRemarks,
        checkOutAt: v.checkOutAt ? v.checkOutAt.toISOString() : null,
        checkOutLat: v.checkOutLat,
        checkOutLng: v.checkOutLng,
        siteDurationMinutes: v.siteDurationMinutes,
      })),
      progressUpdates: progressRows.map(({ prog: p, employeeName }) => ({
        id: p.id,
        taskId: p.taskId,
        employeeId: p.employeeId,
        employeeName: employeeName ?? null,
        workDescription: p.workDescription,
        completedActivities: p.completedActivities,
        pendingActivities: p.pendingActivities,
        problemsFound: p.problemsFound,
        partsRequiredNotes: p.partsRequiredNotes,
        additionalWorkRequired: p.additionalWorkRequired,
        customerCommunication: p.customerCommunication,
        progressPercent: p.progressPercent,
        remarks: p.remarks,
        createdAt: p.createdAt.toISOString(),
      })),
      checklists: checklistRows.map((c) => ({
        id: c.id,
        title: c.title,
        templateId: c.templateId,
        items: checklistItemsByChecklist.get(c.id) ?? [],
      })),
      materialRequests: matRows.map((m) => ({
        id: m.req.id,
        taskId: m.req.taskId,
        itemId: m.req.itemId,
        itemSku: m.itemSku,
        itemName: m.itemName,
        unitCode: m.unitCode,
        warehouseId: m.req.warehouseId,
        warehouseName: m.warehouseName,
        requestedQty: m.req.requestedQty,
        approvedQty: m.req.approvedQty,
        issuedQty: m.req.issuedQty,
        consumedQty: m.req.consumedQty,
        returnedQty: m.req.returnedQty,
        damagedQty: m.req.damagedQty,
        status: m.req.status,
        requestedByName: m.requestedByName ?? null,
        approvedByName: null,
        issuedByName: null,
        remarks: m.req.remarks,
        createdAt: m.req.createdAt.toISOString(),
      })),
      customerConfirmations: confRows.map((c) => ({
        id: c.id,
        taskId: c.taskId,
        customerName: c.customerName,
        customerContact: c.customerContact,
        confirmed: c.confirmed,
        feedback: c.feedback,
        remarks: c.remarks,
        rating: c.rating,
        signatureMediaId: c.signatureMediaId,
        unavailableOrRefusedReason: c.unavailableOrRefusedReason,
        submittedForSupervisorReview: c.submittedForSupervisorReview,
        confirmedAt: c.confirmedAt.toISOString(),
      })),
      approvals: approvalRows.map((a) => ({
        ...a,
        createdAt: a.createdAt.toISOString(),
      })),
    };
  },

  async findScopeCandidate(taskId: string) {
    const db = getDb();
    const [task] = await db
      .select({
        id: tasks.id,
        createdBy: tasks.createdBy,
        departmentId: tasks.departmentId,
        teamLeaderEmployeeId: tasks.teamLeaderEmployeeId,
        supervisorEmployeeId: tasks.supervisorEmployeeId,
      })
      .from(tasks)
      .where(and(eq(tasks.id, taskId), isNull(tasks.deletedAt)))
      .limit(1);
    if (!task) return null;

    const assignees = await db
      .select({ employeeId: taskAssignments.employeeId })
      .from(taskAssignments)
      .where(eq(taskAssignments.taskId, taskId));

    return {
      ...task,
      assigneeEmployeeIds: assignees.map((a) => a.employeeId),
    };
  },

  async validateActiveEmployees(employeeIds: string[]): Promise<void> {
    if (employeeIds.length === 0) return;
    const db = getDb();
    const rows = await db
      .select({ id: employees.id, status: employees.status, fullName: employees.fullName })
      .from(employees)
      .where(and(inArray(employees.id, employeeIds), isNull(employees.deletedAt)));
    if (rows.length !== employeeIds.length) {
      throw new BadRequestError('One or more selected employees do not exist.');
    }
    const inactive = rows.find((e) => !['active', 'probation', 'on_leave'].includes(e.status));
    if (inactive) {
      throw new BadRequestError(
        `Employee ${inactive.fullName} cannot be assigned while status is '${inactive.status}'.`,
      );
    }
  },

  async createTaskWithAssignments(input: CreateTaskInput, actorUserId: string): Promise<string> {
    const db = getDb();
    const uniqueAssignees = Array.from(new Set(input.assigneeIds ?? []));
    await this.validateActiveEmployees(uniqueAssignees);

    return db.transaction(async (tx) => {
      const taskNumber = await generateNextTaskNumber(tx);
      const isEmergency = Boolean(input.isEmergency || input.priority === 'emergency');
      const resolvedCategory =
        input.taskCategory ?? TASK_TYPE_CATEGORY_MAP[input.taskType] ?? 'office';

      const initialStatus: TaskStatus = input.isDraft
        ? 'draft'
        : uniqueAssignees.length > 0
          ? 'assigned'
          : 'new';

      const [created] = await tx
        .insert(tasks)
        .values({
          taskNumber,
          title: input.title,
          description: input.description || null,
          taskCategory: resolvedCategory,
          taskType: input.taskType,
          customTaskTypeId: input.customTaskTypeId || null,
          priority: input.priority,
          status: initialStatus,
          source: input.source,
          departmentId: input.departmentId || null,
          customerId: input.customerId || null,
          siteId: input.siteId || null,
          elevatorId: input.elevatorId || null,
          amcContractId: input.amcContractId || null,
          amcVisitId: input.amcVisitId || null,
          complaintId: input.complaintId || null,
          parentTaskId: input.parentTaskId || null,
          teamId: input.teamId || null,
          teamLeaderEmployeeId:
            input.teamLeaderEmployeeId || uniqueAssignees[0] || null,
          supervisorEmployeeId: input.supervisorEmployeeId || null,
          dueDate: input.dueDate,
          expectedStartDate: input.expectedStartDate || null,
          expectedEndDate: input.expectedEndDate || null,
          scheduledVisitDate: input.scheduledVisitDate || null,
          expectedArrivalTime: input.expectedArrivalTime || null,
          siteName: input.siteName || null,
          siteAddress: input.siteAddress || null,
          contactPerson: input.contactPerson || null,
          contactPhone: input.contactPhone || null,
          estimatedMinutes: input.estimatedMinutes ?? null,
          internalRemarks: input.internalRemarks || null,
          isEmergency,
          slaResponseMinutes: input.slaResponseMinutes ?? (isEmergency ? 30 : null),
          slaResolutionMinutes: input.slaResolutionMinutes ?? (isEmergency ? 240 : null),
          firstAssignedAt: uniqueAssignees.length > 0 ? new Date() : null,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning({ id: tasks.id });

      const taskId = created!.id;

      if (uniqueAssignees.length > 0) {
        await tx.insert(taskAssignments).values(
          uniqueAssignees.map((empId, idx) => ({
            taskId,
            employeeId: empId,
            role: idx === 0 ? 'lead' : 'assistant',
            isPrimary: idx === 0,
            instructions: input.assignmentInstructions || null,
            assignedBy: actorUserId,
          })),
        );
        await tx.insert(taskAssignmentHistory).values(
          uniqueAssignees.map((empId, idx) => ({
            taskId,
            employeeId: empId,
            teamId: input.teamId || null,
            role: idx === 0 ? 'lead' : 'assistant',
            action: 'assigned',
            reason: 'Initial task assignment',
            actorUserId,
          })),
        );
      }

      if (input.scheduledVisitDate) {
        await tx.insert(taskSchedules).values({
          taskId,
          scheduledDate: input.scheduledVisitDate,
          startTime: input.expectedArrivalTime || null,
          employeeId: uniqueAssignees[0] || null,
          teamId: input.teamId || null,
          dispatchStatus: 'scheduled',
          createdByUserId: actorUserId,
        });
      }

      await tx.insert(taskStatusHistory).values({
        taskId,
        fromStatus: null,
        toStatus: initialStatus,
        remarks: input.isDraft ? 'Task saved as draft' : 'Task created',
        changedByUserId: actorUserId,
      });

      await instantiateTaskChecklistInTx(tx, taskId, input.taskType, input.checklistTemplateId);

      return taskId;
    });
  },

  async updateTask(taskId: string, input: UpdateTaskInput, actorUserId: string) {
    const db = getDb();
    await db
      .update(tasks)
      .set({
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description || null } : {}),
        ...(input.taskCategory !== undefined ? { taskCategory: input.taskCategory } : {}),
        ...(input.taskType !== undefined ? { taskType: input.taskType } : {}),
        ...(input.customTaskTypeId !== undefined
          ? { customTaskTypeId: input.customTaskTypeId || null }
          : {}),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
        ...(input.source !== undefined ? { source: input.source } : {}),
        ...(input.departmentId !== undefined ? { departmentId: input.departmentId || null } : {}),
        ...(input.customerId !== undefined ? { customerId: input.customerId || null } : {}),
        ...(input.siteId !== undefined ? { siteId: input.siteId || null } : {}),
        ...(input.elevatorId !== undefined ? { elevatorId: input.elevatorId || null } : {}),
        ...(input.teamId !== undefined ? { teamId: input.teamId || null } : {}),
        ...(input.teamLeaderEmployeeId !== undefined
          ? { teamLeaderEmployeeId: input.teamLeaderEmployeeId || null }
          : {}),
        ...(input.supervisorEmployeeId !== undefined
          ? { supervisorEmployeeId: input.supervisorEmployeeId || null }
          : {}),
        ...(input.dueDate !== undefined ? { dueDate: input.dueDate } : {}),
        ...(input.expectedStartDate !== undefined
          ? { expectedStartDate: input.expectedStartDate || null }
          : {}),
        ...(input.expectedEndDate !== undefined
          ? { expectedEndDate: input.expectedEndDate || null }
          : {}),
        ...(input.scheduledVisitDate !== undefined
          ? { scheduledVisitDate: input.scheduledVisitDate || null }
          : {}),
        ...(input.expectedArrivalTime !== undefined
          ? { expectedArrivalTime: input.expectedArrivalTime || null }
          : {}),
        ...(input.siteName !== undefined ? { siteName: input.siteName || null } : {}),
        ...(input.siteAddress !== undefined ? { siteAddress: input.siteAddress || null } : {}),
        ...(input.contactPerson !== undefined ? { contactPerson: input.contactPerson || null } : {}),
        ...(input.contactPhone !== undefined ? { contactPhone: input.contactPhone || null } : {}),
        ...(input.estimatedMinutes !== undefined
          ? { estimatedMinutes: input.estimatedMinutes }
          : {}),
        ...(input.internalRemarks !== undefined
          ? { internalRemarks: input.internalRemarks || null }
          : {}),
        ...(input.isEmergency !== undefined ? { isEmergency: input.isEmergency } : {}),
        ...(input.slaResponseMinutes !== undefined
          ? { slaResponseMinutes: input.slaResponseMinutes }
          : {}),
        ...(input.slaResolutionMinutes !== undefined
          ? { slaResolutionMinutes: input.slaResolutionMinutes }
          : {}),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(and(eq(tasks.id, taskId), isNull(tasks.deletedAt)));
  },

  async assertReadyForCompletionOrStart(taskId: string, toStatus: TaskStatus): Promise<void> {
    const db = getDb();
    if (['in_progress', 'completed', 'submitted_for_review'].includes(toStatus)) {
      const blockingDeps = await db
        .select({
          taskNumber: tasks.taskNumber,
          status: tasks.status,
        })
        .from(taskDependencies)
        .innerJoin(tasks, eq(taskDependencies.dependsOnTaskId, tasks.id))
        .where(
          and(
            eq(taskDependencies.taskId, taskId),
            eq(taskDependencies.dependencyType, 'blocks'),
            isNull(tasks.deletedAt),
          ),
        );
      const openBlockers = blockingDeps.filter(
        (d) => !['completed', 'submitted_for_review', 'approved', 'verified'].includes(d.status),
      );
      if (openBlockers.length > 0) {
        throw new BadRequestError(
          `Blocked by incomplete prerequisite task(s): ${openBlockers.map((b) => b.taskNumber).join(', ')}`,
        );
      }
    }

    if (['completed', 'submitted_for_review', 'approved', 'verified'].includes(toStatus)) {
      const openSubtasks = await db
        .select({ taskNumber: tasks.taskNumber, status: tasks.status })
        .from(tasks)
        .where(
          and(
            eq(tasks.parentTaskId, taskId),
            isNull(tasks.deletedAt),
            sql`${tasks.status} NOT IN ('completed', 'submitted_for_review', 'approved', 'verified', 'cancelled')`,
          ),
        );
      if (openSubtasks.length > 0) {
        throw new BadRequestError(
          `Cannot complete parent task while subtasks remain open: ${openSubtasks.map((s) => s.taskNumber).join(', ')}`,
        );
      }
    }
  },

  async changeStatusTransaction(input: {
    taskId: string;
    fromStatus: TaskStatus;
    toStatus: TaskStatus;
    remarks: string | null;
    actorUserId: string;
  }) {
    const db = getDb();
    await db.transaction(async (tx) => {
      const now = new Date();
      const [updated] = await tx
        .update(tasks)
        .set({
          status: input.toStatus,
          ...(input.toStatus === 'dispatched' ? { dispatchedAt: now } : {}),
          ...(input.toStatus === 'in_progress' ? { workStartedAt: sql`COALESCE(${tasks.workStartedAt}, ${now})` } : {}),
          ...(input.toStatus === 'completed' ? { completedAt: now } : {}),
          ...(input.toStatus === 'submitted_for_review' ? { submittedForReviewAt: now } : {}),
          ...(input.toStatus === 'approved' || input.toStatus === 'verified'
            ? { approvedAt: now, approvedByUserId: input.actorUserId, closedAt: now }
            : {}),
          ...(input.toStatus === 'reopened'
            ? { completedAt: null, submittedForReviewAt: null, approvedAt: null, closedAt: null }
            : {}),
          ...(input.toStatus === 'cancelled' ? { cancelledAt: now } : {}),
          updatedBy: input.actorUserId,
          updatedAt: now,
        })
        .where(and(eq(tasks.id, input.taskId), eq(tasks.status, input.fromStatus), isNull(tasks.deletedAt)))
        .returning({ id: tasks.id });

      if (!updated) {
        throw new ConflictError('Task status changed concurrently; refresh and try again.');
      }

      await tx.insert(taskStatusHistory).values({
        taskId: input.taskId,
        fromStatus: input.fromStatus,
        toStatus: input.toStatus,
        remarks: input.remarks,
        changedByUserId: input.actorUserId,
      });

      if (['submitted_for_review', 'approved', 'verified', 'reopened'].includes(input.toStatus)) {
        await tx.insert(taskApprovals).values({
          taskId: input.taskId,
          action: input.toStatus,
          actorUserId: input.actorUserId,
          remarks: input.remarks,
        });
      }

      if (input.toStatus === 'verified') {
        const [tRow] = await tx
          .select({ amcVisitId: tasks.amcVisitId })
          .from(tasks)
          .where(eq(tasks.id, input.taskId))
          .limit(1);
        if (tRow?.amcVisitId) {
          await tx
            .update(amcVisits)
            .set({
              status: 'verified',
              verifiedByUserId: input.actorUserId,
              verifiedAt: now,
              verificationRemarks: input.remarks || null,
              updatedBy: input.actorUserId,
              updatedAt: now,
            })
            .where(eq(amcVisits.id, tRow.amcVisitId));
        }
      }
    });
  },

  async replaceAssignments(
    taskId: string,
    input: AssignTaskInput,
    currentStatus: TaskStatus,
    actorUserId: string,
  ) {
    const db = getDb();
    const uniqueAssignees = Array.from(new Set(input.assigneeIds));
    await this.validateActiveEmployees(uniqueAssignees);

    return db.transaction(async (tx) => {
      const [taskRow] = await tx
        .select({
          scheduledVisitDate: tasks.scheduledVisitDate,
          firstAssignedAt: tasks.firstAssignedAt,
        })
        .from(tasks)
        .where(eq(tasks.id, taskId))
        .limit(1);

      if (taskRow?.scheduledVisitDate && !input.overrideConflict) {
        const overlapping = await tx
          .select({
            employeeName: employees.fullName,
            taskNumber: tasks.taskNumber,
          })
          .from(taskSchedules)
          .innerJoin(tasks, eq(taskSchedules.taskId, tasks.id))
          .innerJoin(employees, eq(taskSchedules.employeeId, employees.id))
          .where(
            and(
              eq(taskSchedules.scheduledDate, taskRow.scheduledVisitDate),
              eq(taskSchedules.isActive, true),
              inArray(taskSchedules.employeeId, uniqueAssignees),
              ne(taskSchedules.taskId, taskId),
              isNull(tasks.deletedAt),
            ),
          );
        if (overlapping.length > 0) {
          throw new ConflictError(
            `Schedule conflict on ${taskRow.scheduledVisitDate} for ${overlapping
              .map((o) => `${o.employeeName} (${o.taskNumber})`)
              .join(', ')}. Pass overrideConflict=true with a reason to force reassignment.`,
          );
        }
      }

      await tx.delete(taskAssignments).where(eq(taskAssignments.taskId, taskId));
      await tx.insert(taskAssignments).values(
        uniqueAssignees.map((employeeId, idx) => ({
          taskId,
          employeeId,
          role: idx === 0 ? 'lead' : 'assistant',
          isPrimary: idx === 0,
          instructions: input.instructions || null,
          assignedBy: actorUserId,
        })),
      );

      await tx.insert(taskAssignmentHistory).values(
        uniqueAssignees.map((employeeId, idx) => ({
          taskId,
          employeeId,
          teamId: input.teamId || null,
          role: idx === 0 ? 'lead' : 'assistant',
          action: taskRow?.firstAssignedAt ? 'reassigned' : 'assigned',
          reason: input.reason || null,
          overrideFlag: Boolean(input.overrideConflict),
          actorUserId,
        })),
      );

      await tx
        .update(tasks)
        .set({
          ...(input.departmentId !== undefined ? { departmentId: input.departmentId || null } : {}),
          ...(input.teamId !== undefined ? { teamId: input.teamId || null } : {}),
          ...(input.teamLeaderEmployeeId !== undefined
            ? { teamLeaderEmployeeId: input.teamLeaderEmployeeId || uniqueAssignees[0] || null }
            : {}),
          ...(input.supervisorEmployeeId !== undefined
            ? { supervisorEmployeeId: input.supervisorEmployeeId || null }
            : {}),
          ...(input.dueDate ? { dueDate: input.dueDate } : {}),
          firstAssignedAt: taskRow?.firstAssignedAt ?? new Date(),
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(tasks.id, taskId));

      if (['draft', 'new', 'pending', 'reopened'].includes(currentStatus)) {
        await tx
          .update(tasks)
          .set({ status: 'assigned', updatedBy: actorUserId, updatedAt: new Date() })
          .where(eq(tasks.id, taskId));

        await tx.insert(taskStatusHistory).values({
          taskId,
          fromStatus: currentStatus,
          toStatus: 'assigned',
          remarks: input.reason || 'Task assigned to team/employee',
          changedByUserId: actorUserId,
        });
      }
    });
  },

  async respondToAssignment(
    taskId: string,
    employeeId: string,
    input: RespondAssignmentInput,
    currentStatus: TaskStatus,
    actorUserId: string,
  ) {
    const db = getDb();
    await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(taskAssignments)
        .set({
          acceptanceStatus: input.decision,
          acceptanceRemarks: input.remarks || null,
          respondedAt: new Date(),
        })
        .where(and(eq(taskAssignments.taskId, taskId), eq(taskAssignments.employeeId, employeeId)))
        .returning({ taskId: taskAssignments.taskId });

      if (!updated) {
        throw new BadRequestError('You are not currently assigned to this task.');
      }

      await tx.insert(taskAssignmentHistory).values({
        taskId,
        employeeId,
        action: `assignment_${input.decision}`,
        reason: input.remarks || null,
        actorUserId,
      });

      if (input.decision === 'accepted' && currentStatus === 'assigned') {
        await tx
          .update(tasks)
          .set({ status: 'accepted', updatedBy: actorUserId, updatedAt: new Date() })
          .where(eq(tasks.id, taskId));
        await tx.insert(taskStatusHistory).values({
          taskId,
          fromStatus: currentStatus,
          toStatus: 'accepted',
          remarks: input.remarks || 'Accepted by assigned employee',
          changedByUserId: actorUserId,
        });
      }
    });
  },

  async addDependency(taskId: string, input: CreateTaskDependencyInput, actorUserId: string) {
    if (taskId === input.dependsOnTaskId) {
      throw new BadRequestError('A task cannot depend on itself.');
    }
    const db = getDb();
    const [target] = await db
      .select({ id: tasks.id })
      .from(tasks)
      .where(and(eq(tasks.id, input.dependsOnTaskId), isNull(tasks.deletedAt)))
      .limit(1);
    if (!target) {
      throw new NotFoundError('Prerequisite task not found.');
    }

    // BFS cycle detection: ensure input.dependsOnTaskId does not transitively depend on taskId
    const visited = new Set<string>();
    const queue = [input.dependsOnTaskId];
    while (queue.length > 0) {
      const curr = queue.shift()!;
      if (curr === taskId) {
        throw new BadRequestError('Circular task dependency detected.');
      }
      if (visited.has(curr)) continue;
      visited.add(curr);
      const nextDeps = await db
        .select({ nextId: taskDependencies.dependsOnTaskId })
        .from(taskDependencies)
        .where(eq(taskDependencies.taskId, curr));
      for (const nd of nextDeps) {
        queue.push(nd.nextId);
      }
    }

    const [created] = await db
      .insert(taskDependencies)
      .values({
        taskId,
        dependsOnTaskId: input.dependsOnTaskId,
        dependencyType: input.dependencyType,
        createdByUserId: actorUserId,
      })
      .returning();
    return created;
  },

  async removeDependency(taskId: string, depId: string) {
    const db = getDb();
    await db
      .delete(taskDependencies)
      .where(and(eq(taskDependencies.id, depId), eq(taskDependencies.taskId, taskId)));
  },

  async addComment(
    taskId: string,
    comment: string,
    authorUserId: string,
    parentCommentId?: string | null,
    isInternal = true,
  ) {
    const db = getDb();
    const [created] = await db
      .insert(taskComments)
      .values({
        taskId,
        parentCommentId: parentCommentId || null,
        isInternal,
        comment,
        authorUserId,
      })
      .returning();
    return created;
  },

  async listComments(taskId: string) {
    const db = getDb();
    const rows = await db
      .select({
        id: taskComments.id,
        taskId: taskComments.taskId,
        parentCommentId: taskComments.parentCommentId,
        isInternal: taskComments.isInternal,
        comment: taskComments.comment,
        authorUserId: taskComments.authorUserId,
        authorName: users.fullName,
        editedAt: taskComments.editedAt,
        createdAt: taskComments.createdAt,
      })
      .from(taskComments)
      .leftJoin(users, eq(taskComments.authorUserId, users.id))
      .where(and(eq(taskComments.taskId, taskId), isNull(taskComments.deletedAt)))
      .orderBy(asc(taskComments.createdAt));

    return rows.map((r) => ({
      ...r,
      editedAt: r.editedAt ? r.editedAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
    }));
  },

  async findCommentById(taskId: string, commentId: string) {
    const db = getDb();
    const [row] = await db
      .select()
      .from(taskComments)
      .where(
        and(
          eq(taskComments.id, commentId),
          eq(taskComments.taskId, taskId),
          isNull(taskComments.deletedAt),
        ),
      )
      .limit(1);
    return row ?? null;
  },

  async updateComment(commentId: string, comment: string, isInternal?: boolean) {
    const db = getDb();
    const now = new Date();
    const [updated] = await db
      .update(taskComments)
      .set({
        comment,
        ...(isInternal !== undefined ? { isInternal } : {}),
        editedAt: now,
      })
      .where(and(eq(taskComments.id, commentId), isNull(taskComments.deletedAt)))
      .returning();
    return updated ?? null;
  },

  async deleteComment(commentId: string) {
    const db = getDb();
    const [deleted] = await db
      .update(taskComments)
      .set({ deletedAt: new Date() })
      .where(and(eq(taskComments.id, commentId), isNull(taskComments.deletedAt)))
      .returning({ id: taskComments.id });
    return deleted ?? null;
  },

  async addAttachment(
    taskId: string,
    input: AddTaskAttachmentInput,
    uploadedByUserId: string,
  ) {
    const db = getDb();
    const [asset] = await db
      .select({ id: mediaAssets.id })
      .from(mediaAssets)
      .where(and(eq(mediaAssets.id, input.mediaAssetId), isNull(mediaAssets.deletedAt)))
      .limit(1);
    if (!asset) {
      throw new NotFoundError('Referenced media asset not found.');
    }

    const [created] = await db
      .insert(taskAttachments)
      .values({
        taskId,
        mediaAssetId: input.mediaAssetId,
        attachmentCategory: input.attachmentCategory,
        caption: input.caption || null,
        uploadedByUserId,
      })
      .returning();
    return created;
  },

  async archiveTask(taskId: string, actorUserId: string) {
    const db = getDb();
    await db
      .update(tasks)
      .set({ deletedAt: new Date(), updatedBy: actorUserId, updatedAt: new Date() })
      .where(eq(tasks.id, taskId));
  },

  async getAuditLogs(taskId: string) {
    const db = getDb();
    const rows = await db
      .select({
        id: taskAuditLogs.id,
        action: taskAuditLogs.action,
        previousValue: taskAuditLogs.previousValue,
        newValue: taskAuditLogs.newValue,
        reason: taskAuditLogs.reason,
        requestId: taskAuditLogs.requestId,
        actorName: users.fullName,
        createdAt: taskAuditLogs.createdAt,
      })
      .from(taskAuditLogs)
      .leftJoin(users, eq(taskAuditLogs.actorUserId, users.id))
      .where(eq(taskAuditLogs.taskId, taskId))
      .orderBy(desc(taskAuditLogs.createdAt))
      .limit(200);
    return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
  },
};
