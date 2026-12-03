import { describe, expect, it } from 'vitest';
import {
  DMS_DEFAULT_CATEGORIES,
  DMS_REPORT_TYPES,
  MAX_IMAGE_UPLOAD_BYTES,
  createDmsDocumentSchema,
  createDmsShareSchema,
  dmsBulkZipSchema,
  dmsLegalHoldSchema,
  dmsRejectActionSchema,
  dmsSettingsSchema,
  mediaSignatureRequestSchema,
  uploadDmsVersionSchema,
  upsertDmsPermissionSchema,
} from '@revotek/shared';
import { INITIAL_ROLES, PERMISSION_CATALOG } from '../db/seed/rbac-catalog.js';
import {
  assertCanAccessDmsDocument,
  evaluateDmsCapabilities,
  type DmsAccessScope,
  type DmsDocumentAccessTarget,
} from '../modules/dms/dms.scope.js';
import { buildZipBuffer } from '../modules/dms/zip-builder.js';

function makeScope(overrides: Partial<DmsAccessScope>): DmsAccessScope {
  return {
    userId: 'user-1',
    userName: 'Staff User',
    roleCodes: ['employee'],
    permissions: new Set(['dms.read', 'dms.create']),
    isFullDmsAdmin: false,
    isHrManager: false,
    isAccountant: false,
    isSalesManager: false,
    isServiceManager: false,
    isDepartmentManager: false,
    isTechnician: false,
    ownEmployeeId: 'emp-1',
    ownDepartmentId: 'dept-ops',
    ownDesignationId: null,
    managedDepartmentIds: [],
    technicianCustomerIds: [],
    ...overrides,
  };
}

function makeDocTarget(overrides: Partial<DmsDocumentAccessTarget>): DmsDocumentAccessTarget {
  return {
    id: 'doc-1',
    relatedModule: 'company',
    customerId: null,
    employeeId: null,
    departmentId: null,
    uploadedByUserId: 'other-user',
    createdBy: 'other-user',
    isConfidential: false,
    legalHold: false,
    status: 'approved',
    ...overrides,
  };
}

describe('Enterprise DMS Validation, Versioning, Security, RBAC & ZIP', () => {
  it('validates DMS upload limits, categories, version, approval, share & settings schemas', () => {
    expect(DMS_DEFAULT_CATEGORIES).toHaveLength(14);
    expect(DMS_REPORT_TYPES).toHaveLength(7);

    const xlsxSig = mediaSignatureRequestSchema.safeParse({
      category: 'finance_document',
      relatedEntityType: 'dms_upload',
      relatedEntityId: 'CAT-FIN',
      filename: 'audit-ledger.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      bytes: 1024 * 512,
    });
    expect(xlsxSig.success).toBe(true);

    const oversizedImg = mediaSignatureRequestSchema.safeParse({
      category: 'company_document',
      relatedEntityType: 'dms_upload',
      relatedEntityId: 'CAT-COMP',
      filename: 'banner.png',
      mimeType: 'image/png',
      bytes: MAX_IMAGE_UPLOAD_BYTES,
    });
    expect(oversizedImg.success).toBe(false);

    const doc = createDmsDocumentSchema.parse({
      title: 'AMC Master Policy 2026',
      categoryId: '11111111-1111-4111-8111-111111111111',
      documentType: 'Policy',
      relatedModule: 'amc',
      mediaAssetId: '22222222-2222-4222-8222-222222222222',
      tags: ['amc', 'iso'],
      isConfidential: true,
      submitForApproval: true,
    });
    expect(doc.tags).toEqual(['amc', 'iso']);
    expect(doc.isConfidential).toBe(true);

    const ver = uploadDmsVersionSchema.parse({
      mediaAssetId: '33333333-3333-4333-8333-333333333333',
      changeDescription: 'Updated GST Annexures',
      resubmitApproval: true,
    });
    expect(ver.resubmitApproval).toBe(true);

    expect(() => dmsRejectActionSchema.parse({ remarks: 'x' })).toThrow();
    expect(dmsRejectActionSchema.parse({ remarks: 'Missing signature page' }).remarks).toBe(
      'Missing signature page',
    );

    const hold = dmsLegalHoldSchema.parse({ legalHold: true, reason: 'Pending legal review' });
    expect(hold.legalHold).toBe(true);

    const perm = upsertDmsPermissionSchema.parse({
      granteeType: 'department',
      granteeId: '44444444-4444-4444-8444-444444444444',
      canView: true,
      canDownload: true,
    });
    expect(perm.granteeType).toBe('department');

    const share = createDmsShareSchema.parse({
      shareType: 'internal',
      recipientUserId: '55555555-5555-4555-8555-555555555555',
    });
    expect(share.canDownload).toBe(true);

    const zip = dmsBulkZipSchema.parse({
      documentIds: ['11111111-1111-4111-8111-111111111111'],
    });
    expect(zip.documentIds).toHaveLength(1);

    const settings = dmsSettingsSchema.parse({});
    expect(settings.enableExternalSharing).toBe(false);
    expect(settings.expiryReminderIntervals).toEqual([30, 15, 7, 1, 0]);
  });

  it('enforces DMS IDOR, confidential ACLs, technician scoping & Legal Hold protections', () => {
    const techScope = makeScope({
      roleCodes: ['technician'],
      isTechnician: true,
      technicianCustomerIds: ['cust-assigned'],
    });
    const assignedCustDoc = makeDocTarget({ relatedModule: 'customer', customerId: 'cust-assigned' });
    const otherCustDoc = makeDocTarget({ relatedModule: 'customer', customerId: 'cust-foreign' });

    expect(evaluateDmsCapabilities(techScope, assignedCustDoc).canView).toBe(true);
    expect(evaluateDmsCapabilities(techScope, otherCustDoc).canView).toBe(false);
    expect(() => assertCanAccessDmsDocument(techScope, otherCustDoc, 'download')).toThrow(
      /permission/i,
    );

    const empScope = makeScope({ userId: 'emp-user-1', ownEmployeeId: 'emp-1' });
    const secretDoc = makeDocTarget({ isConfidential: true, relatedModule: 'company' });
    expect(evaluateDmsCapabilities(empScope, secretDoc).canView).toBe(false);

    // Explicit share overlay grants access to confidential doc
    const grantedCaps = evaluateDmsCapabilities(empScope, secretDoc, {
      canView: true,
      canDownload: true,
      canPrint: false,
      canEditMetadata: false,
      canUploadVersion: false,
      canApprove: false,
      canArchive: false,
      canShare: false,
    });
    expect(grantedCaps.canView).toBe(true);
    expect(grantedCaps.canDownload).toBe(true);
    expect(grantedCaps.canPrint).toBe(false);

    // Legal hold blocks deletion even for full admin
    const adminScope = makeScope({
      isFullDmsAdmin: true,
      permissions: new Set(['*', 'dms.delete']),
    });
    const heldDoc = makeDocTarget({ legalHold: true });
    expect(evaluateDmsCapabilities(adminScope, heldDoc).canDelete).toBe(false);
    expect(() => assertCanAccessDmsDocument(adminScope, heldDoc, 'delete')).toThrow(/permission/i);
  });

  it('verifies DMS & fixed employee_documents/documents RBAC permissions across seeded roles', () => {
    const codes = new Set(PERMISSION_CATALOG.map((p) => p.code));
    for (const p of [
      'dms.read',
      'dms.create',
      'dms.update',
      'dms.approve',
      'dms.archive',
      'dms.delete',
      'dms.share',
      'dms.categories.manage',
      'dms.folders.manage',
      'dms.retention.manage',
      'dms.settings.manage',
      'dms.export',
      'media.delete',
      'employee_documents.verify',
      'documents.update',
    ]) {
      expect(codes.has(p)).toBe(true);
    }

    const hrMgr = INITIAL_ROLES.find((r) => r.code === 'hr_manager');
    expect(hrMgr?.permissionCodes).toContain('employee_documents.verify');
    expect(hrMgr?.permissionCodes).toContain('dms.approve');

    const accountant = INITIAL_ROLES.find((r) => r.code === 'accountant');
    expect(accountant?.permissionCodes).toContain('invoices.approve');
    expect(accountant?.permissionCodes).toContain('dms.read');

    const tech = INITIAL_ROLES.find((r) => r.code === 'technician');
    expect(tech?.permissionCodes).toContain('dms.read');
    expect(tech?.permissionCodes).not.toContain('dms.approve');
    expect(tech?.permissionCodes).not.toContain('dms.delete');
    expect(tech?.permissionCodes).not.toContain('dms.retention.manage');
  });

  it('builds valid PKZIP buffers with UTF-8 file entries for bulk ZIP downloads', () => {
    const zip = buildZipBuffer([
      { name: 'DOC-2026-0001_agreement.pdf', data: Buffer.from('%PDF-1.4 test content') },
      { name: 'DOC-2026-0002_spec.csv', data: Buffer.from('col1,col2\n1,2\n') },
    ]);
    // Standard PKZIP local header magic 0x50 0x4B 0x03 0x04
    expect(zip.subarray(0, 4).toString('hex')).toBe('504b0304');
    expect(zip.includes(Buffer.from('DOC-2026-0001_agreement.pdf'))).toBe(true);
    expect(zip.includes(Buffer.from('DOC-2026-0002_spec.csv'))).toBe(true);
  });
});
