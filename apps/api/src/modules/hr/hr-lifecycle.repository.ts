import { and, asc, desc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type {
  AllocateEmployeeAssetInput,
  AssignEmployeeSkillInput,
  CandidateInterviewItem,
  ConvertCandidateToEmployeeInput,
  CreateCandidateInput,
  CreateEmployeeExitInput,
  CreateRecruitmentJobInput,
  CreateSkillInput,
  CreateTrainingProgramInput,
  EmployeeAssetAllocationItem,
  EmployeeExitItem,
  EmployeeOnboardingDto,
  EmployeeSkillItem,
  EnrollTrainingInput,
  InitiateOnboardingInput,
  RecruitmentCandidateItem,
  RecruitmentJobItem,
  ReturnEmployeeAssetInput,
  ScheduleInterviewInput,
  SkillItem,
  TrainingEnrollmentItem,
  TrainingProgramItem,
  UpdateCandidateStageInput,
  UpdateEmployeeExitInput,
  UpdateInterviewFeedbackInput,
  UpdateOnboardingItemInput,
  UpdateRecruitmentJobInput,
  UpdateTrainingEnrollmentInput,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  candidateInterviews,
  departments,
  designations,
  employeeAssetAllocations,
  employeeExits,
  employeeLoans,
  employeeOnboardings,
  employeeSkills,
  employees,
  items,
  onboardingChecklistItems,
  recruitmentCandidates,
  recruitmentJobs,
  salaryAdvances,
  skills,
  taskAssignments,
  tasks,
  trainingEnrollments,
  trainingPrograms,
  userSessions,
  users,
  warehouses,
} from '../../db/schema/index.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../shared/errors/app-error.js';
import { generateUniqueCode } from '../../shared/utils/code-gen.js';
import { applyStockMovementInTx } from '../inventory/inventory.repository.js';
import { type HrAccessScope, getScopedEmployeeIds } from './hr.scope.js';

const DEFAULT_ONBOARDING_TASKS = [
  { taskKey: 'offer_acceptance', title: 'Signed Offer & Joining Formalities', category: 'HR' },
  { taskKey: 'kyc_documents', title: 'Aadhaar, PAN & Qualification Verification', category: 'Compliance' },
  { taskKey: 'bank_statutory', title: 'Bank Details, PF UAN & ESIC Registration', category: 'Payroll' },
  { taskKey: 'safety_induction', title: 'Elevator Site Safety & PPE Induction', category: 'Safety' },
  { taskKey: 'uniform_id', title: 'ID Card & Uniform Issue', category: 'Operations' },
  { taskKey: 'erp_account', title: 'ERP / Mobile App Access & Shift Assignment', category: 'IT' },
];

export const hrLifecycleRepository = {
  // -------- Recruitment --------
  async listJobs(): Promise<RecruitmentJobItem[]> {
    const db = getDb();
    const [jobRows, counts] = await Promise.all([
      db
        .select({
          job: recruitmentJobs,
          deptName: departments.name,
          desigName: designations.name,
        })
        .from(recruitmentJobs)
        .leftJoin(departments, eq(recruitmentJobs.departmentId, departments.id))
        .leftJoin(designations, eq(recruitmentJobs.designationId, designations.id))
        .orderBy(desc(recruitmentJobs.createdAt)),
      db
        .select({
          jobId: recruitmentCandidates.jobId,
          count: sql<number>`count(*)::int`,
        })
        .from(recruitmentCandidates)
        .groupBy(recruitmentCandidates.jobId),
    ]);

    const countMap = new Map(counts.map((c) => [c.jobId, c.count]));

    return jobRows.map((r) => ({
      id: r.job.id,
      jobCode: r.job.jobCode,
      title: r.job.title,
      departmentId: r.job.departmentId,
      departmentName: r.deptName ?? null,
      designationId: r.job.designationId,
      designationName: r.desigName ?? null,
      requiredExperience: r.job.requiredExperience,
      requiredSkills: r.job.requiredSkills,
      description: r.job.description,
      openingsCount: r.job.openingsCount,
      candidateCount: countMap.get(r.job.id) ?? 0,
      status: r.job.status,
      createdAt: r.job.createdAt.toISOString(),
    }));
  },

  async createJob(input: CreateRecruitmentJobInput, actorUserId: string): Promise<RecruitmentJobItem> {
    const db = getDb();
    const createdId = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(71002)`);
      const maxRes = await tx.execute<{ max_num: number }>(sql`
        SELECT COALESCE(MAX(CAST(SUBSTRING(job_code FROM '([0-9]+)$') AS INTEGER)), 0) AS max_num
        FROM recruitment_jobs WHERE job_code ~ '^JOB-[0-9]+$'
      `);
      const nextNum = Number(maxRes.rows[0]?.max_num ?? 0) + 1;
      const jobCode = `JOB-${String(nextNum).padStart(4, '0')}`;

      const [inserted] = await tx
        .insert(recruitmentJobs)
        .values({
          jobCode,
          title: input.title.trim(),
          departmentId: input.departmentId || null,
          designationId: input.designationId || null,
          requiredExperience: input.requiredExperience?.trim() || null,
          requiredSkills: input.requiredSkills?.trim() || null,
          description: input.description.trim(),
          openingsCount: input.openingsCount,
          status: input.status,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning({ id: recruitmentJobs.id });

      if (!inserted) throw new BadRequestError('Failed to create job vacancy.');
      return inserted.id;
    });

    const jobs = await this.listJobs();
    return jobs.find((j) => j.id === createdId)!;
  },

  async updateJob(
    id: string,
    input: UpdateRecruitmentJobInput,
    actorUserId: string,
  ): Promise<RecruitmentJobItem> {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(recruitmentJobs)
      .where(eq(recruitmentJobs.id, id))
      .limit(1);
    if (!existing) throw new NotFoundError('Job opening not found.');

    await db
      .update(recruitmentJobs)
      .set({
        ...(input.title !== undefined ? { title: input.title.trim() } : {}),
        ...(input.departmentId !== undefined ? { departmentId: input.departmentId || null } : {}),
        ...(input.designationId !== undefined
          ? { designationId: input.designationId || null }
          : {}),
        ...(input.requiredExperience !== undefined
          ? { requiredExperience: input.requiredExperience.trim() || null }
          : {}),
        ...(input.requiredSkills !== undefined
          ? { requiredSkills: input.requiredSkills.trim() || null }
          : {}),
        ...(input.description !== undefined ? { description: input.description.trim() } : {}),
        ...(input.openingsCount !== undefined ? { openingsCount: input.openingsCount } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(recruitmentJobs.id, id));

    const jobs = await this.listJobs();
    return jobs.find((j) => j.id === id)!;
  },

  async listCandidates(jobId?: string): Promise<RecruitmentCandidateItem[]> {
    const db = getDb();
    const rows = await db
      .select({
        cand: recruitmentCandidates,
        jobTitle: recruitmentJobs.title,
      })
      .from(recruitmentCandidates)
      .innerJoin(recruitmentJobs, eq(recruitmentCandidates.jobId, recruitmentJobs.id))
      .where(jobId ? eq(recruitmentCandidates.jobId, jobId) : undefined)
      .orderBy(desc(recruitmentCandidates.appliedDate));

    return rows.map((r) => ({
      id: r.cand.id,
      jobId: r.cand.jobId,
      jobTitle: r.jobTitle,
      candidateName: r.cand.candidateName,
      email: r.cand.email,
      phone: r.cand.phone,
      experienceSummary: r.cand.experienceSummary,
      skills: r.cand.skills,
      resumeMediaId: r.cand.resumeMediaId,
      appliedDate: r.cand.appliedDate,
      stage: r.cand.stage,
      linkedEmployeeId: r.cand.linkedEmployeeId,
      notes: r.cand.notes,
      createdAt: r.cand.createdAt.toISOString(),
    }));
  },

  async createCandidate(
    input: CreateCandidateInput,
    actorUserId: string,
  ): Promise<RecruitmentCandidateItem> {
    const db = getDb();
    const [job] = await db
      .select({ id: recruitmentJobs.id })
      .from(recruitmentJobs)
      .where(eq(recruitmentJobs.id, input.jobId))
      .limit(1);
    if (!job) throw new BadRequestError('Job opening not found.');

    const normalizedEmail = input.email.trim().toLowerCase();
    const [dup] = await db
      .select({ id: recruitmentCandidates.id })
      .from(recruitmentCandidates)
      .where(
        and(
          eq(recruitmentCandidates.jobId, input.jobId),
          eq(recruitmentCandidates.email, normalizedEmail),
        ),
      )
      .limit(1);
    if (dup) throw new ConflictError('Candidate has already applied for this job opening.');

    const [created] = await db
      .insert(recruitmentCandidates)
      .values({
        jobId: input.jobId,
        candidateName: input.candidateName.trim(),
        email: normalizedEmail,
        phone: input.phone.trim(),
        experienceSummary: input.experienceSummary?.trim() || null,
        skills: input.skills?.trim() || null,
        resumeMediaId: input.resumeMediaId || null,
        appliedDate: input.appliedDate,
        stage: 'applied',
        notes: input.notes?.trim() || null,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();

    if (!created) throw new BadRequestError('Failed to register candidate.');

    const list = await this.listCandidates(input.jobId);
    return list.find((c) => c.id === created.id)!;
  },

  async updateCandidateStage(
    candidateId: string,
    input: UpdateCandidateStageInput,
    actorUserId: string,
  ): Promise<RecruitmentCandidateItem> {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(recruitmentCandidates)
      .where(eq(recruitmentCandidates.id, candidateId))
      .limit(1);
    if (!existing) throw new NotFoundError('Candidate not found.');

    await db
      .update(recruitmentCandidates)
      .set({
        stage: input.stage,
        ...(input.notes !== undefined ? { notes: input.notes.trim() || null } : {}),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(recruitmentCandidates.id, candidateId));

    const list = await this.listCandidates(existing.jobId);
    return list.find((c) => c.id === candidateId)!;
  },

  async listInterviews(candidateId?: string): Promise<CandidateInterviewItem[]> {
    const db = getDb();
    const interviewer = alias(employees, 'interviewer_emp');
    const rows = await db
      .select({
        interview: candidateInterviews,
        candidateName: recruitmentCandidates.candidateName,
        jobTitle: recruitmentJobs.title,
        interviewerName: interviewer.fullName,
      })
      .from(candidateInterviews)
      .innerJoin(
        recruitmentCandidates,
        eq(candidateInterviews.candidateId, recruitmentCandidates.id),
      )
      .innerJoin(recruitmentJobs, eq(recruitmentCandidates.jobId, recruitmentJobs.id))
      .leftJoin(interviewer, eq(candidateInterviews.interviewerEmployeeId, interviewer.id))
      .where(candidateId ? eq(candidateInterviews.candidateId, candidateId) : undefined)
      .orderBy(desc(candidateInterviews.scheduledAt));

    return rows.map((r) => ({
      id: r.interview.id,
      candidateId: r.interview.candidateId,
      candidateName: r.candidateName,
      jobTitle: r.jobTitle,
      interviewerEmployeeId: r.interview.interviewerEmployeeId,
      interviewerName: r.interviewerName ?? null,
      scheduledAt: r.interview.scheduledAt.toISOString(),
      mode: r.interview.mode,
      locationOrLink: r.interview.locationOrLink,
      feedback: r.interview.feedback,
      rating: r.interview.rating,
      status: r.interview.status,
    }));
  },

  async scheduleInterview(
    input: ScheduleInterviewInput,
    actorUserId: string,
  ): Promise<CandidateInterviewItem> {
    const db = getDb();
    const [cand] = await db
      .select()
      .from(recruitmentCandidates)
      .where(eq(recruitmentCandidates.id, input.candidateId))
      .limit(1);
    if (!cand) throw new BadRequestError('Candidate not found.');

    const createdId = await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(candidateInterviews)
        .values({
          candidateId: input.candidateId,
          interviewerEmployeeId: input.interviewerEmployeeId || null,
          scheduledAt: new Date(input.scheduledAt),
          mode: input.mode,
          locationOrLink: input.locationOrLink?.trim() || null,
          status: 'scheduled',
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning({ id: candidateInterviews.id });

      if (!inserted) throw new BadRequestError('Failed to schedule interview.');

      await tx
        .update(recruitmentCandidates)
        .set({ stage: 'interview_scheduled', updatedBy: actorUserId, updatedAt: new Date() })
        .where(eq(recruitmentCandidates.id, input.candidateId));

      return inserted.id;
    });

    const list = await this.listInterviews(input.candidateId);
    return list.find((i) => i.id === createdId)!;
  },

  async updateInterviewFeedback(
    interviewId: string,
    input: UpdateInterviewFeedbackInput,
    actorUserId: string,
  ): Promise<CandidateInterviewItem> {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(candidateInterviews)
      .where(eq(candidateInterviews.id, interviewId))
      .limit(1);
    if (!existing) throw new NotFoundError('Interview not found.');

    await db.transaction(async (tx) => {
      await tx
        .update(candidateInterviews)
        .set({
          status: input.status,
          ...(input.feedback !== undefined ? { feedback: input.feedback.trim() || null } : {}),
          ...(input.rating !== undefined ? { rating: input.rating } : {}),
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(candidateInterviews.id, interviewId));

      if (input.status === 'completed') {
        await tx
          .update(recruitmentCandidates)
          .set({ stage: 'interview_completed', updatedBy: actorUserId, updatedAt: new Date() })
          .where(eq(recruitmentCandidates.id, existing.candidateId));
      }
    });

    const list = await this.listInterviews(existing.candidateId);
    return list.find((i) => i.id === interviewId)!;
  },

  async convertCandidateToEmployee(
    candidateId: string,
    input: ConvertCandidateToEmployeeInput,
    actorUserId: string,
  ) {
    const db = getDb();
    const [cand] = await db
      .select()
      .from(recruitmentCandidates)
      .where(eq(recruitmentCandidates.id, candidateId))
      .limit(1);
    if (!cand) throw new NotFoundError('Candidate not found.');
    if (cand.linkedEmployeeId) {
      throw new ConflictError('Candidate has already been converted into an employee.');
    }

    const [dupEmp] = await db
      .select({ id: employees.id })
      .from(employees)
      .where(and(eq(employees.email, cand.email), isNull(employees.deletedAt)))
      .limit(1);
    if (dupEmp) {
      throw new ConflictError(`An active employee already exists with email '${cand.email}'.`);
    }

    const parts = cand.candidateName.trim().split(/\s+/).filter(Boolean);
    const firstName = parts[0] || cand.candidateName;
    const lastName = parts.length > 1 ? parts[parts.length - 1] : null;
    const middleName = parts.length > 2 ? parts.slice(1, -1).join(' ') : null;

    return db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(71001)`);
      const maxRes = await tx.execute<{ max_num: number }>(sql`
        SELECT COALESCE(MAX(CASE WHEN employee_code ~ '^EMP-[0-9]+$'
          THEN CAST(SUBSTRING(employee_code FROM '([0-9]+)$') AS INTEGER) ELSE 0 END), 0) AS max_num
        FROM employees
      `);
      const employeeCode = `EMP-${String(Number(maxRes.rows[0]?.max_num ?? 0) + 1).padStart(4, '0')}`;

      const [emp] = await tx
        .insert(employees)
        .values({
          employeeCode,
          fullName: cand.candidateName,
          firstName,
          middleName,
          lastName,
          email: cand.email,
          phone: cand.phone,
          departmentId: input.departmentId,
          designationId: input.designationId,
          employmentType: input.employmentType,
          status: input.employmentType === 'probation' ? 'probation' : 'active',
          joiningDate: input.joiningDate,
          workLocation: input.workLocation?.trim() || null,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();

      if (!emp) throw new BadRequestError('Failed to convert candidate into employee.');

      await tx
        .update(recruitmentCandidates)
        .set({
          stage: 'joined',
          linkedEmployeeId: emp.id,
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(recruitmentCandidates.id, candidateId));

      const [onboarding] = await tx
        .insert(employeeOnboardings)
        .values({
          employeeId: emp.id,
          status: 'in_progress',
          notes: 'Auto-created from recruitment conversion',
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();

      if (!onboarding) throw new BadRequestError('Failed to create onboarding workflow.');

      await tx.insert(onboardingChecklistItems).values(
        DEFAULT_ONBOARDING_TASKS.map((t) => ({
          onboardingId: onboarding.id,
          employeeId: emp.id,
          taskKey: t.taskKey,
          title: t.title,
          category: t.category,
          dueDate: input.joiningDate,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })),
      );

      return { employeeId: emp.id, employeeCode: emp.employeeCode, onboardingId: onboarding.id };
    });
  },

  // -------- Onboarding --------
  async listOnboardings(): Promise<EmployeeOnboardingDto[]> {
    const db = getDb();
    const [headers, itemsList] = await Promise.all([
      db
        .select({
          onb: employeeOnboardings,
          employeeCode: employees.employeeCode,
          employeeName: employees.fullName,
        })
        .from(employeeOnboardings)
        .innerJoin(employees, eq(employeeOnboardings.employeeId, employees.id))
        .orderBy(desc(employeeOnboardings.startedAt)),
      db.select().from(onboardingChecklistItems).orderBy(asc(onboardingChecklistItems.createdAt)),
    ]);

    const itemsByOnb = new Map<string, typeof itemsList>();
    for (const item of itemsList) {
      const arr = itemsByOnb.get(item.onboardingId) ?? [];
      arr.push(item);
      itemsByOnb.set(item.onboardingId, arr);
    }

    return headers.map((h) => {
      const list = itemsByOnb.get(h.onb.id) ?? [];
      const mapped = list.map((item) => ({
        id: item.id,
        onboardingId: item.onboardingId,
        employeeId: item.employeeId,
        taskKey: item.taskKey,
        title: item.title,
        category: item.category,
        assignedToUserId: item.assignedToUserId,
        isCompleted: item.isCompleted,
        completedAt: item.completedAt ? item.completedAt.toISOString() : null,
        dueDate: item.dueDate,
        remarks: item.remarks,
      }));
      return {
        id: h.onb.id,
        employeeId: h.onb.employeeId,
        employeeCode: h.employeeCode,
        employeeName: h.employeeName,
        status: h.onb.status,
        completedCount: mapped.filter((m) => m.isCompleted).length,
        totalCount: mapped.length,
        startedAt: h.onb.startedAt.toISOString(),
        completedAt: h.onb.completedAt ? h.onb.completedAt.toISOString() : null,
        items: mapped,
      };
    });
  },

  async initiateOnboarding(
    input: InitiateOnboardingInput,
    actorUserId: string,
  ): Promise<EmployeeOnboardingDto> {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(employeeOnboardings)
      .where(eq(employeeOnboardings.employeeId, input.employeeId))
      .limit(1);
    if (existing) {
      throw new ConflictError('Onboarding checklist has already been initiated for this employee.');
    }

    await db.transaction(async (tx) => {
      const [onb] = await tx
        .insert(employeeOnboardings)
        .values({
          employeeId: input.employeeId,
          status: 'in_progress',
          notes: input.notes?.trim() || null,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();

      if (!onb) throw new BadRequestError('Failed to initiate onboarding.');

      await tx.insert(onboardingChecklistItems).values(
        DEFAULT_ONBOARDING_TASKS.map((t) => ({
          onboardingId: onb.id,
          employeeId: input.employeeId,
          taskKey: t.taskKey,
          title: t.title,
          category: t.category,
          dueDate: input.dueDate || null,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })),
      );
    });

    const list = await this.listOnboardings();
    return list.find((o) => o.employeeId === input.employeeId)!;
  },

  async updateOnboardingItem(
    itemId: string,
    input: UpdateOnboardingItemInput,
    actorUserId: string,
  ): Promise<EmployeeOnboardingDto> {
    const db = getDb();
    const [item] = await db
      .select()
      .from(onboardingChecklistItems)
      .where(eq(onboardingChecklistItems.id, itemId))
      .limit(1);
    if (!item) throw new NotFoundError('Onboarding checklist item not found.');

    await db.transaction(async (tx) => {
      await tx
        .update(onboardingChecklistItems)
        .set({
          isCompleted: input.isCompleted,
          completedByUserId: input.isCompleted ? actorUserId : null,
          completedAt: input.isCompleted ? new Date() : null,
          ...(input.assignedToUserId !== undefined
            ? { assignedToUserId: input.assignedToUserId || null }
            : {}),
          ...(input.remarks !== undefined ? { remarks: input.remarks.trim() || null } : {}),
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(onboardingChecklistItems.id, itemId));

      const remaining = await tx
        .select({ id: onboardingChecklistItems.id })
        .from(onboardingChecklistItems)
        .where(
          and(
            eq(onboardingChecklistItems.onboardingId, item.onboardingId),
            eq(onboardingChecklistItems.isCompleted, false),
          ),
        );

      const allDone = remaining.length === 0;
      await tx
        .update(employeeOnboardings)
        .set({
          status: allDone ? 'completed' : 'in_progress',
          completedAt: allDone ? new Date() : null,
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(employeeOnboardings.id, item.onboardingId));
    });

    const list = await this.listOnboardings();
    return list.find((o) => o.id === item.onboardingId)!;
  },

  // -------- Exits --------
  async listExits(scope?: HrAccessScope): Promise<EmployeeExitItem[]> {
    const scopedIds = scope ? getScopedEmployeeIds(scope) : null;
    if (scopedIds && scopedIds.length === 0) return [];

    const db = getDb();
    const rows = await db
      .select({
        exit: employeeExits,
        employeeCode: employees.employeeCode,
        employeeName: employees.fullName,
        departmentName: departments.name,
      })
      .from(employeeExits)
      .innerJoin(employees, eq(employeeExits.employeeId, employees.id))
      .innerJoin(departments, eq(employees.departmentId, departments.id))
      .where(scopedIds ? inArray(employeeExits.employeeId, scopedIds) : undefined)
      .orderBy(desc(employeeExits.resignationDate));

    return rows.map((r) => ({
      id: r.exit.id,
      employeeId: r.exit.employeeId,
      employeeCode: r.employeeCode,
      employeeName: r.employeeName,
      departmentName: r.departmentName,
      resignationDate: r.exit.resignationDate,
      noticePeriodDays: r.exit.noticePeriodDays,
      lastWorkingDay: r.exit.lastWorkingDay,
      reason: r.exit.reason,
      status: r.exit.status,
      exitInterviewNotes: r.exit.exitInterviewNotes,
      assetsReturned: r.exit.assetsReturned,
      toolsReturned: r.exit.toolsReturned,
      pendingTasksCleared: r.exit.pendingTasksCleared,
      outstandingAdvanceAmount: r.exit.outstandingAdvanceAmount,
      finalSettlementAmount: r.exit.finalSettlementAmount,
      settlementStatus: r.exit.settlementStatus,
      relievingLetterNumber: r.exit.relievingLetterNumber,
      experienceLetterNumber: r.exit.experienceLetterNumber,
      createdAt: r.exit.createdAt.toISOString(),
    }));
  },

  async createExit(input: CreateEmployeeExitInput, actorUserId: string): Promise<EmployeeExitItem> {
    const db = getDb();
    const [emp] = await db
      .select()
      .from(employees)
      .where(and(eq(employees.id, input.employeeId), isNull(employees.deletedAt)))
      .limit(1);
    if (!emp) throw new BadRequestError('Employee not found.');

    const [openExit] = await db
      .select({ id: employeeExits.id })
      .from(employeeExits)
      .where(
        and(
          eq(employeeExits.employeeId, input.employeeId),
          ne(employeeExits.status, 'withdrawn'),
        ),
      )
      .limit(1);
    if (openExit) {
      throw new ConflictError('An active exit process already exists for this employee.');
    }

    const [advRow, loanRow] = await Promise.all([
      db
        .select({
          total: sql<string>`COALESCE(SUM(GREATEST(0, amount::numeric - recovered_amount::numeric)), 0)::text`,
        })
        .from(salaryAdvances)
        .where(
          and(
            eq(salaryAdvances.employeeId, input.employeeId),
            eq(salaryAdvances.status, 'approved'),
          ),
        ),
      db
        .select({
          total: sql<string>`COALESCE(SUM(${employeeLoans.remainingBalance}::numeric), 0)::text`,
        })
        .from(employeeLoans)
        .where(
          and(
            eq(employeeLoans.employeeId, input.employeeId),
            eq(employeeLoans.status, 'active'),
          ),
        ),
    ]);

    const outstanding = Number(advRow[0]?.total ?? 0) + Number(loanRow[0]?.total ?? 0);

    const [created] = await db
      .insert(employeeExits)
      .values({
        employeeId: input.employeeId,
        resignationDate: input.resignationDate,
        noticePeriodDays: input.noticePeriodDays,
        lastWorkingDay: input.lastWorkingDay,
        reason: input.reason.trim(),
        status: 'submitted',
        outstandingAdvanceAmount: outstanding.toFixed(2),
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();

    if (!created) throw new BadRequestError('Failed to submit exit request.');

    const list = await this.listExits();
    return list.find((x) => x.id === created.id)!;
  },

  async updateExit(
    exitId: string,
    input: UpdateEmployeeExitInput,
    actorUserId: string,
  ): Promise<EmployeeExitItem> {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(employeeExits)
      .where(eq(employeeExits.id, exitId))
      .limit(1);
    if (!existing) throw new NotFoundError('Exit request not found.');

    const nextAssetsReturned = input.assetsReturned ?? existing.assetsReturned;
    const nextToolsReturned = input.toolsReturned ?? existing.toolsReturned;
    const nextTasksCleared = input.pendingTasksCleared ?? existing.pendingTasksCleared;
    const nextStatus = input.status ?? existing.status;

    if (nextStatus === 'completed') {
      const [openAssetsRow, openTasksRow] = await Promise.all([
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(employeeAssetAllocations)
          .where(
            and(
              eq(employeeAssetAllocations.employeeId, existing.employeeId),
              eq(employeeAssetAllocations.status, 'allocated'),
            ),
          ),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(taskAssignments)
          .innerJoin(tasks, eq(taskAssignments.taskId, tasks.id))
          .where(
            and(
              eq(taskAssignments.employeeId, existing.employeeId),
              inArray(tasks.status, ['pending', 'assigned', 'in_progress', 'on_hold']),
              isNull(tasks.deletedAt),
            ),
          ),
      ]);

      if ((openAssetsRow[0]?.count ?? 0) > 0) {
        throw new BadRequestError(
          'Cannot complete exit while company assets/tools are still allocated to the employee.',
        );
      }
      if ((openTasksRow[0]?.count ?? 0) > 0 && !nextTasksCleared) {
        throw new BadRequestError(
          'Employee still has active assigned tasks. Reassign tasks or mark task clearance.',
        );
      }
      if (!nextAssetsReturned || !nextToolsReturned || !nextTasksCleared) {
        throw new BadRequestError(
          'Assets, tools, and task clearance checkboxes must all be confirmed before completing exit.',
        );
      }
    }

    await db.transaction(async (tx) => {
      let relievingLetterNumber = existing.relievingLetterNumber;
      let experienceLetterNumber = existing.experienceLetterNumber;

      if (
        (nextStatus === 'hr_approved' || nextStatus === 'completed') &&
        (!relievingLetterNumber || !experienceLetterNumber)
      ) {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(71003)`);
        const countRes = await tx.execute<{ total: number }>(sql`
          SELECT COUNT(*)::int AS total FROM employee_exits WHERE relieving_letter_number IS NOT NULL
        `);
        const seq = Number(countRes.rows[0]?.total ?? 0) + 1;
        relievingLetterNumber = relievingLetterNumber ?? `REL-${String(seq).padStart(4, '0')}`;
        experienceLetterNumber = experienceLetterNumber ?? `EXP-${String(seq).padStart(4, '0')}`;
      }

      await tx
        .update(employeeExits)
        .set({
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.lastWorkingDay !== undefined ? { lastWorkingDay: input.lastWorkingDay } : {}),
          ...(input.exitInterviewNotes !== undefined
            ? { exitInterviewNotes: input.exitInterviewNotes.trim() || null }
            : {}),
          ...(input.assetsReturned !== undefined ? { assetsReturned: input.assetsReturned } : {}),
          ...(input.toolsReturned !== undefined ? { toolsReturned: input.toolsReturned } : {}),
          ...(input.pendingTasksCleared !== undefined
            ? { pendingTasksCleared: input.pendingTasksCleared }
            : {}),
          ...(input.finalSettlementAmount !== undefined
            ? { finalSettlementAmount: input.finalSettlementAmount.toFixed(2) }
            : {}),
          ...(input.settlementStatus !== undefined
            ? { settlementStatus: input.settlementStatus }
            : {}),
          relievingLetterNumber,
          experienceLetterNumber,
          ...(nextStatus === 'hr_approved' || nextStatus === 'completed'
            ? { approvedByUserId: actorUserId, approvedAt: new Date() }
            : {}),
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(employeeExits.id, exitId));

      if (nextStatus === 'completed') {
        const finalLastDay = input.lastWorkingDay || existing.lastWorkingDay;
        const [empRow] = await tx
          .update(employees)
          .set({
            status: 'resigned',
            exitDate: finalLastDay,
            updatedBy: actorUserId,
            updatedAt: new Date(),
          })
          .where(eq(employees.id, existing.employeeId))
          .returning({ userId: employees.userId });

        if (empRow?.userId) {
          await tx
            .update(users)
            .set({ status: 'inactive', updatedBy: actorUserId, updatedAt: new Date() })
            .where(eq(users.id, empRow.userId));
          await tx
            .update(userSessions)
            .set({ revokedAt: new Date() })
            .where(and(eq(userSessions.userId, empRow.userId), isNull(userSessions.revokedAt)));
        }
      }
    });

    const list = await this.listExits();
    return list.find((x) => x.id === exitId)!;
  },

  // -------- Skills & Training --------
  async listSkills(): Promise<SkillItem[]> {
    const db = getDb();
    const rows = await db.select().from(skills).orderBy(asc(skills.name));
    return rows.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      category: r.category,
      description: r.description,
      isActive: r.isActive,
    }));
  },

  async createSkill(input: CreateSkillInput, actorUserId: string): Promise<SkillItem> {
    const db = getDb();
    let normalizedCode: string;
    if (input.code?.trim()) {
      normalizedCode = input.code.trim().toUpperCase();
      const [dup] = await db
        .select({ id: skills.id })
        .from(skills)
        .where(eq(skills.code, normalizedCode))
        .limit(1);
      if (dup) throw new ConflictError(`Skill code '${normalizedCode}' already exists.`);
    } else {
      normalizedCode = await generateUniqueCode(input.name, 'SKILL', async (candidate) => {
        const [dup] = await db
          .select({ id: skills.id })
          .from(skills)
          .where(eq(skills.code, candidate))
          .limit(1);
        return Boolean(dup);
      });
    }

    const [created] = await db
      .insert(skills)
      .values({
        code: normalizedCode,
        name: input.name.trim(),
        category: input.category.trim(),
        description: input.description?.trim() || null,
        isActive: input.isActive,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();

    if (!created) throw new BadRequestError('Failed to create skill.');

    return {
      id: created.id,
      code: created.code,
      name: created.name,
      category: created.category,
      description: created.description,
      isActive: created.isActive,
    };
  },

  async listEmployeeSkills(employeeId?: string, scope?: HrAccessScope): Promise<EmployeeSkillItem[]> {
    const scopedIds = scope ? getScopedEmployeeIds(scope) : null;
    if (scopedIds && scopedIds.length === 0) return [];

    const db = getDb();
    const conds = [];
    if (employeeId) conds.push(eq(employeeSkills.employeeId, employeeId));
    if (scopedIds) conds.push(inArray(employeeSkills.employeeId, scopedIds));

    const rows = await db
      .select({
        es: employeeSkills,
        employeeCode: employees.employeeCode,
        employeeName: employees.fullName,
        skillName: skills.name,
        category: skills.category,
      })
      .from(employeeSkills)
      .innerJoin(employees, eq(employeeSkills.employeeId, employees.id))
      .innerJoin(skills, eq(employeeSkills.skillId, skills.id))
      .where(conds.length > 0 ? and(...conds) : undefined)
      .orderBy(desc(employeeSkills.assessedDate));

    return rows.map((r) => ({
      id: r.es.id,
      employeeId: r.es.employeeId,
      employeeCode: r.employeeCode,
      employeeName: r.employeeName,
      skillId: r.es.skillId,
      skillName: r.skillName,
      category: r.category,
      level: r.es.level,
      assessedDate: r.es.assessedDate,
      notes: r.es.notes,
    }));
  },

  async assignEmployeeSkill(
    input: AssignEmployeeSkillInput,
    actorUserId: string,
  ): Promise<EmployeeSkillItem> {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(employeeSkills)
      .where(
        and(
          eq(employeeSkills.employeeId, input.employeeId),
          eq(employeeSkills.skillId, input.skillId),
        ),
      )
      .limit(1);

    let id: string;
    if (existing) {
      await db
        .update(employeeSkills)
        .set({
          level: input.level,
          assessedDate: input.assessedDate,
          notes: input.notes?.trim() || null,
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(employeeSkills.id, existing.id));
      id = existing.id;
    } else {
      const [inserted] = await db
        .insert(employeeSkills)
        .values({
          employeeId: input.employeeId,
          skillId: input.skillId,
          level: input.level,
          assessedDate: input.assessedDate,
          notes: input.notes?.trim() || null,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning({ id: employeeSkills.id });
      if (!inserted) throw new BadRequestError('Failed to assign employee skill.');
      id = inserted.id;
    }

    const list = await this.listEmployeeSkills(input.employeeId);
    return list.find((s) => s.id === id)!;
  },

  async listTrainingPrograms(): Promise<TrainingProgramItem[]> {
    const db = getDb();
    const [programs, counts] = await Promise.all([
      db
        .select({
          prog: trainingPrograms,
          skillName: skills.name,
        })
        .from(trainingPrograms)
        .leftJoin(skills, eq(trainingPrograms.skillId, skills.id))
        .orderBy(desc(trainingPrograms.scheduledDate)),
      db
        .select({
          programId: trainingEnrollments.programId,
          count: sql<number>`count(*)::int`,
        })
        .from(trainingEnrollments)
        .groupBy(trainingEnrollments.programId),
    ]);

    const countMap = new Map(counts.map((c) => [c.programId, c.count]));

    return programs.map((r) => ({
      id: r.prog.id,
      code: r.prog.code,
      title: r.prog.title,
      skillId: r.prog.skillId,
      skillName: r.skillName ?? null,
      trainerName: r.prog.trainerName,
      scheduledDate: r.prog.scheduledDate,
      durationHours: r.prog.durationHours,
      location: r.prog.location,
      status: r.prog.status,
      enrollmentCount: countMap.get(r.prog.id) ?? 0,
    }));
  },

  async createTrainingProgram(
    input: CreateTrainingProgramInput,
    actorUserId: string,
  ): Promise<TrainingProgramItem> {
    const db = getDb();
    let normalizedCode: string;
    if (input.code?.trim()) {
      normalizedCode = input.code.trim().toUpperCase();
      const [dup] = await db
        .select({ id: trainingPrograms.id })
        .from(trainingPrograms)
        .where(eq(trainingPrograms.code, normalizedCode))
        .limit(1);
      if (dup) throw new ConflictError(`Training program code '${normalizedCode}' already exists.`);
    } else {
      normalizedCode = await generateUniqueCode(input.title, 'TRN', async (candidate) => {
        const [dup] = await db
          .select({ id: trainingPrograms.id })
          .from(trainingPrograms)
          .where(eq(trainingPrograms.code, candidate))
          .limit(1);
        return Boolean(dup);
      });
    }

    const [created] = await db
      .insert(trainingPrograms)
      .values({
        code: normalizedCode,
        title: input.title.trim(),
        skillId: input.skillId || null,
        trainerName: input.trainerName.trim(),
        scheduledDate: input.scheduledDate,
        durationHours: String(input.durationHours),
        location: input.location?.trim() || null,
        status: input.status,
        description: input.description?.trim() || null,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();

    if (!created) throw new BadRequestError('Failed to create training program.');

    const list = await this.listTrainingPrograms();
    return list.find((p) => p.id === created.id)!;
  },

  async listTrainingEnrollments(
    programId?: string,
    scope?: HrAccessScope,
  ): Promise<TrainingEnrollmentItem[]> {
    const scopedIds = scope ? getScopedEmployeeIds(scope) : null;
    if (scopedIds && scopedIds.length === 0) return [];

    const db = getDb();
    const conds = [];
    if (programId) conds.push(eq(trainingEnrollments.programId, programId));
    if (scopedIds) conds.push(inArray(trainingEnrollments.employeeId, scopedIds));

    const rows = await db
      .select({
        enr: trainingEnrollments,
        programTitle: trainingPrograms.title,
        scheduledDate: trainingPrograms.scheduledDate,
        employeeCode: employees.employeeCode,
        employeeName: employees.fullName,
      })
      .from(trainingEnrollments)
      .innerJoin(trainingPrograms, eq(trainingEnrollments.programId, trainingPrograms.id))
      .innerJoin(employees, eq(trainingEnrollments.employeeId, employees.id))
      .where(conds.length > 0 ? and(...conds) : undefined)
      .orderBy(desc(trainingPrograms.scheduledDate));

    return rows.map((r) => ({
      id: r.enr.id,
      programId: r.enr.programId,
      programTitle: r.programTitle,
      scheduledDate: r.scheduledDate,
      employeeId: r.enr.employeeId,
      employeeCode: r.employeeCode,
      employeeName: r.employeeName,
      attendanceStatus: r.enr.attendanceStatus,
      assessmentScore: r.enr.assessmentScore,
      assessmentResult: r.enr.assessmentResult,
      certificateMediaId: r.enr.certificateMediaId,
      certificateIssuedDate: r.enr.certificateIssuedDate,
      certificateExpiryDate: r.enr.certificateExpiryDate,
    }));
  },

  async enrollTraining(
    input: EnrollTrainingInput,
    actorUserId: string,
  ): Promise<TrainingEnrollmentItem> {
    const db = getDb();
    const [dup] = await db
      .select({ id: trainingEnrollments.id })
      .from(trainingEnrollments)
      .where(
        and(
          eq(trainingEnrollments.programId, input.programId),
          eq(trainingEnrollments.employeeId, input.employeeId),
        ),
      )
      .limit(1);
    if (dup) throw new ConflictError('Employee is already enrolled in this training program.');

    const [created] = await db
      .insert(trainingEnrollments)
      .values({
        programId: input.programId,
        employeeId: input.employeeId,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();

    if (!created) throw new BadRequestError('Failed to enroll in training program.');

    const list = await this.listTrainingEnrollments(input.programId);
    return list.find((e) => e.id === created.id)!;
  },

  async updateTrainingEnrollment(
    enrollmentId: string,
    input: UpdateTrainingEnrollmentInput,
    actorUserId: string,
  ): Promise<TrainingEnrollmentItem> {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(trainingEnrollments)
      .where(eq(trainingEnrollments.id, enrollmentId))
      .limit(1);
    if (!existing) throw new NotFoundError('Training enrollment not found.');

    await db
      .update(trainingEnrollments)
      .set({
        ...(input.attendanceStatus !== undefined
          ? { attendanceStatus: input.attendanceStatus }
          : {}),
        ...(input.assessmentScore !== undefined ? { assessmentScore: input.assessmentScore } : {}),
        ...(input.assessmentResult !== undefined
          ? { assessmentResult: input.assessmentResult }
          : {}),
        ...(input.certificateMediaId !== undefined
          ? { certificateMediaId: input.certificateMediaId || null }
          : {}),
        ...(input.certificateIssuedDate !== undefined
          ? { certificateIssuedDate: input.certificateIssuedDate || null }
          : {}),
        ...(input.certificateExpiryDate !== undefined
          ? { certificateExpiryDate: input.certificateExpiryDate || null }
          : {}),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(trainingEnrollments.id, enrollmentId));

    const list = await this.listTrainingEnrollments(existing.programId);
    return list.find((e) => e.id === enrollmentId)!;
  },

  // -------- Asset Allocations (Integrated with Inventory Stock Movements) --------
  async listAssetAllocations(
    employeeId?: string,
    scope?: HrAccessScope,
  ): Promise<EmployeeAssetAllocationItem[]> {
    const scopedIds = scope ? getScopedEmployeeIds(scope) : null;
    if (scopedIds && scopedIds.length === 0) return [];

    const db = getDb();
    const conds = [];
    if (employeeId) conds.push(eq(employeeAssetAllocations.employeeId, employeeId));
    if (scopedIds) conds.push(inArray(employeeAssetAllocations.employeeId, scopedIds));

    const rows = await db
      .select({
        alloc: employeeAssetAllocations,
        employeeCode: employees.employeeCode,
        employeeName: employees.fullName,
        itemSku: items.sku,
        itemName: items.name,
        warehouseName: warehouses.name,
      })
      .from(employeeAssetAllocations)
      .innerJoin(employees, eq(employeeAssetAllocations.employeeId, employees.id))
      .innerJoin(items, eq(employeeAssetAllocations.itemId, items.id))
      .innerJoin(warehouses, eq(employeeAssetAllocations.warehouseId, warehouses.id))
      .where(conds.length > 0 ? and(...conds) : undefined)
      .orderBy(desc(employeeAssetAllocations.allocatedDate));

    return rows.map((r) => ({
      id: r.alloc.id,
      allocationNumber: r.alloc.allocationNumber,
      employeeId: r.alloc.employeeId,
      employeeCode: r.employeeCode,
      employeeName: r.employeeName,
      itemId: r.alloc.itemId,
      itemSku: r.itemSku,
      itemName: r.itemName,
      warehouseId: r.alloc.warehouseId,
      warehouseName: r.warehouseName,
      category: r.alloc.category,
      serialNumber: r.alloc.serialNumber,
      quantity: r.alloc.quantity,
      allocatedDate: r.alloc.allocatedDate,
      expectedReturnDate: r.alloc.expectedReturnDate,
      returnedDate: r.alloc.returnedDate,
      conditionOnIssue: r.alloc.conditionOnIssue,
      conditionOnReturn: r.alloc.conditionOnReturn,
      acknowledgedByEmployee: r.alloc.acknowledgedByEmployee,
      status: r.alloc.status,
      notes: r.alloc.notes,
    }));
  },

  async allocateAsset(
    input: AllocateEmployeeAssetInput,
    actorUserId: string,
  ): Promise<EmployeeAssetAllocationItem> {
    const db = getDb();
    const [emp] = await db
      .select({ id: employees.id, employeeCode: employees.employeeCode, fullName: employees.fullName })
      .from(employees)
      .where(and(eq(employees.id, input.employeeId), isNull(employees.deletedAt)))
      .limit(1);
    if (!emp) throw new BadRequestError('Employee not found.');

    const createdId = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(71004)`);
      const maxRes = await tx.execute<{ max_num: number }>(sql`
        SELECT COALESCE(MAX(CAST(SUBSTRING(allocation_number FROM '([0-9]+)$') AS INTEGER)), 0) AS max_num
        FROM employee_asset_allocations WHERE allocation_number ~ '^AST-[0-9]+$'
      `);
      const allocationNumber = `AST-${String(Number(maxRes.rows[0]?.max_num ?? 0) + 1).padStart(4, '0')}`;

      const movement = await applyStockMovementInTx(
        tx,
        {
          movementType: 'allocation',
          itemId: input.itemId,
          warehouseId: input.warehouseId,
          quantity: input.quantity,
          referenceNo: allocationNumber,
          reason: `Issued to ${emp.employeeCode} (${emp.fullName})`,
        },
        actorUserId,
      );

      const [inserted] = await tx
        .insert(employeeAssetAllocations)
        .values({
          allocationNumber,
          employeeId: input.employeeId,
          itemId: input.itemId,
          warehouseId: input.warehouseId,
          category: input.category,
          serialNumber: input.serialNumber?.trim() || null,
          quantity: String(input.quantity),
          allocatedDate: input.allocatedDate,
          expectedReturnDate: input.expectedReturnDate || null,
          conditionOnIssue: input.conditionOnIssue,
          issueMovementId: movement?.id ?? null,
          notes: input.notes?.trim() || null,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning({ id: employeeAssetAllocations.id });

      if (!inserted) throw new BadRequestError('Failed to allocate employee asset.');
      return inserted.id;
    });

    const list = await this.listAssetAllocations(input.employeeId);
    return list.find((a) => a.id === createdId)!;
  },

  async returnAsset(
    allocationId: string,
    input: ReturnEmployeeAssetInput,
    actorUserId: string,
  ): Promise<EmployeeAssetAllocationItem> {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(employeeAssetAllocations)
      .where(eq(employeeAssetAllocations.id, allocationId))
      .limit(1);
    if (!existing) throw new NotFoundError('Asset allocation not found.');
    if (existing.status !== 'allocated') {
      throw new ConflictError('Only currently allocated assets can be returned or closed.');
    }

    await db.transaction(async (tx) => {
      let returnMovementId: string | null = null;
      if (input.status === 'returned') {
        const movement = await applyStockMovementInTx(
          tx,
          {
            movementType: 'stock_in',
            itemId: existing.itemId,
            warehouseId: existing.warehouseId,
            quantity: Number(existing.quantity),
            referenceNo: existing.allocationNumber,
            reason: `Returned by employee (${input.conditionOnReturn})`,
          },
          actorUserId,
        );
        returnMovementId = movement?.id ?? null;
      }

      await tx
        .update(employeeAssetAllocations)
        .set({
          status: input.status,
          returnedDate: input.returnedDate,
          conditionOnReturn: input.conditionOnReturn,
          returnMovementId,
          ...(input.notes !== undefined ? { notes: input.notes.trim() || null } : {}),
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(employeeAssetAllocations.id, allocationId));
    });

    const list = await this.listAssetAllocations(existing.employeeId);
    return list.find((a) => a.id === allocationId)!;
  },

  async acknowledgeAsset(
    allocationId: string,
    actorUserId: string,
  ): Promise<EmployeeAssetAllocationItem> {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(employeeAssetAllocations)
      .where(eq(employeeAssetAllocations.id, allocationId))
      .limit(1);
    if (!existing) throw new NotFoundError('Asset allocation not found.');

    await db
      .update(employeeAssetAllocations)
      .set({
        acknowledgedByEmployee: true,
        acknowledgedAt: new Date(),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(employeeAssetAllocations.id, allocationId));

    const list = await this.listAssetAllocations(existing.employeeId);
    return list.find((a) => a.id === allocationId)!;
  },
};
