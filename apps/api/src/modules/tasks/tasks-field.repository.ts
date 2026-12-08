import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNull,
  lte,
  ne,
  notInArray,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import type {
  CompleteWorkInput,
  ConsumeReturnMaterialInput,
  CreateChecklistTemplateInput,
  CreateFieldTeamInput,
  CreateRecurringTaskRuleInput,
  CreateServiceComplaintInput,
  CreateTaskCustomTypeInput,
  CustomerConfirmationInput,
  DispatchTaskInput,
  IssueMaterialRequestInput,
  ProgressUpdateInput,
  RequestTaskMaterialInput,
  ReviewMaterialRequestInput,
  ScheduleTaskInput,
  SiteCheckInInput,
  SiteCheckOutInput,
  StartWorkInput,
  TaskStatus,
  UpdateChecklistItemInput,
  UpdateServiceComplaintInput,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  amcContracts,
  amcVisits,
  customers,
  departments,
  elevators,
  elevatorServiceHistory,
  employees,
  fieldTeamMembers,
  fieldTeams,
  serviceComplaints,
  sites,
  taskAssignments,
  taskAttachments,
  taskChecklistItems,
  taskChecklists,
  taskChecklistTemplateItems,
  taskChecklistTemplates,
  taskCustomerConfirmations,
  taskCustomTypes,
  taskMaterialRequests,
  taskProgressUpdates,
  taskRecurringRules,
  tasks,
  taskSchedules,
  taskSiteVisits,
  taskStatusHistory,
} from '../../db/schema/index.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../shared/errors/app-error.js';
import { amcOpsRepository } from '../amc/amc-ops.repository.js';
import { applyStockMovementInTx } from '../inventory/inventory.repository.js';
import {
  generateNextTaskNumber,
  getIstTodayIsoDate,
  instantiateTaskChecklistInTx,
} from './tasks.repository.js';
import type { TaskAccessScope } from './tasks.scope.js';

const DEFAULT_PREVENTIVE_ITEMS = [
  'Machine Room Inspection',
  'Elevator Machine Inspection',
  'Motor Inspection',
  'Brake Inspection',
  'Controller Inspection',
  'Electrical Connections',
  'Safety Circuit Inspection',
  'Door Operation',
  'Door Sensor Inspection',
  'Landing Door Inspection',
  'Car Door Inspection',
  'Emergency Alarm',
  'ARD Inspection',
  'Rope / Belt Inspection',
  'Guide Rail Inspection',
  'Cabin Inspection',
  'Levelling Accuracy',
  'General Cleaning',
  'Final Testing',
];

const DEFAULT_BREAKDOWN_ITEMS = [
  'Complaint Verified',
  'Fault Identified',
  'Power Supply Checked',
  'Controller Checked',
  'Safety Circuit Checked',
  'Door System Checked',
  'Required Spare Parts Identified',
  'Fault Rectified',
  'Elevator Tested',
  'Elevator Operational Status',
  'Customer Informed',
];

function computeNextRecurrenceDate(
  currentDate: string,
  frequency: string,
  intervalDays?: number | null,
): string {
  const dt = new Date(`${currentDate}T00:00:00.000Z`);
  switch (frequency) {
    case 'daily':
      dt.setUTCDate(dt.getUTCDate() + 1);
      break;
    case 'weekly':
      dt.setUTCDate(dt.getUTCDate() + 7);
      break;
    case 'monthly':
      dt.setUTCMonth(dt.getUTCMonth() + 1);
      break;
    case 'quarterly':
      dt.setUTCMonth(dt.getUTCMonth() + 3);
      break;
    case 'half_yearly':
      dt.setUTCMonth(dt.getUTCMonth() + 6);
      break;
    case 'yearly':
      dt.setUTCFullYear(dt.getUTCFullYear() + 1);
      break;
    case 'custom':
    default:
      dt.setUTCDate(dt.getUTCDate() + Math.max(1, intervalDays ?? 30));
      break;
  }
  return dt.toISOString().slice(0, 10);
}

export const tasksFieldRepository = {
  async ensureDefaultChecklistTemplates() {
    const db = getDb();
    const [existing] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(taskChecklistTemplates);
    if ((existing?.count ?? 0) > 0) return;

    await db.transaction(async (tx) => {
      const [pmTpl] = await tx
        .insert(taskChecklistTemplates)
        .values({
          name: 'Elevator Preventive Maintenance Checklist',
          taskType: 'preventive_maintenance',
          description: '19-point standard elevator preventive maintenance & AMC safety checklist',
          isDefault: true,
          isActive: true,
        })
        .returning({ id: taskChecklistTemplates.id });

      if (pmTpl) {
        await tx.insert(taskChecklistTemplateItems).values(
          DEFAULT_PREVENTIVE_ITEMS.map((title, idx) => ({
            templateId: pmTpl.id,
            title,
            sortOrder: idx + 1,
            isRequired: true,
            requiresPhoto: idx === DEFAULT_PREVENTIVE_ITEMS.length - 1,
          })),
        );
      }

      const [amcTpl] = await tx
        .insert(taskChecklistTemplates)
        .values({
          name: 'AMC Scheduled Visit Checklist',
          taskType: 'amc_service',
          description: 'Standard AMC elevator service verification checklist',
          isDefault: true,
          isActive: true,
        })
        .returning({ id: taskChecklistTemplates.id });

      if (amcTpl) {
        await tx.insert(taskChecklistTemplateItems).values(
          DEFAULT_PREVENTIVE_ITEMS.map((title, idx) => ({
            templateId: amcTpl.id,
            title,
            sortOrder: idx + 1,
            isRequired: true,
            requiresPhoto: false,
          })),
        );
      }

      const [bdTpl] = await tx
        .insert(taskChecklistTemplates)
        .values({
          name: 'Breakdown Service Checklist',
          taskType: 'breakdown_repair',
          description: '11-point breakdown fault diagnostic and rectification checklist',
          isDefault: true,
          isActive: true,
        })
        .returning({ id: taskChecklistTemplates.id });

      if (bdTpl) {
        await tx.insert(taskChecklistTemplateItems).values(
          DEFAULT_BREAKDOWN_ITEMS.map((title, idx) => ({
            templateId: bdTpl.id,
            title,
            sortOrder: idx + 1,
            isRequired: true,
            requiresPhoto: idx === DEFAULT_BREAKDOWN_ITEMS.length - 1,
          })),
        );
      }
    });
  },

  async listChecklistTemplates() {
    await this.ensureDefaultChecklistTemplates();
    const db = getDb();
    const tpls = await db
      .select()
      .from(taskChecklistTemplates)
      .orderBy(asc(taskChecklistTemplates.name));
    const itemsRows = await db
      .select()
      .from(taskChecklistTemplateItems)
      .orderBy(asc(taskChecklistTemplateItems.sortOrder));

    const byTpl = new Map<string, typeof itemsRows>();
    for (const item of itemsRows) {
      const list = byTpl.get(item.templateId) ?? [];
      list.push(item);
      byTpl.set(item.templateId, list);
    }

    return tpls.map((t) => ({
      id: t.id,
      name: t.name,
      taskType: t.taskType,
      description: t.description,
      isDefault: t.isDefault,
      isActive: t.isActive,
      items: (byTpl.get(t.id) ?? []).map((i) => ({
        id: i.id,
        title: i.title,
        sortOrder: i.sortOrder,
        isRequired: i.isRequired,
        requiresPhoto: i.requiresPhoto,
      })),
    }));
  },

  async createChecklistTemplate(input: CreateChecklistTemplateInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      if (input.isDefault) {
        await tx
          .update(taskChecklistTemplates)
          .set({ isDefault: false })
          .where(eq(taskChecklistTemplates.taskType, input.taskType));
      }
      const [tpl] = await tx
        .insert(taskChecklistTemplates)
        .values({
          name: input.name,
          taskType: input.taskType,
          description: input.description || null,
          isDefault: input.isDefault,
          isActive: input.isActive,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();

      await tx.insert(taskChecklistTemplateItems).values(
        input.items.map((item, idx) => ({
          templateId: tpl!.id,
          title: item.title,
          sortOrder: idx + 1,
          isRequired: item.isRequired,
          requiresPhoto: item.requiresPhoto,
        })),
      );
      return tpl!;
    });
  },

  async attachChecklistToTask(taskId: string, taskType: string, templateId: string) {
    const db = getDb();
    await db.transaction(async (tx) => {
      await instantiateTaskChecklistInTx(tx, taskId, taskType, templateId);
    });
  },

  async findChecklistItemTaskContext(itemId: string) {
    const db = getDb();
    const [row] = await db
      .select({
        itemId: taskChecklistItems.id,
        taskId: taskChecklists.taskId,
        taskStatus: tasks.status,
      })
      .from(taskChecklistItems)
      .innerJoin(taskChecklists, eq(taskChecklistItems.checklistId, taskChecklists.id))
      .innerJoin(tasks, and(eq(taskChecklists.taskId, tasks.id), isNull(tasks.deletedAt)))
      .where(eq(taskChecklistItems.id, itemId))
      .limit(1);
    return row ?? null;
  },

  async findMaterialRequestTaskContext(requestId: string) {
    const db = getDb();
    const [row] = await db
      .select({
        requestId: taskMaterialRequests.id,
        taskId: taskMaterialRequests.taskId,
        taskStatus: tasks.status,
        status: taskMaterialRequests.status,
      })
      .from(taskMaterialRequests)
      .innerJoin(tasks, and(eq(taskMaterialRequests.taskId, tasks.id), isNull(tasks.deletedAt)))
      .where(eq(taskMaterialRequests.id, requestId))
      .limit(1);
    return row ?? null;
  },

  async updateChecklistItem(
    itemId: string,
    input: UpdateChecklistItemInput,
    employeeId: string | null,
  ) {
    const db = getDb();
    const [existing] = await db
      .select({
        item: taskChecklistItems,
        taskId: taskChecklists.taskId,
      })
      .from(taskChecklistItems)
      .innerJoin(taskChecklists, eq(taskChecklistItems.checklistId, taskChecklists.id))
      .where(eq(taskChecklistItems.id, itemId))
      .limit(1);
    if (!existing) throw new NotFoundError('Checklist item not found.');

    if (
      input.status === 'completed' &&
      existing.item.requiresPhoto &&
      !input.photoMediaId &&
      !existing.item.photoMediaId
    ) {
      throw new BadRequestError('Photo proof is required to complete this checklist item.');
    }

    const [updated] = await db
      .update(taskChecklistItems)
      .set({
        status: input.status,
        remarks: input.remarks ?? existing.item.remarks,
        ...(input.photoMediaId ? { photoMediaId: input.photoMediaId } : {}),
        completedByEmployeeId: input.status === 'completed' ? employeeId : null,
        completedAt: input.status === 'completed' ? new Date() : null,
      })
      .where(eq(taskChecklistItems.id, itemId))
      .returning();

    return { updated, taskId: existing.taskId };
  },

  async listTeams() {
    const db = getDb();
    const [teams, memberRows] = await Promise.all([
      db
        .select({
          team: fieldTeams,
          departmentName: departments.name,
          leaderName: employees.fullName,
        })
        .from(fieldTeams)
        .leftJoin(departments, eq(fieldTeams.departmentId, departments.id))
        .leftJoin(employees, eq(fieldTeams.teamLeaderEmployeeId, employees.id))
        .orderBy(asc(fieldTeams.name)),
      db
        .select({
          teamId: fieldTeamMembers.teamId,
          employeeId: employees.id,
          employeeCode: employees.employeeCode,
          fullName: employees.fullName,
        })
        .from(fieldTeamMembers)
        .innerJoin(employees, eq(fieldTeamMembers.employeeId, employees.id)),
    ]);

    const memMap = new Map<string, Array<{ employeeId: string; employeeCode: string; fullName: string }>>();
    for (const m of memberRows) {
      const list = memMap.get(m.teamId) ?? [];
      list.push({ employeeId: m.employeeId, employeeCode: m.employeeCode, fullName: m.fullName });
      memMap.set(m.teamId, list);
    }

    return teams.map(({ team, departmentName, leaderName }) => ({
      id: team.id,
      name: team.name,
      departmentId: team.departmentId,
      departmentName: departmentName ?? null,
      teamLeaderEmployeeId: team.teamLeaderEmployeeId,
      teamLeaderName: leaderName ?? null,
      description: team.description,
      isActive: team.isActive,
      members: memMap.get(team.id) ?? [],
    }));
  },

  async createTeam(input: CreateFieldTeamInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [team] = await tx
        .insert(fieldTeams)
        .values({
          name: input.name,
          departmentId: input.departmentId || null,
          teamLeaderEmployeeId: input.teamLeaderEmployeeId || null,
          description: input.description || null,
          isActive: input.isActive,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();

      const uniqueMembers = Array.from(
        new Set([
          ...(input.teamLeaderEmployeeId ? [input.teamLeaderEmployeeId] : []),
          ...(input.memberEmployeeIds ?? []),
        ]),
      );
      if (uniqueMembers.length > 0) {
        await tx.insert(fieldTeamMembers).values(
          uniqueMembers.map((employeeId) => ({
            teamId: team!.id,
            employeeId,
          })),
        );
      }
      return team!;
    });
  },

  async listCustomTypes() {
    const db = getDb();
    return db.select().from(taskCustomTypes).orderBy(asc(taskCustomTypes.name));
  },

  async createCustomType(input: CreateTaskCustomTypeInput, actorUserId: string) {
    const db = getDb();
    const code = input.name
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 32);
    const [created] = await db
      .insert(taskCustomTypes)
      .values({
        code: `${code}_${Date.now().toString().slice(-4)}`,
        name: input.name,
        category: input.category,
        description: input.description || null,
        defaultSlaMinutes: input.defaultSlaMinutes ?? null,
        isActive: input.isActive,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();
    return created!;
  },

  async listSchedules(
    filters?: { fromDate?: string; toDate?: string; employeeId?: string },
    scope?: TaskAccessScope,
  ) {
    const db = getDb();
    const conds = [eq(taskSchedules.isActive, true), isNull(tasks.deletedAt)];
    if (filters?.fromDate) conds.push(sql`${taskSchedules.scheduledDate} >= ${filters.fromDate}`);
    if (filters?.toDate) conds.push(sql`${taskSchedules.scheduledDate} <= ${filters.toDate}`);
    if (filters?.employeeId) conds.push(eq(taskSchedules.employeeId, filters.employeeId));
    if (scope && !scope.isFullTaskAdmin) {
      const visibleEmployeeIds = Array.from(
        new Set([scope.ownEmployeeId, ...(scope.isDepartmentManager ? scope.teamEmployeeIds : [])].filter(
          (id): id is string => Boolean(id),
        )),
      );
      const scopeOr: SQL[] = [eq(tasks.createdBy, scope.userId)];
      if (visibleEmployeeIds.length > 0) {
        scopeOr.push(inArray(taskSchedules.employeeId, visibleEmployeeIds));
        scopeOr.push(
          sql`EXISTS (SELECT 1 FROM ${taskAssignments} ta WHERE ta.task_id = ${tasks.id} AND ta.employee_id IN (${sql.join(visibleEmployeeIds.map((id) => sql`${id}`), sql`, `)}))`,
        );
      }
      if (scope.isDepartmentManager && scope.managedDepartmentIds.length > 0) {
        scopeOr.push(inArray(tasks.departmentId, scope.managedDepartmentIds));
      }
      conds.push(or(...scopeOr)!);
    }

    const rows = await db
      .select({
        schedule: taskSchedules,
        taskNumber: tasks.taskNumber,
        title: tasks.title,
        priority: tasks.priority,
        status: tasks.status,
        siteName: tasks.siteName,
        employeeName: employees.fullName,
      })
      .from(taskSchedules)
      .innerJoin(tasks, eq(taskSchedules.taskId, tasks.id))
      .leftJoin(employees, eq(taskSchedules.employeeId, employees.id))
      .where(and(...conds))
      .orderBy(asc(taskSchedules.scheduledDate), asc(taskSchedules.startTime))
      .limit(300);

    return rows.map((r) => ({
      ...r.schedule,
      taskNumber: r.taskNumber,
      taskTitle: r.title,
      priority: r.priority,
      taskStatus: r.status,
      siteName: r.siteName,
      employeeName: r.employeeName ?? null,
      dispatchedAt: r.schedule.dispatchedAt ? r.schedule.dispatchedAt.toISOString() : null,
      createdAt: r.schedule.createdAt.toISOString(),
    }));
  },

  async scheduleTask(
    taskId: string,
    input: ScheduleTaskInput,
    currentStatus: TaskStatus,
    actorUserId: string,
  ) {
    const db = getDb();
    return db.transaction(async (tx) => {
      if (input.employeeId && !input.overrideConflict) {
        const clashes = await tx
          .select({ taskNumber: tasks.taskNumber })
          .from(taskSchedules)
          .innerJoin(tasks, eq(taskSchedules.taskId, tasks.id))
          .where(
            and(
              eq(taskSchedules.scheduledDate, input.scheduledDate),
              eq(taskSchedules.employeeId, input.employeeId),
              eq(taskSchedules.isActive, true),
              ne(taskSchedules.taskId, taskId),
              isNull(tasks.deletedAt),
            ),
          );
        if (clashes.length > 0) {
          throw new ConflictError(
            `Technician already has field schedule(s) on ${input.scheduledDate}: ${clashes
              .map((c) => c.taskNumber)
              .join(', ')}`,
          );
        }
      }

      const [prevActive] = await tx
        .select({ id: taskSchedules.id })
        .from(taskSchedules)
        .where(and(eq(taskSchedules.taskId, taskId), eq(taskSchedules.isActive, true)))
        .limit(1);

      if (prevActive) {
        await tx
          .update(taskSchedules)
          .set({ isActive: false, dispatchStatus: 'rescheduled' })
          .where(eq(taskSchedules.id, prevActive.id));
      }

      const now = new Date();
      const [created] = await tx
        .insert(taskSchedules)
        .values({
          taskId,
          scheduledDate: input.scheduledDate,
          startTime: input.startTime || null,
          endTime: input.endTime || null,
          employeeId: input.employeeId || null,
          teamId: input.teamId || null,
          dispatchStatus: input.dispatchNow ? 'dispatched' : 'scheduled',
          dispatchedAt: input.dispatchNow ? now : null,
          dispatchedByUserId: input.dispatchNow ? actorUserId : null,
          rescheduledFromId: prevActive?.id ?? null,
          rescheduleReason: prevActive ? input.remarks || 'Visit rescheduled' : null,
          dispatchRemarks: input.remarks || null,
          isActive: true,
          createdByUserId: actorUserId,
        })
        .returning();

      const nextStatus: TaskStatus = input.dispatchNow
        ? 'dispatched'
        : ['draft', 'new', 'pending', 'assigned', 'accepted'].includes(currentStatus)
          ? 'scheduled'
          : currentStatus;

      await tx
        .update(tasks)
        .set({
          scheduledVisitDate: input.scheduledDate,
          expectedArrivalTime: input.startTime || null,
          ...(input.dispatchNow ? { dispatchedAt: now } : {}),
          status: nextStatus,
          updatedBy: actorUserId,
          updatedAt: now,
        })
        .where(eq(tasks.id, taskId));

      if (nextStatus !== currentStatus) {
        await tx.insert(taskStatusHistory).values({
          taskId,
          fromStatus: currentStatus,
          toStatus: nextStatus,
          remarks: input.remarks || (input.dispatchNow ? 'Technician dispatched' : 'Visit scheduled'),
          changedByUserId: actorUserId,
        });
      }

      return created!;
    });
  },

  async dispatchTask(
    taskId: string,
    input: DispatchTaskInput,
    currentStatus: TaskStatus,
    actorUserId: string,
  ) {
    const db = getDb();
    await db.transaction(async (tx) => {
      const now = new Date();
      await tx
        .update(taskSchedules)
        .set({
          dispatchStatus: 'dispatched',
          dispatchedAt: now,
          dispatchedByUserId: actorUserId,
          dispatchRemarks: input.remarks || null,
        })
        .where(and(eq(taskSchedules.taskId, taskId), eq(taskSchedules.isActive, true)));

      await tx
        .update(tasks)
        .set({
          ...(input.scheduledDate ? { scheduledVisitDate: input.scheduledDate } : {}),
          ...(input.expectedArrivalTime
            ? { expectedArrivalTime: input.expectedArrivalTime }
            : {}),
          dispatchedAt: sql`COALESCE(${tasks.dispatchedAt}, ${now})`,
          status: 'dispatched',
          updatedBy: actorUserId,
          updatedAt: now,
        })
        .where(eq(tasks.id, taskId));

      await tx.insert(taskStatusHistory).values({
        taskId,
        fromStatus: currentStatus,
        toStatus: 'dispatched',
        remarks: input.remarks || 'Dispatched to field site',
        changedByUserId: actorUserId,
      });
    });
  },

  async siteCheckIn(
    taskId: string,
    employeeId: string,
    input: SiteCheckInInput,
    currentStatus: TaskStatus,
    actorUserId: string,
  ) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [openVisit] = await tx
        .select({ id: taskSiteVisits.id })
        .from(taskSiteVisits)
        .where(
          and(
            eq(taskSiteVisits.taskId, taskId),
            eq(taskSiteVisits.employeeId, employeeId),
            isNull(taskSiteVisits.checkOutAt),
          ),
        )
        .limit(1);

      if (openVisit) {
        throw new ConflictError('An active site check-in already exists for this task.');
      }

      const [activeSched] = await tx
        .select({ id: taskSchedules.id })
        .from(taskSchedules)
        .where(and(eq(taskSchedules.taskId, taskId), eq(taskSchedules.isActive, true)))
        .limit(1);

      const now = new Date();
      const [visit] = await tx
        .insert(taskSiteVisits)
        .values({
          taskId,
          employeeId,
          scheduleId: activeSched?.id ?? null,
          checkInAt: now,
          checkInLat: input.latitude != null ? String(input.latitude) : null,
          checkInLng: input.longitude != null ? String(input.longitude) : null,
          checkInRemarks: input.remarks || null,
          checkInPhotoMediaId: input.photoMediaId || null,
        })
        .returning();

      await tx
        .update(tasks)
        .set({
          firstCheckedInAt: sql`COALESCE(${tasks.firstCheckedInAt}, ${now})`,
          updatedBy: actorUserId,
          updatedAt: now,
        })
        .where(eq(tasks.id, taskId));

      if (input.photoMediaId) {
        await tx.insert(taskAttachments).values({
          taskId,
          mediaAssetId: input.photoMediaId,
          attachmentCategory: 'before_work',
          caption: 'Site arrival photo',
          uploadedByUserId: actorUserId,
        });
      }

      if (['assigned', 'accepted', 'scheduled'].includes(currentStatus)) {
        await tx.update(tasks).set({ status: 'dispatched' }).where(eq(tasks.id, taskId));
        await tx.insert(taskStatusHistory).values({
          taskId,
          fromStatus: currentStatus,
          toStatus: 'dispatched',
          remarks: 'Technician checked in at customer site',
          changedByUserId: actorUserId,
        });
      }

      return visit!;
    });
  },

  async startWork(
    taskId: string,
    employeeId: string | null,
    input: StartWorkInput,
    currentStatus: TaskStatus,
    actorUserId: string,
    allowExceptionOverride: boolean,
  ) {
    const db = getDb();
    return db.transaction(async (tx) => {
      let visitRow: typeof taskSiteVisits.$inferSelect | undefined;
      if (employeeId) {
        const [found] = await tx
          .select()
          .from(taskSiteVisits)
          .where(
            and(
              eq(taskSiteVisits.taskId, taskId),
              eq(taskSiteVisits.employeeId, employeeId),
              isNull(taskSiteVisits.checkOutAt),
            ),
          )
          .orderBy(desc(taskSiteVisits.checkInAt))
          .limit(1);
        visitRow = found;
      }

      const [taskRow] = await tx
        .select({ taskCategory: tasks.taskCategory })
        .from(tasks)
        .where(eq(tasks.id, taskId))
        .limit(1);

      const requiresSiteCheckIn =
        taskRow?.taskCategory === 'field_service' || taskRow?.taskCategory === 'project_installation';

      if (requiresSiteCheckIn && !visitRow) {
        if (!input.exceptionOverrideReason?.trim() || !allowExceptionOverride) {
          throw new BadRequestError(
            'Site Check-In is required before starting field work (unless an authorized supervisor records an exception).',
          );
        }
        if (employeeId) {
          const [overrideVisit] = await tx
            .insert(taskSiteVisits)
            .values({
              taskId,
              employeeId,
              checkInAt: new Date(),
              workStartedAt: new Date(),
              initialElevatorCondition: input.initialElevatorCondition || null,
              initialInspectionNotes: input.initialInspectionNotes || null,
              problemObserved: input.problemObserved || null,
              safetyInspectionPassed: input.safetyInspectionPassed,
              exceptionOverrideReason: input.exceptionOverrideReason,
            })
            .returning();
          visitRow = overrideVisit;
        }
      } else if (visitRow) {
        await tx
          .update(taskSiteVisits)
          .set({
            workStartedAt: visitRow.workStartedAt ?? new Date(),
            initialElevatorCondition: input.initialElevatorCondition || null,
            initialInspectionNotes: input.initialInspectionNotes || null,
            problemObserved: input.problemObserved || null,
            safetyInspectionPassed: input.safetyInspectionPassed,
          })
          .where(eq(taskSiteVisits.id, visitRow.id));
      }

      const now = new Date();
      await tx
        .update(tasks)
        .set({
          status: 'in_progress',
          workStartedAt: sql`COALESCE(${tasks.workStartedAt}, ${now})`,
          updatedBy: actorUserId,
          updatedAt: now,
        })
        .where(eq(tasks.id, taskId));

      if (input.workDescription) {
        await tx.insert(taskProgressUpdates).values({
          taskId,
          siteVisitId: visitRow?.id ?? null,
          employeeId,
          userId: actorUserId,
          workDescription: input.workDescription,
          problemsFound: input.problemObserved || null,
          progressPercent: 10,
          remarks: 'Work started',
        });
      }

      if (currentStatus !== 'in_progress') {
        await tx.insert(taskStatusHistory).values({
          taskId,
          fromStatus: currentStatus,
          toStatus: 'in_progress',
          remarks: input.exceptionOverrideReason
            ? `Work started (Exception: ${input.exceptionOverrideReason})`
            : 'Work started',
          changedByUserId: actorUserId,
        });
      }
    });
  },

  async addProgressUpdate(
    taskId: string,
    employeeId: string | null,
    input: ProgressUpdateInput,
    actorUserId: string,
  ) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [activeVisit] = employeeId
        ? await tx
            .select({ id: taskSiteVisits.id })
            .from(taskSiteVisits)
            .where(
              and(
                eq(taskSiteVisits.taskId, taskId),
                eq(taskSiteVisits.employeeId, employeeId),
                isNull(taskSiteVisits.checkOutAt),
              ),
            )
            .limit(1)
        : [];

      const [created] = await tx
        .insert(taskProgressUpdates)
        .values({
          taskId,
          siteVisitId: activeVisit?.id ?? null,
          employeeId,
          userId: actorUserId,
          workDescription: input.workDescription,
          completedActivities: input.completedActivities || null,
          pendingActivities: input.pendingActivities || null,
          problemsFound: input.problemsFound || null,
          partsRequiredNotes: input.partsRequiredNotes || null,
          additionalWorkRequired: input.additionalWorkRequired || null,
          customerCommunication: input.customerCommunication || null,
          progressPercent: input.progressPercent,
          remarks: input.remarks || null,
        })
        .returning();

      if (input.photoMediaIds.length > 0) {
        await tx.insert(taskAttachments).values(
          input.photoMediaIds.map((mediaAssetId) => ({
            taskId,
            mediaAssetId,
            attachmentCategory: 'during_work' as const,
            caption: `Progress ${input.progressPercent}%`,
            uploadedByUserId: actorUserId,
          })),
        );
      }

      return created!;
    });
  },

  async completeWork(
    taskId: string,
    employeeId: string | null,
    input: CompleteWorkInput,
    currentStatus: TaskStatus,
    actorUserId: string,
  ) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const now = new Date();
      const nextStatus: TaskStatus = input.submitForReview ? 'submitted_for_review' : 'completed';
      const [transitioned] = await tx
        .update(tasks)
        .set({
          status: nextStatus,
          completedAt: now,
          ...(input.submitForReview ? { submittedForReviewAt: now } : {}),
          updatedBy: actorUserId,
          updatedAt: now,
        })
        .where(
          and(
            eq(tasks.id, taskId),
            isNull(tasks.deletedAt),
            notInArray(tasks.status, [
              'completed',
              'submitted_for_review',
              'approved',
              'verified',
              'cancelled',
            ]),
          ),
        )
        .returning({ id: tasks.id });

      if (!transitioned) {
        throw new ConflictError('Work cannot be completed because task status already changed.');
      }

      const requiredOpen = await tx
        .select({ title: taskChecklistItems.title })
        .from(taskChecklistItems)
        .innerJoin(taskChecklists, eq(taskChecklistItems.checklistId, taskChecklists.id))
        .where(
          and(
            eq(taskChecklists.taskId, taskId),
            eq(taskChecklistItems.isRequired, true),
            eq(taskChecklistItems.status, 'pending'),
          ),
        );
      if (requiredOpen.length > 0) {
        throw new BadRequestError(
          `Complete all required checklist items before work completion (${requiredOpen.length} pending, e.g. '${requiredOpen[0]!.title}').`,
        );
      }

      if (employeeId) {
        const [visit] = await tx
          .select({ id: taskSiteVisits.id })
          .from(taskSiteVisits)
          .where(and(eq(taskSiteVisits.taskId, taskId), eq(taskSiteVisits.employeeId, employeeId)))
          .orderBy(desc(taskSiteVisits.checkInAt))
          .limit(1);
        if (visit) {
          await tx
            .update(taskSiteVisits)
            .set({
              workCompletedAt: now,
              workPerformed: input.workPerformed,
              partsReplacedSummary: input.partsReplacedSummary || null,
              testingResults: input.testingResults || null,
              elevatorFinalCondition: input.elevatorFinalCondition || null,
              pendingIssues: input.pendingIssues || null,
              followUpRequired: input.followUpRequired,
              nextVisitRequired: input.nextVisitRequired,
              completionRemarks: input.completionRemarks || null,
            })
            .where(eq(taskSiteVisits.id, visit.id));
        }
      }

      if (input.photoMediaIds.length > 0) {
        await tx.insert(taskAttachments).values(
          input.photoMediaIds.map((mediaAssetId) => ({
            taskId,
            mediaAssetId,
            attachmentCategory: 'after_work' as const,
            caption: 'Completion photo',
            uploadedByUserId: actorUserId,
          })),
        );
      }

      await tx.insert(taskProgressUpdates).values({
        taskId,
        employeeId,
        userId: actorUserId,
        workDescription: input.workPerformed,
        pendingActivities: input.pendingIssues || null,
        progressPercent: 100,
        remarks: input.completionRemarks || 'Work report submitted',
      });

      await tx.insert(taskStatusHistory).values({
        taskId,
        fromStatus: currentStatus,
        toStatus: nextStatus,
        remarks: input.completionRemarks || 'Work completed by technician',
        changedByUserId: actorUserId,
      });

      // Sync linked elevator service history & AMC visit if linked
      const [tRow] = await tx
        .select({
          taskType: tasks.taskType,
          elevatorId: tasks.elevatorId,
          amcVisitId: tasks.amcVisitId,
          complaintId: tasks.complaintId,
        })
        .from(tasks)
        .where(eq(tasks.id, taskId))
        .limit(1);

      if (tRow?.elevatorId) {
        await tx.insert(elevatorServiceHistory).values({
          elevatorId: tRow.elevatorId,
          serviceDate: getIstTodayIsoDate(),
          serviceType: tRow.taskType,
          technicianEmployeeId: employeeId,
          summary: input.workPerformed,
          partsReplaced: input.partsReplacedSummary || null,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        });
      }

      if (tRow?.amcVisitId) {
        const clItems = await tx
          .select({ status: taskChecklistItems.status })
          .from(taskChecklistItems)
          .innerJoin(taskChecklists, eq(taskChecklistItems.checklistId, taskChecklists.id))
          .where(eq(taskChecklists.taskId, taskId));
        const checklistSummary = {
          total: clItems.length,
          completed: clItems.filter((c) => c.status === 'completed').length,
          notApplicable: clItems.filter((c) => c.status === 'not_applicable').length,
          failed: clItems.filter((c) => c.status === 'failed').length,
          pending: clItems.filter((c) => c.status === 'pending').length,
          syncedAt: now.toISOString(),
        };

        await tx
          .update(amcVisits)
          .set({
            status: 'completed',
            completedDate: getIstTodayIsoDate(),
            technicianSummary: input.workPerformed,
            elevatorConditionOnExit: input.elevatorFinalCondition || null,
            checklistSummary,
            remarks: input.completionRemarks || input.workPerformed,
            updatedBy: actorUserId,
            updatedAt: now,
          })
          .where(eq(amcVisits.id, tRow.amcVisitId));
      }

      if (tRow?.complaintId) {
        await tx
          .update(serviceComplaints)
          .set({
            status: 'resolved',
            resolutionSummary: input.workPerformed,
            resolvedAt: now,
            updatedBy: actorUserId,
            updatedAt: now,
          })
          .where(eq(serviceComplaints.id, tRow.complaintId));
      }
    });
  },

  async recordCustomerConfirmation(
    taskId: string,
    input: CustomerConfirmationInput,
    actorUserId: string,
  ) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [created] = await tx
        .insert(taskCustomerConfirmations)
        .values({
          taskId,
          customerName: input.customerName,
          customerContact: input.customerContact || null,
          confirmed: input.confirmed,
          feedback: input.feedback || null,
          remarks: input.remarks || null,
          rating: input.rating ?? null,
          signatureMediaId: input.signatureMediaId || null,
          unavailableOrRefusedReason: input.unavailableOrRefusedReason || null,
          submittedForSupervisorReview: input.submitForSupervisorReview,
          recordedByUserId: actorUserId,
        })
        .returning();

      if (input.submitForSupervisorReview) {
        const [taskRow] = await tx
          .select({ status: tasks.status, amcVisitId: tasks.amcVisitId })
          .from(tasks)
          .where(eq(tasks.id, taskId))
          .limit(1);
        if (taskRow && ['completed', 'pending_customer', 'in_progress'].includes(taskRow.status)) {
          await tx
            .update(tasks)
            .set({
              status: 'submitted_for_review',
              submittedForReviewAt: new Date(),
              updatedBy: actorUserId,
              updatedAt: new Date(),
            })
            .where(eq(tasks.id, taskId));
          await tx.insert(taskStatusHistory).values({
            taskId,
            fromStatus: taskRow.status,
            toStatus: 'submitted_for_review',
            remarks: input.confirmed
              ? `Customer confirmed (${input.customerName})`
              : `Submitted for supervisor review (${input.unavailableOrRefusedReason})`,
            changedByUserId: actorUserId,
          });
        }
        if (taskRow?.amcVisitId) {
          await tx
            .update(amcVisits)
            .set({
              customerConfirmed: input.confirmed,
              updatedBy: actorUserId,
              updatedAt: new Date(),
            })
            .where(eq(amcVisits.id, taskRow.amcVisitId));
        }
      } else {
        const [taskRow] = await tx
          .select({ amcVisitId: tasks.amcVisitId })
          .from(tasks)
          .where(eq(tasks.id, taskId))
          .limit(1);
        if (taskRow?.amcVisitId) {
          await tx
            .update(amcVisits)
            .set({
              customerConfirmed: input.confirmed,
              updatedBy: actorUserId,
              updatedAt: new Date(),
            })
            .where(eq(amcVisits.id, taskRow.amcVisitId));
        }
      }

      return created!;
    });
  },

  async siteCheckOut(
    taskId: string,
    employeeId: string,
    input: SiteCheckOutInput,
  ) {
    const db = getDb();
    const [openVisit] = await db
      .select()
      .from(taskSiteVisits)
      .where(
        and(
          eq(taskSiteVisits.taskId, taskId),
          eq(taskSiteVisits.employeeId, employeeId),
          isNull(taskSiteVisits.checkOutAt),
        ),
      )
      .orderBy(desc(taskSiteVisits.checkInAt))
      .limit(1);

    if (!openVisit) {
      throw new BadRequestError('No active site check-in found to check out.');
    }

    const now = new Date();
    const durationMinutes = Math.max(
      1,
      Math.round((now.getTime() - openVisit.checkInAt.getTime()) / 60_000),
    );

    const [updated] = await db
      .update(taskSiteVisits)
      .set({
        checkOutAt: now,
        checkOutLat: input.latitude != null ? String(input.latitude) : null,
        checkOutLng: input.longitude != null ? String(input.longitude) : null,
        siteDurationMinutes: durationMinutes,
        ...(input.workSummary ? { workPerformed: openVisit.workPerformed ?? input.workSummary } : {}),
        ...(input.pendingWork ? { pendingIssues: input.pendingWork } : {}),
      })
      .where(eq(taskSiteVisits.id, openVisit.id))
      .returning();

    return updated!;
  },

  async requestMaterial(
    taskId: string,
    employeeId: string | null,
    input: RequestTaskMaterialInput,
    actorUserId: string,
  ) {
    const db = getDb();
    const [created] = await db
      .insert(taskMaterialRequests)
      .values({
        taskId,
        itemId: input.itemId,
        warehouseId: input.warehouseId,
        requestedByEmployeeId: employeeId,
        requestedByUserId: actorUserId,
        requestedQty: input.requestedQty.toFixed(2),
        status: 'requested',
        remarks: input.remarks || null,
      })
      .returning();
    return created!;
  },

  async reviewMaterialRequest(
    requestId: string,
    input: ReviewMaterialRequestInput,
    actorUserId: string,
  ) {
    const db = getDb();
    const [reqRow] = await db
      .select()
      .from(taskMaterialRequests)
      .where(eq(taskMaterialRequests.id, requestId))
      .limit(1);
    if (!reqRow) throw new NotFoundError('Material request not found.');
    if (reqRow.status !== 'requested') {
      throw new BadRequestError('Only pending material requests can be reviewed.');
    }

    const [updated] = await db
      .update(taskMaterialRequests)
      .set({
        status: input.decision,
        approvedQty: input.decision === 'approved' ? reqRow.requestedQty : '0',
        approvedByUserId: actorUserId,
        approvedAt: new Date(),
        remarks: input.remarks ?? reqRow.remarks,
        updatedAt: new Date(),
      })
      .where(eq(taskMaterialRequests.id, requestId))
      .returning();
    return updated!;
  },

  async issueMaterialRequest(
    requestId: string,
    input: IssueMaterialRequestInput,
    actorUserId: string,
  ) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [reqRow] = await tx
        .select()
        .from(taskMaterialRequests)
        .where(eq(taskMaterialRequests.id, requestId))
        .limit(1);
      if (!reqRow) throw new NotFoundError('Material request not found.');
      if (!['requested', 'approved'].includes(reqRow.status)) {
        throw new BadRequestError(`Cannot issue material from status '${reqRow.status}'.`);
      }

      const [taskRow] = await tx
        .select({ taskNumber: tasks.taskNumber })
        .from(tasks)
        .where(eq(tasks.id, reqRow.taskId))
        .limit(1);

      const maxAllowed = Number(reqRow.approvedQty ?? reqRow.requestedQty);
      const qty = input.issuedQty ?? maxAllowed;
      if (qty <= 0 || qty > maxAllowed + 0.001) {
        throw new BadRequestError(
          `Issued quantity (${qty}) cannot exceed authorized quantity (${maxAllowed}).`,
        );
      }
      const movement = await applyStockMovementInTx(
        tx,
        {
          movementType: 'allocation',
          itemId: reqRow.itemId,
          warehouseId: reqRow.warehouseId,
          taskId: reqRow.taskId,
          employeeId: reqRow.requestedByEmployeeId,
          quantity: qty,
          referenceNo: taskRow?.taskNumber ?? reqRow.taskId,
          reason: input.remarks || `Spare part issued for ${taskRow?.taskNumber ?? 'task'}`,
        },
        actorUserId,
      );

      const now = new Date();
      const [updated] = await tx
        .update(taskMaterialRequests)
        .set({
          status: 'issued',
          approvedQty: reqRow.approvedQty ?? qty.toFixed(2),
          issuedQty: qty.toFixed(2),
          issuedByUserId: actorUserId,
          issuedAt: now,
          issueMovementId: movement!.id,
          remarks: input.remarks ?? reqRow.remarks,
          updatedAt: now,
        })
        .where(eq(taskMaterialRequests.id, requestId))
        .returning();

      return updated!;
    });
  },

  async consumeAndReturnMaterial(
    requestId: string,
    input: ConsumeReturnMaterialInput,
    actorUserId: string,
  ) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [reqRow] = await tx
        .select()
        .from(taskMaterialRequests)
        .where(eq(taskMaterialRequests.id, requestId))
        .limit(1);
      if (!reqRow) throw new NotFoundError('Material request not found.');
      if (!['issued', 'partially_returned'].includes(reqRow.status)) {
        throw new BadRequestError('Material must be issued before logging consumption or return.');
      }

      const issued = Number(reqRow.issuedQty ?? 0);
      const prevConsumed = Number(reqRow.consumedQty ?? 0);
      const prevReturned = Number(reqRow.returnedQty ?? 0);
      const prevDamaged = Number(reqRow.damagedQty ?? 0);
      const nextConsumed = Number((prevConsumed + input.consumedQty).toFixed(2));
      const nextReturned = Number((prevReturned + input.returnedQty).toFixed(2));
      const nextDamaged = Number((prevDamaged + input.damagedQty).toFixed(2));
      const totalAccounted = nextConsumed + nextReturned + nextDamaged;
      if (totalAccounted > issued + 0.001) {
        throw new BadRequestError(
          `Total consumed (${nextConsumed}) + returned (${nextReturned}) + damaged (${nextDamaged}) cannot exceed issued quantity (${issued}).`,
        );
      }

      let returnMovementId = reqRow.returnMovementId;
      if (input.returnedQty > 0) {
        const [taskRow] = await tx
          .select({ taskNumber: tasks.taskNumber })
          .from(tasks)
          .where(eq(tasks.id, reqRow.taskId))
          .limit(1);
        const returnMov = await applyStockMovementInTx(
          tx,
          {
            movementType: 'stock_in',
            itemId: reqRow.itemId,
            warehouseId: reqRow.warehouseId,
            taskId: reqRow.taskId,
            employeeId: reqRow.requestedByEmployeeId,
            quantity: input.returnedQty,
            referenceNo: taskRow?.taskNumber ?? reqRow.taskId,
            reason: input.remarks || `Unused material returned from ${taskRow?.taskNumber ?? 'task'}`,
          },
          actorUserId,
        );
        returnMovementId = returnMov!.id;
      }

      const settledStatus = totalAccounted >= issued - 0.001 ? 'closed' : 'partially_returned';
      const [updated] = await tx
        .update(taskMaterialRequests)
        .set({
          consumedQty: nextConsumed.toFixed(2),
          returnedQty: nextReturned.toFixed(2),
          damagedQty: nextDamaged.toFixed(2),
          status: settledStatus,
          returnMovementId,
          remarks: input.remarks ?? reqRow.remarks,
          updatedAt: new Date(),
        })
        .where(eq(taskMaterialRequests.id, requestId))
        .returning();

      return updated!;
    });
  },

  async listRecurringRules() {
    const db = getDb();
    const rows = await db
      .select({
        rule: taskRecurringRules,
        customerName: customers.companyName,
        siteName: sites.siteName,
        amcContractNumber: amcContracts.contractNumber,
        empName: employees.fullName,
      })
      .from(taskRecurringRules)
      .leftJoin(customers, eq(taskRecurringRules.customerId, customers.id))
      .leftJoin(sites, eq(taskRecurringRules.siteId, sites.id))
      .leftJoin(amcContracts, eq(taskRecurringRules.amcContractId, amcContracts.id))
      .leftJoin(employees, eq(taskRecurringRules.assignedEmployeeId, employees.id))
      .orderBy(asc(taskRecurringRules.nextRunDate));

    return rows.map((r) => ({
      id: r.rule.id,
      title: r.rule.title,
      description: r.rule.description,
      taskCategory: r.rule.taskCategory,
      taskType: r.rule.taskType,
      priority: r.rule.priority,
      frequency: r.rule.frequency,
      intervalDays: r.rule.intervalDays,
      startDate: r.rule.startDate,
      endDate: r.rule.endDate,
      nextRunDate: r.rule.nextRunDate,
      lastRunAt: r.rule.lastRunAt ? r.rule.lastRunAt.toISOString() : null,
      customerName: r.customerName ?? null,
      siteName: r.siteName ?? null,
      amcContractNumber: r.amcContractNumber ?? null,
      assignedEmployeeName: r.empName ?? null,
      isActive: r.rule.isActive,
    }));
  },

  async createRecurringRule(input: CreateRecurringTaskRuleInput, actorUserId: string) {
    const db = getDb();
    const [created] = await db
      .insert(taskRecurringRules)
      .values({
        title: input.title,
        description: input.description || null,
        taskCategory: input.taskCategory,
        taskType: input.taskType,
        priority: input.priority,
        frequency: input.frequency,
        intervalDays: input.intervalDays ?? null,
        startDate: input.startDate,
        endDate: input.endDate || null,
        nextRunDate: input.startDate,
        departmentId: input.departmentId || null,
        customerId: input.customerId || null,
        siteId: input.siteId || null,
        elevatorId: input.elevatorId || null,
        amcContractId: input.amcContractId || null,
        assignedEmployeeId: input.assignedEmployeeId || null,
        teamId: input.teamId || null,
        isActive: input.isActive,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();
    return created!;
  },

  async generateDueRecurringAndAmcTasks(
    actorUserId: string | null = null,
  ): Promise<{ generatedCount: number }> {
    const db = getDb();
    const todayStr = getIstTodayIsoDate();
    let generatedCount = 0;

    await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(74001)`);

      // 1. Recurring task rules due on or before today
      const dueRules = await tx
        .select()
        .from(taskRecurringRules)
        .where(
          and(
            eq(taskRecurringRules.isActive, true),
            lte(taskRecurringRules.nextRunDate, todayStr),
          ),
        );

      for (const rule of dueRules) {
        if (rule.endDate && rule.nextRunDate > rule.endDate) continue;

        if (rule.amcContractId) {
          const [contract] = await tx
            .select({ status: amcContracts.status })
            .from(amcContracts)
            .where(and(eq(amcContracts.id, rule.amcContractId), isNull(amcContracts.deletedAt)))
            .limit(1);
          if (!contract || contract.status !== 'active') continue;
        }

        const [existingDup] = await tx
          .select({ id: tasks.id })
          .from(tasks)
          .where(
            and(
              eq(tasks.recurringRuleId, rule.id),
              eq(tasks.dueDate, rule.nextRunDate),
              isNull(tasks.deletedAt),
            ),
          )
          .limit(1);

        if (!existingDup) {
          const taskNumber = await generateNextTaskNumber(tx);
          const status: TaskStatus = rule.assignedEmployeeId ? 'assigned' : 'new';
          const [created] = await tx
            .insert(tasks)
            .values({
              taskNumber,
              title: rule.title,
              description: rule.description,
              taskCategory: rule.taskCategory,
              taskType: rule.taskType,
              priority: rule.priority,
              status,
              source: rule.amcContractId ? 'amc_schedule' : 'recurring_task',
              departmentId: rule.departmentId,
              customerId: rule.customerId,
              siteId: rule.siteId,
              elevatorId: rule.elevatorId,
              amcContractId: rule.amcContractId,
              teamId: rule.teamId,
              teamLeaderEmployeeId: rule.assignedEmployeeId,
              dueDate: rule.nextRunDate,
              scheduledVisitDate: rule.nextRunDate,
              recurringRuleId: rule.id,
              createdBy: actorUserId,
              updatedBy: actorUserId,
            })
            .returning({ id: tasks.id });

          if (rule.assignedEmployeeId) {
            await tx.insert(taskAssignments).values({
              taskId: created!.id,
              employeeId: rule.assignedEmployeeId,
              role: 'lead',
              isPrimary: true,
              assignedBy: actorUserId,
            });
          }

          await tx.insert(taskStatusHistory).values({
            taskId: created!.id,
            fromStatus: null,
            toStatus: status,
            remarks: 'Generated from recurring schedule rule',
            changedByUserId: actorUserId,
          });
          await instantiateTaskChecklistInTx(tx, created!.id, rule.taskType);
          generatedCount += 1;
        }

        const nextRunDate = computeNextRecurrenceDate(
          rule.nextRunDate,
          rule.frequency,
          rule.intervalDays,
        );
        await tx
          .update(taskRecurringRules)
          .set({ nextRunDate, lastRunAt: new Date(), updatedAt: new Date() })
          .where(eq(taskRecurringRules.id, rule.id));
      }

      // 2. Scheduled AMC visits on active contracts within next 7 days that do not yet have a task
      const horizonDate = new Date(Date.now() + (330 * 60_000 + 7 * 86_400_000))
        .toISOString()
        .slice(0, 10);

      const dueAmcVisits = await tx
        .select({
          visit: amcVisits,
          contractNumber: amcContracts.contractNumber,
          customerId: amcContracts.customerId,
          siteId: amcContracts.siteId,
          siteName: sites.siteName,
          siteAddress: sites.address,
        })
        .from(amcVisits)
        .innerJoin(amcContracts, eq(amcVisits.amcContractId, amcContracts.id))
        .innerJoin(sites, eq(amcContracts.siteId, sites.id))
        .where(
          and(
            eq(amcContracts.status, 'active'),
            isNull(amcContracts.deletedAt),
            isNull(amcVisits.linkedTaskId),
            inArray(amcVisits.status, ['scheduled', 'rescheduled']),
            lte(amcVisits.scheduledDate, horizonDate),
          ),
        );

      for (const item of dueAmcVisits) {
        const [existingVisitTask] = await tx
          .select({ id: tasks.id })
          .from(tasks)
          .where(and(eq(tasks.amcVisitId, item.visit.id), isNull(tasks.deletedAt)))
          .limit(1);
        if (existingVisitTask) continue;

        const taskNumber = await generateNextTaskNumber(tx);
        const status: TaskStatus = item.visit.assignedEmployeeId ? 'assigned' : 'new';
        const now = new Date();
        const [created] = await tx
          .insert(tasks)
          .values({
            taskNumber,
            title: `AMC Visit — ${item.contractNumber} (${item.siteName})`,
            description: item.visit.remarks || 'Scheduled Preventive Maintenance AMC Visit',
            taskCategory: 'field_service',
            taskType: 'amc_service',
            priority: 'normal',
            status,
            source: 'amc_schedule',
            customerId: item.customerId,
            siteId: item.siteId,
            siteName: item.siteName,
            siteAddress: item.siteAddress,
            elevatorId: item.visit.elevatorId,
            amcContractId: item.visit.amcContractId,
            amcVisitId: item.visit.id,
            teamLeaderEmployeeId: item.visit.assignedEmployeeId,
            dueDate: item.visit.scheduledDate,
            scheduledVisitDate: item.visit.scheduledDate,
            firstAssignedAt: item.visit.assignedEmployeeId ? now : null,
            createdBy: actorUserId,
            updatedBy: actorUserId,
          })
          .returning({ id: tasks.id });

        await tx
          .update(amcVisits)
          .set({
            linkedTaskId: created!.id,
            updatedBy: actorUserId,
            updatedAt: now,
          })
          .where(eq(amcVisits.id, item.visit.id));

        if (item.visit.assignedEmployeeId) {
          await tx.insert(taskAssignments).values({
            taskId: created!.id,
            employeeId: item.visit.assignedEmployeeId,
            role: 'lead',
            isPrimary: true,
            assignedBy: actorUserId,
          });
          await tx.insert(taskSchedules).values({
            taskId: created!.id,
            scheduledDate: item.visit.scheduledDate,
            employeeId: item.visit.assignedEmployeeId,
            dispatchStatus: 'scheduled',
            createdByUserId: actorUserId,
          });
        }

        await tx.insert(taskStatusHistory).values({
          taskId: created!.id,
          fromStatus: null,
          toStatus: status,
          remarks: `Auto-generated from AMC contract ${item.contractNumber}`,
          changedByUserId: actorUserId,
        });
        await instantiateTaskChecklistInTx(tx, created!.id, 'amc_service');
        generatedCount += 1;
      }
    });

    return { generatedCount };
  },

  async listComplaints(scope?: TaskAccessScope) {
    const db = getDb();
    const isComplaintAdmin =
      !scope ||
      scope.isFullTaskAdmin ||
      scope.roleCodes.includes('customer_care') ||
      scope.roleCodes.includes('sales_manager') ||
      scope.roleCodes.includes('readonly_user');

    const conds: SQL[] = [];
    if (!isComplaintAdmin && scope) {
      const visibleEmployeeIds = Array.from(
        new Set([scope.ownEmployeeId, ...(scope.isDepartmentManager ? scope.teamEmployeeIds : [])].filter(
          (id): id is string => Boolean(id),
        )),
      );
      const scopeOr: SQL[] = [
        eq(serviceComplaints.createdBy, scope.userId),
        eq(tasks.createdBy, scope.userId),
      ];
      if (visibleEmployeeIds.length > 0) {
        scopeOr.push(
          sql`EXISTS (SELECT 1 FROM ${taskAssignments} ta WHERE ta.task_id = ${serviceComplaints.linkedTaskId} AND ta.employee_id IN (${sql.join(visibleEmployeeIds.map((id) => sql`${id}`), sql`, `)}))`,
        );
      }
      if (scope.isDepartmentManager && scope.managedDepartmentIds.length > 0) {
        scopeOr.push(inArray(tasks.departmentId, scope.managedDepartmentIds));
      }
      conds.push(or(...scopeOr)!);
    }

    const baseQuery = db
      .select({
        complaint: serviceComplaints,
        customerName: customers.companyName,
        siteName: sites.siteName,
        elevatorName: elevators.elevatorName,
        linkedTaskNumber: tasks.taskNumber,
        amcContractNumber: amcContracts.contractNumber,
      })
      .from(serviceComplaints)
      .innerJoin(customers, eq(serviceComplaints.customerId, customers.id))
      .innerJoin(sites, eq(serviceComplaints.siteId, sites.id))
      .leftJoin(elevators, eq(serviceComplaints.elevatorId, elevators.id))
      .leftJoin(tasks, eq(serviceComplaints.linkedTaskId, tasks.id))
      .leftJoin(amcContracts, eq(serviceComplaints.amcContractId, amcContracts.id));

    const rows = await (conds.length > 0 ? baseQuery.where(and(...conds)) : baseQuery)
      .orderBy(desc(serviceComplaints.reportedAt))
      .limit(200);

    return rows.map((r) => ({
      id: r.complaint.id,
      complaintNumber: r.complaint.complaintNumber,
      customerId: r.complaint.customerId,
      customerName: r.customerName,
      siteId: r.complaint.siteId,
      siteName: r.siteName,
      elevatorId: r.complaint.elevatorId,
      elevatorName: r.elevatorName ?? null,
      amcContractId: r.complaint.amcContractId ?? null,
      amcContractNumber: r.amcContractNumber ?? null,
      amcCoverageOutcome: r.complaint.amcCoverageOutcome ?? null,
      severity: r.complaint.severity,
      reportedByName: r.complaint.reportedByName,
      reportedByPhone: r.complaint.reportedByPhone,
      complaintTitle: r.complaint.complaintTitle,
      description: r.complaint.description,
      reportedAt: r.complaint.reportedAt.toISOString(),
      status: r.complaint.status,
      linkedTaskId: r.complaint.linkedTaskId,
      linkedTaskNumber: r.linkedTaskNumber ?? null,
      resolutionSummary: r.complaint.resolutionSummary,
    }));
  },

  async createComplaint(input: CreateServiceComplaintInput, actorUserId: string) {
    const db = getDb();
    const coverage = await amcOpsRepository.checkComplaintCoverage({
      customerId: input.customerId,
      siteId: input.siteId,
      elevatorId: input.elevatorId || null,
      incidentDate: getIstTodayIsoDate(),
    });
    const resolvedAmcContractId = input.amcContractId || coverage.amcContractId || null;

    return db.transaction(async (tx) => {
      const [maxRow] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(serviceComplaints);
      const complaintNumber = `CMP-${String((maxRow?.count ?? 0) + 1).padStart(4, '0')}`;

      const [siteRow] = await tx
        .select({ siteName: sites.siteName, address: sites.address })
        .from(sites)
        .where(eq(sites.id, input.siteId))
        .limit(1);

      const [complaint] = await tx
        .insert(serviceComplaints)
        .values({
          complaintNumber,
          customerId: input.customerId,
          siteId: input.siteId,
          elevatorId: input.elevatorId || null,
          amcContractId: resolvedAmcContractId,
          amcCoverageOutcome: coverage.outcome,
          severity: input.severity,
          reportedByName: input.reportedByName,
          reportedByPhone: input.reportedByPhone,
          complaintTitle: input.complaintTitle,
          description: input.description,
          status: input.autoCreateEmergencyTask ? 'task_created' : 'open',
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();

      let linkedTaskId: string | null = null;
      if (input.autoCreateEmergencyTask) {
        const taskNumber = await generateNextTaskNumber(tx);
        const isEmergency = input.severity === 'emergency' || input.severity === 'urgent';
        const status: TaskStatus = input.assignedEmployeeId ? 'assigned' : 'new';
        const [task] = await tx
          .insert(tasks)
          .values({
            taskNumber,
            title: `${isEmergency ? 'EMERGENCY: ' : ''}${input.complaintTitle}`,
            description: input.description,
            taskCategory: 'field_service',
            taskType: isEmergency ? 'emergency_breakdown' : 'breakdown_repair',
            priority: input.severity,
            status,
            source: 'customer_complaint',
            customerId: input.customerId,
            siteId: input.siteId,
            siteName: siteRow?.siteName ?? null,
            siteAddress: siteRow?.address ?? null,
            contactPerson: input.reportedByName,
            contactPhone: input.reportedByPhone,
            elevatorId: input.elevatorId || null,
            amcContractId: resolvedAmcContractId,
            complaintId: complaint!.id,
            teamLeaderEmployeeId: input.assignedEmployeeId || null,
            dueDate: getIstTodayIsoDate(),
            scheduledVisitDate: getIstTodayIsoDate(),
            isEmergency,
            slaResponseMinutes: isEmergency ? 30 : 120,
            slaResolutionMinutes: isEmergency ? 240 : 480,
            firstAssignedAt: input.assignedEmployeeId ? new Date() : null,
            createdBy: actorUserId,
            updatedBy: actorUserId,
          })
          .returning({ id: tasks.id });

        linkedTaskId = task!.id;

        if (input.assignedEmployeeId) {
          await tx.insert(taskAssignments).values({
            taskId: linkedTaskId,
            employeeId: input.assignedEmployeeId,
            role: 'lead',
            isPrimary: true,
            assignedBy: actorUserId,
          });
        }
        await tx.insert(taskStatusHistory).values({
          taskId: linkedTaskId,
          fromStatus: null,
          toStatus: status,
          remarks: `Created from customer complaint ${complaintNumber}`,
          changedByUserId: actorUserId,
        });
        await instantiateTaskChecklistInTx(
          tx,
          linkedTaskId,
          isEmergency ? 'emergency_breakdown' : 'breakdown_repair',
        );

        await tx
          .update(serviceComplaints)
          .set({ linkedTaskId })
          .where(eq(serviceComplaints.id, complaint!.id));
      }

      return { complaint: complaint!, linkedTaskId };
    });
  },

  async updateComplaint(complaintId: string, input: UpdateServiceComplaintInput, actorUserId: string) {
    const db = getDb();
    const [updated] = await db
      .update(serviceComplaints)
      .set({
        ...(input.severity ? { severity: input.severity } : {}),
        ...(input.status ? { status: input.status } : {}),
        ...(input.resolutionSummary !== undefined
          ? { resolutionSummary: input.resolutionSummary || null }
          : {}),
        ...(input.status === 'resolved' || input.status === 'closed'
          ? { resolvedAt: new Date() }
          : {}),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(serviceComplaints.id, complaintId))
      .returning();
    if (!updated) throw new NotFoundError('Service complaint not found.');
    return updated;
  },

  async escalateTask(taskId: string, reason: string, actorUserId: string) {
    const db = getDb();
    const [updated] = await db
      .update(tasks)
      .set({
        isEmergency: true,
        priority: 'emergency',
        escalationLevel: sql`${tasks.escalationLevel} + 1`,
        escalatedAt: new Date(),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(and(eq(tasks.id, taskId), isNull(tasks.deletedAt)))
      .returning({ id: tasks.id, escalationLevel: tasks.escalationLevel, taskNumber: tasks.taskNumber });
    if (!updated) throw new NotFoundError('Task not found.');
    return { ...updated, reason };
  },
};
