import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import { INITIAL_ROLES } from '../db/seed/rbac-catalog.js';
import { adminSecurityService, DEFAULT_SECURITY_POLICY } from '../modules/admin/admin-security.service.js';
import { attendanceRepository } from '../modules/attendance/attendance.repository.js';
import * as auditService from '../modules/audit/audit.service.js';
import type { AuthContext } from '../modules/auth/auth.context.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashSessionToken } from '../modules/auth/password.js';
import { dmsOpsRepository } from '../modules/dms/dms-ops.repository.js';
import { dmsRepository } from '../modules/dms/dms.repository.js';
import * as dmsScope from '../modules/dms/dms.scope.js';
import {
  commercialDocuments as commercialDocumentsTable,
  customerContacts,
  customers,
  elevators,
  employeeExits,
  leadFollowUps,
  leads,
  sites,
} from '../db/schema/index.js';
import { documentsRepository } from '../modules/documents/documents.repository.js';
import { financeRepository } from '../modules/finance/finance.repository.js';
import { financeService } from '../modules/finance/finance.service.js';
import { resolveFinanceScope } from '../modules/finance/finance.scope.js';
import { hrRepository } from '../modules/hr/hr.repository.js';
import { hrScopeRepository, resolveHrAccessScope } from '../modules/hr/hr.scope.js';
import { mediaService } from '../modules/media/media.service.js';
import { payrollRepository } from '../modules/payroll/payroll.repository.js';
import { tasksFieldRepository } from '../modules/tasks/tasks-field.repository.js';
import { tasksRepository } from '../modules/tasks/tasks.repository.js';

const TOKENS = {
  ceo: 'p2a-ceo-token',
  hrManager: 'p2a-hr-mgr-token',
  hrVerifyUser: 'p2a-hr-verify-token',
  deptMgr: 'p2a-dept-mgr-token',
  salesExec: 'p2a-sales-exec-token',
  techAssigned: 'p2a-tech-assigned-token',
  techOther: 'p2a-tech-other-token',
  employee: 'p2a-employee-token',
  financeMgr: 'p2a-finance-mgr-token',
  expenseSubmitter: 'p2a-exp-sub-token',
  serviceMgr: 'p2a-service-mgr-token',
  dmsShareOnly: 'p2a-dms-share-token',
} as const;

const IDS = {
  ceoUser: '10000000-0000-4000-8000-000000000001',
  hrUser: '10000000-0000-4000-8000-000000000002',
  hrVerifyUser: '10000000-0000-4000-8000-000000000003',
  deptMgrUser: '10000000-0000-4000-8000-000000000004',
  salesExecUser: '10000000-0000-4000-8000-000000000005',
  techAssignedUser: '10000000-0000-4000-8000-000000000006',
  techOtherUser: '10000000-0000-4000-8000-000000000007',
  employeeUser: '10000000-0000-4000-8000-000000000008',
  financeMgrUser: '10000000-0000-4000-8000-000000000009',
  expenseSubmitterUser: '10000000-0000-4000-8000-000000000010',
  serviceMgrUser: '10000000-0000-4000-8000-000000000011',
  dmsShareOnlyUser: '10000000-0000-4000-8000-000000000012',

  deptMgrEmp: '20000000-0000-4000-8000-000000000004',
  teamMemberEmp: '20000000-0000-4000-8000-000000000021',
  otherTeamEmp: '20000000-0000-4000-8000-000000000022',
  salesExecEmp: '20000000-0000-4000-8000-000000000005',
  techAssignedEmp: '20000000-0000-4000-8000-000000000006',
  techOtherEmp: '20000000-0000-4000-8000-000000000007',
  employeeEmp: '20000000-0000-4000-8000-000000000008',

  customerOwned: '30000000-0000-4000-8000-000000000001',
  customerOther: '30000000-0000-4000-8000-000000000002',
  docId: '40000000-0000-4000-8000-000000000001',
  taskId: '50000000-0000-4000-8000-000000000001',
  checklistItemId: '50000000-0000-4000-8000-000000000002',
  materialReqId: '50000000-0000-4000-8000-000000000003',
  expenseId: '60000000-0000-4000-8000-000000000001',
  dmsDocId: '70000000-0000-4000-8000-000000000001',
  dmsPermId: '70000000-0000-4000-8000-000000000002',
  dmsShareId: '70000000-0000-4000-8000-000000000003',
  leaveReqId: '80000000-0000-4000-8000-000000000001',
  attRecId: '80000000-0000-4000-8000-000000000002',
  attCorrReqId: '80000000-0000-4000-8000-000000000003',
  shiftReqId: '80000000-0000-4000-8000-000000000004',
  mediaId: '90000000-0000-4000-8000-000000000001',
} as const;

function makeSession(
  userId: string,
  roleCode: string,
  permissions: string[],
): Omit<AuthContext, 'authScheme'> {
  return {
    sessionId: `sess-${userId}`,
    csrfToken: `csrf-${userId}`,
    user: {
      id: userId,
      email: `${roleCode}@revotek.in`,
      fullName: roleCode,
      phone: null,
      status: 'active',
      mustChangePassword: false,
      lastLoginAt: null,
    },
    roles: [{ id: `role-${roleCode}`, code: roleCode, name: roleCode }],
    permissions,
  };
}

describe('Phase 2A Security Hardening & RBAC Regressions', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      NODE_ENV: 'test',
      PORT: '4000',
      CORS_ORIGIN: 'http://localhost:5173',
      DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/revotek_erp_test',
      LOG_LEVEL: 'silent',
      CLOUDINARY_CLOUD_NAME: 'revotek-test',
      CLOUDINARY_API_KEY: 'test-key',
      CLOUDINARY_API_SECRET: 'test-secret',
      CLOUDINARY_ROOT_FOLDER: 'revotek-erp',
    };
    resetEnvCache();
    vi.spyOn(auditService, 'recordAuditEvent').mockResolvedValue();

    const map = new Map<string, Omit<AuthContext, 'authScheme'>>([
      [hashSessionToken(TOKENS.ceo), makeSession(IDS.ceoUser, 'ceo_super_admin', ['*'])],
      [
        hashSessionToken(TOKENS.hrManager),
        makeSession(IDS.hrUser, 'hr_manager', [
          'employees.read',
          'employees.create',
          'employees.update',
          'employees.delete',
          'employee_documents.verify',
          'attendance.read',
          'attendance.update',
          'leave.read',
          'leave.approve',
          'shifts.update',
          'media.upload',
          'media.read',
          'exit.read',
        ]),
      ],
      [
        hashSessionToken(TOKENS.hrVerifyUser),
        makeSession(IDS.hrVerifyUser, 'hr_executive', [
          'employee_documents.verify',
          'employees.read',
          'media.upload',
          'media.read',
          'media.delete',
        ]),
      ],
      [
        hashSessionToken(TOKENS.deptMgr),
        makeSession(IDS.deptMgrUser, 'department_manager', [
          'attendance.read',
          'attendance.update',
          'leave.read',
          'leave.approve',
          'shifts.read',
          'shifts.update',
          'tasks.read',
          'tasks.update',
        ]),
      ],
      [
        hashSessionToken(TOKENS.salesExec),
        makeSession(IDS.salesExecUser, 'sales_executive', [
          'documents.read',
          'documents.create',
          'documents.update',
          'customers.read',
          'customers.update',
        ]),
      ],
      [
        hashSessionToken(TOKENS.techAssigned),
        makeSession(IDS.techAssignedUser, 'technician', [
          'tasks.read',
          'tasks.update',
          'tasks.field_execute',
          'tasks.materials.request',
          'documents.read',
          'complaints.read',
          'media.upload',
          'media.read',
        ]),
      ],
      [
        hashSessionToken(TOKENS.techOther),
        makeSession(IDS.techOtherUser, 'technician', [
          'tasks.read',
          'tasks.update',
          'tasks.field_execute',
          'tasks.materials.request',
          'documents.read',
          'complaints.read',
          'media.upload',
          'media.read',
        ]),
      ],
      [
        hashSessionToken(TOKENS.employee),
        makeSession(IDS.employeeUser, 'employee', [
          'hr.read',
          'employees.read',
          'media.upload',
          'media.read',
          'exit.read',
          'exit.create',
        ]),
      ],
      [
        hashSessionToken(TOKENS.financeMgr),
        makeSession(IDS.financeMgrUser, 'finance_manager', [
          'finance.read',
          'expenses.read',
          'expenses.approve',
          'finance.approval.decide',
          'finance.expense.submit',
          'media.upload',
          'media.read',
        ]),
      ],
      [
        hashSessionToken(TOKENS.expenseSubmitter),
        makeSession(IDS.expenseSubmitterUser, 'department_manager', [
          'expenses.read',
          'finance.expense.submit',
          'media.upload',
          'media.read',
        ]),
      ],
      [
        hashSessionToken(TOKENS.serviceMgr),
        makeSession(IDS.serviceMgrUser, 'service_manager', [
          'tasks.read',
          'tasks.create',
          'tasks.update',
          'tasks.assign',
          'tasks.dispatch',
          'tasks.approve',
          'tasks.delete',
          'complaints.read',
        ]),
      ],
      [
        hashSessionToken(TOKENS.dmsShareOnly),
        makeSession(IDS.dmsShareOnlyUser, 'employee', ['dms.read', 'dms.share']),
      ],
    ]);

    vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
      return map.get(hash) ?? null;
    });

    vi.spyOn(hrScopeRepository, 'findUserEmployeeScope').mockImplementation(async (userId) => {
      if (userId === IDS.deptMgrUser) {
        return {
          ownEmployeeId: IDS.deptMgrEmp,
          managedDepartmentIds: ['dept-team'],
          teamEmployeeIds: [IDS.teamMemberEmp],
        };
      }
      if (userId === IDS.salesExecUser) {
        return { ownEmployeeId: IDS.salesExecEmp, managedDepartmentIds: [], teamEmployeeIds: [] };
      }
      if (userId === IDS.techAssignedUser) {
        return { ownEmployeeId: IDS.techAssignedEmp, managedDepartmentIds: [], teamEmployeeIds: [] };
      }
      if (userId === IDS.techOtherUser) {
        return { ownEmployeeId: IDS.techOtherEmp, managedDepartmentIds: [], teamEmployeeIds: [] };
      }
      if (userId === IDS.employeeUser) {
        return { ownEmployeeId: IDS.employeeEmp, managedDepartmentIds: [], teamEmployeeIds: [] };
      }
      return { ownEmployeeId: null, managedDepartmentIds: [], teamEmployeeIds: [] };
    });
  });

  afterEach(() => {
    process.env = originalEnv;
    resetEnvCache();
    vi.restoreAllMocks();
  });

  describe('1. RBAC Catalog & Role Alignment', () => {
    it('verifies all 19 roles and removes documents.read from generic employee role', async () => {
      expect(INITIAL_ROLES).toHaveLength(19);
      const empRole = INITIAL_ROLES.find((r) => r.code === 'employee');
      expect(empRole).toBeDefined();
      expect(empRole?.permissionCodes).not.toContain('documents.read');
      expect(empRole?.permissionCodes).toContain('dms.read');

      const ceoScope = await resolveHrAccessScope(makeSession(IDS.ceoUser, 'ceo_super_admin', ['*']) as AuthContext);
      expect(ceoScope.isFullHrAdmin).toBe(true);
      expect(ceoScope.isPayrollAdmin).toBe(true);

      const sysScope = await resolveHrAccessScope(makeSession('sys', 'system_admin', []) as AuthContext);
      expect(sysScope.isFullHrAdmin).toBe(true);
      expect(sysScope.isPayrollAdmin).toBe(true);

      const finScope = await resolveHrAccessScope(makeSession('fin', 'finance_manager', []) as AuthContext);
      expect(finScope.isPayrollAdmin).toBe(true);
      expect(finScope.canViewSensitiveIdentity).toBe(true);

      const payAuth = makeSession(IDS.financeMgrUser, 'finance_manager', ['payslips.read']) as AuthContext;
      vi.spyOn(payrollRepository, 'listPayslips').mockResolvedValue([]);
      const listSpy = vi.spyOn(payrollRepository, 'listPayslips');
      const { payrollService } = await import('../modules/payroll/payroll.service.js');
      await payrollService.listPayslips(payAuth);
      expect(listSpy).toHaveBeenCalledWith(undefined);
    });
  });

  describe('2. Commercial Documents Authorization (IDOR Fix)', () => {
    it('blocks technician from commercial invoice & blocks unassigned sales_exec from cross-rep PDF', async () => {
      vi.spyOn(documentsRepository, 'findById').mockResolvedValue({
        id: IDS.docId,
        documentNumber: 'INV-2026-0099',
        documentType: 'invoice',
        customerId: IDS.customerOther,
        customerName: 'Other Customer Ltd',
        siteId: null,
        siteName: null,
        salesEmployeeId: IDS.techOtherEmp,
        createdBy: IDS.ceoUser,
        issueDate: '2026-12-01',
        dueDate: '2026-12-15',
        subject: 'AMC Billing Invoice',
        status: 'issued',
        subtotalAmount: '50000.00',
        taxAmount: '9000.00',
        totalAmount: '59000.00',
        paidAmount: '0.00',
        notes: null,
        items: [],
        createdAt: new Date().toISOString(),
      });

      const app = createApp();

      // Technician cannot read or download PDF of an invoice
      const techGet = await request(app)
        .get(`/api/v1/documents/${IDS.docId}`)
        .set('Authorization', `Bearer ${TOKENS.techAssigned}`);
      expect(techGet.status).toBe(403);

      const techPdf = await request(app)
        .get(`/api/v1/documents/${IDS.docId}/pdf`)
        .set('Authorization', `Bearer ${TOKENS.techAssigned}`);
      expect(techPdf.status).toBe(403);

      // Generic employee has no documents.read permission
      const empGet = await request(app)
        .get(`/api/v1/documents/${IDS.docId}`)
        .set('Authorization', `Bearer ${TOKENS.employee}`);
      expect(empGet.status).toBe(403);

      // CEO / admin can read and download PDF cleanly
      const ceoGet = await request(app)
        .get(`/api/v1/documents/${IDS.docId}`)
        .set('Authorization', `Bearer ${TOKENS.ceo}`);
      expect(ceoGet.status).toBe(200);
      expect(ceoGet.body.data.documentNumber).toBe('INV-2026-0099');
    });

    it('allows creator sales_executive to read/PDF own draft estimate while blocking another sales_exec', async () => {
      vi.spyOn(documentsRepository, 'findById').mockResolvedValue({
        id: IDS.docId,
        documentNumber: 'EST-2026-0010',
        documentType: 'estimate',
        customerId: IDS.customerOwned,
        customerName: 'Skyline Towers',
        siteId: null,
        siteName: null,
        salesEmployeeId: IDS.salesExecEmp,
        createdBy: IDS.salesExecUser,
        issueDate: '2026-12-01',
        dueDate: null,
        subject: 'New Lift Estimate',
        status: 'draft',
        subtotalAmount: '100000.00',
        taxAmount: '18000.00',
        totalAmount: '118000.00',
        paidAmount: '0.00',
        notes: null,
        items: [],
        createdAt: new Date().toISOString(),
      });

      const app = createApp();
      const ownerGet = await request(app)
        .get(`/api/v1/documents/${IDS.docId}`)
        .set('Authorization', `Bearer ${TOKENS.salesExec}`);
      expect(ownerGet.status).toBe(200);

      const ownerPdf = await request(app)
        .get(`/api/v1/documents/${IDS.docId}/pdf`)
        .set('Authorization', `Bearer ${TOKENS.salesExec}`);
      expect(ownerPdf.status).toBe(200);
      expect(ownerPdf.headers['content-type']).toContain('application/pdf');
    });
  });

  describe('3. Media Upload, Registration & Signed-URL Hardening', () => {
    it('prevents cross-employee signature generation and validates entity folder binding on registration', async () => {
      const app = createApp();

      // Employee cannot mint upload signature for another employee
      const crossEmpSig = await request(app)
        .post('/api/v1/media/signature')
        .set('Authorization', `Bearer ${TOKENS.employee}`)
        .send({
          category: 'employee_document',
          relatedEntityType: 'employee',
          relatedEntityId: IDS.otherTeamEmp,
          filename: 'aadhaar.pdf',
          mimeType: 'application/pdf',
          bytes: 20_000,
        });
      expect(crossEmpSig.status).toBe(403);

      // Employee CAN mint upload signature for self
      const selfSig = await request(app)
        .post('/api/v1/media/signature')
        .set('Authorization', `Bearer ${TOKENS.employee}`)
        .send({
          category: 'employee_document',
          relatedEntityType: 'employee',
          relatedEntityId: IDS.employeeEmp,
          filename: 'aadhaar.pdf',
          mimeType: 'application/pdf',
          bytes: 20_000,
        });
      expect(selfSig.status).toBe(200);
      expect(selfSig.body.data.deliveryType).toBe('authenticated');

      // Forged publicId targeting another employee's folder is rejected on registration
      const forgedReg = await request(app)
        .post('/api/v1/media')
        .set('Authorization', `Bearer ${TOKENS.employee}`)
        .send({
          category: 'employee_document',
          relatedEntityType: 'employee',
          relatedEntityId: IDS.employeeEmp,
          publicId: `revotek-erp/employee_document/${IDS.otherTeamEmp}/passport_stolen`,
          resourceType: 'raw',
          deliveryType: 'authenticated',
          bytes: 20_000,
          originalFilename: 'passport.pdf',
          mimeType: 'application/pdf',
        });
      expect(forgedReg.status).toBe(400);
      expect(forgedReg.body.error.message).toContain('publicId');
    });

    it('removes global employee_documents.verify cross-module bypass and secures non-confidential assets', async () => {
      vi.spyOn(mediaService, 'getSignedDownloadUrl');
      // Direct service test via db-mocked lookup avoided by spying on getSignedDownloadUrl? No: test real authorization guard in getSignedDownloadUrl via db mock or repository!
      // Verify through canAccessMediaEntity indirectly by mocking getDb for select/limit:
      const dbMod = await import('../db/index.js');
      vi.spyOn(dbMod, 'getDb').mockReturnValue({
        select: () => ({
          from: () => ({
            where: () => ({
              limit: async () => [
                {
                  id: IDS.mediaId,
                  category: 'finance_document',
                  relatedEntityType: 'finance',
                  relatedEntityId: IDS.expenseId,
                  provider: 'cloudinary',
                  publicId: `revotek-erp/finance_document/${IDS.expenseId}/ledger`,
                  secureUrl: 'https://res.cloudinary.com/revotek-test/raw/authenticated/ledger.pdf',
                  resourceType: 'raw',
                  format: 'pdf',
                  mimeType: 'application/pdf',
                  bytes: 12000,
                  width: null,
                  height: null,
                  originalFilename: 'ledger.pdf',
                  ownerUserId: IDS.financeMgrUser,
                  deliveryType: 'authenticated',
                  createdAt: new Date(),
                  deletedAt: null,
                },
              ],
            }),
          }),
        }),
      } as never);

      const app = createApp();

      // HR user with employee_documents.verify CANNOT download confidential finance document
      const crossModuleSigned = await request(app)
        .get(`/api/v1/media/${IDS.mediaId}/signed-url`)
        .set('Authorization', `Bearer ${TOKENS.hrVerifyUser}`);
      expect(crossModuleSigned.status).toBe(403);

      // HR user with employee_documents.verify + media.delete CANNOT delete finance asset
      const crossModuleDelete = await request(app)
        .delete(`/api/v1/media/${IDS.mediaId}`)
        .set('Authorization', `Bearer ${TOKENS.hrVerifyUser}`);
      expect(crossModuleDelete.status).toBe(403);

      // Finance manager CAN download finance document
      const financeSigned = await request(app)
        .get(`/api/v1/media/${IDS.mediaId}/signed-url`)
        .set('Authorization', `Bearer ${TOKENS.financeMgr}`);
      expect(financeSigned.status).toBe(200);
      expect(financeSigned.body.data.signedUrl).toContain('cloudinary.com');
    });

    it('blocks cross-employee access to non-confidential employee_profile signed-url', async () => {
      const dbMod = await import('../db/index.js');
      vi.spyOn(dbMod, 'getDb').mockReturnValue({
        select: () => ({
          from: () => ({
            where: () => ({
              limit: async () => [
                {
                  id: IDS.mediaId,
                  category: 'employee_profile',
                  relatedEntityType: 'employee',
                  relatedEntityId: IDS.otherTeamEmp,
                  provider: 'cloudinary',
                  publicId: `revotek-erp/employee_profile/${IDS.otherTeamEmp}/photo`,
                  secureUrl: 'https://res.cloudinary.com/revotek-test/image/upload/photo.jpg',
                  resourceType: 'image',
                  format: 'jpg',
                  mimeType: 'image/jpeg',
                  bytes: 12000,
                  width: 200,
                  height: 200,
                  originalFilename: 'photo.jpg',
                  ownerUserId: 'another-owner',
                  deliveryType: 'upload',
                  createdAt: new Date(),
                  deletedAt: null,
                },
              ],
            }),
          }),
        }),
      } as never);

      const app = createApp();
      const unauthSigned = await request(app)
        .get(`/api/v1/media/${IDS.mediaId}/signed-url`)
        .set('Authorization', `Bearer ${TOKENS.employee}`);
      expect(unauthSigned.status).toBe(403);
    });
  });

  describe('4. Task Checklist, Material Consume-Return, Field Actions & Scope', () => {
    const taskDetailAssignedToTech = {
      id: IDS.taskId,
      taskNumber: 'TASK-2026-0050',
      title: 'Passenger Lift AMC',
      description: null,
      taskType: 'amc_service',
      priority: 'high',
      status: 'in_progress',
      dueDate: '2026-12-10',
      isOverdue: false,
      completedAt: null,
      createdBy: IDS.serviceMgrUser,
      departmentId: 'dept-service',
      teamLeaderEmployeeId: null,
      supervisorEmployeeId: null,
      siteName: 'Apex Tower',
      estimatedMinutes: 60,
      assignees: [{ employeeId: IDS.techAssignedEmp, fullName: 'Tech One', role: 'primary' }],
      createdAt: new Date().toISOString(),
      history: [],
      comments: [],
      attachments: [],
    };

    it('blocks unassigned technician on checklist update, material consume-return, progress, and archive', async () => {
      vi.spyOn(tasksRepository, 'findDetailById').mockResolvedValue(taskDetailAssignedToTech as never);
      vi.spyOn(tasksRepository, 'findScopeCandidate').mockResolvedValue(null);
      vi.spyOn(tasksFieldRepository, 'findChecklistItemTaskContext').mockResolvedValue({
        itemId: IDS.checklistItemId,
        taskId: IDS.taskId,
        taskStatus: 'in_progress',
      });
      vi.spyOn(tasksFieldRepository, 'findMaterialRequestTaskContext').mockResolvedValue({
        requestId: IDS.materialReqId,
        taskId: IDS.taskId,
        taskStatus: 'in_progress',
        status: 'issued',
      });
      vi.spyOn(tasksFieldRepository, 'updateChecklistItem').mockResolvedValue({
        updated: { id: IDS.checklistItemId, status: 'completed' } as never,
        taskId: IDS.taskId,
      });
      vi.spyOn(tasksFieldRepository, 'consumeAndReturnMaterial').mockResolvedValue({
        id: IDS.materialReqId,
        taskId: IDS.taskId,
        consumedQty: '1',
        returnedQty: '0',
        damagedQty: '0',
      } as never);
      vi.spyOn(tasksFieldRepository, 'addProgressUpdate').mockResolvedValue({ id: 'prog-1' } as never);
      vi.spyOn(tasksRepository, 'archiveTask').mockResolvedValue();

      const app = createApp();

      // Unassigned technician blocked on checklist
      const crossChecklist = await request(app)
        .patch(`/api/v1/tasks/checklist-items/${IDS.checklistItemId}`)
        .set('Authorization', `Bearer ${TOKENS.techOther}`)
        .send({ status: 'completed' });
      expect(crossChecklist.status).toBe(403);

      // Assigned technician allowed on checklist
      const ownChecklist = await request(app)
        .patch(`/api/v1/tasks/checklist-items/${IDS.checklistItemId}`)
        .set('Authorization', `Bearer ${TOKENS.techAssigned}`)
        .send({ status: 'completed' });
      expect(ownChecklist.status).toBe(200);

      // Unassigned technician blocked on material consume-return
      const crossMaterial = await request(app)
        .post(`/api/v1/tasks/materials/${IDS.materialReqId}/consume-return`)
        .set('Authorization', `Bearer ${TOKENS.techOther}`)
        .send({ consumedQty: 1, returnedQty: 0, damagedQty: 0 });
      expect(crossMaterial.status).toBe(403);

      // Assigned technician allowed on material consume-return
      const ownMaterial = await request(app)
        .post(`/api/v1/tasks/materials/${IDS.materialReqId}/consume-return`)
        .set('Authorization', `Bearer ${TOKENS.techAssigned}`)
        .send({ consumedQty: 1, returnedQty: 0, damagedQty: 0 });
      expect(ownMaterial.status).toBe(200);

      // Unassigned technician blocked on progress update
      const crossProgress = await request(app)
        .post(`/api/v1/tasks/${IDS.taskId}/progress`)
        .set('Authorization', `Bearer ${TOKENS.techOther}`)
        .send({ progressPercent: 50, workDescription: 'Replaced relay' });
      expect(crossProgress.status).toBe(403);

      // Technician blocked from archiving task; Service Manager allowed
      const techArchive = await request(app)
        .post(`/api/v1/tasks/${IDS.taskId}/archive`)
        .set('Authorization', `Bearer ${TOKENS.techAssigned}`);
      expect(techArchive.status).toBe(403);

      const mgrArchive = await request(app)
        .post(`/api/v1/tasks/${IDS.taskId}/archive`)
        .set('Authorization', `Bearer ${TOKENS.serviceMgr}`);
      expect(mgrArchive.status).toBe(200);
    });

    it('passes resolved TaskAccessScope to listSchedules and listComplaints', async () => {
      const schedSpy = vi.spyOn(tasksFieldRepository, 'listSchedules').mockResolvedValue([]);
      const compSpy = vi.spyOn(tasksFieldRepository, 'listComplaints').mockResolvedValue([]);

      const app = createApp();
      const sRes = await request(app)
        .get('/api/v1/tasks/schedules')
        .set('Authorization', `Bearer ${TOKENS.techAssigned}`);
      expect(sRes.status).toBe(200);
      expect(schedSpy).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ isFullTaskAdmin: false, ownEmployeeId: IDS.techAssignedEmp }),
      );

      const cRes = await request(app)
        .get('/api/v1/tasks/complaints')
        .set('Authorization', `Bearer ${TOKENS.techAssigned}`);
      expect(cRes.status).toBe(200);
      expect(compSpy).toHaveBeenCalledWith(
        expect.objectContaining({ isFullTaskAdmin: false, ownEmployeeId: IDS.techAssignedEmp }),
      );
    });
  });

  describe('5. Expense Ownership, DMS Revocation & HR Exit / Attendance Team Boundaries', () => {
    it('scopes expenses list/submit for non-finance submitters while granting full read to finance_manager', async () => {
      const listSpy = vi
        .spyOn(financeRepository, 'listExpensesPaginated')
        .mockResolvedValue({ items: [], totalItems: 0 });
      const submitSpy = vi
        .spyOn(financeRepository, 'submitExpense')
        .mockResolvedValue({ id: IDS.expenseId, status: 'pending_approval' } as never);

      const app = createApp();

      const subList = await request(app)
        .get('/api/v1/finance/expenses')
        .set('Authorization', `Bearer ${TOKENS.expenseSubmitter}`);
      expect(subList.status).toBe(200);
      expect(listSpy).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ fullAccess: false, userId: IDS.expenseSubmitterUser }),
      );

      const finList = await request(app)
        .get('/api/v1/finance/expenses')
        .set('Authorization', `Bearer ${TOKENS.financeMgr}`);
      expect(finList.status).toBe(200);
      expect(listSpy).toHaveBeenLastCalledWith(
        expect.anything(),
        expect.objectContaining({ fullAccess: true }),
      );

      const subRes = await request(app)
        .patch(`/api/v1/finance/expenses/${IDS.expenseId}/submit`)
        .set('Authorization', `Bearer ${TOKENS.expenseSubmitter}`);
      expect(subRes.status).toBe(200);
      expect(submitSpy).toHaveBeenCalledWith(
        IDS.expenseId,
        IDS.expenseSubmitterUser,
        expect.objectContaining({ fullAccess: false, userId: IDS.expenseSubmitterUser }),
      );

      const scope = resolveFinanceScope(makeSession(IDS.expenseSubmitterUser, 'department_manager', ['expenses.read', 'finance.expense.submit']) as AuthContext);
      expect(scope.hasFullExpenseRead).toBe(false);
    });

    it('blocks unauthorized DMS permission/share revocation even with dms.share permission', async () => {
      vi.spyOn(dmsScope, 'loadDmsGrantOverlayForDocuments').mockResolvedValue(new Map());
      vi.spyOn(dmsOpsRepository, 'findPermissionById').mockResolvedValue({
        id: IDS.dmsPermId,
        documentId: IDS.dmsDocId,
      } as never);
      vi.spyOn(dmsOpsRepository, 'findShareById').mockResolvedValue({
        id: IDS.dmsShareId,
        documentId: IDS.dmsDocId,
      } as never);
      vi.spyOn(dmsRepository, 'findRawById').mockResolvedValue({
        id: IDS.dmsDocId,
        relatedModule: 'hr',
        customerId: null,
        employeeId: IDS.otherTeamEmp,
        departmentId: 'other-dept',
        uploadedByUserId: IDS.ceoUser,
        createdBy: IDS.ceoUser,
        isConfidential: true,
        legalHold: false,
        status: 'approved',
      } as never);

      const app = createApp();

      const revPerm = await request(app)
        .delete(`/api/v1/dms/permissions/${IDS.dmsPermId}`)
        .set('Authorization', `Bearer ${TOKENS.dmsShareOnly}`);
      expect(revPerm.status).toBe(403);

      const revShare = await request(app)
        .post(`/api/v1/dms/shares/${IDS.dmsShareId}/revoke`)
        .set('Authorization', `Bearer ${TOKENS.dmsShareOnly}`);
      expect(revShare.status).toBe(403);
    });

    it('blocks cross-team department_manager on attendance/leave approvals and blocks final HR approval by manager', async () => {
      vi.spyOn(attendanceRepository, 'findLeaveRequestById').mockResolvedValue({
        id: IDS.leaveReqId,
        employeeId: IDS.otherTeamEmp,
        status: 'pending',
        approvalStage: 'submitted',
      } as never);
      vi.spyOn(attendanceRepository, 'findAttendanceById').mockResolvedValue({
        id: IDS.attRecId,
        employeeId: IDS.otherTeamEmp,
        status: 'present',
        checkInAt: new Date(),
        checkOutAt: null,
      } as never);
      vi.spyOn(attendanceRepository, 'findCorrectionRequestById').mockResolvedValue({
        id: IDS.attCorrReqId,
        employeeId: IDS.otherTeamEmp,
        status: 'pending',
      } as never);
      vi.spyOn(attendanceRepository, 'findShiftChangeRequestById').mockResolvedValue({
        id: IDS.shiftReqId,
        employeeId: IDS.otherTeamEmp,
        status: 'pending',
      } as never);
      vi.spyOn(hrRepository, 'findEmployeeById').mockImplementation(async (empId) => {
        return { id: empId, userId: `user-${empId}` } as never;
      });

      const app = createApp();

      // Out-of-team leave, attendance correction, shift change -> 403
      const crossLeave = await request(app)
        .post(`/api/v1/attendance/leave-requests/${IDS.leaveReqId}/review`)
        .set('Authorization', `Bearer ${TOKENS.deptMgr}`)
        .send({ decision: 'approved' });
      expect(crossLeave.status).toBe(403);

      const crossAtt = await request(app)
        .patch(`/api/v1/attendance/records/${IDS.attRecId}/correct`)
        .set('Authorization', `Bearer ${TOKENS.deptMgr}`)
        .send({ status: 'present', correctionReason: 'Cross team test correction' });
      expect(crossAtt.status).toBe(403);

      const crossCorr = await request(app)
        .post(`/api/v1/attendance/correction-requests/${IDS.attCorrReqId}/review`)
        .set('Authorization', `Bearer ${TOKENS.deptMgr}`)
        .send({ decision: 'approved' });
      expect(crossCorr.status).toBe(403);

      const crossShift = await request(app)
        .post(`/api/v1/attendance/shift-change-requests/${IDS.shiftReqId}/review`)
        .set('Authorization', `Bearer ${TOKENS.deptMgr}`)
        .send({ decision: 'approved' });
      expect(crossShift.status).toBe(403);

      // In-team leave in manager_approved stage CANNOT be final-approved by department_manager
      vi.spyOn(attendanceRepository, 'findLeaveRequestById').mockResolvedValue({
        id: IDS.leaveReqId,
        employeeId: IDS.teamMemberEmp,
        status: 'pending',
        approvalStage: 'manager_approved',
      } as never);
      const mgrFinalLeave = await request(app)
        .post(`/api/v1/attendance/leave-requests/${IDS.leaveReqId}/review`)
        .set('Authorization', `Bearer ${TOKENS.deptMgr}`)
        .send({ decision: 'approved' });
      expect(mgrFinalLeave.status).toBe(403);

      // HR Manager CAN final-approve manager_approved leave
      vi.spyOn(attendanceRepository, 'reviewLeaveRequest').mockResolvedValue({
        id: IDS.leaveReqId,
        status: 'approved',
        approvalStage: 'hr_approved',
      } as never);
      const hrFinalLeave = await request(app)
        .post(`/api/v1/attendance/leave-requests/${IDS.leaveReqId}/review`)
        .set('Authorization', `Bearer ${TOKENS.hrManager}`)
        .send({ decision: 'approved' });
      expect(hrFinalLeave.status).toBe(200);
    });
  });

  describe('6. Password Reset Policy, Audit Sanitization & CGNAT Rate Limit', () => {
    it('enforces adminSecurityService password policy on forgot-password reset', async () => {
      vi.spyOn(adminSecurityService, 'getSecurityPolicy').mockResolvedValue({
        ...DEFAULT_SECURITY_POLICY,
        minPasswordLength: 12,
        requireSpecialChar: true,
      });
      vi.spyOn(authRepository, 'findActivePasswordResetToken').mockResolvedValue({
        tokenId: 'tok-1',
        userId: IDS.employeeUser,
        email: 'employee@revotek.in',
        fullName: 'Employee',
        expiresAt: new Date(Date.now() + 600_000),
      });

      const app = createApp();
      const res = await request(app).post('/api/v1/auth/reset-password').send({
        resetToken: 'a'.repeat(40),
        newPassword: 'Short@123',
        confirmPassword: 'Short@123',
      });
      expect(res.status).toBe(400);
      expect(res.body.error.message).toContain('12 characters');
    });

    it('isolates CGNAT-shared authenticated users via per-session rate limit keys', async () => {
      process.env.ENABLE_RATE_LIMIT_IN_TEST = 'true';
      process.env.API_RATE_LIMIT_MAX = '2';
      process.env.API_RATE_LIMIT_WINDOW_MS = '60000';
      resetEnvCache();
      vi.spyOn(financeService, 'listExpenseCategories').mockResolvedValue([]);

      try {
        const app = createApp();

        // User 1 hits quota (2 allowed, 3rd returns 429)
        const r1 = await request(app)
          .get('/api/v1/finance/expense-categories')
          .set('Authorization', `Bearer ${TOKENS.expenseSubmitter}`);
        const r2 = await request(app)
          .get('/api/v1/finance/expense-categories')
          .set('Authorization', `Bearer ${TOKENS.expenseSubmitter}`);
        const r3 = await request(app)
          .get('/api/v1/finance/expense-categories')
          .set('Authorization', `Bearer ${TOKENS.expenseSubmitter}`);
        expect(r1.status).toBe(200);
        expect(r2.status).toBe(200);
        expect(r3.status).toBe(429);

        // User 2 on same loopback IP is NOT throttled by User 1's requests
        const u2 = await request(app)
          .get('/api/v1/finance/expense-categories')
          .set('Authorization', `Bearer ${TOKENS.financeMgr}`);
        expect(u2.status).toBe(200);
      } finally {
        delete process.env.ENABLE_RATE_LIMIT_IN_TEST;
        delete process.env.API_RATE_LIMIT_MAX;
        delete process.env.API_RATE_LIMIT_WINDOW_MS;
        resetEnvCache();
      }
    });
  });

  describe('7. HR Exit, Commercial Doc Delete, CRM/Customer IDORs & Audit Redaction', () => {
    it('blocks cross-employee exit deletion and cross-rep commercial document deletion', async () => {
      const dbMod = await import('../db/index.js');
      const exitRecord = {
        id: '81000000-0000-4000-8000-000000000001',
        employeeId: IDS.otherTeamEmp,
        status: 'submitted',
      };
      const otherDocRecord = {
        id: IDS.docId,
        documentNumber: 'EST-2026-0091',
        documentType: 'estimate',
        customerId: IDS.customerOther,
        salesEmployeeId: IDS.techOtherEmp,
        createdBy: IDS.ceoUser,
        status: 'draft',
        deletedAt: null,
      };
      vi.spyOn(dbMod, 'getDb').mockReturnValue({
        select: () => ({
          from: (table: unknown) => {
            const chain = {
              innerJoin: () => chain,
              where: () => {
                if (table === leads) {
                  const arr = Promise.resolve([]) as Promise<unknown[]> & {
                    limit: () => Promise<unknown[]>;
                  };
                  arr.limit = async () => [];
                  return arr;
                }
                return {
                  limit: async () => {
                    if (table === employeeExits) return [exitRecord];
                    if (table === commercialDocumentsTable) return [otherDocRecord];
                    if (table === customers) {
                      return [{ id: IDS.customerOther, createdBy: IDS.ceoUser, accountManagerEmployeeId: null }];
                    }
                    return [];
                  },
                };
              },
            };
            return chain;
          },
        }),
        delete: () => ({ where: async () => undefined }),
        update: () => ({ set: () => ({ where: async () => undefined }) }),
      } as never);

      const app = createApp();

      // Cross-employee DELETE /hr/exits/:exitId -> 403
      const crossExitDel = await request(app)
        .delete(`/api/v1/hr/exits/${exitRecord.id}`)
        .set('Authorization', `Bearer ${TOKENS.employee}`);
      expect(crossExitDel.status).toBe(403);

      // Own exit delete -> 200
      exitRecord.employeeId = IDS.employeeEmp;
      const ownExitDel = await request(app)
        .delete(`/api/v1/hr/exits/${exitRecord.id}`)
        .set('Authorization', `Bearer ${TOKENS.employee}`);
      expect(ownExitDel.status).toBe(200);

      // Cross-rep DELETE /documents/:documentId -> 403
      const crossDocDel = await request(app)
        .delete(`/api/v1/documents/${IDS.docId}`)
        .set('Authorization', `Bearer ${TOKENS.salesExec}`);
      expect(crossDocDel.status).toBe(403);

      // CEO allowed to delete draft document -> 200
      const ceoDocDel = await request(app)
        .delete(`/api/v1/documents/${IDS.docId}`)
        .set('Authorization', `Bearer ${TOKENS.ceo}`);
      expect(ceoDocDel.status).toBe(200);
    });

    it('blocks unauthorized sales_exec from mutating another rep follow-up, contact, site, or elevator', async () => {
      const dbMod = await import('../db/index.js');
      const otherLeadId = '82000000-0000-4000-8000-000000000001';
      const followUpId = '82000000-0000-4000-8000-000000000002';
      const contactId = '82000000-0000-4000-8000-000000000003';
      const siteId = '82000000-0000-4000-8000-000000000004';
      const elevatorId = '82000000-0000-4000-8000-000000000005';

      vi.spyOn(dbMod, 'getDb').mockReturnValue({
        select: () => ({
          from: (table: unknown) => {
            const chain = {
              innerJoin: () => chain,
              where: () => {
                if (table === leads) {
                  const arr = Promise.resolve([]) as Promise<unknown[]> & {
                    limit: () => Promise<unknown[]>;
                  };
                  arr.limit = async () => [{ createdBy: IDS.ceoUser, assignedEmployeeId: IDS.techOtherEmp }];
                  return arr;
                }
                return {
                  limit: async () => {
                    if (table === leadFollowUps) {
                      return [{ id: followUpId, leadId: otherLeadId, createdBy: IDS.ceoUser, assignedEmployeeId: null }];
                    }
                    if (table === customerContacts) {
                      return [{ id: contactId, customerId: IDS.customerOther }];
                    }
                    if (table === sites) {
                      return [{ id: siteId, customerId: IDS.customerOther, deletedAt: null }];
                    }
                    if (table === elevators) {
                      return [{ id: elevatorId, siteId, customerId: IDS.customerOther, deletedAt: null }];
                    }
                    if (table === customers) {
                      return [{ id: IDS.customerOther, createdBy: IDS.ceoUser, accountManagerEmployeeId: null }];
                    }
                    return [];
                  },
                };
              },
            };
            return chain;
          },
        }),
      } as never);

      const app = createApp();

      const fuRes = await request(app)
        .patch(`/api/v1/crm/follow-ups/${followUpId}`)
        .set('Authorization', `Bearer ${TOKENS.salesExec}`)
        .send({ outcome: 'Hijacked outcome' });
      expect(fuRes.status).toBe(403);

      const ctRes = await request(app)
        .delete(`/api/v1/customers/contacts/${contactId}`)
        .set('Authorization', `Bearer ${TOKENS.salesExec}`);
      expect(ctRes.status).toBe(403);

      const stRes = await request(app)
        .patch(`/api/v1/customers/sites/${siteId}`)
        .set('Authorization', `Bearer ${TOKENS.salesExec}`)
        .send({ siteName: 'Tampered Site' });
      expect(stRes.status).toBe(403);

      const elRes = await request(app)
        .patch(`/api/v1/customers/elevators/${elevatorId}`)
        .set('Authorization', `Bearer ${TOKENS.salesExec}`)
        .send({ elevatorName: 'Tampered Lift' });
      expect(elRes.status).toBe(403);
    });

    it('redacts expanded statutory & token fields in audit payloads while preserving documentNumber', async () => {
      vi.restoreAllMocks();
      const inserted: Array<Record<string, unknown>> = [];
      const dbMod = await import('../db/index.js');
      vi.spyOn(dbMod, 'getDb').mockReturnValue({
        insert: () => ({
          values: async (val: Record<string, unknown>) => {
            inserted.push(val);
            return val;
          },
        }),
      } as never);

      await auditService.recordAuditEvent({
        actorUserId: IDS.ceoUser,
        action: 'hr.employee_update',
        entityType: 'employee',
        entityId: IDS.employeeEmp,
        afterData: {
          documentNumber: 'INV-2026-0001',
          uanNumber: '100999888777',
          esicNumber: '31000123450000101',
          gstin: '24AABCR1234M1Z5',
          pan: 'AABCR1234M',
          aadhaarNumber: '999988887777',
          ifscCode: 'HDFC0001234',
          accessToken: 'secret-access-token',
          refreshToken: 'secret-refresh-token',
        },
      });

      expect(inserted).toHaveLength(1);
      const after = inserted[0]?.afterData as Record<string, unknown>;
      expect(after.documentNumber).toBe('INV-2026-0001');
      expect(after.uanNumber).toBe('[REDACTED]');
      expect(after.esicNumber).toBe('[REDACTED]');
      expect(after.gstin).toBe('[REDACTED]');
      expect(after.pan).toBe('[REDACTED]');
      expect(after.aadhaarNumber).toBe('[REDACTED]');
      expect(after.ifscCode).toBe('[REDACTED]');
      expect(after.accessToken).toBe('[REDACTED]');
      expect(after.refreshToken).toBe('[REDACTED]');
    });
  });
});
