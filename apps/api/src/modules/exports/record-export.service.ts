import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import type {
  RecordExportCompanyMeta,
  RecordExportDocument,
  RecordExportEntityType,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  amcContractElevators,
  amcContracts,
  amcVisits,
  attendanceRecords,
  auditLogs,
  candidateInterviews,
  commercialDocumentItems,
  commercialDocuments,
  crmEnquiries,
  crmOpportunities,
  customerContacts,
  customerDocuments,
  customerPayments,
  customers,
  departments,
  designations,
  elevators,
  elevatorServiceHistory,
  employeeAssetAllocations,
  employeeDocuments,
  employeeExits,
  employeeLoans,
  employees,
  employeeSkills,
  expenseCategories,
  expenses,
  goodsReceiptItems,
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
  mediaAssets,
  payrollItems,
  payrollRuns,
  performanceGoals,
  performanceReviews,
  purchaseOrderItems,
  purchaseOrders,
  purchaseRequests,
  purchaseReturns,
  recruitmentCandidates,
  recruitmentJobs,
  salaryAdvances,
  salaryStructures,
  serviceComplaints,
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
  users,
  warehouses,
} from '../../db/schema/index.js';
import { ForbiddenError, NotFoundError } from '../../shared/errors/app-error.js';
import { adminRepository } from '../admin/admin.repository.js';
import type { AuthContext } from '../auth/auth.context.js';
import {
  assertReadableEmployee,
  maskBankAccount,
  maskDocumentNumber,
  maskStatutoryId,
  resolveHrAccessScope,
  type HrAccessScope,
} from '../hr/hr.scope.js';
import { assertCanAccessCrmRecord, resolveCrmAccessScope } from '../crm/crm.scope.js';
import {
  assertCanAccessCustomerRecord,
  resolveCustomerAccessScope,
} from '../customers/customers.scope.js';
import { tasksService } from '../tasks/tasks.service.js';
import { renderRecordExportPdf } from './record-export-pdf.js';

const SENSITIVE_AUDIT_KEYS = new Set([
  'password',
  'passwordHash',
  'token',
  'tokenHash',
  'csrfToken',
  'otp',
  'secret',
]);

export function sanitizeExportFilenameSegment(value: string, fallback = 'RECORD'): string {
  const cleaned = value
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

export function str(value: unknown, fallback = '—'): string {
  if (value === null || value === undefined || value === '') return fallback;
  return String(value);
}

export function formatMoney(value: unknown): string {
  const n = Number(value ?? 0);
  if (Number.isNaN(n)) return 'INR 0.00';
  return `INR ${n.toFixed(2)}`;
}

export function sanitizeAuditJsonForExport(value: unknown): string {
  if (value === null || value === undefined) return '—';
  const scrub = (v: unknown): unknown => {
    if (!v || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map(scrub);
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      out[k] = SENSITIVE_AUDIT_KEYS.has(k) ? '[REDACTED]' : scrub(val);
    }
    return out;
  };
  try {
    return JSON.stringify(scrub(value)).slice(0, 1500);
  } catch {
    return '[Unserializable]';
  }
}

function assertPerm(auth: AuthContext, requiredAny: string[]): void {
  const permSet = new Set(auth.permissions);
  if (requiredAny.some((p) => permSet.has(p))) return;
  throw new ForbiddenError(`Missing required permission (${requiredAny.join(' or ')})`);
}

async function fetchImageBufferSafely(url: string | null | undefined): Promise<Buffer | null> {
  if (!url || !url.startsWith('https://')) return null;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(2500) });
    if (!response.ok) return null;
    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.startsWith('image/')) return null;
    const arrayBuffer = await response.arrayBuffer();
    if (arrayBuffer.byteLength === 0 || arrayBuffer.byteLength > 2 * 1024 * 1024) return null;
    return Buffer.from(arrayBuffer);
  } catch {
    return null;
  }
}

async function getCompanyBranding(): Promise<{
  meta: RecordExportCompanyMeta;
  logoBuffer: Buffer | null;
}> {
  const db = getDb();
  const settings = await adminRepository.getCompanySettings();
  const [logoAsset] = await db
    .select({ secureUrl: mediaAssets.secureUrl })
    .from(mediaAssets)
    .where(eq(mediaAssets.category, 'company_logo'))
    .orderBy(desc(mediaAssets.createdAt))
    .limit(1);

  const logoBuffer = await fetchImageBufferSafely(logoAsset?.secureUrl ?? null);

  return {
    meta: {
      name: settings.companyName || 'Revotek Elevators',
      legalName: settings.legalName ?? null,
      email: settings.email ?? null,
      phone: settings.phone ?? null,
      address: settings.address ?? null,
      gstin: settings.gstin ?? null,
    },
    logoBuffer,
  };
}

function makeBaseDoc(
  entityType: RecordExportEntityType,
  entityId: string,
  filenameBase: string,
  title: string,
  company: RecordExportCompanyMeta,
  subtitle?: string,
  securityNotice?: string,
): RecordExportDocument {
  return {
    entityType,
    entityId,
    filenameBase: sanitizeExportFilenameSegment(filenameBase, `${entityType}_${entityId.slice(0, 8)}`),
    title,
    subtitle,
    generatedAt: new Date().toISOString(),
    company,
    sections: [],
    tables: [],
    securityNotice,
  };
}

function buildCompanySection(company: RecordExportCompanyMeta) {
  return {
    title: 'A. Company Information',
    fields: [
      { label: 'Company Name', value: company.name },
      { label: 'Legal Entity', value: str(company.legalName) },
      { label: 'Contact Email', value: str(company.email) },
      { label: 'Contact Phone', value: str(company.phone) },
      { label: 'GSTIN', value: str(company.gstin) },
      { label: 'Office Address', value: str(company.address) },
    ],
  };
}

async function buildEmployeeRecord(
  id: string,
  auth: AuthContext,
  scope: HrAccessScope,
  company: RecordExportCompanyMeta,
): Promise<{ document: RecordExportDocument; photoUrl: string | null }> {
  if (!auth.permissions.includes('employees.read') && scope.ownEmployeeId !== id) {
    throw new ForbiddenError('Missing employees.read permission');
  }
  assertReadableEmployee(scope, id);

  const db = getDb();
  const [emp] = await db.select().from(employees).where(eq(employees.id, id)).limit(1);
  if (!emp || emp.deletedAt) {
    throw new NotFoundError('Employee record not found');
  }

  const [dept] = await db
    .select({ name: departments.name })
    .from(departments)
    .where(eq(departments.id, emp.departmentId))
    .limit(1);
  const [desig] = await db
    .select({ name: designations.name })
    .from(designations)
    .where(eq(designations.id, emp.designationId))
    .limit(1);

  let managerName = '—';
  if (emp.reportingManagerId) {
    const [mgr] = await db
      .select({ fullName: employees.fullName, employeeCode: employees.employeeCode })
      .from(employees)
      .where(eq(employees.id, emp.reportingManagerId))
      .limit(1);
    if (mgr) managerName = `${mgr.fullName} (${mgr.employeeCode})`;
  }

  let photoUrl: string | null = null;
  if (emp.profileMediaId) {
    const [photo] = await db
      .select({ secureUrl: mediaAssets.secureUrl })
      .from(mediaAssets)
      .where(eq(mediaAssets.id, emp.profileMediaId))
      .limit(1);
    photoUrl = photo?.secureUrl ?? null;
  }

  const attRows = await db
    .select({
      status: attendanceRecords.status,
      overtimeMinutes: attendanceRecords.overtimeMinutes,
    })
    .from(attendanceRecords)
    .where(eq(attendanceRecords.employeeId, id));

  let present = 0;
  let absent = 0;
  let halfDay = 0;
  let onLeave = 0;
  let wfh = 0;
  let overtimeMin = 0;
  for (const row of attRows) {
    overtimeMin += Number(row.overtimeMinutes ?? 0);
    if (row.status === 'present' || row.status === 'late') present += 1;
    else if (row.status === 'absent') absent += 1;
    else if (row.status === 'half_day') halfDay += 1;
    else if (row.status === 'on_leave') onLeave += 1;
    else if (row.status === 'wfh') wfh += 1;
  }

  const currentYear = new Date().getFullYear();
  const leaveRows = await db
    .select({
      leaveTypeName: leaveTypes.name,
      isPaid: leaveTypes.isPaid,
      allocatedDays: leaveBalances.allocatedDays,
      usedDays: leaveBalances.usedDays,
      year: leaveBalances.year,
    })
    .from(leaveBalances)
    .innerJoin(leaveTypes, eq(leaveBalances.leaveTypeId, leaveTypes.id))
    .where(eq(leaveBalances.employeeId, id));

  const yearBalances = leaveRows.filter((r) => r.year === currentYear);
  const effectiveBalances = yearBalances.length > 0 ? yearBalances : leaveRows;

  let paidLeaveDays = 0;
  let unpaidLeaveDays = 0;
  for (const lr of effectiveBalances) {
    const used = Number(lr.usedDays ?? 0);
    if (lr.isPaid) paidLeaveDays += used;
    else unpaidLeaveDays += used;
  }

  const docRows = await db
    .select({
      title: employeeDocuments.title,
      documentType: employeeDocuments.documentType,
      documentNumber: employeeDocuments.documentNumber,
      verificationStatus: employeeDocuments.verificationStatus,
      expiryDate: employeeDocuments.expiryDate,
    })
    .from(employeeDocuments)
    .where(eq(employeeDocuments.employeeId, id));

  const assetRows = await db
    .select({
      allocationNumber: employeeAssetAllocations.allocationNumber,
      itemName: items.name,
      category: employeeAssetAllocations.category,
      serialNumber: employeeAssetAllocations.serialNumber,
      status: employeeAssetAllocations.status,
      allocatedDate: employeeAssetAllocations.allocatedDate,
    })
    .from(employeeAssetAllocations)
    .innerJoin(items, eq(employeeAssetAllocations.itemId, items.id))
    .where(eq(employeeAssetAllocations.employeeId, id));

  const skillRows = await db
    .select({
      skillName: skills.name,
      level: employeeSkills.level,
      assessedDate: employeeSkills.assessedDate,
    })
    .from(employeeSkills)
    .innerJoin(skills, eq(employeeSkills.skillId, skills.id))
    .where(eq(employeeSkills.employeeId, id));

  const certRows = await db
    .select({
      programTitle: trainingPrograms.title,
      assessmentResult: trainingEnrollments.assessmentResult,
      certificateIssuedDate: trainingEnrollments.certificateIssuedDate,
    })
    .from(trainingEnrollments)
    .innerJoin(trainingPrograms, eq(trainingEnrollments.programId, trainingPrograms.id))
    .where(eq(trainingEnrollments.employeeId, id));

  const allowUnmaskedSensitive =
    scope.isFullHrAdmin && auth.permissions.includes('employee_documents.verify');

  const doc = makeBaseDoc(
    'employee',
    emp.id,
    `${emp.employeeCode}_Employee_Profile`,
    `Employee Profile — ${emp.fullName}`,
    company,
    `Employee ID: ${emp.employeeCode}  |  Status: ${emp.status.toUpperCase()}`,
    'Confidential HR Record — Masked statutory/document numbers applied per Revotek RBAC policy.',
  );

  const addressParts = [emp.address, emp.city, emp.state, emp.country, emp.postalCode].filter(Boolean);

  doc.sections = [
    buildCompanySection(company),
    {
      title: 'B. Employee Information',
      fields: [
        { label: 'Employee ID', value: emp.employeeCode },
        { label: 'Employee Name', value: emp.fullName },
        { label: 'Date of Birth', value: str(emp.dateOfBirth) },
        { label: 'Gender', value: str(emp.gender) },
        { label: 'Mobile Number', value: emp.phone },
        { label: 'Official Email', value: emp.email },
        { label: 'Address', value: addressParts.length > 0 ? addressParts.join(', ') : '—' },
        {
          label: 'Emergency Contact',
          value: emp.emergencyContactName
            ? `${emp.emergencyContactName}${emp.emergencyContactRelationship ? ` (${emp.emergencyContactRelationship})` : ''} — ${str(emp.emergencyContactPhone)}`
            : '—',
        },
      ],
    },
    {
      title: 'C. Employment Information',
      fields: [
        { label: 'Joining Date', value: emp.joiningDate },
        { label: 'Department', value: str(dept?.name) },
        { label: 'Designation', value: str(desig?.name) },
        { label: 'Reporting Manager', value: managerName },
        { label: 'Employment Type', value: emp.employmentType },
        { label: 'Employment Status', value: emp.status },
        { label: 'Work Location', value: str(emp.workLocation) },
        { label: 'Confirmation Date', value: str(emp.confirmationDate) },
      ],
    },
    {
      title: 'D. Attendance Summary',
      fields: [
        { label: 'Total Present Days', value: String(present + wfh) },
        { label: 'Total Absent Days', value: String(absent) },
        { label: 'Half Days', value: String(halfDay) },
        { label: 'Paid Leave Used', value: String(paidLeaveDays) },
        { label: 'Unpaid Leave Used', value: String(unpaidLeaveDays) },
        {
          label: 'Overtime Summary',
          value: `${overtimeMin} mins (${(overtimeMin / 60).toFixed(1)} hrs) | On-Leave Marks: ${onLeave}`,
        },
      ],
    },
  ];

  doc.tables = [
    {
      title: 'E. Leave Summary',
      sheetName: 'Leave Summary',
      columns: [
        { header: 'Leave Type', key: 'leaveType' },
        { header: 'Total Allocated', key: 'allocated' },
        { header: 'Used Leave', key: 'used' },
        { header: 'Remaining Balance', key: 'remaining' },
      ],
      rows: effectiveBalances.map((lr) => {
        const allocated = Number(lr.allocatedDays ?? 0);
        const used = Number(lr.usedDays ?? 0);
        return {
          leaveType: lr.leaveTypeName,
          allocated: allocated.toFixed(1),
          used: used.toFixed(1),
          remaining: Math.max(0, allocated - used).toFixed(1),
        };
      }),
    },
    {
      title: 'F1. Authorized Documents',
      sheetName: 'Documents',
      columns: [
        { header: 'Title', key: 'title' },
        { header: 'Type', key: 'type' },
        { header: 'Masked Ref', key: 'docNo' },
        { header: 'Verification', key: 'status' },
        { header: 'Expiry Date', key: 'expiry' },
      ],
      rows: docRows.map((d) => ({
        title: d.title,
        type: d.documentType,
        docNo: maskDocumentNumber(d.documentNumber, allowUnmaskedSensitive) ?? '—',
        status: d.verificationStatus,
        expiry: str(d.expiryDate),
      })),
    },
    {
      title: 'F2. Assigned Assets & Tools',
      sheetName: 'Assets',
      columns: [
        { header: 'Allocation #', key: 'number' },
        { header: 'Item', key: 'item' },
        { header: 'Category', key: 'category' },
        { header: 'Serial #', key: 'serial' },
        { header: 'Allocated Date', key: 'date' },
        { header: 'Status', key: 'status' },
      ],
      rows: assetRows.map((a) => ({
        number: a.allocationNumber,
        item: a.itemName,
        category: a.category,
        serial: str(a.serialNumber),
        date: a.allocatedDate,
        status: a.status,
      })),
    },
    {
      title: 'F3. Skills & Certifications',
      sheetName: 'Skills & Training',
      columns: [
        { header: 'Skill / Program', key: 'name' },
        { header: 'Type', key: 'kind' },
        { header: 'Level / Result', key: 'level' },
        { header: 'Date', key: 'date' },
      ],
      rows: [
        ...skillRows.map((s) => ({
          name: s.skillName,
          kind: 'Skill',
          level: s.level,
          date: s.assessedDate,
        })),
        ...certRows.map((c) => ({
          name: c.programTitle,
          kind: 'Training',
          level: c.assessmentResult,
          date: str(c.certificateIssuedDate),
        })),
      ],
    },
  ];

  return { document: doc, photoUrl };
}

export const recordExportService = {
  async buildRecordExport(
    entityType: RecordExportEntityType,
    id: string,
    auth: AuthContext,
  ): Promise<{
    document: RecordExportDocument;
    logoBuffer: Buffer | null;
    photoBuffer: Buffer | null;
  }> {
    const db = getDb();
    const { meta: company, logoBuffer } = await getCompanyBranding();
    const scope = await resolveHrAccessScope(auth, { requireEmployeeLookup: true });

    if (entityType === 'employee') {
      const { document, photoUrl } = await buildEmployeeRecord(id, auth, scope, company);
      const photoBuffer = await fetchImageBufferSafely(photoUrl);
      return { document, logoBuffer, photoBuffer };
    }

    if (entityType === 'department') {
      assertPerm(auth, ['departments.read', 'employees.read']);
      const [dept] = await db.select().from(departments).where(eq(departments.id, id)).limit(1);
      if (!dept || dept.deletedAt) throw new NotFoundError('Department not found');

      const deptEmps = await db
        .select({
          id: employees.id,
          employeeCode: employees.employeeCode,
          fullName: employees.fullName,
          email: employees.email,
          status: employees.status,
          joiningDate: employees.joiningDate,
        })
        .from(employees)
        .where(eq(employees.departmentId, id));

      const visibleEmps =
        scope.isFullHrAdmin || scope.isPayrollAdmin
          ? deptEmps
          : deptEmps.filter(
              (e) => e.id === scope.ownEmployeeId || scope.teamEmployeeIds.includes(e.id),
            );

      const doc = makeBaseDoc(
        'department',
        dept.id,
        `${dept.code}_Department_Report`,
        `Department Report — ${dept.name}`,
        company,
        `Code: ${dept.code} | Active: ${dept.isActive ? 'Yes' : 'No'}`,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Department Details',
          fields: [
            { label: 'Code', value: dept.code },
            { label: 'Name', value: dept.name },
            { label: 'Status', value: dept.isActive ? 'Active' : 'Inactive' },
            { label: 'Total Employees', value: String(deptEmps.length) },
            { label: 'Description', value: str(dept.description) },
          ],
        },
      ];
      doc.tables = [
        {
          title: 'Authorized Employee Summary',
          sheetName: 'Employees',
          columns: [
            { header: 'Employee ID', key: 'code' },
            { header: 'Name', key: 'name' },
            { header: 'Email', key: 'email' },
            { header: 'Joining Date', key: 'joiningDate' },
            { header: 'Status', key: 'status' },
          ],
          rows: visibleEmps.map((e) => ({
            code: e.employeeCode,
            name: e.fullName,
            email: e.email,
            joiningDate: e.joiningDate,
            status: e.status,
          })),
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'designation') {
      assertPerm(auth, ['designations.read', 'employees.read']);
      const [row] = await db.select().from(designations).where(eq(designations.id, id)).limit(1);
      if (!row || row.deletedAt) throw new NotFoundError('Designation not found');
      let deptName = '—';
      if (row.departmentId) {
        const [d] = await db
          .select({ name: departments.name })
          .from(departments)
          .where(eq(departments.id, row.departmentId))
          .limit(1);
        deptName = d?.name ?? '—';
      }
      const doc = makeBaseDoc(
        'designation',
        row.id,
        `${row.code}_Designation_Details`,
        `Designation — ${row.name}`,
        company,
        `Code: ${row.code}`,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Designation Information',
          fields: [
            { label: 'Code', value: row.code },
            { label: 'Title', value: row.name },
            { label: 'Department', value: deptName },
            { label: 'Hierarchy Level', value: String(row.level) },
            { label: 'Status', value: row.isActive ? 'Active' : 'Inactive' },
            { label: 'Description', value: str(row.description) },
          ],
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'employee_document') {
      assertPerm(auth, ['employee_documents.read', 'employees.read']);
      const [row] = await db
        .select()
        .from(employeeDocuments)
        .where(eq(employeeDocuments.id, id))
        .limit(1);
      if (!row || row.deletedAt) throw new NotFoundError('Employee document not found');
      assertReadableEmployee(scope, row.employeeId);
      const [emp] = await db
        .select({ fullName: employees.fullName, employeeCode: employees.employeeCode })
        .from(employees)
        .where(eq(employees.id, row.employeeId))
        .limit(1);
      const allowFull = scope.isFullHrAdmin && auth.permissions.includes('employee_documents.verify');
      const doc = makeBaseDoc(
        'employee_document',
        row.id,
        `${emp?.employeeCode ?? 'EMP'}_Document_${row.documentType}`,
        `Employee Document — ${row.title}`,
        company,
        `Verification Status: ${row.verificationStatus.toUpperCase()}`,
        'Private attachment storage URLs are excluded for security.',
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Document Metadata',
          fields: [
            { label: 'Employee', value: emp ? `${emp.fullName} (${emp.employeeCode})` : row.employeeId },
            { label: 'Document Type', value: row.documentType },
            { label: 'Title', value: row.title },
            {
              label: 'Document Number',
              value: maskDocumentNumber(row.documentNumber, allowFull) ?? '—',
            },
            { label: 'Issued Date', value: str(row.issuedDate) },
            { label: 'Expiry Date', value: str(row.expiryDate) },
            { label: 'Verification Status', value: row.verificationStatus },
            { label: 'Notes', value: str(row.notes) },
          ],
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'attendance') {
      assertPerm(auth, ['attendance.read', 'leave.read']);
      const [row] = await db
        .select()
        .from(attendanceRecords)
        .where(eq(attendanceRecords.id, id))
        .limit(1);
      if (!row) throw new NotFoundError('Attendance record not found');
      assertReadableEmployee(scope, row.employeeId);
      const [emp] = await db
        .select({ fullName: employees.fullName, employeeCode: employees.employeeCode })
        .from(employees)
        .where(eq(employees.id, row.employeeId))
        .limit(1);
      const doc = makeBaseDoc(
        'attendance',
        row.id,
        `${emp?.employeeCode ?? 'EMP'}_Attendance_${row.attendanceDate}`,
        `Attendance Record — ${emp?.fullName ?? row.employeeId}`,
        company,
        `Date: ${row.attendanceDate} | Status: ${row.status.toUpperCase()}`,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Attendance Details',
          fields: [
            { label: 'Employee', value: emp ? `${emp.fullName} (${emp.employeeCode})` : row.employeeId },
            { label: 'Attendance Date', value: row.attendanceDate },
            { label: 'Status', value: row.status },
            { label: 'Work Minutes', value: str(row.workMinutes, '0') },
            { label: 'Check-In', value: row.checkInAt ? row.checkInAt.toISOString() : '—' },
            { label: 'Check-Out', value: row.checkOutAt ? row.checkOutAt.toISOString() : '—' },
            { label: 'Late Minutes', value: String(row.lateMinutes) },
            { label: 'Overtime Minutes', value: String(row.overtimeMinutes) },
            { label: 'Field Visit', value: row.isFieldVisit ? 'Yes' : 'No' },
            { label: 'Remarks / Notes', value: str(row.notes ?? row.correctionReason) },
          ],
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'leave_request') {
      assertPerm(auth, ['leave.read', 'attendance.read']);
      const [row] = await db.select().from(leaveRequests).where(eq(leaveRequests.id, id)).limit(1);
      if (!row) throw new NotFoundError('Leave request not found');
      assertReadableEmployee(scope, row.employeeId);
      const [emp] = await db
        .select({ fullName: employees.fullName, employeeCode: employees.employeeCode })
        .from(employees)
        .where(eq(employees.id, row.employeeId))
        .limit(1);
      const [lt] = await db
        .select({ name: leaveTypes.name })
        .from(leaveTypes)
        .where(eq(leaveTypes.id, row.leaveTypeId))
        .limit(1);
      const doc = makeBaseDoc(
        'leave_request',
        row.id,
        `${emp?.employeeCode ?? 'EMP'}_Leave_${row.startDate}`,
        `Leave Application — ${emp?.fullName ?? row.employeeId}`,
        company,
        `Leave Type: ${lt?.name ?? '—'} | Status: ${row.status.toUpperCase()}`,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Leave Application & Approval Details',
          fields: [
            { label: 'Employee', value: emp ? `${emp.fullName} (${emp.employeeCode})` : row.employeeId },
            { label: 'Leave Type', value: str(lt?.name) },
            { label: 'Start Date', value: row.startDate },
            { label: 'End Date', value: row.endDate },
            { label: 'Total Days', value: String(row.totalDays) },
            { label: 'Half Day', value: row.isHalfDay ? `Yes (${str(row.halfDaySession)})` : 'No' },
            { label: 'Approval Stage', value: row.approvalStage },
            { label: 'Status', value: row.status },
            { label: 'Reason', value: row.reason },
            { label: 'Manager Remarks', value: str(row.managerRemarks) },
            { label: 'HR Review Remarks', value: str(row.reviewRemarks) },
          ],
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'leave_type') {
      assertPerm(auth, ['leave.read']);
      const [row] = await db.select().from(leaveTypes).where(eq(leaveTypes.id, id)).limit(1);
      if (!row) throw new NotFoundError('Leave type not found');
      const doc = makeBaseDoc(
        'leave_type',
        row.id,
        `${row.code}_Leave_Policy`,
        `Leave Policy — ${row.name}`,
        company,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Leave Type Configuration',
          fields: [
            { label: 'Code', value: row.code },
            { label: 'Name', value: row.name },
            { label: 'Annual Quota (Days)', value: String(row.annualQuotaDays) },
            { label: 'Paid Leave', value: row.isPaid ? 'Yes' : 'No' },
            { label: 'Allow Half Day', value: row.allowHalfDay ? 'Yes' : 'No' },
            { label: 'Requires Supporting Document', value: row.requiresDocument ? 'Yes' : 'No' },
            { label: 'Status', value: row.isActive ? 'Active' : 'Inactive' },
          ],
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'holiday') {
      assertPerm(auth, ['holidays.read']);
      const [row] = await db.select().from(holidays).where(eq(holidays.id, id)).limit(1);
      if (!row) throw new NotFoundError('Holiday not found');
      const doc = makeBaseDoc(
        'holiday',
        row.id,
        `Holiday_${row.holidayDate}_${row.name}`,
        `Holiday — ${row.name}`,
        company,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Holiday Details',
          fields: [
            { label: 'Holiday Name', value: row.name },
            { label: 'Date', value: row.holidayDate },
            { label: 'Type', value: row.holidayType },
            { label: 'Optional Holiday', value: row.isOptional ? 'Yes' : 'No' },
            { label: 'Description', value: str(row.description) },
          ],
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'shift') {
      assertPerm(auth, ['shifts.read']);
      const [row] = await db.select().from(shifts).where(eq(shifts.id, id)).limit(1);
      if (!row) throw new NotFoundError('Shift not found');
      const doc = makeBaseDoc(
        'shift',
        row.id,
        `${row.code}_Shift_Schedule`,
        `Shift Schedule — ${row.name}`,
        company,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Shift Configuration',
          fields: [
            { label: 'Code', value: row.code },
            { label: 'Shift Name', value: row.name },
            { label: 'Timing', value: `${row.startTime} - ${row.endTime}` },
            { label: 'Grace Period', value: `${row.graceMinutes} mins` },
            { label: 'Break Duration', value: `${row.breakMinutes} mins` },
            {
              label: 'Overtime Eligible',
              value: row.overtimeEnabled ? `Yes (${row.overtimeRateMultiplier}x)` : 'No',
            },
            { label: 'Status', value: row.isActive ? 'Active' : 'Inactive' },
          ],
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'candidate') {
      assertPerm(auth, ['recruitment.read']);
      const [row] = await db
        .select()
        .from(recruitmentCandidates)
        .where(eq(recruitmentCandidates.id, id))
        .limit(1);
      if (!row) throw new NotFoundError('Candidate not found');
      const [job] = await db
        .select({ title: recruitmentJobs.title, jobCode: recruitmentJobs.jobCode })
        .from(recruitmentJobs)
        .where(eq(recruitmentJobs.id, row.jobId))
        .limit(1);
      const interviewRows = await db
        .select()
        .from(candidateInterviews)
        .where(eq(candidateInterviews.candidateId, id));
      const doc = makeBaseDoc(
        'candidate',
        row.id,
        `Candidate_${row.candidateName}`,
        `Candidate Profile — ${row.candidateName}`,
        company,
        `Stage: ${row.stage.toUpperCase()}`,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Candidate Details',
          fields: [
            { label: 'Full Name', value: row.candidateName },
            { label: 'Applied Job', value: job ? `${job.title} (${job.jobCode})` : row.jobId },
            { label: 'Email', value: row.email },
            { label: 'Phone', value: row.phone },
            { label: 'Applied Date', value: row.appliedDate },
            { label: 'Current Stage', value: row.stage },
            { label: 'Experience Summary', value: str(row.experienceSummary) },
            { label: 'Skills', value: str(row.skills) },
            { label: 'Notes', value: str(row.notes) },
          ],
        },
      ];
      doc.tables = [
        {
          title: 'Interview History',
          sheetName: 'Interviews',
          columns: [
            { header: 'Scheduled At', key: 'scheduledAt' },
            { header: 'Mode', key: 'mode' },
            { header: 'Status', key: 'status' },
            { header: 'Rating', key: 'rating' },
            { header: 'Feedback', key: 'feedback' },
          ],
          rows: interviewRows.map((iv) => ({
            scheduledAt: iv.scheduledAt.toISOString().slice(0, 16),
            mode: iv.mode,
            status: iv.status,
            rating: iv.rating ?? '—',
            feedback: str(iv.feedback),
          })),
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'job_opening') {
      assertPerm(auth, ['recruitment.read']);
      const [row] = await db
        .select()
        .from(recruitmentJobs)
        .where(eq(recruitmentJobs.id, id))
        .limit(1);
      if (!row) throw new NotFoundError('Job opening not found');
      const doc = makeBaseDoc(
        'job_opening',
        row.id,
        `${row.jobCode}_Job_Opening`,
        `Job Opening — ${row.title}`,
        company,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Requisition Details',
          fields: [
            { label: 'Job Code', value: row.jobCode },
            { label: 'Title', value: row.title },
            { label: 'Openings', value: String(row.openingsCount) },
            { label: 'Status', value: row.status },
            { label: 'Required Experience', value: str(row.requiredExperience) },
            { label: 'Required Skills', value: str(row.requiredSkills) },
            { label: 'Description', value: row.description },
          ],
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'interview') {
      assertPerm(auth, ['recruitment.read']);
      const [row] = await db
        .select()
        .from(candidateInterviews)
        .where(eq(candidateInterviews.id, id))
        .limit(1);
      if (!row) throw new NotFoundError('Interview not found');
      const [cand] = await db
        .select({ candidateName: recruitmentCandidates.candidateName })
        .from(recruitmentCandidates)
        .where(eq(recruitmentCandidates.id, row.candidateId))
        .limit(1);
      const doc = makeBaseDoc(
        'interview',
        row.id,
        `Interview_${cand?.candidateName ?? row.id.slice(0, 8)}`,
        `Interview Evaluation — ${cand?.candidateName ?? 'Candidate'}`,
        company,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Interview Record',
          fields: [
            { label: 'Candidate', value: str(cand?.candidateName) },
            { label: 'Scheduled At', value: row.scheduledAt.toISOString() },
            { label: 'Mode', value: row.mode },
            { label: 'Location / Link', value: str(row.locationOrLink) },
            { label: 'Status', value: row.status },
            { label: 'Rating', value: row.rating ? `${row.rating}/5` : '—' },
            { label: 'Feedback', value: str(row.feedback) },
          ],
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'performance_review') {
      assertPerm(auth, ['performance.read']);
      const [row] = await db
        .select()
        .from(performanceReviews)
        .where(eq(performanceReviews.id, id))
        .limit(1);
      if (!row) throw new NotFoundError('Performance review not found');
      assertReadableEmployee(scope, row.employeeId);
      const [emp] = await db
        .select({ fullName: employees.fullName, employeeCode: employees.employeeCode })
        .from(employees)
        .where(eq(employees.id, row.employeeId))
        .limit(1);
      const doc = makeBaseDoc(
        'performance_review',
        row.id,
        `${emp?.employeeCode ?? 'EMP'}_Performance_${row.reviewPeriod}`,
        `Performance Report — ${emp?.fullName ?? row.employeeId}`,
        company,
        `Review Period: ${row.reviewPeriod} | Rating: ${row.rating}/5`,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Performance Review Details',
          fields: [
            { label: 'Employee', value: emp ? `${emp.fullName} (${emp.employeeCode})` : row.employeeId },
            { label: 'Review Period', value: row.reviewPeriod },
            { label: 'Review Date', value: row.reviewDate },
            { label: 'Rating', value: `${row.rating} / 5` },
            { label: 'Status', value: row.status },
            { label: 'Promotion Recommended', value: row.promotionRecommended ? 'Yes' : 'No' },
            { label: 'Goals Summary', value: row.goalsSummary },
            { label: 'Strengths', value: str(row.strengths) },
            { label: 'Areas for Improvement', value: str(row.areasForImprovement) },
            { label: 'Employee Feedback', value: str(row.employeeFeedback) },
          ],
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'goal') {
      assertPerm(auth, ['performance.read']);
      const [row] = await db
        .select()
        .from(performanceGoals)
        .where(eq(performanceGoals.id, id))
        .limit(1);
      if (!row) throw new NotFoundError('Performance goal not found');
      assertReadableEmployee(scope, row.employeeId);
      const [emp] = await db
        .select({ fullName: employees.fullName, employeeCode: employees.employeeCode })
        .from(employees)
        .where(eq(employees.id, row.employeeId))
        .limit(1);
      const doc = makeBaseDoc(
        'goal',
        row.id,
        `${emp?.employeeCode ?? 'EMP'}_KPI_${row.reviewPeriod}`,
        `Performance Goal — ${row.title}`,
        company,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'KPI Goal Details',
          fields: [
            { label: 'Employee', value: emp ? `${emp.fullName} (${emp.employeeCode})` : row.employeeId },
            { label: 'Review Period', value: row.reviewPeriod },
            { label: 'Goal Title', value: row.title },
            { label: 'Target', value: `${row.targetValue} ${row.unit}` },
            { label: 'Achieved', value: `${row.achievedValue} ${row.unit}` },
            { label: 'Due Date', value: str(row.dueDate) },
            { label: 'Status', value: row.status },
          ],
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'training_program') {
      assertPerm(auth, ['training.read']);
      const [row] = await db
        .select()
        .from(trainingPrograms)
        .where(eq(trainingPrograms.id, id))
        .limit(1);
      if (!row) throw new NotFoundError('Training program not found');
      const enrollments = await db
        .select({
          employeeId: employees.id,
          employeeCode: employees.employeeCode,
          fullName: employees.fullName,
          attendanceStatus: trainingEnrollments.attendanceStatus,
          assessmentScore: trainingEnrollments.assessmentScore,
          assessmentResult: trainingEnrollments.assessmentResult,
        })
        .from(trainingEnrollments)
        .innerJoin(employees, eq(trainingEnrollments.employeeId, employees.id))
        .where(eq(trainingEnrollments.programId, id));

      const visibleEnrollments =
        scope.isFullHrAdmin || scope.isPayrollAdmin
          ? enrollments
          : enrollments.filter(
              (e) =>
                e.employeeId === scope.ownEmployeeId || scope.teamEmployeeIds.includes(e.employeeId),
            );

      const doc = makeBaseDoc(
        'training_program',
        row.id,
        `${row.code}_Training_Program`,
        `Training Program — ${row.title}`,
        company,
        `Code: ${row.code} | Date: ${row.scheduledDate}`,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Training Details',
          fields: [
            { label: 'Program Code', value: row.code },
            { label: 'Title', value: row.title },
            { label: 'Trainer', value: row.trainerName },
            { label: 'Scheduled Date', value: row.scheduledDate },
            { label: 'Duration (Hours)', value: String(row.durationHours) },
            { label: 'Location', value: str(row.location) },
            { label: 'Status', value: row.status },
            { label: 'Description', value: str(row.description) },
          ],
        },
      ];
      doc.tables = [
        {
          title: 'Authorized Participants',
          sheetName: 'Enrollments',
          columns: [
            { header: 'Employee ID', key: 'code' },
            { header: 'Name', key: 'name' },
            { header: 'Attendance', key: 'attendance' },
            { header: 'Score', key: 'score' },
            { header: 'Result', key: 'result' },
          ],
          rows: visibleEnrollments.map((e) => ({
            code: e.employeeCode,
            name: e.fullName,
            attendance: e.attendanceStatus,
            score: e.assessmentScore ?? '—',
            result: e.assessmentResult,
          })),
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'training_enrollment') {
      assertPerm(auth, ['training.read']);
      const [row] = await db
        .select()
        .from(trainingEnrollments)
        .where(eq(trainingEnrollments.id, id))
        .limit(1);
      if (!row) throw new NotFoundError('Training enrollment not found');
      assertReadableEmployee(scope, row.employeeId);
      const [emp] = await db
        .select({ fullName: employees.fullName, employeeCode: employees.employeeCode })
        .from(employees)
        .where(eq(employees.id, row.employeeId))
        .limit(1);
      const [prog] = await db
        .select({ title: trainingPrograms.title, code: trainingPrograms.code })
        .from(trainingPrograms)
        .where(eq(trainingPrograms.id, row.programId))
        .limit(1);
      const doc = makeBaseDoc(
        'training_enrollment',
        row.id,
        `${emp?.employeeCode ?? 'EMP'}_Training_${prog?.code ?? 'CERT'}`,
        `Training Certification — ${emp?.fullName ?? row.employeeId}`,
        company,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Certification & Assessment',
          fields: [
            { label: 'Employee', value: emp ? `${emp.fullName} (${emp.employeeCode})` : row.employeeId },
            { label: 'Program', value: prog ? `${prog.title} (${prog.code})` : row.programId },
            { label: 'Attendance Status', value: row.attendanceStatus },
            { label: 'Assessment Score', value: str(row.assessmentScore) },
            { label: 'Assessment Result', value: row.assessmentResult },
            { label: 'Certificate Issued Date', value: str(row.certificateIssuedDate) },
            { label: 'Certificate Expiry Date', value: str(row.certificateExpiryDate) },
          ],
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'asset_allocation') {
      assertPerm(auth, ['hr_assets.read']);
      const [row] = await db
        .select()
        .from(employeeAssetAllocations)
        .where(eq(employeeAssetAllocations.id, id))
        .limit(1);
      if (!row) throw new NotFoundError('Asset allocation not found');
      assertReadableEmployee(scope, row.employeeId);
      const [emp] = await db
        .select({ fullName: employees.fullName, employeeCode: employees.employeeCode })
        .from(employees)
        .where(eq(employees.id, row.employeeId))
        .limit(1);
      const [item] = await db
        .select({ name: items.name, sku: items.sku })
        .from(items)
        .where(eq(items.id, row.itemId))
        .limit(1);
      const doc = makeBaseDoc(
        'asset_allocation',
        row.id,
        `${row.allocationNumber}_Asset_Allocation`,
        `Asset Allocation — ${row.allocationNumber}`,
        company,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Allocation Information',
          fields: [
            { label: 'Allocation #', value: row.allocationNumber },
            { label: 'Employee', value: emp ? `${emp.fullName} (${emp.employeeCode})` : row.employeeId },
            { label: 'Asset / Item', value: item ? `${item.name} (${item.sku})` : row.itemId },
            { label: 'Category', value: row.category },
            { label: 'Serial Number', value: str(row.serialNumber) },
            { label: 'Quantity', value: String(row.quantity) },
            { label: 'Allocated Date', value: row.allocatedDate },
            { label: 'Expected Return Date', value: str(row.expectedReturnDate) },
            { label: 'Returned Date', value: str(row.returnedDate) },
            { label: 'Status', value: row.status },
            { label: 'Condition on Issue', value: row.conditionOnIssue },
            { label: 'Condition on Return', value: str(row.conditionOnReturn) },
          ],
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'employee_exit') {
      assertPerm(auth, ['exit.read', 'employees.read']);
      const [row] = await db
        .select()
        .from(employeeExits)
        .where(eq(employeeExits.id, id))
        .limit(1);
      if (!row) throw new NotFoundError('Employee exit record not found');
      assertReadableEmployee(scope, row.employeeId);
      const [emp] = await db
        .select({ fullName: employees.fullName, employeeCode: employees.employeeCode })
        .from(employees)
        .where(eq(employees.id, row.employeeId))
        .limit(1);
      const doc = makeBaseDoc(
        'employee_exit',
        row.id,
        `${emp?.employeeCode ?? 'EMP'}_Exit_Clearance`,
        `Exit & Clearance Record — ${emp?.fullName ?? row.employeeId}`,
        company,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Separation & Clearance',
          fields: [
            { label: 'Employee', value: emp ? `${emp.fullName} (${emp.employeeCode})` : row.employeeId },
            { label: 'Resignation Date', value: row.resignationDate },
            { label: 'Last Working Day', value: row.lastWorkingDay },
            { label: 'Notice Period (Days)', value: String(row.noticePeriodDays) },
            { label: 'Exit Status', value: row.status },
            { label: 'Settlement Status', value: row.settlementStatus },
            { label: 'Final Settlement Amount', value: formatMoney(row.finalSettlementAmount) },
            { label: 'Assets Returned', value: row.assetsReturned ? 'Yes' : 'No' },
            { label: 'Tools Returned', value: row.toolsReturned ? 'Yes' : 'No' },
            { label: 'Pending Tasks Cleared', value: row.pendingTasksCleared ? 'Yes' : 'No' },
            { label: 'Reason', value: row.reason },
          ],
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'salary_structure') {
      if (!auth.permissions.includes('payroll.read')) {
        throw new ForbiddenError('Missing payroll.read permission');
      }
      const [row] = await db
        .select()
        .from(salaryStructures)
        .where(eq(salaryStructures.id, id))
        .limit(1);
      if (!row) throw new NotFoundError('Salary structure not found');
      assertReadableEmployee(scope, row.employeeId);
      const [emp] = await db
        .select({ fullName: employees.fullName, employeeCode: employees.employeeCode })
        .from(employees)
        .where(eq(employees.id, row.employeeId))
        .limit(1);
      const doc = makeBaseDoc(
        'salary_structure',
        row.id,
        `${emp?.employeeCode ?? 'EMP'}_Salary_Structure`,
        `Salary Structure — ${emp?.fullName ?? row.employeeId}`,
        company,
        `Effective From: ${row.effectiveFrom}`,
        'Confidential Payroll Data — Bank & statutory identifiers masked.',
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Compensation Components',
          fields: [
            { label: 'Employee', value: emp ? `${emp.fullName} (${emp.employeeCode})` : row.employeeId },
            { label: 'Effective From', value: row.effectiveFrom },
            { label: 'Basic Pay', value: formatMoney(row.basicPay) },
            { label: 'HRA', value: formatMoney(row.hra) },
            { label: 'Allowances', value: formatMoney(row.allowances) },
            { label: 'PF Deduction', value: formatMoney(row.pfDeduction) },
            { label: 'ESI Deduction', value: formatMoney(row.esiDeduction) },
            { label: 'Professional Tax', value: formatMoney(row.professionalTax) },
          ],
        },
        {
          title: 'Banking & Statutory (Masked)',
          fields: [
            { label: 'Bank Name', value: str(row.bankName) },
            { label: 'Bank Account', value: maskBankAccount(row.bankAccountNumber, false) ?? '—' },
            { label: 'IFSC Code', value: str(row.ifscCode) },
            { label: 'UAN Number', value: maskStatutoryId(row.uanNumber, false) ?? '—' },
            { label: 'ESIC Number', value: maskStatutoryId(row.esicNumber, false) ?? '—' },
            { label: 'Active', value: row.isActive ? 'Yes' : 'No' },
          ],
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'payroll_run') {
      assertPerm(auth, ['payroll.read']);
      const [row] = await db.select().from(payrollRuns).where(eq(payrollRuns.id, id)).limit(1);
      if (!row) throw new NotFoundError('Payroll run not found');
      const itemsRows = await db
        .select({
          employeeId: employees.id,
          employeeCode: employees.employeeCode,
          fullName: employees.fullName,
          payslipNumber: payrollItems.payslipNumber,
          grossPay: payrollItems.grossPay,
          netPay: payrollItems.netPay,
          payableDays: payrollItems.payableDays,
        })
        .from(payrollItems)
        .innerJoin(employees, eq(payrollItems.employeeId, employees.id))
        .where(eq(payrollItems.payrollRunId, id));

      const visibleItems =
        scope.isPayrollAdmin || scope.isFullHrAdmin
          ? itemsRows
          : itemsRows.filter(
              (r) =>
                r.employeeId === scope.ownEmployeeId || scope.teamEmployeeIds.includes(r.employeeId),
            );

      const doc = makeBaseDoc(
        'payroll_run',
        row.id,
        `${row.runNumber}_Payroll_Run`,
        `Payroll Run — ${row.runNumber}`,
        company,
        `Month: ${row.payrollMonth} | Status: ${row.status.toUpperCase()}`,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Run Summary',
          fields: [
            { label: 'Run Number', value: row.runNumber },
            { label: 'Payroll Month', value: row.payrollMonth },
            { label: 'Total Employees', value: String(row.totalEmployees) },
            { label: 'Total Gross', value: formatMoney(row.totalGross) },
            { label: 'Total Deductions', value: formatMoney(row.totalDeductions) },
            { label: 'Total Net Pay', value: formatMoney(row.totalNetPay) },
            { label: 'Status', value: row.status },
          ],
        },
      ];
      doc.tables = [
        {
          title: 'Authorized Employee Payslips in Run',
          sheetName: 'Payslips',
          columns: [
            { header: 'Employee ID', key: 'code' },
            { header: 'Employee Name', key: 'name' },
            { header: 'Payslip #', key: 'payslip' },
            { header: 'Payable Days', key: 'days' },
            { header: 'Gross Pay', key: 'gross' },
            { header: 'Net Pay', key: 'net' },
          ],
          rows: visibleItems.map((p) => ({
            code: p.employeeCode,
            name: p.fullName,
            payslip: p.payslipNumber,
            days: String(p.payableDays),
            gross: Number(p.grossPay).toFixed(2),
            net: Number(p.netPay).toFixed(2),
          })),
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'payslip') {
      assertPerm(auth, ['payroll.read']);
      const [row] = await db.select().from(payrollItems).where(eq(payrollItems.id, id)).limit(1);
      if (!row) throw new NotFoundError('Payslip not found');
      assertReadableEmployee(scope, row.employeeId);
      const [emp] = await db
        .select({ fullName: employees.fullName, employeeCode: employees.employeeCode })
        .from(employees)
        .where(eq(employees.id, row.employeeId))
        .limit(1);
      const [run] = await db
        .select({ status: payrollRuns.status, runNumber: payrollRuns.runNumber })
        .from(payrollRuns)
        .where(eq(payrollRuns.id, row.payrollRunId))
        .limit(1);

      const doc = makeBaseDoc(
        'payslip',
        row.id,
        `${row.payslipNumber}_${emp?.employeeCode ?? 'EMP'}_Payslip`,
        `Salary Payslip — ${row.payslipNumber}`,
        company,
        `Month: ${row.payrollMonth} | Status: ${str(run?.status).toUpperCase()}`,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Employee & Attendance',
          fields: [
            { label: 'Employee', value: emp ? `${emp.fullName} (${emp.employeeCode})` : row.employeeId },
            { label: 'Payroll Month', value: row.payrollMonth },
            { label: 'Calendar Days', value: String(row.calendarDays) },
            { label: 'Payable Days', value: String(row.payableDays) },
            { label: 'Present Days', value: String(row.presentDays) },
            { label: 'Absent Days', value: String(row.absentDays) },
            { label: 'Paid / Unpaid Leave', value: `${row.paidLeaves} / ${row.unpaidLeaves}` },
            { label: 'Overtime Minutes', value: String(row.overtimeMinutes) },
          ],
        },
        {
          title: 'Earnings & Deductions',
          fields: [
            { label: 'Base Gross Pay', value: formatMoney(row.baseGrossPay) },
            { label: 'Overtime Pay', value: formatMoney(row.overtimePay) },
            { label: 'Earned Gross Pay', value: formatMoney(row.grossPay) },
            { label: 'Attendance Deduction', value: formatMoney(row.attendanceDeduction) },
            { label: 'Statutory Deductions', value: formatMoney(row.statutoryDeductions) },
            { label: 'TDS Deduction', value: formatMoney(row.tdsDeduction) },
            { label: 'Advance / Loan Recovery', value: formatMoney(Number(row.advanceDeduction) + Number(row.loanEmiDeduction)) },
            { label: 'Net Take-Home Pay', value: formatMoney(row.netPay) },
          ],
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'advance_loan') {
      assertPerm(auth, ['payroll.read']);
      const [adv] = await db.select().from(salaryAdvances).where(eq(salaryAdvances.id, id)).limit(1);
      if (adv) {
        assertReadableEmployee(scope, adv.employeeId);
        const [emp] = await db
          .select({ fullName: employees.fullName, employeeCode: employees.employeeCode })
          .from(employees)
          .where(eq(employees.id, adv.employeeId))
          .limit(1);
        const doc = makeBaseDoc(
          'advance_loan',
          adv.id,
          `${adv.advanceNumber}_Salary_Advance`,
          `Salary Advance — ${adv.advanceNumber}`,
          company,
        );
        doc.sections = [
          buildCompanySection(company),
          {
            title: 'Salary Advance Details',
            fields: [
              { label: 'Advance Number', value: adv.advanceNumber },
              { label: 'Employee', value: emp ? `${emp.fullName} (${emp.employeeCode})` : adv.employeeId },
              { label: 'Advance Date', value: adv.advanceDate },
              { label: 'Amount', value: formatMoney(adv.amount) },
              { label: 'Recovered Amount', value: formatMoney(adv.recoveredAmount) },
              { label: 'Installment Amount', value: formatMoney(adv.recoveryInstallmentAmount) },
              { label: 'Status', value: adv.status },
              { label: 'Reason', value: adv.reason },
            ],
          },
        ];
        return { document: doc, logoBuffer, photoBuffer: null };
      }

      const [loan] = await db.select().from(employeeLoans).where(eq(employeeLoans.id, id)).limit(1);
      if (!loan) throw new NotFoundError('Advance or loan record not found');
      assertReadableEmployee(scope, loan.employeeId);
      const [emp] = await db
        .select({ fullName: employees.fullName, employeeCode: employees.employeeCode })
        .from(employees)
        .where(eq(employees.id, loan.employeeId))
        .limit(1);
      const doc = makeBaseDoc(
        'advance_loan',
        loan.id,
        `${loan.loanNumber}_Employee_Loan`,
        `Employee Loan — ${loan.loanNumber}`,
        company,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Employee Loan Details',
          fields: [
            { label: 'Loan Number', value: loan.loanNumber },
            { label: 'Employee', value: emp ? `${emp.fullName} (${emp.employeeCode})` : loan.employeeId },
            { label: 'Disbursed Date', value: loan.disbursedDate },
            { label: 'Principal Amount', value: formatMoney(loan.principalAmount) },
            { label: 'Monthly EMI', value: formatMoney(loan.monthlyEmi) },
            { label: 'Remaining Balance', value: formatMoney(loan.remainingBalance) },
            { label: 'Status', value: loan.status },
            { label: 'Reason', value: loan.reason },
          ],
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'task') {
      assertPerm(auth, ['tasks.read', 'tasks.export']);
      const detail = await tasksService.getTaskDetail(id, auth);
      const canSeeCustomerPhone =
        auth.permissions.includes('customers.read') ||
        auth.roles.some((r) => ['ceo_super_admin', 'service_manager', 'service_coordinator'].includes(r.code));

      const latestVisit = detail.siteVisits?.[0];
      const latestConf = detail.customerConfirmations?.[0];
      const latestApproval = detail.approvals?.[0];

      const doc = makeBaseDoc(
        'task',
        detail.id,
        `${detail.taskNumber}_Field_Task_Report`,
        `Task & Field Service Report — ${detail.taskNumber}`,
        company,
        `${detail.title} | Status: ${detail.status.toUpperCase()}`,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Task Overview',
          fields: [
            { label: 'Task ID', value: detail.taskNumber },
            { label: 'Title', value: detail.title },
            { label: 'Category', value: str(detail.taskCategory) },
            { label: 'Task Type', value: detail.taskType },
            { label: 'Priority', value: detail.priority.toUpperCase() },
            { label: 'Status', value: detail.status.toUpperCase() },
            { label: 'Department', value: str(detail.departmentName) },
            { label: 'Due Date', value: detail.dueDate },
            { label: 'Completion Date', value: detail.completedAt ? detail.completedAt.slice(0, 16) : '-' },
            { label: 'Description', value: str(detail.description) },
          ],
        },
        {
          title: 'Customer, Site & Elevator Details',
          fields: [
            { label: 'Customer', value: str(detail.customerName) },
            { label: 'Site Name', value: str(detail.siteName) },
            { label: 'Site Address', value: str(detail.siteAddress) },
            { label: 'Elevator', value: detail.elevatorCode ? `${detail.elevatorCode} — ${detail.elevatorName ?? ''}` : str(detail.elevatorName) },
            { label: 'AMC Contract', value: str(detail.amcContractNumber) },
            { label: 'Complaint #', value: str(detail.complaintNumber) },
            { label: 'Contact Person', value: str(detail.contactPerson) },
            {
              label: 'Contact Phone',
              value: canSeeCustomerPhone ? str(detail.contactPhone) : (detail.contactPhone ? '******' + detail.contactPhone.slice(-4) : '-'),
            },
          ],
        },
        {
          title: 'Field Execution, Testing & Supervisor Sign-Off',
          fields: [
            { label: 'Scheduled Visit', value: detail.scheduledVisitDate ? `${detail.scheduledVisitDate} ${detail.expectedArrivalTime ?? ''}`.trim() : '-' },
            { label: 'Check-In Time', value: latestVisit ? latestVisit.checkInAt.slice(0, 16) : '-' },
            { label: 'Check-Out Time', value: latestVisit?.checkOutAt ? latestVisit.checkOutAt.slice(0, 16) : '-' },
            { label: 'Site Duration (Min)', value: str(latestVisit?.siteDurationMinutes) },
            { label: 'Work Performed', value: str(latestVisit?.workPerformed) },
            { label: 'Testing Results', value: str(latestVisit?.testingResults) },
            { label: 'Elevator Final Condition', value: str(latestVisit?.elevatorFinalCondition) },
            { label: 'Technician Remarks', value: str(latestVisit?.completionRemarks ?? detail.internalRemarks) },
            {
              label: 'Customer Confirmation',
              value: latestConf
                ? `${latestConf.confirmed ? 'CONFIRMED' : 'UNAVAILABLE/DECLINED'} by ${latestConf.customerName}${latestConf.rating ? ` (${latestConf.rating}/5)` : ''}`
                : '-',
            },
            { label: 'Customer Feedback / Reason', value: str(latestConf?.feedback ?? latestConf?.unavailableOrRefusedReason) },
            {
              label: 'Supervisor Approval',
              value: latestApproval
                ? `${latestApproval.action.toUpperCase()} by ${latestApproval.actorName ?? 'Supervisor'} (${latestApproval.createdAt.slice(0, 16)})`
                : '-',
            },
          ],
        },
      ];
      doc.tables = [
        {
          title: 'Assigned Employees',
          sheetName: 'Assignees',
          columns: [
            { header: 'Employee ID', key: 'code' },
            { header: 'Name', key: 'name' },
            { header: 'Role', key: 'role' },
            { header: 'Acceptance', key: 'acceptance' },
          ],
          rows: detail.assignees.map((a) => ({
            code: a.employeeCode,
            name: a.fullName,
            role: a.role,
            acceptance: str(a.acceptanceStatus),
          })),
        },
        {
          title: 'Inspection Checklists',
          sheetName: 'Checklists',
          columns: [
            { header: 'Checklist', key: 'checklist' },
            { header: 'Item', key: 'item' },
            { header: 'Status', key: 'status' },
            { header: 'Remarks', key: 'remarks' },
          ],
          rows: (detail.checklists ?? []).flatMap((cl) =>
            cl.items.map((ci) => ({
              checklist: cl.title,
              item: ci.title,
              status: ci.status.toUpperCase(),
              remarks: str(ci.remarks),
            })),
          ),
        },
        {
          title: 'Materials Used & Returned',
          sheetName: 'Materials',
          columns: [
            { header: 'SKU', key: 'sku' },
            { header: 'Material', key: 'name' },
            { header: 'Warehouse', key: 'warehouse' },
            { header: 'Issued', key: 'issued' },
            { header: 'Consumed', key: 'consumed' },
            { header: 'Returned', key: 'returned' },
            { header: 'Status', key: 'status' },
          ],
          rows: (detail.materialRequests ?? []).map((m) => ({
            sku: m.itemSku,
            name: m.itemName,
            warehouse: m.warehouseName,
            issued: str(m.issuedQty),
            consumed: str(m.consumedQty),
            returned: str(m.returnedQty),
            status: m.status.toUpperCase(),
          })),
        },
        {
          title: 'Photos & Attachments',
          sheetName: 'Attachments',
          columns: [
            { header: 'Category', key: 'category' },
            { header: 'Filename', key: 'filename' },
            { header: 'Caption', key: 'caption' },
            { header: 'Uploaded At', key: 'at' },
          ],
          rows: detail.attachments.map((at) => ({
            category: at.attachmentCategory,
            filename: at.originalFilename,
            caption: str(at.caption),
            at: at.createdAt.slice(0, 16),
          })),
        },
        {
          title: 'Status History',
          sheetName: 'Status History',
          columns: [
            { header: 'From', key: 'from' },
            { header: 'To', key: 'to' },
            { header: 'Changed By', key: 'by' },
            { header: 'Remarks', key: 'remarks' },
            { header: 'Changed At', key: 'at' },
          ],
          rows: detail.history.map((h) => ({
            from: str(h.fromStatus),
            to: h.toStatus,
            by: str(h.changedByName),
            remarks: str(h.remarks),
            at: h.createdAt.slice(0, 16),
          })),
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'lead') {
      assertPerm(auth, ['leads.read']);
      const scope = await resolveCrmAccessScope(auth);
      const [row] = await db.select().from(leads).where(eq(leads.id, id)).limit(1);
      if (!row || row.deletedAt) throw new NotFoundError('Lead not found');
      assertCanAccessCrmRecord(scope, row);

      const [srcRow, empRow, followUps, enquiryRows, oppRows, quoteRows] = await Promise.all([
        row.sourceId
          ? db.select({ name: leadSources.name }).from(leadSources).where(eq(leadSources.id, row.sourceId)).limit(1)
          : Promise.resolve([]),
        row.assignedEmployeeId
          ? db.select({ fullName: employees.fullName }).from(employees).where(eq(employees.id, row.assignedEmployeeId)).limit(1)
          : Promise.resolve([]),
        db
          .select()
          .from(leadFollowUps)
          .where(eq(leadFollowUps.leadId, id))
          .orderBy(desc(leadFollowUps.scheduledAt)),
        db
          .select()
          .from(crmEnquiries)
          .where(and(eq(crmEnquiries.leadId, id), isNull(crmEnquiries.deletedAt)))
          .orderBy(desc(crmEnquiries.enquiryDate)),
        db
          .select()
          .from(crmOpportunities)
          .where(and(eq(crmOpportunities.leadId, id), isNull(crmOpportunities.deletedAt)))
          .orderBy(desc(crmOpportunities.createdAt)),
        db
          .select()
          .from(commercialDocuments)
          .where(and(eq(commercialDocuments.leadId, id), isNull(commercialDocuments.deletedAt)))
          .orderBy(desc(commercialDocuments.issueDate)),
      ]);
      const src = srcRow[0];
      const assignedEmp = empRow[0];

      const doc = makeBaseDoc(
        'lead',
        row.id,
        `${row.leadNumber}_Lead_Profile`,
        `CRM Lead — ${row.leadNumber}`,
        company,
        `${row.contactName} | Stage: ${row.stage.toUpperCase()}`,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Lead Details',
          fields: [
            { label: 'Lead Number', value: row.leadNumber },
            { label: 'Lead Date', value: str(row.leadDate) },
            { label: 'Contact Name', value: row.contactName },
            { label: 'Company', value: str(row.companyName) },
            { label: 'Customer Type', value: row.customerType },
            { label: 'Building Name', value: str(row.buildingName) },
            { label: 'Phone', value: row.phone },
            { label: 'Email', value: str(row.email) },
            { label: 'City / Area', value: `${str(row.city)}${row.area ? `, ${row.area}` : ''}` },
            { label: 'Source', value: str(src?.name) },
            { label: 'Assigned Sales Exec', value: str(assignedEmp?.fullName) },
            { label: 'Priority', value: row.priority },
            { label: 'Requirement Type', value: row.requirementType },
            { label: 'Elevator Count', value: String(row.elevatorCount) },
            { label: 'Estimated Value', value: formatMoney(row.estimatedValue) },
            { label: 'Expected Closing Date', value: str(row.expectedClosingDate) },
            { label: 'Stage', value: row.stage },
            { label: 'Next Follow-up', value: str(row.nextFollowUpDate) },
            ...(row.lostReason ? [{ label: 'Lost Reason', value: row.lostReason }] : []),
            { label: 'Notes', value: str(row.notes) },
          ],
        },
      ];
      doc.tables = [
        {
          title: 'Follow-Up Log',
          sheetName: 'Follow Ups',
          columns: [
            { header: 'Type', key: 'type' },
            { header: 'Scheduled At', key: 'scheduledAt' },
            { header: 'Status', key: 'status' },
            { header: 'Outcome', key: 'outcome' },
          ],
          rows: followUps.map((f) => ({
            type: f.followUpType,
            scheduledAt: f.scheduledAt.toISOString().slice(0, 16),
            status: f.status,
            outcome: str(f.outcome),
          })),
        },
        {
          title: 'Enquiries & Opportunities',
          sheetName: 'Pipeline',
          columns: [
            { header: 'Ref #', key: 'refNo' },
            { header: 'Kind', key: 'kind' },
            { header: 'Stage', key: 'stage' },
            { header: 'Value', key: 'value' },
          ],
          rows: [
            ...enquiryRows.map((e) => ({
              refNo: e.enquiryNumber,
              kind: `Enquiry (${e.enquiryType})`,
              stage: e.stage,
              value: formatMoney(e.budget),
            })),
            ...oppRows.map((o) => ({
              refNo: o.opportunityNumber,
              kind: `Opportunity (${o.opportunityName})`,
              stage: o.stage,
              value: formatMoney(o.estimatedValue),
            })),
          ],
        },
        ...(quoteRows.length > 0
          ? [
              {
                title: 'Quotations & Documents',
                sheetName: 'Quotations',
                columns: [
                  { header: 'Doc #', key: 'docNo' },
                  { header: 'Subject', key: 'subject' },
                  { header: 'Issue Date', key: 'issueDate' },
                  { header: 'Total', key: 'total' },
                  { header: 'Status', key: 'status' },
                ],
                rows: quoteRows.map((q) => ({
                  docNo: q.documentNumber,
                  subject: q.subject,
                  issueDate: q.issueDate,
                  total: formatMoney(q.totalAmount),
                  status: q.status,
                })),
              },
            ]
          : []),
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'customer') {
      assertPerm(auth, ['customers.read']);
      const scope = await resolveCustomerAccessScope(auth);
      const [row] = await db.select().from(customers).where(eq(customers.id, id)).limit(1);
      if (!row || row.deletedAt) throw new NotFoundError('Customer not found');
      assertCanAccessCustomerRecord(scope, row);

      const [contacts, siteRows, amcRows, docRows, payRows, complaintRows, custDocRows, accMgrRow] =
        await Promise.all([
          db.select().from(customerContacts).where(eq(customerContacts.customerId, id)),
          db.select().from(sites).where(and(eq(sites.customerId, id), isNull(sites.deletedAt))),
          db
            .select()
            .from(amcContracts)
            .where(and(eq(amcContracts.customerId, id), isNull(amcContracts.deletedAt)))
            .orderBy(desc(amcContracts.endDate)),
          scope.canViewFinance
            ? db
                .select()
                .from(commercialDocuments)
                .where(and(eq(commercialDocuments.customerId, id), isNull(commercialDocuments.deletedAt)))
                .orderBy(desc(commercialDocuments.issueDate))
            : Promise.resolve([]),
          scope.canViewFinance
            ? db
                .select()
                .from(customerPayments)
                .where(eq(customerPayments.customerId, id))
                .orderBy(desc(customerPayments.paymentDate))
            : Promise.resolve([]),
          db
            .select()
            .from(serviceComplaints)
            .where(eq(serviceComplaints.customerId, id))
            .orderBy(desc(serviceComplaints.reportedAt))
            .limit(50),
          db
            .select()
            .from(customerDocuments)
            .where(
              scope.canViewConfidentialDocs
                ? eq(customerDocuments.customerId, id)
                : and(eq(customerDocuments.customerId, id), eq(customerDocuments.isConfidential, false)),
            )
            .limit(50),
          row.accountManagerEmployeeId
            ? db
                .select({ fullName: employees.fullName })
                .from(employees)
                .where(eq(employees.id, row.accountManagerEmployeeId))
                .limit(1)
            : Promise.resolve([]),
        ]);
      const siteIds = siteRows.map((s) => s.id);
      const elevatorRows =
        siteIds.length > 0
          ? await db
              .select()
              .from(elevators)
              .where(and(inArray(elevators.siteId, siteIds), isNull(elevators.deletedAt)))
          : [];
      const elevIds = elevatorRows.map((e) => e.id);
      const serviceLogs =
        elevIds.length > 0
          ? await db
              .select()
              .from(elevatorServiceHistory)
              .where(inArray(elevatorServiceHistory.elevatorId, elevIds))
              .orderBy(desc(elevatorServiceHistory.serviceDate))
              .limit(40)
          : [];

      const totalInvoiced = docRows
        .filter((d) => d.documentType === 'invoice' && d.status !== 'cancelled')
        .reduce((s, d) => s + Number(d.totalAmount || 0), 0);
      const totalPaid = payRows.reduce((s, p) => s + Number(p.amount || 0), 0);

      const doc = makeBaseDoc(
        'customer',
        row.id,
        `${row.customerCode}_Customer_Profile`,
        `Customer Profile — ${row.companyName}`,
        company,
        `Code: ${row.customerCode} | Status: ${row.customerStatus} | Type: ${row.customerType}`,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Customer Information',
          fields: [
            { label: 'Customer Code', value: row.customerCode },
            { label: 'Company Name', value: row.companyName },
            { label: 'Customer Type', value: row.customerType },
            { label: 'Status', value: row.customerStatus },
            { label: 'Registration Date', value: str(row.registrationDate) },
            {
              label: 'GSTIN',
              value: scope.canViewTaxIdentity
                ? str(row.gstin)
                : row.gstin
                  ? `****${row.gstin.slice(-4)}`
                  : 'N/A',
            },
            {
              label: 'PAN',
              value: scope.canViewTaxIdentity
                ? str(row.pan)
                : row.pan
                  ? `****${row.pan.slice(-3)}`
                  : 'N/A',
            },
            { label: 'Primary Phone', value: row.primaryPhone },
            { label: 'Alternate Phone', value: str(row.alternatePhone) },
            { label: 'Email', value: str(row.email) },
            { label: 'Account Manager', value: str(accMgrRow[0]?.fullName) },
            { label: 'City / State', value: `${str(row.city)} / ${str(row.state)}` },
            { label: 'Billing Address', value: str(row.billingAddress) },
            { label: 'Communication Address', value: str(row.communicationAddress) },
          ],
        },
        ...(scope.canViewFinance
          ? [
              {
                title: 'Financial Summary',
                fields: [
                  { label: 'Total Invoiced', value: formatMoney(totalInvoiced) },
                  { label: 'Total Payments Received', value: formatMoney(totalPaid) },
                  {
                    label: 'Estimated Outstanding',
                    value: formatMoney(Math.max(0, totalInvoiced - totalPaid)),
                  },
                ],
              },
            ]
          : []),
      ];
      doc.tables = [
        {
          title: 'Contacts',
          sheetName: 'Contacts',
          columns: [
            { header: 'Full Name', key: 'name' },
            { header: 'Designation', key: 'designation' },
            { header: 'Phone', key: 'phone' },
            { header: 'Email', key: 'email' },
            { header: 'Primary', key: 'primary' },
          ],
          rows: contacts.map((c) => ({
            name: c.fullName,
            designation: str(c.designation),
            phone: c.phone,
            email: str(c.email),
            primary: c.isPrimary ? 'Yes' : 'No',
          })),
        },
        {
          title: 'Sites',
          sheetName: 'Sites',
          columns: [
            { header: 'Site Code', key: 'code' },
            { header: 'Site Name', key: 'name' },
            { header: 'City', key: 'city' },
            { header: 'Floors', key: 'floors' },
            { header: 'Active', key: 'active' },
          ],
          rows: siteRows.map((s) => ({
            code: s.siteCode,
            name: s.siteName,
            city: s.city,
            floors: s.floorsCount,
            active: s.isActive ? 'Yes' : 'No',
          })),
        },
        {
          title: 'Elevators',
          sheetName: 'Elevators',
          columns: [
            { header: 'Code', key: 'code' },
            { header: 'Name', key: 'name' },
            { header: 'Type', key: 'type' },
            { header: 'Capacity (kg)', key: 'capacity' },
            { header: 'Status', key: 'status' },
          ],
          rows: elevatorRows.map((e) => ({
            code: e.elevatorCode,
            name: e.elevatorName,
            type: e.elevatorType,
            capacity: e.capacityKg,
            status: e.status,
          })),
        },
        {
          title: scope.canViewFinance ? 'AMC Contracts & Commercial Docs' : 'AMC Contracts',
          sheetName: 'AMC & Commercial',
          columns: [
            { header: 'Reference #', key: 'refNo' },
            { header: 'Category', key: 'category' },
            { header: 'Date / End', key: 'date' },
            ...(scope.canViewFinance ? [{ header: 'Amount', key: 'amount' }] : []),
            { header: 'Status', key: 'status' },
          ],
          rows: [
            ...amcRows.map((a) => ({
              refNo: a.contractNumber,
              category: `AMC (${a.planType})`,
              date: `${a.startDate} to ${a.endDate}`,
              ...(scope.canViewFinance ? { amount: formatMoney(a.contractValue) } : {}),
              status: a.status,
            })),
            ...docRows.map((d) => ({
              refNo: d.documentNumber,
              category: d.documentType,
              date: d.issueDate,
              amount: formatMoney(d.totalAmount),
              status: d.status,
            })),
          ],
        },
        {
          title: 'Complaints & Service History',
          sheetName: 'Service & Complaints',
          columns: [
            { header: 'Date', key: 'date' },
            { header: 'Type / Severity', key: 'type' },
            { header: 'Summary', key: 'summary' },
            { header: 'Status', key: 'status' },
          ],
          rows: [
            ...complaintRows.map((c) => ({
              date: c.reportedAt.toISOString().slice(0, 10),
              type: `Complaint (${c.severity})`,
              summary: `${c.complaintNumber}: ${c.complaintTitle}`,
              status: c.status,
            })),
            ...serviceLogs.map((s) => ({
              date: s.serviceDate,
              type: `Service (${s.serviceType})`,
              summary: s.summary,
              status: 'Completed',
            })),
          ],
        },
        ...(custDocRows.length > 0
          ? [
              {
                title: 'Customer Documents',
                sheetName: 'Documents',
                columns: [
                  { header: 'Doc Code', key: 'code' },
                  { header: 'Document Name', key: 'name' },
                  { header: 'Category', key: 'category' },
                  { header: 'Expiry', key: 'expiry' },
                  { header: 'Status', key: 'status' },
                ],
                rows: custDocRows.map((d) => ({
                  code: d.documentCode,
                  name: d.documentName,
                  category: d.category,
                  expiry: str(d.expiryDate),
                  status: d.status,
                })),
              },
            ]
          : []),
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'site') {
      assertPerm(auth, ['sites.read']);
      const [row] = await db.select().from(sites).where(eq(sites.id, id)).limit(1);
      if (!row || row.deletedAt) throw new NotFoundError('Site not found');
      const [cust] = await db
        .select({ companyName: customers.companyName, customerCode: customers.customerCode })
        .from(customers)
        .where(eq(customers.id, row.customerId))
        .limit(1);
      const liftRows = await db.select().from(elevators).where(eq(elevators.siteId, id));

      const doc = makeBaseDoc(
        'site',
        row.id,
        `${row.siteCode}_Site_Profile`,
        `Site Profile — ${row.siteName}`,
        company,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Site Information',
          fields: [
            { label: 'Site Code', value: row.siteCode },
            { label: 'Site Name', value: row.siteName },
            { label: 'Customer', value: cust ? `${cust.companyName} (${cust.customerCode})` : row.customerId },
            { label: 'Floors', value: String(row.floorsCount) },
            { label: 'City / State', value: `${row.city} / ${str(row.state)}` },
            { label: 'Address', value: row.address },
          ],
        },
      ];
      doc.tables = [
        {
          title: 'Installed Elevators',
          sheetName: 'Elevators',
          columns: [
            { header: 'Code', key: 'code' },
            { header: 'Name', key: 'name' },
            { header: 'Type', key: 'type' },
            { header: 'Capacity (kg)', key: 'capacity' },
            { header: 'Status', key: 'status' },
          ],
          rows: liftRows
            .filter((e) => !e.deletedAt)
            .map((e) => ({
              code: e.elevatorCode,
              name: e.elevatorName,
              type: e.elevatorType,
              capacity: e.capacityKg,
              status: e.status,
            })),
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'elevator') {
      assertPerm(auth, ['elevators.read']);
      const [row] = await db.select().from(elevators).where(eq(elevators.id, id)).limit(1);
      if (!row || row.deletedAt) throw new NotFoundError('Elevator not found');
      const [site] = await db
        .select({ siteName: sites.siteName, siteCode: sites.siteCode })
        .from(sites)
        .where(eq(sites.id, row.siteId))
        .limit(1);
      const history = await db
        .select()
        .from(elevatorServiceHistory)
        .where(eq(elevatorServiceHistory.elevatorId, id))
        .orderBy(desc(elevatorServiceHistory.serviceDate));

      const doc = makeBaseDoc(
        'elevator',
        row.id,
        `${row.elevatorCode}_Elevator_Report`,
        `Elevator Asset — ${row.elevatorName}`,
        company,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Elevator Specifications',
          fields: [
            { label: 'Elevator Code', value: row.elevatorCode },
            { label: 'Name', value: row.elevatorName },
            { label: 'Site', value: site ? `${site.siteName} (${site.siteCode})` : row.siteId },
            { label: 'Make / Model', value: row.makeModel },
            { label: 'Serial Number', value: str(row.serialNumber) },
            { label: 'Type / Drive', value: `${row.elevatorType} / ${row.driveType}` },
            { label: 'Capacity / Stops', value: `${row.capacityKg} kg / ${row.stopsCount} stops` },
            { label: 'Status', value: row.status },
            { label: 'Installation Date', value: str(row.installationDate) },
            { label: 'Warranty Expiry', value: str(row.warrantyExpiryDate) },
          ],
        },
      ];
      doc.tables = [
        {
          title: 'Service History',
          sheetName: 'Service History',
          columns: [
            { header: 'Service Date', key: 'date' },
            { header: 'Service Type', key: 'type' },
            { header: 'Summary', key: 'summary' },
            { header: 'Parts Replaced', key: 'parts' },
          ],
          rows: history.map((h) => ({
            date: h.serviceDate,
            type: h.serviceType,
            summary: h.summary,
            parts: str(h.partsReplaced),
          })),
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'service_history') {
      assertPerm(auth, ['elevators.read']);
      const [row] = await db
        .select()
        .from(elevatorServiceHistory)
        .where(eq(elevatorServiceHistory.id, id))
        .limit(1);
      if (!row) throw new NotFoundError('Service history record not found');
      const [lift] = await db
        .select({ elevatorCode: elevators.elevatorCode, elevatorName: elevators.elevatorName })
        .from(elevators)
        .where(eq(elevators.id, row.elevatorId))
        .limit(1);
      const doc = makeBaseDoc(
        'service_history',
        row.id,
        `${lift?.elevatorCode ?? 'ELV'}_Service_${row.serviceDate}`,
        `Service Record — ${lift?.elevatorName ?? row.elevatorId}`,
        company,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Service Log Details',
          fields: [
            { label: 'Elevator', value: lift ? `${lift.elevatorName} (${lift.elevatorCode})` : row.elevatorId },
            { label: 'Service Date', value: row.serviceDate },
            { label: 'Service Type', value: row.serviceType },
            { label: 'Parts Replaced', value: str(row.partsReplaced) },
            { label: 'Work Summary', value: row.summary },
          ],
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'commercial_document') {
      assertPerm(auth, ['documents.read']);
      const [row] = await db
        .select()
        .from(commercialDocuments)
        .where(eq(commercialDocuments.id, id))
        .limit(1);
      if (!row || row.deletedAt) throw new NotFoundError('Commercial document not found');
      const [cust] = await db
        .select({ companyName: customers.companyName, customerCode: customers.customerCode })
        .from(customers)
        .where(eq(customers.id, row.customerId))
        .limit(1);
      const lineItems = await db
        .select()
        .from(commercialDocumentItems)
        .where(eq(commercialDocumentItems.documentId, id));

      const doc = makeBaseDoc(
        'commercial_document',
        row.id,
        `${row.documentNumber}_${row.documentType}`,
        `${row.documentType.toUpperCase()} — ${row.documentNumber}`,
        company,
        `${row.subject} | Status: ${row.status.toUpperCase()}`,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Document Header',
          fields: [
            { label: 'Document Number', value: row.documentNumber },
            { label: 'Document Type', value: row.documentType },
            { label: 'Customer', value: cust ? `${cust.companyName} (${cust.customerCode})` : row.customerId },
            { label: 'Subject', value: row.subject },
            { label: 'Issue Date', value: row.issueDate },
            { label: 'Due Date', value: str(row.dueDate) },
            { label: 'Subtotal', value: formatMoney(row.subtotalAmount) },
            { label: 'Tax Amount', value: formatMoney(row.taxAmount) },
            { label: 'Total Amount', value: formatMoney(row.totalAmount) },
            { label: 'Paid Amount', value: formatMoney(row.paidAmount) },
          ],
        },
      ];
      doc.tables = [
        {
          title: 'Line Items',
          sheetName: 'Line Items',
          columns: [
            { header: 'Description', key: 'desc' },
            { header: 'Qty', key: 'qty' },
            { header: 'Unit Price', key: 'price' },
            { header: 'Tax %', key: 'taxRate' },
            { header: 'Line Total', key: 'total' },
          ],
          rows: lineItems.map((li) => ({
            desc: li.description,
            qty: String(li.quantity),
            price: Number(li.unitPrice).toFixed(2),
            taxRate: `${li.taxRatePercent}%`,
            total: Number(li.lineTotal).toFixed(2),
          })),
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'amc_contract') {
      assertPerm(auth, ['amc.read']);
      const [row] = await db
        .select()
        .from(amcContracts)
        .where(eq(amcContracts.id, id))
        .limit(1);
      if (!row || row.deletedAt) throw new NotFoundError('AMC contract not found');
      const [cust] = await db
        .select({ companyName: customers.companyName, customerCode: customers.customerCode })
        .from(customers)
        .where(eq(customers.id, row.customerId))
        .limit(1);
      const [site] = await db
        .select({ siteName: sites.siteName, siteCode: sites.siteCode })
        .from(sites)
        .where(eq(sites.id, row.siteId))
        .limit(1);
      const linkedLifts = await db
        .select({
          elevatorCode: elevators.elevatorCode,
          elevatorName: elevators.elevatorName,
          makeModel: elevators.makeModel,
          status: elevators.status,
        })
        .from(amcContractElevators)
        .innerJoin(elevators, eq(amcContractElevators.elevatorId, elevators.id))
        .where(eq(amcContractElevators.amcContractId, id));

      const visitRows = await db
        .select()
        .from(amcVisits)
        .where(eq(amcVisits.amcContractId, id));

      const doc = makeBaseDoc(
        'amc_contract',
        row.id,
        `${row.contractNumber}_AMC_Contract`,
        `AMC Contract — ${row.contractNumber}`,
        company,
        `${cust?.companyName ?? ''} | Status: ${row.status.toUpperCase()}`,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Contract Terms',
          fields: [
            { label: 'Contract Number', value: row.contractNumber },
            { label: 'Customer', value: cust ? `${cust.companyName} (${cust.customerCode})` : row.customerId },
            { label: 'Site', value: site ? `${site.siteName} (${site.siteCode})` : row.siteId },
            { label: 'Plan Type', value: row.planType },
            { label: 'Billing Frequency', value: row.billingFrequency },
            { label: 'Visit Frequency', value: row.visitFrequency },
            { label: 'Start / End Date', value: `${row.startDate} to ${row.endDate}` },
            { label: 'Contract Value', value: formatMoney(row.contractValue) },
            { label: 'Status', value: row.status },
            { label: 'Notes', value: str(row.notes) },
          ],
        },
      ];
      doc.tables = [
        {
          title: 'Covered Elevators',
          sheetName: 'Elevators',
          columns: [
            { header: 'Code', key: 'code' },
            { header: 'Name', key: 'name' },
            { header: 'Model', key: 'model' },
            { header: 'Status', key: 'status' },
          ],
          rows: linkedLifts.map((l) => ({
            code: l.elevatorCode,
            name: l.elevatorName,
            model: l.makeModel,
            status: l.status,
          })),
        },
        {
          title: 'Scheduled Visits',
          sheetName: 'Visits',
          columns: [
            { header: 'Scheduled Date', key: 'scheduledDate' },
            { header: 'Completed Date', key: 'completedDate' },
            { header: 'Status', key: 'status' },
            { header: 'Remarks', key: 'remarks' },
          ],
          rows: visitRows.map((v) => ({
            scheduledDate: v.scheduledDate,
            completedDate: str(v.completedDate),
            status: v.status,
            remarks: str(v.remarks),
          })),
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'amc_visit') {
      assertPerm(auth, ['amc.read']);
      const [row] = await db.select().from(amcVisits).where(eq(amcVisits.id, id)).limit(1);
      if (!row) throw new NotFoundError('AMC visit not found');
      const [contract] = await db
        .select({ contractNumber: amcContracts.contractNumber })
        .from(amcContracts)
        .where(eq(amcContracts.id, row.amcContractId))
        .limit(1);
      const doc = makeBaseDoc(
        'amc_visit',
        row.id,
        `${contract?.contractNumber ?? 'AMC'}_Visit_${row.scheduledDate}`,
        `AMC Service Visit — ${contract?.contractNumber ?? row.amcContractId}`,
        company,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Visit Details',
          fields: [
            { label: 'AMC Contract', value: str(contract?.contractNumber) },
            { label: 'Scheduled Date', value: row.scheduledDate },
            { label: 'Completed Date', value: str(row.completedDate) },
            { label: 'Status', value: row.status },
            { label: 'Remarks', value: str(row.remarks) },
          ],
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'inventory_item') {
      assertPerm(auth, ['inventory.read']);
      const [row] = await db.select().from(items).where(eq(items.id, id)).limit(1);
      if (!row || row.deletedAt) throw new NotFoundError('Inventory item not found');
      const [cat] = await db
        .select({ name: itemCategories.name })
        .from(itemCategories)
        .where(eq(itemCategories.id, row.categoryId))
        .limit(1);
      const [unit] = await db
        .select({ code: units.code, name: units.name })
        .from(units)
        .where(eq(units.id, row.unitId))
        .limit(1);
      const balances = await db
        .select({
          warehouseCode: warehouses.code,
          warehouseName: warehouses.name,
          qty: stockBalances.quantityOnHand,
          reservedQty: stockBalances.reservedQty,
          damagedQty: stockBalances.damagedQty,
          avgUnitCost: stockBalances.avgUnitCost,
        })
        .from(stockBalances)
        .innerJoin(warehouses, eq(stockBalances.warehouseId, warehouses.id))
        .where(eq(stockBalances.itemId, id));

      const doc = makeBaseDoc(
        'inventory_item',
        row.id,
        `${row.sku}_Inventory_Item`,
        `Inventory Item — ${row.name}`,
        company,
        `SKU: ${row.sku}`,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Item Details',
          fields: [
            { label: 'SKU', value: row.sku },
            { label: 'Item Name', value: row.name },
            { label: 'Category', value: str(cat?.name) },
            { label: 'Unit', value: unit ? `${unit.name} (${unit.code})` : row.unitId },
            { label: 'Tracking Type', value: str(row.trackingType) },
            { label: 'Reorder Level', value: String(row.reorderLevel) },
            { label: 'Unit Cost', value: formatMoney(row.unitCost) },
            { label: 'Active', value: row.isActive ? 'Yes' : 'No' },
          ],
        },
      ];
      doc.tables = [
        {
          title: 'Warehouse Stock Balances',
          sheetName: 'Stock Balances',
          columns: [
            { header: 'Warehouse Code', key: 'code' },
            { header: 'Warehouse Name', key: 'name' },
            { header: 'On Hand', key: 'qty' },
            { header: 'Reserved', key: 'reservedQty' },
            { header: 'Available', key: 'availableQty' },
            { header: 'Damaged', key: 'damagedQty' },
            { header: 'WAC Cost', key: 'avgUnitCost' },
          ],
          rows: balances.map((b) => {
            const avail = Math.max(0, Number(b.qty) - Number(b.reservedQty ?? 0)).toFixed(2);
            return {
              code: b.warehouseCode,
              name: b.warehouseName,
              qty: String(b.qty),
              reservedQty: String(b.reservedQty ?? '0.00'),
              availableQty: avail,
              damagedQty: String(b.damagedQty ?? '0.00'),
              avgUnitCost: formatMoney(b.avgUnitCost ?? row.unitCost),
            };
          }),
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'stock_movement') {
      assertPerm(auth, ['inventory.read']);
      const [row] = await db
        .select()
        .from(stockMovements)
        .where(eq(stockMovements.id, id))
        .limit(1);
      if (!row) throw new NotFoundError('Stock movement not found');
      const [item] = await db
        .select({ name: items.name, sku: items.sku })
        .from(items)
        .where(eq(items.id, row.itemId))
        .limit(1);
      const [wh] = await db
        .select({ name: warehouses.name, code: warehouses.code })
        .from(warehouses)
        .where(eq(warehouses.id, row.warehouseId))
        .limit(1);
      const doc = makeBaseDoc(
        'stock_movement',
        row.id,
        `${row.movementNumber}_Stock_Movement`,
        `Stock Movement — ${row.movementNumber}`,
        company,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Ledger Entry Details',
          fields: [
            { label: 'Movement Number', value: row.movementNumber },
            { label: 'Movement Type', value: row.movementType },
            { label: 'Item', value: item ? `${item.name} (${item.sku})` : row.itemId },
            { label: 'Warehouse', value: wh ? `${wh.name} (${wh.code})` : row.warehouseId },
            { label: 'Quantity', value: String(row.quantity) },
            { label: 'Balance After', value: String(row.balanceAfter) },
            { label: 'Unit Cost', value: formatMoney(row.unitCost) },
            { label: 'Reference No', value: str(row.referenceNo) },
            { label: 'Reason', value: str(row.reason) },
          ],
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'supplier') {
      assertPerm(auth, ['suppliers.read', 'purchases.read']);
      const [row] = await db.select().from(suppliers).where(eq(suppliers.id, id)).limit(1);
      if (!row || row.deletedAt) throw new NotFoundError('Supplier not found');
      const doc = makeBaseDoc(
        'supplier',
        row.id,
        `${row.supplierCode}_Supplier_Profile`,
        `Supplier — ${row.name}`,
        company,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Supplier Information',
          fields: [
            { label: 'Supplier Code', value: row.supplierCode },
            { label: 'Name', value: row.name },
            { label: 'Contact Person', value: str(row.contactPerson) },
            { label: 'Phone', value: row.phone },
            { label: 'Email', value: str(row.email) },
            { label: 'GSTIN', value: str(row.gstin) },
            { label: 'Status', value: row.isActive ? 'Active' : 'Inactive' },
            { label: 'Address', value: str(row.address) },
          ],
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'purchase_request') {
      assertPerm(auth, ['purchases.read']);
      const [row] = await db
        .select()
        .from(purchaseRequests)
        .where(eq(purchaseRequests.id, id))
        .limit(1);
      if (!row || row.deletedAt) throw new NotFoundError('Purchase request not found');
      const [dept] = row.departmentId
        ? await db.select({ name: departments.name }).from(departments).where(eq(departments.id, row.departmentId)).limit(1)
        : [null];
      const doc = makeBaseDoc(
        'purchase_request',
        row.id,
        `${row.requestNumber}_Purchase_Request`,
        `Purchase Request — ${row.requestNumber}`,
        company,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Requisition Details',
          fields: [
            { label: 'Request Number', value: row.requestNumber },
            { label: 'Department', value: str(dept?.name ?? 'General') },
            { label: 'Type', value: row.requestType.replace(/_/g, ' ').toUpperCase() },
            { label: 'Priority', value: row.priority.toUpperCase() },
            { label: 'Requested Date', value: row.requestedDate },
            { label: 'Required By Date', value: row.requiredByDate },
            { label: 'Est. Budget', value: formatMoney(row.estimatedBudget) },
            { label: 'Status', value: row.status },
            { label: 'Notes / Justification', value: row.notes },
          ],
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'purchase_order') {
      assertPerm(auth, ['purchases.read']);
      const [row] = await db
        .select()
        .from(purchaseOrders)
        .where(eq(purchaseOrders.id, id))
        .limit(1);
      if (!row || row.deletedAt) throw new NotFoundError('Purchase order not found');
      const [sup] = await db
        .select({ name: suppliers.name, supplierCode: suppliers.supplierCode })
        .from(suppliers)
        .where(eq(suppliers.id, row.supplierId))
        .limit(1);
      const poItems = await db
        .select({
          sku: items.sku,
          itemName: items.name,
          orderedQty: purchaseOrderItems.orderedQuantity,
          receivedQty: purchaseOrderItems.receivedQuantity,
          unitCost: purchaseOrderItems.unitCost,
          taxRate: purchaseOrderItems.taxRate,
          lineTotal: purchaseOrderItems.lineTotal,
        })
        .from(purchaseOrderItems)
        .innerJoin(items, eq(purchaseOrderItems.itemId, items.id))
        .where(eq(purchaseOrderItems.purchaseOrderId, id));

      const doc = makeBaseDoc(
        'purchase_order',
        row.id,
        `${row.poNumber}_Purchase_Order`,
        `Purchase Order — ${row.poNumber}`,
        company,
        `Supplier: ${sup?.name ?? ''} | Status: ${row.status.toUpperCase()}`,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Order Header',
          fields: [
            { label: 'PO Number', value: row.poNumber },
            { label: 'Supplier', value: sup ? `${sup.name} (${sup.supplierCode})` : row.supplierId },
            { label: 'Order Date', value: row.orderDate },
            { label: 'Expected Date', value: str(row.expectedDate) },
            { label: 'Status', value: row.status },
            { label: 'Subtotal', value: formatMoney(row.subtotalAmount) },
            { label: 'Tax Amount', value: formatMoney(row.taxAmount) },
            { label: 'Total Amount', value: formatMoney(row.totalAmount) },
            { label: 'Notes', value: str(row.notes) },
          ],
        },
      ];
      doc.tables = [
        {
          title: 'PO Line Items',
          sheetName: 'PO Items',
          columns: [
            { header: 'SKU', key: 'sku' },
            { header: 'Item', key: 'item' },
            { header: 'Ordered', key: 'ordered' },
            { header: 'Received', key: 'received' },
            { header: 'Unit Cost', key: 'cost' },
            { header: 'Line Total', key: 'total' },
          ],
          rows: poItems.map((li) => ({
            sku: li.sku,
            item: li.itemName,
            ordered: String(li.orderedQty),
            received: String(li.receivedQty),
            cost: Number(li.unitCost).toFixed(2),
            total: Number(li.lineTotal).toFixed(2),
          })),
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'goods_receipt') {
      assertPerm(auth, ['purchases.read']);
      const [row] = await db
        .select()
        .from(goodsReceipts)
        .where(eq(goodsReceipts.id, id))
        .limit(1);
      if (!row) throw new NotFoundError('Goods receipt not found');
      const [po] = await db.select({ poNumber: purchaseOrders.poNumber }).from(purchaseOrders).where(eq(purchaseOrders.id, row.purchaseOrderId)).limit(1);
      const [wh] = await db.select({ name: warehouses.name }).from(warehouses).where(eq(warehouses.id, row.warehouseId)).limit(1);
      const grnItems = await db
        .select({
          sku: items.sku,
          itemName: items.name,
          receivedQuantity: goodsReceiptItems.receivedQuantity,
          acceptedQuantity: goodsReceiptItems.acceptedQuantity,
          rejectedQuantity: goodsReceiptItems.rejectedQuantity,
          damagedQuantity: goodsReceiptItems.damagedQuantity,
        })
        .from(goodsReceiptItems)
        .innerJoin(items, eq(goodsReceiptItems.itemId, items.id))
        .where(eq(goodsReceiptItems.goodsReceiptId, id));
      const doc = makeBaseDoc(
        'goods_receipt',
        row.id,
        `${row.grnNumber}_Goods_Receipt`,
        `Goods Receipt Note — ${row.grnNumber}`,
        company,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Receipt Details',
          fields: [
            { label: 'GRN Number', value: row.grnNumber },
            { label: 'PO Number', value: str(po?.poNumber) },
            { label: 'Warehouse', value: str(wh?.name) },
            { label: 'Received Date', value: row.receivedDate },
            { label: 'Challan Number', value: str(row.challanNumber) },
            { label: 'Status', value: row.status.toUpperCase() },
            { label: 'Notes', value: str(row.notes) },
          ],
        },
      ];
      doc.tables = [
        {
          title: 'Received Items',
          sheetName: 'Received Items',
          columns: [
            { header: 'SKU', key: 'sku' },
            { header: 'Item Name', key: 'name' },
            { header: 'Received', key: 'qty' },
            { header: 'Accepted', key: 'acc' },
            { header: 'Rejected', key: 'rej' },
            { header: 'Damaged', key: 'dmg' },
          ],
          rows: grnItems.map((i) => ({
            sku: i.sku,
            name: i.itemName,
            qty: String(i.receivedQuantity),
            acc: String(i.acceptedQuantity),
            rej: String(i.rejectedQuantity),
            dmg: String(i.damagedQuantity),
          })),
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'purchase_return') {
      assertPerm(auth, ['purchases.read']);
      const [row] = await db
        .select()
        .from(purchaseReturns)
        .where(eq(purchaseReturns.id, id))
        .limit(1);
      if (!row) throw new NotFoundError('Purchase return not found');
      const [sup] = await db.select({ name: suppliers.name }).from(suppliers).where(eq(suppliers.id, row.supplierId)).limit(1);
      const [item] = await db.select({ sku: items.sku, name: items.name }).from(items).where(eq(items.id, row.itemId)).limit(1);
      const doc = makeBaseDoc(
        'purchase_return',
        row.id,
        `${row.returnNumber}_Purchase_Return`,
        `Purchase Return — ${row.returnNumber}`,
        company,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Return & Credit Note Reference',
          fields: [
            { label: 'Return Number', value: row.returnNumber },
            { label: 'Supplier', value: str(sup?.name) },
            { label: 'Item', value: item ? `${item.sku} — ${item.name}` : row.itemId },
            { label: 'Return Date', value: row.returnDate },
            { label: 'Quantity', value: String(row.quantity) },
            { label: 'Return Amount', value: formatMoney(row.returnAmount) },
            { label: 'Reason', value: row.reason },
            { label: 'Credit Note Ref', value: str(row.creditNoteReference ?? 'Pending') },
            { label: 'Status', value: row.status.toUpperCase() },
          ],
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'supplier_invoice') {
      assertPerm(auth, ['purchases.read']);
      const [row] = await db
        .select()
        .from(supplierInvoices)
        .where(eq(supplierInvoices.id, id))
        .limit(1);
      if (!row || row.deletedAt) throw new NotFoundError('Supplier invoice not found');
      const [sup] = await db
        .select({ name: suppliers.name, supplierCode: suppliers.supplierCode })
        .from(suppliers)
        .where(eq(suppliers.id, row.supplierId))
        .limit(1);
      const doc = makeBaseDoc(
        'supplier_invoice',
        row.id,
        `${row.invoiceNumber}_Supplier_Invoice`,
        `Supplier Invoice — ${row.invoiceNumber}`,
        company,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Invoice Details',
          fields: [
            { label: 'Invoice Number', value: row.invoiceNumber },
            { label: 'Supplier Bill No', value: row.supplierBillNo },
            { label: 'Supplier', value: sup ? `${sup.name} (${sup.supplierCode})` : row.supplierId },
            { label: 'Invoice Date', value: row.invoiceDate },
            { label: 'Due Date', value: row.dueDate },
            { label: 'Subtotal', value: formatMoney(row.subtotalAmount) },
            { label: 'Tax Amount', value: formatMoney(row.taxAmount) },
            { label: 'Total Amount', value: formatMoney(row.totalAmount) },
            { label: 'Paid Amount', value: formatMoney(row.paidAmount) },
            { label: 'Status', value: row.status },
          ],
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'expense') {
      assertPerm(auth, ['expenses.read']);
      const [row] = await db.select().from(expenses).where(eq(expenses.id, id)).limit(1);
      if (!row || row.deletedAt) throw new NotFoundError('Expense record not found');
      const [cat] = await db
        .select({ name: expenseCategories.name })
        .from(expenseCategories)
        .where(eq(expenseCategories.id, row.categoryId))
        .limit(1);
      const doc = makeBaseDoc(
        'expense',
        row.id,
        `${row.expenseNumber}_Expense_Report`,
        `Expense Voucher — ${row.expenseNumber}`,
        company,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Expense Details',
          fields: [
            { label: 'Expense Number', value: row.expenseNumber },
            { label: 'Category', value: str(cat?.name) },
            { label: 'Expense Date', value: row.expenseDate },
            { label: 'Vendor Name', value: row.vendorName },
            { label: 'Amount', value: formatMoney(row.amount) },
            { label: 'Status', value: row.status },
            { label: 'Description', value: row.description },
          ],
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'customer_payment') {
      assertPerm(auth, ['payments.read']);
      const [row] = await db
        .select()
        .from(customerPayments)
        .where(eq(customerPayments.id, id))
        .limit(1);
      if (!row) throw new NotFoundError('Customer payment receipt not found');
      const [cust] = await db
        .select({ companyName: customers.companyName, customerCode: customers.customerCode })
        .from(customers)
        .where(eq(customers.id, row.customerId))
        .limit(1);
      const doc = makeBaseDoc(
        'customer_payment',
        row.id,
        `${row.receiptNumber}_Customer_Receipt`,
        `Payment Receipt — ${row.receiptNumber}`,
        company,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Receipt Details',
          fields: [
            { label: 'Receipt Number', value: row.receiptNumber },
            { label: 'Customer', value: cust ? `${cust.companyName} (${cust.customerCode})` : row.customerId },
            { label: 'Payment Date', value: row.paymentDate },
            { label: 'Amount', value: formatMoney(row.amount) },
            { label: 'Payment Mode', value: row.paymentMode },
            { label: 'Reference No', value: str(row.referenceNo) },
            { label: 'Notes', value: str(row.notes) },
          ],
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'supplier_payment') {
      assertPerm(auth, ['payments.read']);
      const [row] = await db
        .select()
        .from(supplierPayments)
        .where(eq(supplierPayments.id, id))
        .limit(1);
      if (!row) throw new NotFoundError('Supplier payment voucher not found');
      const [sup] = await db
        .select({ name: suppliers.name, supplierCode: suppliers.supplierCode })
        .from(suppliers)
        .where(eq(suppliers.id, row.supplierId))
        .limit(1);
      const doc = makeBaseDoc(
        'supplier_payment',
        row.id,
        `${row.voucherNumber}_Supplier_Voucher`,
        `Payment Voucher — ${row.voucherNumber}`,
        company,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Voucher Details',
          fields: [
            { label: 'Voucher Number', value: row.voucherNumber },
            { label: 'Supplier', value: sup ? `${sup.name} (${sup.supplierCode})` : row.supplierId },
            { label: 'Payment Date', value: row.paymentDate },
            { label: 'Amount', value: formatMoney(row.amount) },
            { label: 'Payment Mode', value: row.paymentMode },
            { label: 'Reference No', value: str(row.referenceNo) },
            { label: 'Notes', value: str(row.notes) },
          ],
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    if (entityType === 'audit_log') {
      assertPerm(auth, ['audit_logs.read']);
      const [row] = await db.select().from(auditLogs).where(eq(auditLogs.id, id)).limit(1);
      if (!row) throw new NotFoundError('Audit log entry not found');
      const actor = row.actorUserId
        ? await db
            .select({ fullName: users.fullName, email: users.email })
            .from(users)
            .where(eq(users.id, row.actorUserId))
            .limit(1)
        : [];
      const actorInfo = actor[0];
      const doc = makeBaseDoc(
        'audit_log',
        row.id,
        `Audit_${row.action}_${row.id.slice(0, 8)}`,
        `Audit Event — ${row.action}`,
        company,
        `Entity: ${row.entityType} | Timestamp: ${row.createdAt.toISOString()}`,
      );
      doc.sections = [
        buildCompanySection(company),
        {
          title: 'Audit Trail Entry',
          fields: [
            { label: 'Action', value: row.action },
            { label: 'Entity Type', value: row.entityType },
            { label: 'Entity ID', value: str(row.entityId) },
            {
              label: 'Actor',
              value: actorInfo ? `${actorInfo.fullName} (${actorInfo.email})` : str(row.actorUserId, 'System'),
            },
            { label: 'IP Address', value: str(row.ipAddress) },
            { label: 'Request ID', value: str(row.requestId) },
            { label: 'Before Data (Sanitized)', value: sanitizeAuditJsonForExport(row.beforeData) },
            { label: 'After Data (Sanitized)', value: sanitizeAuditJsonForExport(row.afterData) },
          ],
        },
      ];
      return { document: doc, logoBuffer, photoBuffer: null };
    }

    throw new NotFoundError('Unsupported export entity type');
  },

  async renderRecordPdf(
    entityType: RecordExportEntityType,
    id: string,
    auth: AuthContext,
  ): Promise<{ buffer: Buffer; filename: string; document: RecordExportDocument }> {
    const { document, logoBuffer, photoBuffer } = await this.buildRecordExport(
      entityType,
      id,
      auth,
    );
    const buffer = await renderRecordExportPdf(document, { logoBuffer, photoBuffer });
    return {
      buffer,
      filename: `${document.filenameBase}.pdf`,
      document,
    };
  },
};

// Keep unused imports tidy check satisfied
void inArray;
void isNull;
