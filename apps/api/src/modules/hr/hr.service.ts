import type {
  CreateDepartmentInput,
  CreateDesignationInput,
  CreateEmployeeDocumentInput,
  CreateEmployeeInput,
  CreatePerformanceGoalInput,
  CreatePerformanceReviewInput,
  HrDashboardQuery,
  ListEmployeeDocumentsQuery,
  ListEmployeesQuery,
  UpdateDepartmentInput,
  UpdateDesignationInput,
  UpdateEmployeeDocumentInput,
  UpdateEmployeeInput,
  UpdateMyHrProfileInput,
  UpdatePerformanceGoalInput,
  UpdatePerformanceReviewInput,
} from '@revotek/shared';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/app-error.js';
import { adminRepository } from '../admin/admin.repository.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.context.js';
import { mediaService } from '../media/media.service.js';
import { hrRepository } from './hr.repository.js';
import {
  assertNotSelfApproval,
  assertReadableEmployee,
  maskDocumentNumber,
  resolveHrAccessScope,
} from './hr.scope.js';

interface ActorMeta {
  actorUserId: string;
  ipAddress: string | null;
  requestId: string;
}

export interface HrSettings {
  probationDefaultDays: number;
  noticePeriodDefaultDays: number;
  documentExpiryReminderDays: number;
  certificationExpiryReminderDays: number;
  birthdayAlertsEnabled: boolean;
  anniversaryAlertsEnabled: boolean;
  autoMarkAbsentCutoffTime: string;
  fieldVisitGpsRequired: boolean;
}

export const DEFAULT_HR_SETTINGS: HrSettings = {
  probationDefaultDays: 90,
  noticePeriodDefaultDays: 30,
  documentExpiryReminderDays: 30,
  certificationExpiryReminderDays: 45,
  birthdayAlertsEnabled: true,
  anniversaryAlertsEnabled: true,
  autoMarkAbsentCutoffTime: '12:00',
  fieldVisitGpsRequired: false,
};

export const hrService = {
  getHrSettings: () => adminRepository.getSetting('hr_settings', DEFAULT_HR_SETTINGS),

  async updateHrSettings(input: HrSettings, meta: ActorMeta): Promise<HrSettings> {
    const before = await adminRepository.getSetting('hr_settings', DEFAULT_HR_SETTINGS);
    const updated = await adminRepository.upsertSetting(
      'hr_settings',
      input,
      'Revotek HR policy defaults and notification thresholds',
      meta.actorUserId,
    );
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.settings_update',
      entityType: 'system_setting',
      beforeData: before,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async getDashboardSummary(query: HrDashboardQuery, auth: AuthContext) {
    const scope = await resolveHrAccessScope(auth);
    return hrRepository.getHrDashboardSummary(query, scope);
  },

  async getMyProfile(auth: AuthContext) {
    const emp = await hrRepository.findEmployeeByUserId(auth.user.id);
    if (!emp) {
      return { linked: false as const, employee: null, profile: null };
    }
    const scope = await resolveHrAccessScope(auth, { requireEmployeeLookup: true });
    const profile = await hrRepository.getEmployeeProfileBundle(emp.id, scope);
    return { linked: true as const, employee: emp, profile };
  },

  async updateMyProfile(input: UpdateMyHrProfileInput, meta: ActorMeta, auth: AuthContext) {
    const before = await hrRepository.findEmployeeByUserId(auth.user.id);
    if (!before) {
      throw new NotFoundError('No linked employee profile found for the current user');
    }
    await hrRepository.updateMyEmployeeProfile(before.id, input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.employee_self_profile_update',
      entityType: 'employee',
      entityId: before.id,
      beforeData: {
        phone: before.phone,
        personalEmail: before.personalEmail,
        address: before.address,
        emergencyContactName: before.emergencyContactName,
        emergencyContactPhone: before.emergencyContactPhone,
        profileMediaId: before.profileMediaId,
      },
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return this.getMyProfile(auth);
  },

  listDepartments: () => hrRepository.listDepartments(),

  async createDepartment(input: CreateDepartmentInput, meta: ActorMeta) {
    const created = await hrRepository.createDepartment(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.department_create',
      entityType: 'department',
      entityId: created.id,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async updateDepartment(id: string, input: UpdateDepartmentInput, meta: ActorMeta) {
    const before = await hrRepository.findDepartmentById(id);
    const updated = await hrRepository.updateDepartment(id, input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.department_update',
      entityType: 'department',
      entityId: updated.id,
      beforeData: before,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async archiveDepartment(departmentId: string, meta: ActorMeta) {
    const dept = await hrRepository.findDepartmentById(departmentId);
    if (!dept) {
      throw new NotFoundError('Department not found');
    }

    const assignedEmployees = await hrRepository.countEmployeesInDepartment(departmentId);
    if (assignedEmployees > 0) {
      throw new BadRequestError(
        `Cannot archive department '${dept.name}' because it still has ${assignedEmployees} assigned employee(s). Reassign them first.`,
      );
    }

    const assignedDesignations = await hrRepository.countDesignationsInDepartment(departmentId);
    if (assignedDesignations > 0) {
      throw new BadRequestError(
        `Cannot archive department '${dept.name}' because ${assignedDesignations} designation(s) are linked to it.`,
      );
    }

    const archived = await hrRepository.archiveDepartment(departmentId, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.department_archive',
      entityType: 'department',
      entityId: departmentId,
      beforeData: { code: dept.code, name: dept.name, isActive: dept.isActive },
      afterData: { isActive: false },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return archived;
  },

  listDesignations: () => hrRepository.listDesignations(),

  async createDesignation(input: CreateDesignationInput, meta: ActorMeta) {
    const created = await hrRepository.createDesignation(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.designation_create',
      entityType: 'designation',
      entityId: created.id,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async updateDesignation(id: string, input: UpdateDesignationInput, meta: ActorMeta) {
    const before = await hrRepository.findDesignationById(id);
    const updated = await hrRepository.updateDesignation(id, input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.designation_update',
      entityType: 'designation',
      entityId: id,
      beforeData: before,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async archiveDesignation(designationId: string, meta: ActorMeta) {
    const desig = await hrRepository.findDesignationById(designationId);
    if (!desig) {
      throw new NotFoundError('Designation not found');
    }
    const assigned = await hrRepository.countEmployeesInDesignation(designationId);
    if (assigned > 0) {
      throw new BadRequestError(
        `Cannot archive designation '${desig.name}' because ${assigned} employee(s) currently hold this role.`,
      );
    }
    const archived = await hrRepository.archiveDesignation(designationId, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.designation_archive',
      entityType: 'designation',
      entityId: designationId,
      beforeData: { code: desig.code, name: desig.name },
      afterData: { isActive: false },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return archived;
  },

  async listEmployees(query: ListEmployeesQuery, auth?: AuthContext) {
    const scope = auth ? await resolveHrAccessScope(auth) : undefined;
    const { items, totalItems } = await hrRepository.listEmployees(query, scope);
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

  async listWorkLocations(auth?: AuthContext) {
    const scope = auth ? await resolveHrAccessScope(auth) : undefined;
    return hrRepository.listWorkLocations(scope);
  },

  async getEmployee(employeeId: string, auth?: AuthContext) {
    const emp = await hrRepository.findEmployeeById(employeeId);
    if (!emp) {
      throw new NotFoundError('Employee not found');
    }
    if (auth) {
      const scope = await resolveHrAccessScope(auth);
      assertReadableEmployee(scope, employeeId);
    }
    return emp;
  },

  async getEmployeeProfile(employeeId: string, auth: AuthContext) {
    const scope = await resolveHrAccessScope(auth, { requireEmployeeLookup: true });
    assertReadableEmployee(scope, employeeId);
    return hrRepository.getEmployeeProfileBundle(employeeId, scope);
  },

  async createEmployee(input: CreateEmployeeInput, meta: ActorMeta) {
    const emailTaken = await hrRepository.employeeEmailExists(input.email);
    if (emailTaken) {
      throw new ConflictError(`An active employee with email '${input.email}' already exists.`);
    }

    const created = await hrRepository.createEmployee(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.employee_create',
      entityType: 'employee',
      entityId: created.id,
      afterData: {
        employeeCode: created.employeeCode,
        fullName: created.fullName,
        email: created.email,
        departmentId: created.departmentId,
        designationId: created.designationId,
      },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async updateEmployee(id: string, input: UpdateEmployeeInput, meta: ActorMeta) {
    if (input.email) {
      const emailTaken = await hrRepository.employeeEmailExists(input.email, id);
      if (emailTaken) {
        throw new ConflictError(`Another employee with email '${input.email}' already exists.`);
      }
    }

    const before = await hrRepository.findEmployeeById(id);
    if (!before) {
      throw new NotFoundError('Employee not found');
    }

    const updated = await hrRepository.updateEmployee(id, input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.employee_update',
      entityType: 'employee',
      entityId: id,
      beforeData: {
        fullName: before.fullName,
        status: before.status,
        departmentId: before.departmentId,
        designationId: before.designationId,
      },
      afterData: {
        fullName: updated.fullName,
        status: updated.status,
        departmentId: updated.departmentId,
        designationId: updated.designationId,
      },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async archiveEmployee(id: string, meta: ActorMeta) {
    const existing = await hrRepository.findEmployeeById(id);
    if (!existing) {
      throw new NotFoundError('Employee not found');
    }
    const archived = await hrRepository.archiveEmployee(id, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.employee_archive',
      entityType: 'employee',
      entityId: id,
      beforeData: { employeeCode: existing.employeeCode, status: existing.status },
      afterData: { status: 'archived' },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return archived;
  },

  async listDocuments(query: ListEmployeeDocumentsQuery, auth?: AuthContext) {
    const scope = auth ? await resolveHrAccessScope(auth) : undefined;
    if (scope && query.employeeId) {
      assertReadableEmployee(scope, query.employeeId);
    }
    return hrRepository.listDocuments(query, scope);
  },

  async createDocument(input: CreateEmployeeDocumentInput, meta: ActorMeta, auth?: AuthContext) {
    if (auth) {
      const scope = await resolveHrAccessScope(auth);
      if (!scope.isFullHrAdmin && scope.ownEmployeeId !== input.employeeId) {
        throw new ForbiddenError('You can only upload documents to your own profile.');
      }
      if (!scope.isFullHrAdmin && input.verificationStatus === 'verified') {
        throw new ForbiddenError('Only authorized HR reviewers can mark documents verified.');
      }
    }

    const created = await hrRepository.createDocument(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.document_create',
      entityType: 'employee_document',
      entityId: created.id,
      afterData: {
        employeeId: created.employeeId,
        documentType: created.documentType,
        title: created.title,
        documentNumber: maskDocumentNumber(input.documentNumber, false),
        verificationStatus: created.verificationStatus,
      },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async updateDocument(
    id: string,
    input: UpdateEmployeeDocumentInput,
    meta: ActorMeta,
    auth?: AuthContext,
  ) {
    const existing = await hrRepository.findDocumentById(id);
    if (!existing) {
      throw new NotFoundError('Employee document not found');
    }

    if (auth && input.verificationStatus && input.verificationStatus !== existing.verificationStatus) {
      const emp = await hrRepository.findEmployeeById(existing.employeeId);
      assertNotSelfApproval(auth, emp?.userId, 'document verification');
    }

    const updated = await hrRepository.updateDocument(id, input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.document_update',
      entityType: 'employee_document',
      entityId: id,
      beforeData: {
        verificationStatus: existing.verificationStatus,
        documentType: existing.documentType,
        title: existing.title,
      },
      afterData: {
        verificationStatus: updated.verificationStatus,
        documentType: updated.documentType,
        title: updated.title,
      },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async getDocumentDownloadUrl(documentId: string, auth: AuthContext, meta: ActorMeta) {
    const doc = await hrRepository.findDocumentById(documentId);
    if (!doc) {
      throw new NotFoundError('Employee document not found.');
    }
    const scope = await resolveHrAccessScope(auth);
    assertReadableEmployee(scope, doc.employeeId);

    if (!doc.mediaAssetId) {
      throw new BadRequestError('No file is attached to this document record.');
    }
    return mediaService.getSignedDownloadUrl(doc.mediaAssetId, auth, meta);
  },

  async listPerformanceReviews(employeeId?: string, auth?: AuthContext) {
    const scope = auth ? await resolveHrAccessScope(auth) : undefined;
    if (scope && employeeId) {
      assertReadableEmployee(scope, employeeId);
    }
    return hrRepository.listPerformanceReviews(employeeId, scope);
  },

  async createPerformanceReview(input: CreatePerformanceReviewInput, meta: ActorMeta) {
    const created = await hrRepository.createPerformanceReview(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.performance_review_create',
      entityType: 'performance_review',
      entityId: created.id,
      afterData: {
        employeeId: created.employeeId,
        reviewPeriod: created.reviewPeriod,
        rating: created.rating,
        status: created.status,
      },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async updatePerformanceReview(id: string, input: UpdatePerformanceReviewInput, meta: ActorMeta) {
    const updated = await hrRepository.updatePerformanceReview(id, input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.performance_review_update',
      entityType: 'performance_review',
      entityId: id,
      afterData: {
        status: updated.status,
        rating: updated.rating,
        promotionRecommended: updated.promotionRecommended,
      },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async listPerformanceGoals(employeeId?: string, auth?: AuthContext) {
    const scope = auth ? await resolveHrAccessScope(auth) : undefined;
    if (scope && employeeId) {
      assertReadableEmployee(scope, employeeId);
    }
    return hrRepository.listPerformanceGoals(employeeId, scope);
  },

  async createPerformanceGoal(input: CreatePerformanceGoalInput, meta: ActorMeta) {
    const created = await hrRepository.createPerformanceGoal(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.performance_goal_create',
      entityType: 'performance_goal',
      entityId: created.id,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async updatePerformanceGoal(id: string, input: UpdatePerformanceGoalInput, meta: ActorMeta) {
    const updated = await hrRepository.updatePerformanceGoal(id, input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.performance_goal_update',
      entityType: 'performance_goal',
      entityId: id,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },
};
