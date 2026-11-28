import type {
  CreateDepartmentInput,
  CreateDesignationInput,
  CreateEmployeeDocumentInput,
  CreateEmployeeInput,
  CreatePerformanceReviewInput,
  ListEmployeesQuery,
  PaginationMeta,
  UpdateDepartmentInput,
  UpdateDesignationInput,
  UpdateEmployeeDocumentInput,
  UpdateEmployeeInput,
  UpdatePerformanceReviewInput,
} from '@revotek/shared';
import { BadRequestError, ConflictError, NotFoundError } from '../../shared/errors/app-error.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import { hrRepository } from './hr.repository.js';

interface ActorMeta {
  actorUserId: string;
  ipAddress: string | null;
  requestId: string;
}

export const hrService = {
  // Departments
  async listDepartments() {
    return hrRepository.listDepartments();
  },

  async createDepartment(input: CreateDepartmentInput, meta: ActorMeta) {
    if (await hrRepository.departmentConflictExists(input.code, input.name)) {
      throw new ConflictError('Department code or name already exists');
    }
    const created = await hrRepository.createDepartment(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.department_create',
      entityType: 'department',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async updateDepartment(id: string, input: UpdateDepartmentInput, meta: ActorMeta) {
    const existing = await hrRepository.findDepartmentById(id);
    if (!existing) throw new NotFoundError('Department not found');

    const nextCode = input.code ?? existing.code;
    const nextName = input.name ?? existing.name;
    if (await hrRepository.departmentConflictExists(nextCode, nextName, id)) {
      throw new ConflictError('Department code or name already exists');
    }

    const updated = await hrRepository.updateDepartment(id, input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.department_update',
      entityType: 'department',
      entityId: id,
      beforeData: existing,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async archiveDepartment(id: string, meta: ActorMeta) {
    const existing = await hrRepository.findDepartmentById(id);
    if (!existing) throw new NotFoundError('Department not found');

    const empCount = await hrRepository.countEmployeesInDepartment(id);
    if (empCount > 0) {
      throw new BadRequestError(
        `Cannot archive department with ${empCount} assigned employee(s). Reassign employees first.`,
      );
    }

    await hrRepository.archiveDepartment(id, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.department_archive',
      entityType: 'department',
      entityId: id,
      beforeData: existing,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
  },

  // Designations
  async listDesignations() {
    return hrRepository.listDesignations();
  },

  async createDesignation(input: CreateDesignationInput, meta: ActorMeta) {
    if (await hrRepository.designationCodeExists(input.code)) {
      throw new ConflictError('Designation code already exists');
    }
    if (input.departmentId && !(await hrRepository.findDepartmentById(input.departmentId))) {
      throw new BadRequestError('Selected department does not exist');
    }
    const created = await hrRepository.createDesignation(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.designation_create',
      entityType: 'designation',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async updateDesignation(id: string, input: UpdateDesignationInput, meta: ActorMeta) {
    const existing = await hrRepository.findDesignationById(id);
    if (!existing) throw new NotFoundError('Designation not found');

    if (input.code && (await hrRepository.designationCodeExists(input.code, id))) {
      throw new ConflictError('Designation code already exists');
    }

    const updated = await hrRepository.updateDesignation(id, input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.designation_update',
      entityType: 'designation',
      entityId: id,
      beforeData: existing,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  // Employees
  async listEmployees(
    query: ListEmployeesQuery,
  ): Promise<{ items: Awaited<ReturnType<typeof hrRepository.listEmployees>>['items']; pagination: PaginationMeta }> {
    const { items, totalItems } = await hrRepository.listEmployees(query);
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

  async getEmployee(id: string) {
    const employee = await hrRepository.findEmployeeById(id);
    if (!employee) throw new NotFoundError('Employee not found');
    return employee;
  },

  async createEmployee(input: CreateEmployeeInput, meta: ActorMeta) {
    if (await hrRepository.employeeEmailExists(input.email)) {
      throw new ConflictError('An employee with this email address already exists');
    }
    if (!(await hrRepository.findDepartmentById(input.departmentId))) {
      throw new BadRequestError('Invalid department selected');
    }
    if (!(await hrRepository.findDesignationById(input.designationId))) {
      throw new BadRequestError('Invalid designation selected');
    }

    const createdId = await hrRepository.createEmployee(input, meta.actorUserId);
    const created = await this.getEmployee(createdId);

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.employee_create',
      entityType: 'employee',
      entityId: createdId,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async updateEmployee(id: string, input: UpdateEmployeeInput, meta: ActorMeta) {
    const existing = await this.getEmployee(id);
    if (input.email && (await hrRepository.employeeEmailExists(input.email, id))) {
      throw new ConflictError('Another employee already uses this email address');
    }

    await hrRepository.updateEmployee(id, input, meta.actorUserId);
    const updated = await this.getEmployee(id);

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.employee_update',
      entityType: 'employee',
      entityId: id,
      beforeData: existing,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async archiveEmployee(id: string, meta: ActorMeta) {
    const existing = await this.getEmployee(id);
    await hrRepository.archiveEmployee(id, meta.actorUserId);

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.employee_archive',
      entityType: 'employee',
      entityId: id,
      beforeData: existing,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
  },

  // Documents
  async listDocuments(employeeId?: string) {
    return hrRepository.listDocuments(employeeId);
  },

  async createDocument(input: CreateEmployeeDocumentInput, meta: ActorMeta) {
    await this.getEmployee(input.employeeId);
    const created = await hrRepository.createDocument(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.document_create',
      entityType: 'employee_document',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async updateDocument(id: string, input: UpdateEmployeeDocumentInput, meta: ActorMeta) {
    const updated = await hrRepository.updateDocument(id, input, meta.actorUserId);
    if (!updated) throw new NotFoundError('Employee document not found');
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.document_update',
      entityType: 'employee_document',
      entityId: id,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  // Performance Reviews
  async listPerformanceReviews() {
    return hrRepository.listPerformanceReviews();
  },

  async createPerformanceReview(input: CreatePerformanceReviewInput, meta: ActorMeta) {
    await this.getEmployee(input.employeeId);
    const created = await hrRepository.createPerformanceReview(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.performance_create',
      entityType: 'performance_review',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async updatePerformanceReview(
    id: string,
    input: UpdatePerformanceReviewInput,
    meta: ActorMeta,
  ) {
    const updated = await hrRepository.updatePerformanceReview(id, input, meta.actorUserId);
    if (!updated) throw new NotFoundError('Performance review not found');
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'hr.performance_update',
      entityType: 'performance_review',
      entityId: id,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },
};
