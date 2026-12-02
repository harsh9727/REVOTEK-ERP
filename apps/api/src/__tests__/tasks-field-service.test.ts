import { describe, expect, it } from 'vitest';
import {
  ALLOWED_TASK_TRANSITIONS,
  APPROVAL_REQUIRED_TARGET_STATUSES,
  changeTaskStatusSchema,
  createServiceComplaintSchema,
  createTaskSchema,
  customerConfirmationSchema,
  REMARK_REQUIRED_TASK_STATUSES,
  respondAssignmentSchema,
  TASK_TYPES,
} from '@revotek/shared';
import { INITIAL_ROLES, PERMISSION_CATALOG } from '../db/seed/rbac-catalog.js';
import { computeIsOverdue } from '../modules/tasks/tasks.repository.js';
import {
  assertAssigneeOrSupervisor,
  assertCanAccessTaskRecord,
  canAccessTaskRecord,
  type TaskAccessScope,
} from '../modules/tasks/tasks.scope.js';

describe('Task Management & Field Service Domain Rules', () => {
  it('supports office, field service, and installation task types plus emergency priority', () => {
    expect(TASK_TYPES).toContain('emergency_breakdown');
    expect(TASK_TYPES).toContain('preventive_maintenance');
    expect(TASK_TYPES).toContain('general_office');
    expect(TASK_TYPES).toContain('mechanical_install');

    const parsed = createTaskSchema.parse({
      title: 'Emergency breakdown — Apex Tower',
      taskType: 'emergency_breakdown',
      priority: 'emergency',
      dueDate: '2026-12-05',
      isEmergency: true,
      assigneeIds: [],
    });
    expect(parsed.priority).toBe('emergency');
    expect(parsed.isEmergency).toBe(true);
  });

  it('enforces strict lifecycle transitions and blocks invalid jumps', () => {
    expect(ALLOWED_TASK_TRANSITIONS.draft).toContain('assigned');
    expect(ALLOWED_TASK_TRANSITIONS.assigned).toContain('accepted');
    expect(ALLOWED_TASK_TRANSITIONS.accepted).toContain('dispatched');
    expect(ALLOWED_TASK_TRANSITIONS.dispatched).toContain('in_progress');
    expect(ALLOWED_TASK_TRANSITIONS.in_progress).toContain('submitted_for_review');
    expect(ALLOWED_TASK_TRANSITIONS.submitted_for_review).toContain('approved');
    expect(ALLOWED_TASK_TRANSITIONS.approved).toEqual(['reopened']);
    expect(ALLOWED_TASK_TRANSITIONS.verified).not.toContain('pending');

    expect(REMARK_REQUIRED_TASK_STATUSES).toEqual(['on_hold', 'reopened', 'cancelled']);
    expect(APPROVAL_REQUIRED_TARGET_STATUSES).toEqual(['approved', 'verified', 'reopened']);
    expect(changeTaskStatusSchema.safeParse({ status: 'on_hold', remarks: 'Waiting spare PCB' }).success).toBe(true);
  });

  it('requires reason when rejecting or requesting reassignment, and when customer confirmation is unavailable', () => {
    expect(respondAssignmentSchema.safeParse({ decision: 'accepted' }).success).toBe(true);
    expect(respondAssignmentSchema.safeParse({ decision: 'rejected', remarks: '' }).success).toBe(false);
    expect(
      respondAssignmentSchema.safeParse({ decision: 'reassignment_requested', remarks: 'Assigned to another site' }).success,
    ).toBe(true);

    expect(
      customerConfirmationSchema.safeParse({
        customerName: 'Ramesh Patel',
        confirmed: false,
        unavailableOrRefusedReason: '',
      }).success,
    ).toBe(false);

    expect(
      customerConfirmationSchema.safeParse({
        customerName: 'Ramesh Patel',
        confirmed: false,
        unavailableOrRefusedReason: 'Site manager unavailable on premises',
      }).success,
    ).toBe(true);
  });

  it('validates service complaints for breakdown intake', () => {
    const res = createServiceComplaintSchema.safeParse({
      customerId: '11111111-1111-4111-8111-111111111111',
      siteId: '22222222-2222-4222-8222-222222222222',
      severity: 'emergency',
      reportedByName: 'Suresh Shah',
      reportedByPhone: '9876543210',
      complaintTitle: 'Elevator stuck at 3rd floor',
      description: 'Cabin stopped between floors with power fluctuation.',
      autoCreateEmergencyTask: true,
    });
    expect(res.success).toBe(true);
  });

  it('treats completed, submitted_for_review, approved, verified, and cancelled tasks as not overdue', () => {
    expect(computeIsOverdue('completed', '2020-01-01')).toBe(false);
    expect(computeIsOverdue('submitted_for_review', '2020-01-01')).toBe(false);
    expect(computeIsOverdue('approved', '2020-01-01')).toBe(false);
    expect(computeIsOverdue('verified', '2020-01-01')).toBe(false);
    expect(computeIsOverdue('cancelled', '2020-01-01')).toBe(false);
    expect(computeIsOverdue('in_progress', '2020-01-01')).toBe(true);
  });
});

describe('Task Security, IDOR Scoping & RBAC Catalog', () => {
  const techScope: TaskAccessScope = {
    userId: 'u-tech-1',
    roleCodes: ['technician'],
    permissions: new Set(['tasks.read', 'tasks.update', 'tasks.field_execute']),
    isFullTaskAdmin: false,
    isDepartmentManager: false,
    canApproveTasks: false,
    ownEmployeeId: 'emp-1',
    managedDepartmentIds: [],
    teamEmployeeIds: [],
  };

  const deptMgrScope: TaskAccessScope = {
    userId: 'u-mgr-1',
    roleCodes: ['department_manager'],
    permissions: new Set(['tasks.read', 'tasks.update', 'tasks.approve']),
    isFullTaskAdmin: false,
    isDepartmentManager: true,
    canApproveTasks: true,
    ownEmployeeId: 'emp-mgr',
    managedDepartmentIds: ['dept-service'],
    teamEmployeeIds: ['emp-1', 'emp-2'],
  };

  it('prevents cross-employee and cross-department IDOR access', () => {
    const otherEmpTask = {
      id: 't-other',
      createdBy: 'u-other',
      departmentId: 'dept-sales',
      teamLeaderEmployeeId: 'emp-9',
      supervisorEmployeeId: null,
      assigneeEmployeeIds: ['emp-9'],
    };
    const assignedTask = {
      id: 't-mine',
      createdBy: 'u-coord',
      departmentId: 'dept-service',
      teamLeaderEmployeeId: 'emp-1',
      supervisorEmployeeId: null,
      assigneeEmployeeIds: ['emp-1'],
    };

    expect(canAccessTaskRecord(techScope, otherEmpTask)).toBe(false);
    expect(() => assertCanAccessTaskRecord(techScope, otherEmpTask)).toThrow();
    expect(() => assertAssigneeOrSupervisor(techScope, otherEmpTask)).toThrow();

    expect(canAccessTaskRecord(techScope, assignedTask)).toBe(true);
    expect(() => assertAssigneeOrSupervisor(techScope, assignedTask)).not.toThrow();

    expect(canAccessTaskRecord(deptMgrScope, assignedTask)).toBe(true);
    expect(canAccessTaskRecord(deptMgrScope, otherEmpTask)).toBe(false);
  });

  it('grants granular permissions properly across RBAC roles', () => {
    const codes = new Set(PERMISSION_CATALOG.map((p) => p.code));
    expect(codes.has('tasks.approve')).toBe(true);
    expect(codes.has('tasks.dispatch')).toBe(true);
    expect(codes.has('tasks.materials.approve')).toBe(true);
    expect(codes.has('complaints.create')).toBe(true);

    const techRole = INITIAL_ROLES.find((r) => r.code === 'technician')!;
    expect(techRole.permissionCodes).toContain('tasks.field_execute');
    expect(techRole.permissionCodes).toContain('tasks.materials.request');
    expect(techRole.permissionCodes).not.toContain('tasks.approve');
    expect(techRole.permissionCodes).not.toContain('tasks.delete');

    const svcMgr = INITIAL_ROLES.find((r) => r.code === 'service_manager')!;
    expect(svcMgr.permissionCodes).toContain('tasks.approve');
    expect(svcMgr.permissionCodes).toContain('tasks.dispatch');
    expect(svcMgr.permissionCodes).toContain('tasks.materials.approve');
  });
});
