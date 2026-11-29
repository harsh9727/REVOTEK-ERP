import type {
  AllocateEmployeeAssetInput,
  AssignEmployeeSkillInput,
  ConvertCandidateToEmployeeInput,
  CreateCandidateInput,
  CreateEmployeeExitInput,
  CreateRecruitmentJobInput,
  CreateSkillInput,
  CreateTrainingProgramInput,
  EnrollTrainingInput,
  InitiateOnboardingInput,
  ReturnEmployeeAssetInput,
  ScheduleInterviewInput,
  UpdateCandidateStageInput,
  UpdateEmployeeExitInput,
  UpdateInterviewFeedbackInput,
  UpdateOnboardingItemInput,
  UpdateRecruitmentJobInput,
  UpdateTrainingEnrollmentInput,
} from '@revotek/shared';
import { ForbiddenError, NotFoundError } from '../../shared/errors/app-error.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.context.js';
import { hrLifecycleRepository } from './hr-lifecycle.repository.js';
import { hrRepository } from './hr.repository.js';
import {
  assertNotSelfApproval,
  assertReadableEmployee,
  assertSelfOrHr,
  resolveHrAccessScope,
} from './hr.scope.js';

interface ActorMeta {
  actorUserId: string;
  ipAddress: string | null;
  requestId: string;
}

export const hrLifecycleService = {
  listJobs: () => hrLifecycleRepository.listJobs(),

  async createJob(input: CreateRecruitmentJobInput, meta: ActorMeta) {
    const created = await hrLifecycleRepository.createJob(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.recruitment_job_create',
      entityType: 'recruitment_job',
      entityId: created.id,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async updateJob(jobId: string, input: UpdateRecruitmentJobInput, meta: ActorMeta) {
    const updated = await hrLifecycleRepository.updateJob(jobId, input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.recruitment_job_update',
      entityType: 'recruitment_job',
      entityId: jobId,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  listCandidates: (jobId?: string) => hrLifecycleRepository.listCandidates(jobId),

  async createCandidate(input: CreateCandidateInput, meta: ActorMeta) {
    const created = await hrLifecycleRepository.createCandidate(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.candidate_create',
      entityType: 'recruitment_candidate',
      entityId: created.id,
      afterData: { jobId: created.jobId, candidateName: created.candidateName, stage: created.stage },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async updateCandidateStage(
    candidateId: string,
    input: UpdateCandidateStageInput,
    meta: ActorMeta,
  ) {
    const updated = await hrLifecycleRepository.updateCandidateStage(
      candidateId,
      input,
      meta.actorUserId,
    );
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.candidate_stage_update',
      entityType: 'recruitment_candidate',
      entityId: candidateId,
      afterData: { stage: updated.stage },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  listInterviews: (candidateId?: string) => hrLifecycleRepository.listInterviews(candidateId),

  async scheduleInterview(input: ScheduleInterviewInput, meta: ActorMeta) {
    const created = await hrLifecycleRepository.scheduleInterview(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.interview_schedule',
      entityType: 'candidate_interview',
      entityId: created.id,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async updateInterviewFeedback(
    interviewId: string,
    input: UpdateInterviewFeedbackInput,
    meta: ActorMeta,
  ) {
    const updated = await hrLifecycleRepository.updateInterviewFeedback(
      interviewId,
      input,
      meta.actorUserId,
    );
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.interview_feedback_update',
      entityType: 'candidate_interview',
      entityId: interviewId,
      afterData: { status: updated.status, rating: updated.rating },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async convertCandidateToEmployee(
    candidateId: string,
    input: ConvertCandidateToEmployeeInput,
    meta: ActorMeta,
  ) {
    const res = await hrLifecycleRepository.convertCandidateToEmployee(
      candidateId,
      input,
      meta.actorUserId,
    );
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.candidate_convert_employee',
      entityType: 'recruitment_candidate',
      entityId: candidateId,
      afterData: res,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return res;
  },

  listOnboardings: () => hrLifecycleRepository.listOnboardings(),

  async initiateOnboarding(input: InitiateOnboardingInput, meta: ActorMeta) {
    const created = await hrLifecycleRepository.initiateOnboarding(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.onboarding_initiate',
      entityType: 'employee_onboarding',
      entityId: created.id,
      afterData: { employeeId: created.employeeId, totalCount: created.totalCount },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async updateOnboardingItem(
    itemId: string,
    input: UpdateOnboardingItemInput,
    meta: ActorMeta,
  ) {
    const updated = await hrLifecycleRepository.updateOnboardingItem(
      itemId,
      input,
      meta.actorUserId,
    );
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.onboarding_item_update',
      entityType: 'onboarding_checklist_item',
      entityId: itemId,
      afterData: {
        onboardingId: updated.id,
        completedCount: updated.completedCount,
        totalCount: updated.totalCount,
      },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async listExits(auth: AuthContext) {
    const scope = await resolveHrAccessScope(auth);
    return hrLifecycleRepository.listExits(scope);
  },

  async createExit(input: CreateEmployeeExitInput, meta: ActorMeta, auth: AuthContext) {
    const scope = await resolveHrAccessScope(auth);
    assertSelfOrHr(scope, input.employeeId);
    const created = await hrLifecycleRepository.createExit(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.exit_create',
      entityType: 'employee_exit',
      entityId: created.id,
      afterData: {
        employeeId: created.employeeId,
        resignationDate: created.resignationDate,
        lastWorkingDay: created.lastWorkingDay,
      },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async updateExit(
    exitId: string,
    input: UpdateEmployeeExitInput,
    meta: ActorMeta,
    auth: AuthContext,
  ) {
    const existingList = await hrLifecycleRepository.listExits();
    const existing = existingList.find((x) => x.id === exitId);
    if (!existing) throw new NotFoundError('Exit request not found.');

    if (
      input.status &&
      ['hr_approved', 'completed'].includes(input.status) &&
      !auth.permissions.includes('exit.approve')
    ) {
      throw new ForbiddenError('Only authorized HR approvers can finalize exit approval.');
    }

    if (
      input.status &&
      ['manager_approved', 'hr_approved', 'completed'].includes(input.status)
    ) {
      const emp = await hrRepository.findEmployeeById(existing.employeeId);
      assertNotSelfApproval(auth, emp?.userId, 'exit approval');
    }

    const updated = await hrLifecycleRepository.updateExit(exitId, input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.exit_update',
      entityType: 'employee_exit',
      entityId: exitId,
      beforeData: { status: existing.status, settlementStatus: existing.settlementStatus },
      afterData: {
        status: updated.status,
        settlementStatus: updated.settlementStatus,
        relievingLetterNumber: updated.relievingLetterNumber,
      },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  listSkills: () => hrLifecycleRepository.listSkills(),

  async createSkill(input: CreateSkillInput, meta: ActorMeta) {
    const created = await hrLifecycleRepository.createSkill(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.skill_create',
      entityType: 'skill',
      entityId: created.id,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async listEmployeeSkills(employeeId: string | undefined, auth: AuthContext) {
    const scope = await resolveHrAccessScope(auth);
    if (employeeId) assertReadableEmployee(scope, employeeId);
    return hrLifecycleRepository.listEmployeeSkills(employeeId, scope);
  },

  async assignEmployeeSkill(input: AssignEmployeeSkillInput, meta: ActorMeta) {
    const created = await hrLifecycleRepository.assignEmployeeSkill(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.employee_skill_assign',
      entityType: 'employee_skill',
      entityId: created.id,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  listTrainingPrograms: () => hrLifecycleRepository.listTrainingPrograms(),

  async createTrainingProgram(input: CreateTrainingProgramInput, meta: ActorMeta) {
    const created = await hrLifecycleRepository.createTrainingProgram(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.training_program_create',
      entityType: 'training_program',
      entityId: created.id,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async listTrainingEnrollments(programId: string | undefined, auth: AuthContext) {
    const scope = await resolveHrAccessScope(auth);
    return hrLifecycleRepository.listTrainingEnrollments(programId, scope);
  },

  async enrollTraining(input: EnrollTrainingInput, meta: ActorMeta) {
    const created = await hrLifecycleRepository.enrollTraining(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.training_enroll',
      entityType: 'training_enrollment',
      entityId: created.id,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async updateTrainingEnrollment(
    enrollmentId: string,
    input: UpdateTrainingEnrollmentInput,
    meta: ActorMeta,
  ) {
    const updated = await hrLifecycleRepository.updateTrainingEnrollment(
      enrollmentId,
      input,
      meta.actorUserId,
    );
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.training_enrollment_update',
      entityType: 'training_enrollment',
      entityId: enrollmentId,
      afterData: {
        attendanceStatus: updated.attendanceStatus,
        assessmentResult: updated.assessmentResult,
      },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async listAssetAllocations(employeeId: string | undefined, auth: AuthContext) {
    const scope = await resolveHrAccessScope(auth);
    if (employeeId) assertReadableEmployee(scope, employeeId);
    return hrLifecycleRepository.listAssetAllocations(employeeId, scope);
  },

  async allocateAsset(input: AllocateEmployeeAssetInput, meta: ActorMeta) {
    const created = await hrLifecycleRepository.allocateAsset(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.asset_allocate',
      entityType: 'employee_asset_allocation',
      entityId: created.id,
      afterData: {
        allocationNumber: created.allocationNumber,
        employeeId: created.employeeId,
        itemId: created.itemId,
        quantity: created.quantity,
      },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async returnAsset(allocationId: string, input: ReturnEmployeeAssetInput, meta: ActorMeta) {
    const updated = await hrLifecycleRepository.returnAsset(
      allocationId,
      input,
      meta.actorUserId,
    );
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.asset_return',
      entityType: 'employee_asset_allocation',
      entityId: allocationId,
      afterData: {
        status: updated.status,
        returnedDate: updated.returnedDate,
        conditionOnReturn: updated.conditionOnReturn,
      },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async acknowledgeAsset(allocationId: string, meta: ActorMeta, auth: AuthContext) {
    const list = await hrLifecycleRepository.listAssetAllocations();
    const alloc = list.find((a) => a.id === allocationId);
    if (!alloc) throw new NotFoundError('Asset allocation not found.');
    const scope = await resolveHrAccessScope(auth, { requireEmployeeLookup: true });
    assertSelfOrHr(scope, alloc.employeeId);

    const updated = await hrLifecycleRepository.acknowledgeAsset(allocationId, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.asset_acknowledge',
      entityType: 'employee_asset_allocation',
      entityId: allocationId,
      afterData: { acknowledgedByEmployee: true },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },
};
