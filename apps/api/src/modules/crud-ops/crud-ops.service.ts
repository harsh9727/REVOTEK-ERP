import { and, eq, isNull, sql } from 'drizzle-orm';
import type {
  UpdateAmcContractInput,
  UpdateCustomerContactInput,
  UpdateCustomerInput,
  UpdateElevatorInput,
  UpdateExpenseCategoryInput,
  UpdateExpenseInput,
  UpdateFollowUpInput,
  UpdateHolidayInput,
  UpdateInventoryItemInput,
  UpdateItemCategoryInput,
  UpdateLeadInput,
  UpdateLeadSourceInput,
  UpdateLeaveTypeInput,
  UpdatePurchaseOrderInput,
  UpdatePurchaseRequestInput,
  UpdateServiceHistoryInput,
  UpdateSiteInput,
  UpdateSkillInput,
  UpdateSupplierInput,
  CreateTrainingProgramInput,
  UpdateUnitInput,
  UpdateWarehouseInput,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  amcContracts,
  amcVisits,
  approvalWorkflows,
  attendanceRecords,
  candidateInterviews,
  commercialDocuments,
  customerContacts,
  customers,
  elevators,
  elevatorServiceHistory,
  employeeAssetAllocations,
  employeeDocuments,
  employeeExits,
  employees,
  employeeSkills,
  expenseCategories,
  expenses,
  goodsReceipts,
  holidays,
  itemCategories,
  items,
  leadFollowUps,
  leads,
  leadSources,
  leaveBalances,
  leaveRequests,
  leaveTypes,
  payrollItems,
  payrollRuns,
  performanceGoals,
  performanceReviews,
  purchaseOrders,
  purchaseRequests,
  recruitmentCandidates,
  recruitmentJobs,
  shiftChangeRequests,
  shifts,
  sites,
  skills,
  stockBalances,
  stockMovements,
  supplierInvoices,
  supplierPayments,
  suppliers,
  trainingEnrollments,
  trainingPrograms,
  units,
  warehouses,
} from '../../db/schema/index.js';
import { BadRequestError, ConflictError, NotFoundError, ValidationError } from '../../shared/errors/app-error.js';
import {
  assertAmcContractDeletable,
  assertEmployeeDeletable,
  assertExpenseEditableOrDeletable,
  assertInventoryItemDeletable,
  assertLeaveRequestDeletable,
  assertPayrollRunDeletable,
  assertPerformanceReviewDeletable,
  assertPurchaseOrderDeletable,
} from '../../shared/guards/crud-guards.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.context.js';
import {
  assertCanAccessCrmRecord,
  recordCrmAuditEntry,
  resolveCrmAccessScope,
} from '../crm/crm.scope.js';
import {
  assertCanAccessCustomerId,
  assertCanAccessCustomerRecord,
  recordCustomerActivity,
  resolveCustomerAccessScope,
} from '../customers/customers.scope.js';
import { assertCanAccessCommercialDocument } from '../documents/documents.service.js';
import { assertReadableEmployee, assertSelfOrHr, resolveHrAccessScope } from '../hr/hr.scope.js';

export interface CrudActorMeta {
  actorUserId: string;
  ipAddress: string | null;
  requestId: string;
  auth?: AuthContext;
}

export const crudOpsService = {
  // -------- HR Safe Delete & Edits --------
  async safeDeleteEmployee(employeeId: string, meta: CrudActorMeta) {
    const db = getDb();
    const [emp] = await db.select().from(employees).where(eq(employees.id, employeeId)).limit(1);
    if (!emp || emp.deletedAt) throw new NotFoundError('Employee not found.');

    const [attCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(attendanceRecords)
      .where(eq(attendanceRecords.employeeId, employeeId));
    const [payCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(payrollItems)
      .where(eq(payrollItems.employeeId, employeeId));
    const [leaveCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(leaveRequests)
      .where(eq(leaveRequests.employeeId, employeeId));
    const [assetCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(employeeAssetAllocations)
      .where(eq(employeeAssetAllocations.employeeId, employeeId));

    assertEmployeeDeletable({
      attendanceCount: attCount?.count ?? 0,
      payrollCount: payCount?.count ?? 0,
      leaveCount: leaveCount?.count ?? 0,
      assetCount: assetCount?.count ?? 0,
    });

    const [archived] = await db
      .update(employees)
      .set({
        status: 'archived',
        deletedAt: new Date(),
        updatedBy: meta.actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(employees.id, employeeId))
      .returning();

    await recordAuditEvent({
      ...meta,
      action: 'hr.employee_delete',
      entityType: 'employee',
      entityId: employeeId,
      beforeData: { employeeCode: emp.employeeCode, status: emp.status },
      afterData: { deletedAt: archived?.deletedAt, status: 'archived' },
    });
    return { deleted: true, id: employeeId };
  },

  async softDeleteEmployeeDocument(documentId: string, meta: CrudActorMeta) {
    const db = getDb();
    const [doc] = await db
      .select()
      .from(employeeDocuments)
      .where(eq(employeeDocuments.id, documentId))
      .limit(1);
    if (!doc || doc.deletedAt) throw new NotFoundError('Employee document not found.');

    await db
      .update(employeeDocuments)
      .set({ deletedAt: new Date(), updatedBy: meta.actorUserId, updatedAt: new Date() })
      .where(eq(employeeDocuments.id, documentId));

    await recordAuditEvent({
      ...meta,
      action: 'hr.document_delete',
      entityType: 'employee_document',
      entityId: documentId,
      beforeData: { title: doc.title, documentType: doc.documentType, employeeId: doc.employeeId },
      afterData: { softDeleted: true },
    });
    return { deleted: true, id: documentId };
  },

  async updateSkill(skillId: string, input: UpdateSkillInput, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db.select().from(skills).where(eq(skills.id, skillId)).limit(1);
    if (!existing) throw new NotFoundError('Skill not found.');
    const [updated] = await db
      .update(skills)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.category !== undefined ? { category: input.category } : {}),
        ...(input.description !== undefined ? { description: input.description || null } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        updatedBy: meta.actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(skills.id, skillId))
      .returning();
    await recordAuditEvent({
      ...meta,
      action: 'hr.skill_update',
      entityType: 'skill',
      entityId: skillId,
      beforeData: existing,
      afterData: updated,
    });
    return updated;
  },

  async safeDeleteSkill(skillId: string, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db.select().from(skills).where(eq(skills.id, skillId)).limit(1);
    if (!existing) throw new NotFoundError('Skill not found.');

    const [empSkillCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(employeeSkills)
      .where(eq(employeeSkills.skillId, skillId));
    const [progCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(trainingPrograms)
      .where(eq(trainingPrograms.skillId, skillId));

    if ((empSkillCount?.count ?? 0) > 0 || (progCount?.count ?? 0) > 0) {
      throw new ConflictError(
        `Skill '${existing.name}' is assigned to employees or training programs and cannot be deleted. Deactivate it instead.`,
      );
    }
    await db.delete(skills).where(eq(skills.id, skillId));
    await recordAuditEvent({
      ...meta,
      action: 'hr.skill_delete',
      entityType: 'skill',
      entityId: skillId,
      beforeData: existing,
    });
    return { deleted: true, id: skillId };
  },

  async updateTrainingProgram(
    programId: string,
    input: Partial<CreateTrainingProgramInput>,
    meta: CrudActorMeta,
  ) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(trainingPrograms)
      .where(eq(trainingPrograms.id, programId))
      .limit(1);
    if (!existing) throw new NotFoundError('Training program not found.');
    const [updated] = await db
      .update(trainingPrograms)
      .set({
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.trainerName !== undefined ? { trainerName: input.trainerName } : {}),
        ...(input.scheduledDate !== undefined ? { scheduledDate: input.scheduledDate } : {}),
        ...(input.durationHours !== undefined
          ? { durationHours: String(input.durationHours) }
          : {}),
        ...(input.location !== undefined ? { location: input.location || null } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.description !== undefined ? { description: input.description || null } : {}),
        updatedBy: meta.actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(trainingPrograms.id, programId))
      .returning();
    await recordAuditEvent({
      ...meta,
      action: 'hr.training_program_update',
      entityType: 'training_program',
      entityId: programId,
      beforeData: existing,
      afterData: updated,
    });
    return updated;
  },

  async safeDeleteTrainingProgram(programId: string, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(trainingPrograms)
      .where(eq(trainingPrograms.id, programId))
      .limit(1);
    if (!existing) throw new NotFoundError('Training program not found.');
    const [enrCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(trainingEnrollments)
      .where(eq(trainingEnrollments.programId, programId));
    if ((enrCount?.count ?? 0) > 0) {
      throw new ConflictError(
        `Training program '${existing.title}' has enrolled employees and cannot be deleted. Mark it cancelled instead.`,
      );
    }
    await db.delete(trainingPrograms).where(eq(trainingPrograms.id, programId));
    await recordAuditEvent({
      ...meta,
      action: 'hr.training_program_delete',
      entityType: 'training_program',
      entityId: programId,
      beforeData: existing,
    });
    return { deleted: true, id: programId };
  },

  async safeDeletePerformanceReview(reviewId: string, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(performanceReviews)
      .where(eq(performanceReviews.id, reviewId))
      .limit(1);
    if (!existing) throw new NotFoundError('Performance review not found.');
    assertPerformanceReviewDeletable(existing.status);
    await db.delete(performanceReviews).where(eq(performanceReviews.id, reviewId));
    await recordAuditEvent({
      ...meta,
      action: 'hr.performance_review_delete',
      entityType: 'performance_review',
      entityId: reviewId,
      beforeData: existing,
    });
    return { deleted: true, id: reviewId };
  },

  async safeDeletePerformanceGoal(goalId: string, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(performanceGoals)
      .where(eq(performanceGoals.id, goalId))
      .limit(1);
    if (!existing) throw new NotFoundError('Performance goal not found.');
    await db.delete(performanceGoals).where(eq(performanceGoals.id, goalId));
    await recordAuditEvent({
      ...meta,
      action: 'hr.performance_goal_delete',
      entityType: 'performance_goal',
      entityId: goalId,
      beforeData: existing,
    });
    return { deleted: true, id: goalId };
  },

  async safeDeleteRecruitmentJob(jobId: string, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(recruitmentJobs)
      .where(eq(recruitmentJobs.id, jobId))
      .limit(1);
    if (!existing) throw new NotFoundError('Job opening not found.');
    const [candCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(recruitmentCandidates)
      .where(eq(recruitmentCandidates.jobId, jobId));
    if ((candCount?.count ?? 0) > 0) {
      throw new ConflictError(
        `Job opening '${existing.title}' has ${candCount?.count} candidate application(s) and cannot be deleted. Close the job opening instead.`,
      );
    }
    await db.delete(recruitmentJobs).where(eq(recruitmentJobs.id, jobId));
    await recordAuditEvent({
      ...meta,
      action: 'hr.recruitment_job_delete',
      entityType: 'recruitment_job',
      entityId: jobId,
      beforeData: existing,
    });
    return { deleted: true, id: jobId };
  },

  async safeDeleteCandidate(candidateId: string, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(recruitmentCandidates)
      .where(eq(recruitmentCandidates.id, candidateId))
      .limit(1);
    if (!existing) throw new NotFoundError('Candidate not found.');
    if (existing.linkedEmployeeId) {
      throw new ConflictError(
        'Candidate has already been converted to an employee and cannot be deleted.',
      );
    }
    const [ivCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(candidateInterviews)
      .where(eq(candidateInterviews.candidateId, candidateId));
    if ((ivCount?.count ?? 0) > 0) {
      throw new ConflictError(
        'Candidate has recorded interviews and cannot be deleted. Update stage to rejected instead.',
      );
    }
    await db.delete(recruitmentCandidates).where(eq(recruitmentCandidates.id, candidateId));
    await recordAuditEvent({
      ...meta,
      action: 'hr.candidate_delete',
      entityType: 'recruitment_candidate',
      entityId: candidateId,
      beforeData: existing,
    });
    return { deleted: true, id: candidateId };
  },

  async safeDeleteEmployeeExit(exitId: string, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(employeeExits)
      .where(eq(employeeExits.id, exitId))
      .limit(1);
    if (!existing) throw new NotFoundError('Exit record not found.');
    if (meta.auth) {
      const scope = await resolveHrAccessScope(meta.auth);
      assertSelfOrHr(scope, existing.employeeId);
    }
    if (existing.status !== 'submitted' && existing.status !== 'withdrawn') {
      throw new ConflictError(
        `Exit request in '${existing.status}' status cannot be deleted to preserve separation history.`,
      );
    }
    await db.delete(employeeExits).where(eq(employeeExits.id, exitId));
    await recordAuditEvent({
      ...meta,
      action: 'hr.exit_delete',
      entityType: 'employee_exit',
      entityId: exitId,
      beforeData: existing,
    });
    return { deleted: true, id: exitId };
  },

  // -------- Attendance & Leave Edits & Safe Deletes --------
  async updateHoliday(holidayId: string, input: UpdateHolidayInput, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db.select().from(holidays).where(eq(holidays.id, holidayId)).limit(1);
    if (!existing) throw new NotFoundError('Holiday not found.');
    const [updated] = await db
      .update(holidays)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.holidayDate !== undefined ? { holidayDate: input.holidayDate } : {}),
        ...(input.departmentId !== undefined ? { departmentId: input.departmentId || null } : {}),
        ...(input.holidayType !== undefined ? { holidayType: input.holidayType } : {}),
        ...(input.isOptional !== undefined ? { isOptional: input.isOptional } : {}),
        ...(input.description !== undefined ? { description: input.description || null } : {}),
        updatedBy: meta.actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(holidays.id, holidayId))
      .returning();
    await recordAuditEvent({
      ...meta,
      action: 'attendance.holiday_update',
      entityType: 'holiday',
      entityId: holidayId,
      beforeData: existing,
      afterData: updated,
    });
    return updated;
  },

  async safeDeleteHoliday(holidayId: string, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db.select().from(holidays).where(eq(holidays.id, holidayId)).limit(1);
    if (!existing) throw new NotFoundError('Holiday not found.');
    await db.delete(holidays).where(eq(holidays.id, holidayId));
    await recordAuditEvent({
      ...meta,
      action: 'attendance.holiday_delete',
      entityType: 'holiday',
      entityId: holidayId,
      beforeData: existing,
    });
    return { deleted: true, id: holidayId };
  },

  async updateLeaveType(leaveTypeId: string, input: UpdateLeaveTypeInput, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(leaveTypes)
      .where(eq(leaveTypes.id, leaveTypeId))
      .limit(1);
    if (!existing) throw new NotFoundError('Leave type not found.');
    const [updated] = await db
      .update(leaveTypes)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.annualQuotaDays !== undefined ? { annualQuotaDays: input.annualQuotaDays } : {}),
        ...(input.isPaid !== undefined ? { isPaid: input.isPaid } : {}),
        ...(input.allowHalfDay !== undefined ? { allowHalfDay: input.allowHalfDay } : {}),
        ...(input.requiresDocument !== undefined
          ? { requiresDocument: input.requiresDocument }
          : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        updatedBy: meta.actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(leaveTypes.id, leaveTypeId))
      .returning();
    await recordAuditEvent({
      ...meta,
      action: 'leave.type_update',
      entityType: 'leave_type',
      entityId: leaveTypeId,
      beforeData: existing,
      afterData: updated,
    });
    return updated;
  },

  async safeDeleteLeaveType(leaveTypeId: string, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(leaveTypes)
      .where(eq(leaveTypes.id, leaveTypeId))
      .limit(1);
    if (!existing) throw new NotFoundError('Leave type not found.');
    const [reqCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(leaveRequests)
      .where(eq(leaveRequests.leaveTypeId, leaveTypeId));
    const [balCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(leaveBalances)
      .where(eq(leaveBalances.leaveTypeId, leaveTypeId));
    if ((reqCount?.count ?? 0) > 0 || (balCount?.count ?? 0) > 0) {
      throw new ConflictError(
        `Leave type '${existing.name}' has linked leave balances or requests and cannot be deleted. Please deactivate it instead.`,
      );
    }
    await db.delete(leaveTypes).where(eq(leaveTypes.id, leaveTypeId));
    await recordAuditEvent({
      ...meta,
      action: 'leave.type_delete',
      entityType: 'leave_type',
      entityId: leaveTypeId,
      beforeData: existing,
    });
    return { deleted: true, id: leaveTypeId };
  },

  async safeDeleteShift(shiftId: string, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db.select().from(shifts).where(eq(shifts.id, shiftId)).limit(1);
    if (!existing) throw new NotFoundError('Shift not found.');
    const [attCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(attendanceRecords)
      .where(eq(attendanceRecords.shiftId, shiftId));
    const [empCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(employees)
      .where(eq(employees.assignedShiftId, shiftId));
    const [scrCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(shiftChangeRequests)
      .where(eq(shiftChangeRequests.requestedShiftId, shiftId));
    if (
      (attCount?.count ?? 0) > 0 ||
      (empCount?.count ?? 0) > 0 ||
      (scrCount?.count ?? 0) > 0
    ) {
      throw new ConflictError(
        `Shift '${existing.name}' is referenced by employees or attendance history and cannot be deleted. Deactivate it instead.`,
      );
    }
    await db.delete(shifts).where(eq(shifts.id, shiftId));
    await recordAuditEvent({
      ...meta,
      action: 'attendance.shift_delete',
      entityType: 'shift',
      entityId: shiftId,
      beforeData: existing,
    });
    return { deleted: true, id: shiftId };
  },

  async safeDeleteLeaveRequest(requestId: string, meta: CrudActorMeta, auth: AuthContext) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(leaveRequests)
      .where(eq(leaveRequests.id, requestId))
      .limit(1);
    if (!existing) throw new NotFoundError('Leave request not found.');
    const scope = await resolveHrAccessScope(auth);
    assertSelfOrHr(scope, existing.employeeId);
    assertLeaveRequestDeletable(existing.status);
    await db.delete(leaveRequests).where(eq(leaveRequests.id, requestId));
    await recordAuditEvent({
      ...meta,
      action: 'leave.request_delete',
      entityType: 'leave_request',
      entityId: requestId,
      beforeData: existing,
    });
    return { deleted: true, id: requestId };
  },

  async getAttendanceRecordById(recordId: string, auth: AuthContext) {
    const db = getDb();
    const [row] = await db
      .select()
      .from(attendanceRecords)
      .where(eq(attendanceRecords.id, recordId))
      .limit(1);
    if (!row) throw new NotFoundError('Attendance record not found.');
    const scope = await resolveHrAccessScope(auth);
    assertReadableEmployee(scope, row.employeeId);
    return row;
  },

  async blockDeleteAttendanceRecord(): Promise<never> {
    throw new ConflictError(
      'Attendance records cannot be permanently deleted to preserve attendance and payroll history. Use Correction instead.',
    );
  },

  // -------- CRM --------
  async updateLeadSource(sourceId: string, input: UpdateLeadSourceInput, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db.select().from(leadSources).where(eq(leadSources.id, sourceId)).limit(1);
    if (!existing) throw new NotFoundError('Lead source not found.');
    const [updated] = await db
      .update(leadSources)
      .set({
        ...(input.code !== undefined ? { code: input.code } : {}),
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        updatedBy: meta.actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(leadSources.id, sourceId))
      .returning();
    await recordAuditEvent({
      ...meta,
      action: 'crm.source_update',
      entityType: 'lead_source',
      entityId: sourceId,
      beforeData: existing,
      afterData: updated,
    });
    return updated;
  },

  async safeDeleteLeadSource(sourceId: string, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db.select().from(leadSources).where(eq(leadSources.id, sourceId)).limit(1);
    if (!existing) throw new NotFoundError('Lead source not found.');
    const [leadCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(leads)
      .where(and(eq(leads.sourceId, sourceId), isNull(leads.deletedAt)));
    if ((leadCount?.count ?? 0) > 0) {
      throw new ConflictError(
        `Lead source '${existing.name}' is referenced by existing leads and cannot be deleted. Deactivate it instead.`,
      );
    }
    await db.delete(leadSources).where(eq(leadSources.id, sourceId));
    await recordAuditEvent({
      ...meta,
      action: 'crm.source_delete',
      entityType: 'lead_source',
      entityId: sourceId,
      beforeData: existing,
    });
    return { deleted: true, id: sourceId };
  },

  async getLeadById(leadId: string, auth?: AuthContext) {
    const db = getDb();
    const [row] = await db.select().from(leads).where(eq(leads.id, leadId)).limit(1);
    if (!row || row.deletedAt) throw new NotFoundError('Lead not found.');
    if (auth) {
      const scope = await resolveCrmAccessScope(auth);
      assertCanAccessCrmRecord(scope, row);
    }
    return row;
  },

  async updateLead(leadId: string, input: UpdateLeadInput, meta: CrudActorMeta) {
    const db = getDb();
    const existing = await this.getLeadById(leadId, meta.auth);
    if (input.stage !== undefined && input.stage !== existing.stage) {
      if (existing.convertedCustomerId && (input.stage === 'lost' || input.stage === 'not_interested')) {
        throw new ConflictError('Converted leads cannot be moved back to lost or not interested.');
      }
      if ((input.stage === 'lost' || input.stage === 'not_interested') && !existing.lostReason) {
        throw new ValidationError(
          'Use the lead stage transition endpoint with a lost reason when closing a lead as lost.',
        );
      }
    }
    const [updated] = await db
      .update(leads)
      .set({
        ...(input.leadDate !== undefined ? { leadDate: input.leadDate || null } : {}),
        ...(input.leadName !== undefined ? { leadName: input.leadName || null } : {}),
        ...(input.contactName !== undefined ? { contactName: input.contactName } : {}),
        ...(input.companyName !== undefined ? { companyName: input.companyName || null } : {}),
        ...(input.email !== undefined ? { email: input.email || null } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.alternatePhone !== undefined ? { alternatePhone: input.alternatePhone || null } : {}),
        ...(input.whatsappNumber !== undefined ? { whatsappNumber: input.whatsappNumber || null } : {}),
        ...(input.customerType !== undefined ? { customerType: input.customerType } : {}),
        ...(input.address !== undefined ? { address: input.address || null } : {}),
        ...(input.area !== undefined ? { area: input.area || null } : {}),
        ...(input.city !== undefined ? { city: input.city || null } : {}),
        ...(input.state !== undefined ? { state: input.state || null } : {}),
        ...(input.postalCode !== undefined ? { postalCode: input.postalCode || null } : {}),
        ...(input.buildingName !== undefined ? { buildingName: input.buildingName || null } : {}),
        ...(input.requirementType !== undefined ? { requirementType: input.requirementType } : {}),
        ...(input.interestedServiceId !== undefined
          ? { interestedServiceId: input.interestedServiceId || null }
          : {}),
        ...(input.elevatorCount !== undefined ? { elevatorCount: input.elevatorCount } : {}),
        ...(input.estimatedValue !== undefined
          ? { estimatedValue: input.estimatedValue.toFixed(2) }
          : {}),
        ...(input.expectedClosingDate !== undefined
          ? { expectedClosingDate: input.expectedClosingDate || null }
          : {}),
        ...(input.sourceId !== undefined ? { sourceId: input.sourceId || null } : {}),
        ...(input.assignedEmployeeId !== undefined
          ? { assignedEmployeeId: input.assignedEmployeeId || null }
          : {}),
        ...(input.departmentId !== undefined ? { departmentId: input.departmentId || null } : {}),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
        ...(input.stage !== undefined ? { stage: input.stage } : {}),
        ...(input.nextFollowUpDate !== undefined
          ? { nextFollowUpDate: input.nextFollowUpDate || null }
          : {}),
        ...(input.notes !== undefined ? { notes: input.notes || null } : {}),
        ...(input.internalRemarks !== undefined
          ? { internalRemarks: input.internalRemarks || null }
          : {}),
        updatedBy: meta.actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(leads.id, leadId))
      .returning();
    await recordAuditEvent({
      ...meta,
      action: 'crm.lead_update',
      entityType: 'lead',
      entityId: leadId,
      beforeData: existing,
      afterData: updated,
    });
    await recordCrmAuditEntry({
      entityType: 'lead',
      entityId: leadId,
      action: 'lead.updated',
      previousValue: { stage: existing.stage, assignedEmployeeId: existing.assignedEmployeeId },
      newValue: { stage: updated?.stage, assignedEmployeeId: updated?.assignedEmployeeId },
      remarks: 'Lead updated',
      actorUserId: meta.actorUserId,
      requestId: meta.requestId,
    });
    return updated;
  },

  async safeDeleteLead(leadId: string, meta: CrudActorMeta) {
    const db = getDb();
    const existing = await this.getLeadById(leadId, meta.auth);
    if (existing.convertedCustomerId) {
      throw new ConflictError(
        `Lead '${existing.leadNumber}' has already been converted to a customer and cannot be deleted.`,
      );
    }
    await db
      .update(leads)
      .set({ deletedAt: new Date(), updatedBy: meta.actorUserId, updatedAt: new Date() })
      .where(eq(leads.id, leadId));
    await recordAuditEvent({
      ...meta,
      action: 'crm.lead_delete',
      entityType: 'lead',
      entityId: leadId,
      beforeData: { leadNumber: existing.leadNumber, contactName: existing.contactName },
      afterData: { softDeleted: true },
    });
    return { deleted: true, id: leadId };
  },

  async updateFollowUp(followUpId: string, input: UpdateFollowUpInput, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(leadFollowUps)
      .where(eq(leadFollowUps.id, followUpId))
      .limit(1);
    if (!existing) throw new NotFoundError('Follow-up record not found.');
    if (meta.auth) {
      const crmScope = await resolveCrmAccessScope(meta.auth);
      const [parentLead] = existing.leadId
        ? await db
            .select({
              createdBy: leads.createdBy,
              assignedEmployeeId: leads.assignedEmployeeId,
            })
            .from(leads)
            .where(eq(leads.id, existing.leadId))
            .limit(1)
        : [undefined];
      assertCanAccessCrmRecord(crmScope, {
        createdBy: parentLead?.createdBy ?? existing.createdBy,
        assignedEmployeeId: parentLead?.assignedEmployeeId ?? existing.assignedEmployeeId,
      });
    }
    const [updated] = await db
      .update(leadFollowUps)
      .set({
        ...(input.followUpType !== undefined ? { followUpType: input.followUpType } : {}),
        ...(input.scheduledAt !== undefined ? { scheduledAt: new Date(input.scheduledAt) } : {}),
        ...(input.assignedEmployeeId !== undefined
          ? { assignedEmployeeId: input.assignedEmployeeId || null }
          : {}),
        ...(input.outcome !== undefined ? { outcome: input.outcome || null } : {}),
        ...(input.status !== undefined
          ? {
              status: input.status,
              completedAt: input.status === 'completed' ? new Date() : existing.completedAt,
            }
          : {}),
        updatedBy: meta.actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(leadFollowUps.id, followUpId))
      .returning();
    await recordAuditEvent({
      ...meta,
      action: 'crm.follow_up_update',
      entityType: 'lead_follow_up',
      entityId: followUpId,
      beforeData: existing,
      afterData: updated,
    });
    return updated;
  },

  async safeDeleteFollowUp(followUpId: string, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(leadFollowUps)
      .where(eq(leadFollowUps.id, followUpId))
      .limit(1);
    if (!existing) throw new NotFoundError('Follow-up record not found.');
    if (meta.auth) {
      const crmScope = await resolveCrmAccessScope(meta.auth);
      const [parentLead] = existing.leadId
        ? await db
            .select({
              createdBy: leads.createdBy,
              assignedEmployeeId: leads.assignedEmployeeId,
            })
            .from(leads)
            .where(eq(leads.id, existing.leadId))
            .limit(1)
        : [undefined];
      assertCanAccessCrmRecord(crmScope, {
        createdBy: parentLead?.createdBy ?? existing.createdBy,
        assignedEmployeeId: parentLead?.assignedEmployeeId ?? existing.assignedEmployeeId,
      });
    }
    await db.delete(leadFollowUps).where(eq(leadFollowUps.id, followUpId));
    await recordAuditEvent({
      ...meta,
      action: 'crm.follow_up_delete',
      entityType: 'lead_follow_up',
      entityId: followUpId,
      beforeData: existing,
    });
    return { deleted: true, id: followUpId };
  },

  // -------- Customers / Contacts / Sites / Elevators --------
  async getCustomerById(customerId: string, auth?: AuthContext) {
    const db = getDb();
    const [row] = await db.select().from(customers).where(eq(customers.id, customerId)).limit(1);
    if (!row || row.deletedAt) throw new NotFoundError('Customer not found.');
    if (auth) {
      const scope = await resolveCustomerAccessScope(auth);
      assertCanAccessCustomerRecord(scope, row);
      if (!scope.canViewTaxIdentity) {
        return {
          ...row,
          gstin: row.gstin ? `****${row.gstin.slice(-4)}` : null,
          pan: row.pan ? `****${row.pan.slice(-3)}` : null,
          businessRegDetails: row.businessRegDetails ? 'RESTRICTED' : null,
        };
      }
    }
    return row;
  },

  async updateCustomer(customerId: string, input: UpdateCustomerInput, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db.select().from(customers).where(eq(customers.id, customerId)).limit(1);
    if (!existing || existing.deletedAt) throw new NotFoundError('Customer not found.');
    if (meta.auth) {
      const scope = await resolveCustomerAccessScope(meta.auth);
      assertCanAccessCustomerRecord(scope, existing);
    }
    if (input.primaryPhone !== undefined && input.primaryPhone !== existing.primaryPhone) {
      const [dup] = await db
        .select({ id: customers.id })
        .from(customers)
        .where(and(eq(customers.primaryPhone, input.primaryPhone), isNull(customers.deletedAt)))
        .limit(1);
      if (dup && dup.id !== customerId) {
        throw new ConflictError('Another customer with this primary phone already exists.');
      }
    }
    const effectiveCommAddr =
      input.sameAsBillingAddress === true
        ? input.billingAddress !== undefined
          ? input.billingAddress || null
          : existing.billingAddress
        : input.communicationAddress !== undefined
          ? input.communicationAddress || null
          : undefined;

    const [updated] = await db
      .update(customers)
      .set({
        ...(input.companyName !== undefined ? { companyName: input.companyName } : {}),
        ...(input.customerType !== undefined ? { customerType: input.customerType } : {}),
        ...(input.customerCategory !== undefined ? { customerCategory: input.customerCategory || null } : {}),
        ...(input.customerStatus !== undefined ? { customerStatus: input.customerStatus } : {}),
        ...(input.registrationDate !== undefined ? { registrationDate: input.registrationDate || null } : {}),
        ...(input.contactPersonName !== undefined ? { contactPersonName: input.contactPersonName || null } : {}),
        ...(input.contactDesignation !== undefined ? { contactDesignation: input.contactDesignation || null } : {}),
        ...(input.gstin !== undefined ? { gstin: input.gstin || null } : {}),
        ...(input.pan !== undefined ? { pan: input.pan || null } : {}),
        ...(input.businessRegDetails !== undefined ? { businessRegDetails: input.businessRegDetails || null } : {}),
        ...(input.taxCategory !== undefined ? { taxCategory: input.taxCategory || null } : {}),
        ...(input.primaryPhone !== undefined ? { primaryPhone: input.primaryPhone } : {}),
        ...(input.alternatePhone !== undefined ? { alternatePhone: input.alternatePhone || null } : {}),
        ...(input.whatsappNumber !== undefined ? { whatsappNumber: input.whatsappNumber || null } : {}),
        ...(input.email !== undefined ? { email: input.email || null } : {}),
        ...(input.alternateEmail !== undefined ? { alternateEmail: input.alternateEmail || null } : {}),
        ...(input.preferredMethod !== undefined ? { preferredMethod: input.preferredMethod } : {}),
        ...(input.billingAddress !== undefined ? { billingAddress: input.billingAddress || null } : {}),
        ...(effectiveCommAddr !== undefined ? { communicationAddress: effectiveCommAddr } : {}),
        ...(input.sameAsBillingAddress !== undefined ? { sameAsBillingAddress: input.sameAsBillingAddress } : {}),
        ...(input.city !== undefined ? { city: input.city || null } : {}),
        ...(input.state !== undefined ? { state: input.state || null } : {}),
        ...(input.postalCode !== undefined ? { postalCode: input.postalCode || null } : {}),
        ...(input.country !== undefined ? { country: input.country || 'India' } : {}),
        ...(input.accountManagerEmployeeId !== undefined
          ? { accountManagerEmployeeId: input.accountManagerEmployeeId || null }
          : {}),
        ...(input.customerSource !== undefined ? { customerSource: input.customerSource || null } : {}),
        ...(input.notes !== undefined ? { notes: input.notes || null } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        updatedBy: meta.actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(customers.id, customerId))
      .returning();
    await recordAuditEvent({
      ...meta,
      action: 'customers.update',
      entityType: 'customer',
      entityId: customerId,
      beforeData: existing,
      afterData: updated,
    });
    await recordCustomerActivity({
      customerId,
      entityType: 'customer',
      entityId: customerId,
      action: 'customer.updated',
      remarks: 'Updated customer master details',
      actorUserId: meta.actorUserId,
    });
    return updated;
  },

  async safeDeleteCustomer(customerId: string, meta: CrudActorMeta) {
    const db = getDb();
    const existing = await this.getCustomerById(customerId, meta.auth);
    const [siteCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(sites)
      .where(and(eq(sites.customerId, customerId), isNull(sites.deletedAt)));
    const [amcCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(amcContracts)
      .where(and(eq(amcContracts.customerId, customerId), isNull(amcContracts.deletedAt)));
    const [docCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(commercialDocuments)
      .where(and(eq(commercialDocuments.customerId, customerId), isNull(commercialDocuments.deletedAt)));

    if ((siteCount?.count ?? 0) > 0 || (amcCount?.count ?? 0) > 0 || (docCount?.count ?? 0) > 0) {
      throw new ConflictError(
        `Customer '${existing.companyName}' cannot be deleted because linked sites, AMC contracts, or commercial documents exist. Deactivate the customer instead.`,
      );
    }

    await db
      .update(customers)
      .set({
        isActive: false,
        deletedAt: new Date(),
        updatedBy: meta.actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(customers.id, customerId));
    await recordAuditEvent({
      ...meta,
      action: 'customers.delete',
      entityType: 'customer',
      entityId: customerId,
      beforeData: { customerCode: existing.customerCode, companyName: existing.companyName },
      afterData: { softDeleted: true },
    });
    return { deleted: true, id: customerId };
  },

  async updateContact(contactId: string, input: UpdateCustomerContactInput, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(customerContacts)
      .where(eq(customerContacts.id, contactId))
      .limit(1);
    if (!existing) throw new NotFoundError('Customer contact not found.');
    const targetCustomerId = input.customerId ?? existing.customerId;
    if (meta.auth) {
      const custScope = await resolveCustomerAccessScope(meta.auth);
      await assertCanAccessCustomerId(custScope, existing.customerId);
      if (input.customerId && input.customerId !== existing.customerId) {
        await assertCanAccessCustomerId(custScope, input.customerId);
      }
    }
    const updated = await db.transaction(async (tx) => {
      if (input.isPrimary === true) {
        await tx
          .update(customerContacts)
          .set({ isPrimary: false, updatedBy: meta.actorUserId, updatedAt: new Date() })
          .where(eq(customerContacts.customerId, targetCustomerId));
      }
      const [row] = await tx
        .update(customerContacts)
        .set({
          ...(input.customerId !== undefined ? { customerId: input.customerId } : {}),
          ...(input.siteId !== undefined ? { siteId: input.siteId || null } : {}),
          ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
          ...(input.designation !== undefined ? { designation: input.designation || null } : {}),
          ...(input.department !== undefined ? { department: input.department || null } : {}),
          ...(input.phone !== undefined ? { phone: input.phone } : {}),
          ...(input.alternatePhone !== undefined ? { alternatePhone: input.alternatePhone || null } : {}),
          ...(input.whatsappNumber !== undefined ? { whatsappNumber: input.whatsappNumber || null } : {}),
          ...(input.email !== undefined ? { email: input.email || null } : {}),
          ...(input.preferredMethod !== undefined ? { preferredMethod: input.preferredMethod } : {}),
          ...(input.isPrimary !== undefined ? { isPrimary: input.isPrimary } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          ...(input.remarks !== undefined ? { remarks: input.remarks || null } : {}),
          updatedBy: meta.actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(customerContacts.id, contactId))
        .returning();
      return row;
    });
    await recordAuditEvent({
      ...meta,
      action: 'customers.contact_update',
      entityType: 'customer_contact',
      entityId: contactId,
      beforeData: existing,
      afterData: updated,
    });
    await recordCustomerActivity({
      customerId: targetCustomerId,
      entityType: 'customer_contact',
      entityId: contactId,
      action: 'contact.updated',
      remarks: `Updated contact ${updated?.fullName ?? existing.fullName}`,
      actorUserId: meta.actorUserId,
    });
    return updated;
  },

  async deleteContact(contactId: string, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(customerContacts)
      .where(eq(customerContacts.id, contactId))
      .limit(1);
    if (!existing) throw new NotFoundError('Customer contact not found.');
    if (meta.auth) {
      const custScope = await resolveCustomerAccessScope(meta.auth);
      await assertCanAccessCustomerId(custScope, existing.customerId);
    }
    await db.delete(customerContacts).where(eq(customerContacts.id, contactId));
    await recordAuditEvent({
      ...meta,
      action: 'customers.contact_delete',
      entityType: 'customer_contact',
      entityId: contactId,
      beforeData: existing,
    });
    return { deleted: true, id: contactId };
  },

  async updateSite(siteId: string, input: UpdateSiteInput, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db.select().from(sites).where(eq(sites.id, siteId)).limit(1);
    if (!existing || existing.deletedAt) throw new NotFoundError('Site not found.');
    if (meta.auth) {
      const custScope = await resolveCustomerAccessScope(meta.auth);
      await assertCanAccessCustomerId(custScope, existing.customerId);
      if (input.customerId && input.customerId !== existing.customerId) {
        await assertCanAccessCustomerId(custScope, input.customerId);
      }
    }
    const [updated] = await db
      .update(sites)
      .set({
        ...(input.customerId !== undefined ? { customerId: input.customerId } : {}),
        ...(input.siteName !== undefined ? { siteName: input.siteName } : {}),
        ...(input.buildingName !== undefined ? { buildingName: input.buildingName || null } : {}),
        ...(input.buildingType !== undefined ? { buildingType: input.buildingType || null } : {}),
        ...(input.address !== undefined ? { address: input.address } : {}),
        ...(input.area !== undefined ? { area: input.area || null } : {}),
        ...(input.city !== undefined ? { city: input.city } : {}),
        ...(input.state !== undefined ? { state: input.state || null } : {}),
        ...(input.postalCode !== undefined ? { postalCode: input.postalCode || null } : {}),
        ...(input.floorsCount !== undefined ? { floorsCount: input.floorsCount } : {}),
        ...(input.buildingsCount !== undefined ? { buildingsCount: input.buildingsCount } : {}),
        ...(input.contactPerson !== undefined ? { contactPerson: input.contactPerson || null } : {}),
        ...(input.contactPhone !== undefined ? { contactPhone: input.contactPhone || null } : {}),
        ...(input.remarks !== undefined ? { remarks: input.remarks || null } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        updatedBy: meta.actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(sites.id, siteId))
      .returning();
    await recordAuditEvent({
      ...meta,
      action: 'sites.update',
      entityType: 'site',
      entityId: siteId,
      beforeData: existing,
      afterData: updated,
    });
    return updated;
  },

  async safeDeleteSite(siteId: string, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db.select().from(sites).where(eq(sites.id, siteId)).limit(1);
    if (!existing || existing.deletedAt) throw new NotFoundError('Site not found.');
    if (meta.auth) {
      const custScope = await resolveCustomerAccessScope(meta.auth);
      await assertCanAccessCustomerId(custScope, existing.customerId);
    }
    const [liftCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(elevators)
      .where(and(eq(elevators.siteId, siteId), isNull(elevators.deletedAt)));
    const [amcCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(amcContracts)
      .where(and(eq(amcContracts.siteId, siteId), isNull(amcContracts.deletedAt)));
    if ((liftCount?.count ?? 0) > 0 || (amcCount?.count ?? 0) > 0) {
      throw new ConflictError(
        `Site '${existing.siteName}' has linked elevators or AMC contracts and cannot be deleted. Deactivate it instead.`,
      );
    }
    await db
      .update(sites)
      .set({
        isActive: false,
        deletedAt: new Date(),
        updatedBy: meta.actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(sites.id, siteId));
    await recordAuditEvent({
      ...meta,
      action: 'sites.delete',
      entityType: 'site',
      entityId: siteId,
      beforeData: existing,
      afterData: { softDeleted: true },
    });
    return { deleted: true, id: siteId };
  },

  async updateElevator(elevatorId: string, input: UpdateElevatorInput, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db.select().from(elevators).where(eq(elevators.id, elevatorId)).limit(1);
    if (!existing || existing.deletedAt) throw new NotFoundError('Elevator not found.');
    if (meta.auth) {
      const custScope = await resolveCustomerAccessScope(meta.auth);
      const [siteRow] = await db
        .select({ customerId: sites.customerId })
        .from(sites)
        .where(eq(sites.id, existing.siteId))
        .limit(1);
      if (siteRow) {
        await assertCanAccessCustomerId(custScope, siteRow.customerId);
      }
      if (input.siteId && input.siteId !== existing.siteId) {
        const [targetSite] = await db
          .select({ customerId: sites.customerId })
          .from(sites)
          .where(eq(sites.id, input.siteId))
          .limit(1);
        if (targetSite) {
          await assertCanAccessCustomerId(custScope, targetSite.customerId);
        }
      }
    }
    const [updated] = await db
      .update(elevators)
      .set({
        ...(input.siteId !== undefined ? { siteId: input.siteId } : {}),
        ...(input.elevatorName !== undefined ? { elevatorName: input.elevatorName } : {}),
        ...(input.serialNumber !== undefined ? { serialNumber: input.serialNumber || null } : {}),
        ...(input.brand !== undefined ? { brand: input.brand || null } : {}),
        ...(input.makeModel !== undefined ? { makeModel: input.makeModel } : {}),
        ...(input.elevatorType !== undefined ? { elevatorType: input.elevatorType } : {}),
        ...(input.driveType !== undefined ? { driveType: input.driveType } : {}),
        ...(input.capacityKg !== undefined ? { capacityKg: input.capacityKg } : {}),
        ...(input.stopsCount !== undefined ? { stopsCount: input.stopsCount } : {}),
        ...(input.speedMps !== undefined ? { speedMps: input.speedMps || null } : {}),
        ...(input.installationDate !== undefined
          ? { installationDate: input.installationDate || null }
          : {}),
        ...(input.warrantyExpiryDate !== undefined
          ? { warrantyExpiryDate: input.warrantyExpiryDate || null }
          : {}),
        ...(input.currentCondition !== undefined
          ? { currentCondition: input.currentCondition || null }
          : {}),
        ...(input.existingMaintenanceProvider !== undefined
          ? { existingMaintenanceProvider: input.existingMaintenanceProvider || null }
          : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        updatedBy: meta.actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(elevators.id, elevatorId))
      .returning();
    await recordAuditEvent({
      ...meta,
      action: 'elevators.update',
      entityType: 'elevator',
      entityId: elevatorId,
      beforeData: existing,
      afterData: updated,
    });
    return updated;
  },

  async safeDeleteElevator(elevatorId: string, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db.select().from(elevators).where(eq(elevators.id, elevatorId)).limit(1);
    if (!existing || existing.deletedAt) throw new NotFoundError('Elevator not found.');
    if (meta.auth) {
      const custScope = await resolveCustomerAccessScope(meta.auth);
      const [siteRow] = await db
        .select({ customerId: sites.customerId })
        .from(sites)
        .where(eq(sites.id, existing.siteId))
        .limit(1);
      if (siteRow) {
        await assertCanAccessCustomerId(custScope, siteRow.customerId);
      }
    }
    const [histCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(elevatorServiceHistory)
      .where(eq(elevatorServiceHistory.elevatorId, elevatorId));
    const [visitCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(amcVisits)
      .where(eq(amcVisits.elevatorId, elevatorId));
    if ((histCount?.count ?? 0) > 0 || (visitCount?.count ?? 0) > 0) {
      throw new ConflictError(
        `Elevator '${existing.elevatorName}' has AMC visits or service history and cannot be deleted. Set status to 'decommissioned' instead.`,
      );
    }
    await db
      .update(elevators)
      .set({
        status: 'decommissioned',
        deletedAt: new Date(),
        updatedBy: meta.actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(elevators.id, elevatorId));
    await recordAuditEvent({
      ...meta,
      action: 'elevators.delete',
      entityType: 'elevator',
      entityId: elevatorId,
      beforeData: existing,
      afterData: { softDeleted: true },
    });
    return { deleted: true, id: elevatorId };
  },

  async updateServiceHistory(
    historyId: string,
    input: UpdateServiceHistoryInput,
    meta: CrudActorMeta,
  ) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(elevatorServiceHistory)
      .where(eq(elevatorServiceHistory.id, historyId))
      .limit(1);
    if (!existing) throw new NotFoundError('Service history record not found.');
    if (meta.auth) {
      const custScope = await resolveCustomerAccessScope(meta.auth);
      const [elevSite] = await db
        .select({ customerId: sites.customerId })
        .from(elevators)
        .innerJoin(sites, eq(elevators.siteId, sites.id))
        .where(eq(elevators.id, existing.elevatorId))
        .limit(1);
      if (elevSite) {
        await assertCanAccessCustomerId(custScope, elevSite.customerId);
      }
    }
    const [updated] = await db
      .update(elevatorServiceHistory)
      .set({
        ...(input.serviceDate !== undefined ? { serviceDate: input.serviceDate } : {}),
        ...(input.serviceType !== undefined ? { serviceType: input.serviceType } : {}),
        ...(input.technicianEmployeeId !== undefined
          ? { technicianEmployeeId: input.technicianEmployeeId || null }
          : {}),
        ...(input.summary !== undefined ? { summary: input.summary } : {}),
        ...(input.partsReplaced !== undefined ? { partsReplaced: input.partsReplaced || null } : {}),
        updatedBy: meta.actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(elevatorServiceHistory.id, historyId))
      .returning();
    await recordAuditEvent({
      ...meta,
      action: 'elevators.service_history_update',
      entityType: 'service_history',
      entityId: historyId,
      beforeData: existing,
      afterData: updated,
    });
    return updated;
  },

  // -------- AMC Contracts --------
  async updateAmcContract(contractId: string, input: UpdateAmcContractInput, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(amcContracts)
      .where(eq(amcContracts.id, contractId))
      .limit(1);
    if (!existing || existing.deletedAt) throw new NotFoundError('AMC contract not found.');
    const [updated] = await db
      .update(amcContracts)
      .set({
        ...(input.billingFrequency !== undefined ? { billingFrequency: input.billingFrequency } : {}),
        ...(input.visitFrequency !== undefined ? { visitFrequency: input.visitFrequency } : {}),
        ...(input.endDate !== undefined ? { endDate: input.endDate } : {}),
        ...(input.contractValue !== undefined
          ? { contractValue: input.contractValue.toFixed(2) }
          : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.notes !== undefined ? { notes: input.notes || null } : {}),
        updatedBy: meta.actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(amcContracts.id, contractId))
      .returning();
    await recordAuditEvent({
      ...meta,
      action: 'amc.contract_update',
      entityType: 'amc_contract',
      entityId: contractId,
      beforeData: existing,
      afterData: updated,
    });
    return updated;
  },

  async safeDeleteAmcContract(contractId: string, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(amcContracts)
      .where(eq(amcContracts.id, contractId))
      .limit(1);
    if (!existing || existing.deletedAt) throw new NotFoundError('AMC contract not found.');
    assertAmcContractDeletable(existing.status);
    await db
      .update(amcContracts)
      .set({
        status: 'cancelled',
        deletedAt: new Date(),
        updatedBy: meta.actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(amcContracts.id, contractId));
    await recordAuditEvent({
      ...meta,
      action: 'amc.contract_delete',
      entityType: 'amc_contract',
      entityId: contractId,
      beforeData: existing,
      afterData: { softDeleted: true },
    });
    return { deleted: true, id: contractId };
  },

  // -------- Inventory --------
  async updateCategory(id: string, input: UpdateItemCategoryInput, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db.select().from(itemCategories).where(eq(itemCategories.id, id)).limit(1);
    if (!existing) throw new NotFoundError('Category not found.');
    const [updated] = await db
      .update(itemCategories)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description || null } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        updatedBy: meta.actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(itemCategories.id, id))
      .returning();
    await recordAuditEvent({
      ...meta,
      action: 'inventory.category_update',
      entityType: 'item_category',
      entityId: id,
      beforeData: existing,
      afterData: updated,
    });
    return updated;
  },

  async safeDeleteCategory(id: string, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db.select().from(itemCategories).where(eq(itemCategories.id, id)).limit(1);
    if (!existing) throw new NotFoundError('Category not found.');
    const [itemCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(items)
      .where(and(eq(items.categoryId, id), isNull(items.deletedAt)));
    if ((itemCount?.count ?? 0) > 0) {
      throw new ConflictError(
        `Category '${existing.name}' is used by existing inventory items and cannot be deleted. Deactivate it instead.`,
      );
    }
    await db.delete(itemCategories).where(eq(itemCategories.id, id));
    await recordAuditEvent({
      ...meta,
      action: 'inventory.category_delete',
      entityType: 'item_category',
      entityId: id,
      beforeData: existing,
    });
    return { deleted: true, id };
  },

  async updateUnit(id: string, input: UpdateUnitInput, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db.select().from(units).where(eq(units.id, id)).limit(1);
    if (!existing) throw new NotFoundError('Unit not found.');
    const [updated] = await db
      .update(units)
      .set({
        ...(input.code !== undefined ? { code: input.code } : {}),
        ...(input.name !== undefined ? { name: input.name } : {}),
        updatedBy: meta.actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(units.id, id))
      .returning();
    await recordAuditEvent({
      ...meta,
      action: 'inventory.unit_update',
      entityType: 'unit',
      entityId: id,
      beforeData: existing,
      afterData: updated,
    });
    return updated;
  },

  async safeDeleteUnit(id: string, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db.select().from(units).where(eq(units.id, id)).limit(1);
    if (!existing) throw new NotFoundError('Unit not found.');
    const [itemCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(items)
      .where(and(eq(items.unitId, id), isNull(items.deletedAt)));
    if ((itemCount?.count ?? 0) > 0) {
      throw new ConflictError(`Unit '${existing.name}' is used by inventory items and cannot be deleted.`);
    }
    await db.delete(units).where(eq(units.id, id));
    await recordAuditEvent({
      ...meta,
      action: 'inventory.unit_delete',
      entityType: 'unit',
      entityId: id,
      beforeData: existing,
    });
    return { deleted: true, id };
  },

  async updateWarehouse(id: string, input: UpdateWarehouseInput, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db.select().from(warehouses).where(eq(warehouses.id, id)).limit(1);
    if (!existing) throw new NotFoundError('Warehouse not found.');
    const [updated] = await db
      .update(warehouses)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.location !== undefined ? { location: input.location || null } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        updatedBy: meta.actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(warehouses.id, id))
      .returning();
    await recordAuditEvent({
      ...meta,
      action: 'inventory.warehouse_update',
      entityType: 'warehouse',
      entityId: id,
      beforeData: existing,
      afterData: updated,
    });
    return updated;
  },

  async safeDeleteWarehouse(id: string, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db.select().from(warehouses).where(eq(warehouses.id, id)).limit(1);
    if (!existing) throw new NotFoundError('Warehouse not found.');
    const [movCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(stockMovements)
      .where(eq(stockMovements.warehouseId, id));
    const [grnCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(goodsReceipts)
      .where(eq(goodsReceipts.warehouseId, id));
    if ((movCount?.count ?? 0) > 0 || (grnCount?.count ?? 0) > 0) {
      throw new ConflictError(
        `Warehouse '${existing.name}' has stock movement or goods receipt history and cannot be deleted. Deactivate it instead.`,
      );
    }
    await db.delete(warehouses).where(eq(warehouses.id, id));
    await recordAuditEvent({
      ...meta,
      action: 'inventory.warehouse_delete',
      entityType: 'warehouse',
      entityId: id,
      beforeData: existing,
    });
    return { deleted: true, id };
  },

  async updateItem(id: string, input: UpdateInventoryItemInput, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db.select().from(items).where(eq(items.id, id)).limit(1);
    if (!existing || existing.deletedAt) throw new NotFoundError('Inventory item not found.');
    const [updated] = await db
      .update(items)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
        ...(input.unitId !== undefined ? { unitId: input.unitId } : {}),
        ...(input.reorderLevel !== undefined
          ? { reorderLevel: input.reorderLevel.toFixed(2) }
          : {}),
        ...(input.unitCost !== undefined ? { unitCost: input.unitCost.toFixed(2) } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        updatedBy: meta.actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(items.id, id))
      .returning();
    await recordAuditEvent({
      ...meta,
      action: 'inventory.item_update',
      entityType: 'item',
      entityId: id,
      beforeData: existing,
      afterData: updated,
    });
    return updated;
  },

  async safeDeleteItem(id: string, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db.select().from(items).where(eq(items.id, id)).limit(1);
    if (!existing || existing.deletedAt) throw new NotFoundError('Inventory item not found.');
    const [movCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(stockMovements)
      .where(eq(stockMovements.itemId, id));
    const [balRow] = await db
      .select({ total: sql<string>`COALESCE(SUM(quantity_on_hand), 0)` })
      .from(stockBalances)
      .where(eq(stockBalances.itemId, id));

    assertInventoryItemDeletable(movCount?.count ?? 0, Number(balRow?.total ?? 0));

    await db
      .update(items)
      .set({
        isActive: false,
        deletedAt: new Date(),
        updatedBy: meta.actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(items.id, id));
    await recordAuditEvent({
      ...meta,
      action: 'inventory.item_delete',
      entityType: 'item',
      entityId: id,
      beforeData: existing,
      afterData: { softDeleted: true },
    });
    return { deleted: true, id };
  },

  // -------- Purchases --------
  async updateSupplier(id: string, input: UpdateSupplierInput, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db.select().from(suppliers).where(eq(suppliers.id, id)).limit(1);
    if (!existing || existing.deletedAt) throw new NotFoundError('Supplier not found.');
    const [updated] = await db
      .update(suppliers)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.contactPerson !== undefined
          ? { contactPerson: input.contactPerson || null }
          : {}),
        ...(input.email !== undefined ? { email: input.email || null } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.gstin !== undefined ? { gstin: input.gstin || null } : {}),
        ...(input.address !== undefined ? { address: input.address || null } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        updatedBy: meta.actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(suppliers.id, id))
      .returning();
    await recordAuditEvent({
      ...meta,
      action: 'purchases.supplier_update',
      entityType: 'supplier',
      entityId: id,
      beforeData: existing,
      afterData: updated,
    });
    return updated;
  },

  async safeDeleteSupplier(id: string, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db.select().from(suppliers).where(eq(suppliers.id, id)).limit(1);
    if (!existing || existing.deletedAt) throw new NotFoundError('Supplier not found.');
    const [poCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(purchaseOrders)
      .where(and(eq(purchaseOrders.supplierId, id), isNull(purchaseOrders.deletedAt)));
    const [invCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(supplierInvoices)
      .where(and(eq(supplierInvoices.supplierId, id), isNull(supplierInvoices.deletedAt)));
    const [payCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(supplierPayments)
      .where(eq(supplierPayments.supplierId, id));
    if (
      (poCount?.count ?? 0) > 0 ||
      (invCount?.count ?? 0) > 0 ||
      (payCount?.count ?? 0) > 0
    ) {
      throw new ConflictError(
        `Supplier '${existing.name}' has purchase orders, invoices, or payments and cannot be deleted. Deactivate it instead.`,
      );
    }
    await db
      .update(suppliers)
      .set({
        isActive: false,
        deletedAt: new Date(),
        updatedBy: meta.actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(suppliers.id, id));
    await recordAuditEvent({
      ...meta,
      action: 'purchases.supplier_delete',
      entityType: 'supplier',
      entityId: id,
      beforeData: existing,
      afterData: { softDeleted: true },
    });
    return { deleted: true, id };
  },

  async updatePurchaseRequest(id: string, input: UpdatePurchaseRequestInput, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(purchaseRequests)
      .where(eq(purchaseRequests.id, id))
      .limit(1);
    if (!existing || existing.deletedAt) throw new NotFoundError('Purchase request not found.');
    if (existing.status !== 'draft' && existing.status !== 'pending_approval') {
      throw new ConflictError('Only draft or pending purchase requests can be edited.');
    }
    const [updated] = await db
      .update(purchaseRequests)
      .set({
        ...(input.requestedDate !== undefined ? { requestedDate: input.requestedDate } : {}),
        ...(input.requiredByDate !== undefined ? { requiredByDate: input.requiredByDate } : {}),
        ...(input.departmentId !== undefined ? { departmentId: input.departmentId || null } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        updatedBy: meta.actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(purchaseRequests.id, id))
      .returning();
    await recordAuditEvent({
      ...meta,
      action: 'purchases.request_update',
      entityType: 'purchase_request',
      entityId: id,
      beforeData: existing,
      afterData: updated,
    });
    return updated;
  },

  async safeDeletePurchaseRequest(id: string, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(purchaseRequests)
      .where(eq(purchaseRequests.id, id))
      .limit(1);
    if (!existing || existing.deletedAt) throw new NotFoundError('Purchase request not found.');
    if (existing.status !== 'draft' && existing.status !== 'pending_approval') {
      throw new ConflictError(
        `Purchase request '${existing.requestNumber}' in '${existing.status}' status cannot be deleted.`,
      );
    }
    const [poCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(purchaseOrders)
      .where(and(eq(purchaseOrders.purchaseRequestId, id), isNull(purchaseOrders.deletedAt)));
    if ((poCount?.count ?? 0) > 0) {
      throw new ConflictError('Purchase request is already linked to a purchase order.');
    }
    await db
      .update(purchaseRequests)
      .set({ deletedAt: new Date(), updatedBy: meta.actorUserId, updatedAt: new Date() })
      .where(eq(purchaseRequests.id, id));
    await recordAuditEvent({
      ...meta,
      action: 'purchases.request_delete',
      entityType: 'purchase_request',
      entityId: id,
      beforeData: existing,
      afterData: { softDeleted: true },
    });
    return { deleted: true, id };
  },

  async updatePurchaseOrder(id: string, input: UpdatePurchaseOrderInput, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(purchaseOrders)
      .where(eq(purchaseOrders.id, id))
      .limit(1);
    if (!existing || existing.deletedAt) throw new NotFoundError('Purchase order not found.');
    const [updated] = await db
      .update(purchaseOrders)
      .set({
        ...(input.expectedDate !== undefined ? { expectedDate: input.expectedDate || null } : {}),
        ...(input.notes !== undefined ? { notes: input.notes || null } : {}),
        updatedBy: meta.actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(purchaseOrders.id, id))
      .returning();
    await recordAuditEvent({
      ...meta,
      action: 'purchases.order_update',
      entityType: 'purchase_order',
      entityId: id,
      beforeData: existing,
      afterData: updated,
    });
    return updated;
  },

  async safeDeletePurchaseOrder(id: string, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(purchaseOrders)
      .where(eq(purchaseOrders.id, id))
      .limit(1);
    if (!existing || existing.deletedAt) throw new NotFoundError('Purchase order not found.');
    const [grnCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(goodsReceipts)
      .where(eq(goodsReceipts.purchaseOrderId, id));
    const [invCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(supplierInvoices)
      .where(and(eq(supplierInvoices.purchaseOrderId, id), isNull(supplierInvoices.deletedAt)));

    assertPurchaseOrderDeletable(
      existing.status,
      (grnCount?.count ?? 0) > 0 || (invCount?.count ?? 0) > 0,
    );

    await db
      .update(purchaseOrders)
      .set({
        status: 'cancelled',
        deletedAt: new Date(),
        updatedBy: meta.actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(purchaseOrders.id, id));
    await recordAuditEvent({
      ...meta,
      action: 'purchases.order_delete',
      entityType: 'purchase_order',
      entityId: id,
      beforeData: existing,
      afterData: { softDeleted: true },
    });
    return { deleted: true, id };
  },

  // -------- Finance & Payroll --------
  async updateExpenseCategory(
    id: string,
    input: UpdateExpenseCategoryInput,
    meta: CrudActorMeta,
  ) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(expenseCategories)
      .where(eq(expenseCategories.id, id))
      .limit(1);
    if (!existing) throw new NotFoundError('Expense category not found.');
    const [updated] = await db
      .update(expenseCategories)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description || null } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        updatedBy: meta.actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(expenseCategories.id, id))
      .returning();
    await recordAuditEvent({
      ...meta,
      action: 'finance.expense_category_update',
      entityType: 'expense_category',
      entityId: id,
      beforeData: existing,
      afterData: updated,
    });
    return updated;
  },

  async safeDeleteExpenseCategory(id: string, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(expenseCategories)
      .where(eq(expenseCategories.id, id))
      .limit(1);
    if (!existing) throw new NotFoundError('Expense category not found.');
    const [expCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(expenses)
      .where(and(eq(expenses.categoryId, id), isNull(expenses.deletedAt)));
    if ((expCount?.count ?? 0) > 0) {
      throw new ConflictError(
        `Expense category '${existing.name}' has recorded expenses and cannot be deleted. Deactivate it instead.`,
      );
    }
    await db.delete(expenseCategories).where(eq(expenseCategories.id, id));
    await recordAuditEvent({
      ...meta,
      action: 'finance.expense_category_delete',
      entityType: 'expense_category',
      entityId: id,
      beforeData: existing,
    });
    return { deleted: true, id };
  },

  async updateExpense(id: string, input: UpdateExpenseInput, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db.select().from(expenses).where(eq(expenses.id, id)).limit(1);
    if (!existing || existing.deletedAt) throw new NotFoundError('Expense not found.');
    assertExpenseEditableOrDeletable(existing.status);
    const [updated] = await db
      .update(expenses)
      .set({
        ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
        ...(input.expenseDate !== undefined ? { expenseDate: input.expenseDate } : {}),
        ...(input.vendorName !== undefined ? { vendorName: input.vendorName } : {}),
        ...(input.amount !== undefined ? { amount: input.amount.toFixed(2) } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        updatedBy: meta.actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(expenses.id, id))
      .returning();
    await recordAuditEvent({
      ...meta,
      action: 'finance.expense_update',
      entityType: 'expense',
      entityId: id,
      beforeData: existing,
      afterData: updated,
    });
    return updated;
  },

  async safeDeleteExpense(id: string, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db.select().from(expenses).where(eq(expenses.id, id)).limit(1);
    if (!existing || existing.deletedAt) throw new NotFoundError('Expense not found.');
    assertExpenseEditableOrDeletable(existing.status);
    await db
      .update(expenses)
      .set({ deletedAt: new Date(), updatedBy: meta.actorUserId, updatedAt: new Date() })
      .where(eq(expenses.id, id));
    await recordAuditEvent({
      ...meta,
      action: 'finance.expense_delete',
      entityType: 'expense',
      entityId: id,
      beforeData: existing,
      afterData: { softDeleted: true },
    });
    return { deleted: true, id };
  },

  async blockDeletePayrollRun(id: string): Promise<never> {
    const db = getDb();
    const [existing] = await db.select().from(payrollRuns).where(eq(payrollRuns.id, id)).limit(1);
    if (!existing) throw new NotFoundError('Payroll run not found.');
    assertPayrollRunDeletable(existing.status);
    throw new BadRequestError('Payroll runs cannot be deleted.');
  },

  // -------- Commercial Documents & Admin Workflows --------
  async safeDeleteCommercialDocument(documentId: string, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(commercialDocuments)
      .where(eq(commercialDocuments.id, documentId))
      .limit(1);
    if (!existing || existing.deletedAt) throw new NotFoundError('Document not found.');
    if (meta.auth) {
      await assertCanAccessCommercialDocument(meta.auth, existing, 'write');
    }
    if (existing.status !== 'draft') {
      throw new ConflictError(
        `Document '${existing.documentNumber}' in '${existing.status}' status cannot be deleted to preserve financial and customer audit history.`,
      );
    }
    await db
      .update(commercialDocuments)
      .set({
        status: 'cancelled',
        deletedAt: new Date(),
        updatedBy: meta.actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(commercialDocuments.id, documentId));
    await recordAuditEvent({
      ...meta,
      action: 'documents.delete',
      entityType: 'commercial_document',
      entityId: documentId,
      beforeData: existing,
      afterData: { softDeleted: true },
    });
    return { deleted: true, id: documentId };
  },

  async safeDeleteWorkflow(workflowId: string, meta: CrudActorMeta) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(approvalWorkflows)
      .where(eq(approvalWorkflows.id, workflowId))
      .limit(1);
    if (!existing) throw new NotFoundError('Approval workflow not found.');
    await db.delete(approvalWorkflows).where(eq(approvalWorkflows.id, workflowId));
    await recordAuditEvent({
      ...meta,
      action: 'admin.workflow_delete',
      entityType: 'approval_workflow',
      entityId: workflowId,
      beforeData: existing,
    });
    return { deleted: true, id: workflowId };
  },
};
