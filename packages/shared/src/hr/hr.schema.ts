import { z } from 'zod';
import { paginationQuerySchema } from '../api/response.js';

export const isoDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format')
  .refine((val) => {
    const [y, m, d] = val.split('-').map(Number);
    if (!y || !m || !d) return false;
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }, 'Enter a valid calendar date');

export const optionalIsoDateSchema = isoDateSchema.optional().or(z.literal(''));

export const EMPLOYMENT_TYPES = [
  'permanent',
  'full_time',
  'part_time',
  'contract',
  'temporary',
  'probation',
  'intern',
] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];

export const EMPLOYEE_STATUSES = [
  'active',
  'inactive',
  'on_leave',
  'probation',
  'suspended',
  'resigned',
  'terminated',
  'retired',
  'archived',
] as const;
export type EmployeeStatus = (typeof EMPLOYEE_STATUSES)[number];

export const DOCUMENT_TYPES = [
  'resume',
  'aadhaar',
  'pan',
  'passport',
  'driving_license',
  'education_certificate',
  'experience_letter',
  'appointment_letter',
  'offer_letter',
  'employment_agreement',
  'salary_document',
  'training_certificate',
  'certificate',
  'other',
] as const;
export type EmployeeDocumentType = (typeof DOCUMENT_TYPES)[number];

export const DOCUMENT_VERIFICATION_STATUSES = ['pending', 'verified', 'rejected'] as const;
export type DocumentVerificationStatus = (typeof DOCUMENT_VERIFICATION_STATUSES)[number];

export const PERFORMANCE_REVIEW_STATUSES = ['draft', 'submitted', 'acknowledged'] as const;
export type PerformanceReviewStatus = (typeof PERFORMANCE_REVIEW_STATUSES)[number];

export const EMPLOYEE_GENDERS = ['male', 'female', 'other'] as const;
export type EmployeeGender = (typeof EMPLOYEE_GENDERS)[number];

export const PROBATION_FILTER_STATUSES = [
  'on_probation',
  'completed',
  'confirmed',
  'not_applicable',
] as const;
export type ProbationFilterStatus = (typeof PROBATION_FILTER_STATUSES)[number];

const csvUuidArray = z.preprocess((val) => {
  if (Array.isArray(val)) return val.filter(Boolean);
  if (typeof val === 'string') {
    return val
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return undefined;
}, z.array(z.string().uuid()).optional());

function csvEnumArray<T extends readonly [string, ...string[]]>(values: T) {
  return z.preprocess((val) => {
    if (Array.isArray(val)) return val.filter(Boolean);
    if (typeof val === 'string') {
      return val
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    }
    return undefined;
  }, z.array(z.enum(values)).optional());
}

export const createDepartmentSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, 'Code must be at least 2 characters')
    .max(32)
    .regex(/^[A-Z0-9_-]+$/, 'Use uppercase letters, numbers, hyphens, or underscores')
    .optional()
    .or(z.literal('')),
  name: z.string().trim().min(2, 'Department name is required').max(120),
  headEmployeeId: z.string().uuid().nullable().optional(),
  description: z.string().trim().max(500).optional().or(z.literal('')),
  isActive: z.boolean(),
});
export type CreateDepartmentInput = z.infer<typeof createDepartmentSchema>;

export const updateDepartmentSchema = createDepartmentSchema.partial();
export type UpdateDepartmentInput = z.infer<typeof updateDepartmentSchema>;

export const createDesignationSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, 'Code must be at least 2 characters')
    .max(32)
    .regex(/^[A-Z0-9_-]+$/, 'Use uppercase letters, numbers, hyphens, or underscores')
    .optional()
    .or(z.literal('')),
  name: z.string().trim().min(2, 'Designation name is required').max(120),
  departmentId: z.string().uuid().nullable().optional(),
  reportingManagerDesignationId: z.string().uuid().nullable().optional(),
  level: z.number().int().min(1).max(20).optional().default(1),
  description: z.string().trim().max(500).optional().or(z.literal('')),
  isActive: z.boolean(),
});
export type CreateDesignationInput = z.infer<typeof createDesignationSchema>;

export const updateDesignationSchema = createDesignationSchema.partial();
export type UpdateDesignationInput = z.infer<typeof updateDesignationSchema>;

export const createEmployeeSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required').max(150),
  firstName: z.string().trim().max(60).optional().or(z.literal('')),
  middleName: z.string().trim().max(60).optional().or(z.literal('')),
  lastName: z.string().trim().max(60).optional().or(z.literal('')),
  email: z.string().trim().email('Enter a valid email address').toLowerCase(),
  personalEmail: z.string().trim().email('Enter a valid personal email').toLowerCase().optional().or(z.literal('')),
  phone: z.string().trim().min(7, 'Valid phone number is required').max(30),
  alternatePhone: z.string().trim().max(30).optional().or(z.literal('')),
  departmentId: z.string().uuid('Select a department'),
  designationId: z.string().uuid('Select a designation'),
  reportingManagerId: z.string().uuid().nullable().optional(),
  userId: z.string().uuid().nullable().optional(),
  employmentType: z.enum(EMPLOYMENT_TYPES),
  status: z.enum(EMPLOYEE_STATUSES),
  joiningDate: isoDateSchema,
  probationStartDate: optionalIsoDateSchema,
  probationEndDate: optionalIsoDateSchema,
  confirmationDate: optionalIsoDateSchema,
  exitDate: optionalIsoDateSchema,
  workLocation: z.string().trim().max(120).optional().or(z.literal('')),
  assignedShiftId: z.string().uuid().nullable().optional(),
  dateOfBirth: optionalIsoDateSchema,
  gender: z.enum(EMPLOYEE_GENDERS).nullable().optional().or(z.literal('')),
  bloodGroup: z.string().trim().max(10).optional().or(z.literal('')),
  address: z.string().trim().max(500).optional().or(z.literal('')),
  permanentAddress: z.string().trim().max(500).optional().or(z.literal('')),
  country: z.string().trim().max(80).nullable().optional().or(z.literal('')),
  state: z.string().trim().max(80).nullable().optional().or(z.literal('')),
  city: z.string().trim().max(80).nullable().optional().or(z.literal('')),
  postalCode: z.string().trim().max(20).optional().or(z.literal('')),
  emergencyContactName: z.string().trim().max(150).optional().or(z.literal('')),
  emergencyContactPhone: z.string().trim().max(30).optional().or(z.literal('')),
  emergencyContactRelationship: z.string().trim().max(60).optional().or(z.literal('')),
  profileMediaId: z.string().uuid().nullable().optional(),
  notes: z.string().trim().max(1000).optional().or(z.literal('')),
});
export type CreateEmployeeInput = z.infer<typeof createEmployeeSchema>;

export const updateEmployeeSchema = createEmployeeSchema.partial();
export type UpdateEmployeeInput = z.infer<typeof updateEmployeeSchema>;

export const listEmployeesQuerySchema = paginationQuerySchema
  .extend({
    status: z.enum(['all', ...EMPLOYEE_STATUSES]).default('all'),
    statuses: csvEnumArray(EMPLOYEE_STATUSES),
    departmentId: z.string().uuid().optional(),
    departmentIds: csvUuidArray,
    designationId: z.string().uuid().optional(),
    designationIds: csvUuidArray,
    employmentType: z.enum(['all', ...EMPLOYMENT_TYPES]).default('all'),
    employmentTypes: csvEnumArray(EMPLOYMENT_TYPES),
    joiningFrom: optionalIsoDateSchema,
    joiningTo: optionalIsoDateSchema,
    gender: z.enum(['all', ...EMPLOYEE_GENDERS]).default('all'),
    probationStatus: z.enum(['all', ...PROBATION_FILTER_STATUSES]).default('all'),
    shiftId: z.string().uuid().optional(),
    shiftIds: csvUuidArray,
    workLocation: z.string().trim().max(120).optional(),
  })
  .refine(
    (data) => !data.joiningFrom || !data.joiningTo || data.joiningFrom <= data.joiningTo,
    {
      message: 'Joining from date cannot be after joining to date',
      path: ['joiningFrom'],
    },
  );
export type ListEmployeesQuery = z.infer<typeof listEmployeesQuerySchema>;

export const hrDashboardQuerySchema = z.object({
  preset: z.enum(['today', 'week', 'month', 'custom']).default('today'),
  fromDate: optionalIsoDateSchema,
  toDate: optionalIsoDateSchema,
  departmentId: z.string().uuid().optional(),
  status: z.enum(['all', ...EMPLOYEE_STATUSES]).default('all'),
});
export type HrDashboardQuery = z.infer<typeof hrDashboardQuerySchema>;

export const createEmployeeDocumentSchema = z.object({
  employeeId: z.string().uuid('Select an employee'),
  documentType: z.enum(DOCUMENT_TYPES),
  title: z.string().trim().min(2, 'Document title is required').max(150),
  documentNumber: z.string().trim().max(100).optional().or(z.literal('')),
  issuedDate: optionalIsoDateSchema,
  expiryDate: optionalIsoDateSchema,
  mediaAssetId: z.string().uuid().nullable().optional(),
  verificationStatus: z.enum(DOCUMENT_VERIFICATION_STATUSES),
  rejectionReason: z.string().trim().max(500).optional().or(z.literal('')),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
});
export type CreateEmployeeDocumentInput = z.infer<typeof createEmployeeDocumentSchema>;

export const updateEmployeeDocumentSchema = createEmployeeDocumentSchema
  .omit({ employeeId: true })
  .partial();
export type UpdateEmployeeDocumentInput = z.infer<typeof updateEmployeeDocumentSchema>;

export const listEmployeeDocumentsQuerySchema = z.object({
  employeeId: z.string().uuid().optional(),
  verificationStatus: z.enum(['all', ...DOCUMENT_VERIFICATION_STATUSES]).default('all'),
  documentType: z.enum(['all', ...DOCUMENT_TYPES]).default('all'),
});
export type ListEmployeeDocumentsQuery = z.infer<typeof listEmployeeDocumentsQuerySchema>;

export const createPerformanceReviewSchema = z.object({
  employeeId: z.string().uuid('Select an employee'),
  reviewerEmployeeId: z.string().uuid().nullable().optional(),
  reviewPeriod: z.string().trim().min(2, 'Review period is required').max(64),
  reviewDate: isoDateSchema,
  rating: z.number().int().min(1).max(5),
  goalsSummary: z.string().trim().min(2, 'Goals summary is required').max(2000),
  strengths: z.string().trim().max(2000).optional().or(z.literal('')),
  areasForImprovement: z.string().trim().max(2000).optional().or(z.literal('')),
  employeeFeedback: z.string().trim().max(2000).optional().or(z.literal('')),
  appreciationNote: z.string().trim().max(1000).optional().or(z.literal('')),
  warningIssued: z.boolean().optional().default(false),
  promotionRecommended: z.boolean().optional().default(false),
  status: z.enum(PERFORMANCE_REVIEW_STATUSES),
});
export type CreatePerformanceReviewInput = z.infer<typeof createPerformanceReviewSchema>;

export const updatePerformanceReviewSchema = createPerformanceReviewSchema
  .omit({ employeeId: true })
  .partial();
export type UpdatePerformanceReviewInput = z.infer<typeof updatePerformanceReviewSchema>;

export const createPerformanceGoalSchema = z.object({
  employeeId: z.string().uuid('Select an employee'),
  reviewPeriod: z.string().trim().min(2).max(64),
  title: z.string().trim().min(2, 'Goal title is required').max(180),
  targetValue: z.number().positive(),
  achievedValue: z.number().nonnegative().default(0),
  unit: z.string().trim().min(1).max(32).default('count'),
  status: z.enum(['active', 'achieved', 'missed', 'cancelled']).default('active'),
  dueDate: optionalIsoDateSchema,
});
export type CreatePerformanceGoalInput = z.infer<typeof createPerformanceGoalSchema>;

export const updatePerformanceGoalSchema = createPerformanceGoalSchema
  .omit({ employeeId: true })
  .partial();
export type UpdatePerformanceGoalInput = z.infer<typeof updatePerformanceGoalSchema>;

export interface DepartmentItem {
  id: string;
  code: string;
  name: string;
  headEmployeeId: string | null;
  headEmployeeName: string | null;
  description: string | null;
  isActive: boolean;
  employeeCount: number;
  createdAt: string;
}

export interface DesignationItem {
  id: string;
  code: string;
  name: string;
  departmentId: string | null;
  departmentName: string | null;
  reportingManagerDesignationId: string | null;
  reportingManagerDesignationName: string | null;
  level: number;
  description: string | null;
  isActive: boolean;
  employeeCount: number;
  createdAt: string;
}

export interface EmployeeItem {
  id: string;
  employeeCode: string;
  userId: string | null;
  fullName: string;
  firstName: string | null;
  middleName: string | null;
  lastName: string | null;
  email: string;
  personalEmail: string | null;
  phone: string;
  alternatePhone: string | null;
  departmentId: string;
  departmentName: string;
  designationId: string;
  designationName: string;
  reportingManagerId: string | null;
  reportingManagerName: string | null;
  employmentType: EmploymentType;
  status: EmployeeStatus;
  joiningDate: string;
  probationStartDate: string | null;
  probationEndDate: string | null;
  confirmationDate: string | null;
  exitDate: string | null;
  workLocation: string | null;
  assignedShiftId: string | null;
  assignedShiftName: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  bloodGroup: string | null;
  address: string | null;
  permanentAddress: string | null;
  country: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  emergencyContactRelationship: string | null;
  profileMediaId: string | null;
  profilePhotoUrl: string | null;
  notes: string | null;
  createdAt: string;
}

export interface EmployeeDocumentItem {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  documentType: EmployeeDocumentType;
  title: string;
  documentNumber: string | null;
  issuedDate: string | null;
  expiryDate: string | null;
  mediaAssetId: string | null;
  mediaUrl: string | null;
  verificationStatus: DocumentVerificationStatus;
  verifiedByUserId: string | null;
  verifiedByName: string | null;
  verifiedAt: string | null;
  rejectionReason: string | null;
  notes: string | null;
  createdAt: string;
}

export interface VerifiedEmployeeMetrics {
  roleFocus: 'technical' | 'sales' | 'general';
  tasksCompleted: number;
  tasksAssigned: number;
  amcVisitsCompleted: number;
  serviceReportsLogged: number;
  leadsCreated: number;
  followUpsLogged: number;
  estimatesGenerated: number;
  contractsConfirmed: number;
}

export interface PerformanceReviewItem {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  reviewerEmployeeId: string | null;
  reviewerName: string | null;
  reviewPeriod: string;
  reviewDate: string;
  rating: number;
  goalsSummary: string;
  strengths: string | null;
  areasForImprovement: string | null;
  employeeFeedback: string | null;
  appreciationNote: string | null;
  warningIssued: boolean;
  promotionRecommended: boolean;
  verifiedMetrics: VerifiedEmployeeMetrics | null;
  status: PerformanceReviewStatus;
  createdAt: string;
}

export interface PerformanceGoalItem {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  reviewPeriod: string;
  title: string;
  targetValue: string;
  achievedValue: string;
  unit: string;
  status: string;
  dueDate: string | null;
}

export interface HrDashboardSummary {
  range: {
    preset: 'today' | 'week' | 'month' | 'custom';
    fromDate: string;
    toDate: string;
  };
  employeeOverview: {
    totalEmployees: number;
    activeEmployees: number;
    inactiveEmployees: number;
    probationEmployees: number;
    newJoinings: number;
    resignedEmployees: number;
    departmentCounts: Array<{ departmentId: string; departmentName: string; count: number }>;
  };
  attendanceOverview: {
    presentToday: number;
    absentToday: number;
    lateArrivals: number;
    halfDay: number;
    onLeave: number;
    attendancePercentage: number;
  };
  activities: {
    pendingLeaveApprovals: number;
    pendingAttendanceCorrections: number;
    upcomingBirthdays: Array<{ employeeId: string; fullName: string; date: string }>;
    workAnniversaries: Array<{ employeeId: string; fullName: string; date: string; years: number }>;
    expiringDocuments: Array<{
      documentId: string;
      employeeId: string;
      employeeName: string;
      title: string;
      expiryDate: string;
    }>;
    expiringCertifications: Array<{
      enrollmentId: string;
      employeeId: string;
      employeeName: string;
      programTitle: string;
      expiryDate: string;
    }>;
    upcomingInterviews: Array<{
      interviewId: string;
      candidateName: string;
      jobTitle: string;
      scheduledAt: string;
    }>;
    pendingOnboardingTasks: number;
  };
}

export interface EmployeeProfileBundle {
  employee: EmployeeItem;
  attendanceSummary: {
    presentDays: number;
    lateDays: number;
    halfDays: number;
    absentDays: number;
    overtimeMinutes: number;
  };
  recentAttendance: Array<{
    id: string;
    attendanceDate: string;
    status: string;
    checkInAt: string | null;
    checkOutAt: string | null;
    workMinutes: number | null;
    isFieldVisit: boolean;
  }>;
  leaveBalances: Array<{
    leaveTypeId: string;
    leaveTypeName: string;
    year: number;
    allocatedDays: string;
    usedDays: string;
    remainingDays: number;
  }>;
  leaveRequests: Array<{
    id: string;
    leaveTypeName: string;
    startDate: string;
    endDate: string;
    totalDays: string;
    status: string;
  }>;
  salaryStructure: {
    basicPay: string;
    hra: string;
    allowances: string;
    netMonthlyEstimate: number;
    effectiveFrom: string;
  } | null;
  payslips: Array<{
    id: string;
    payslipNumber: string;
    payrollMonth: string;
    grossPay: string;
    netPay: string;
    runStatus: string;
  }>;
  documents: EmployeeDocumentItem[];
  performanceReviews: PerformanceReviewItem[];
  performanceGoals: PerformanceGoalItem[];
  skills: Array<{
    id: string;
    skillName: string;
    category: string;
    level: string;
    assessedDate: string;
  }>;
  trainingEnrollments: Array<{
    id: string;
    programTitle: string;
    scheduledDate: string;
    attendanceStatus: string;
    assessmentResult: string;
    certificateExpiryDate: string | null;
  }>;
  assetAllocations: Array<{
    id: string;
    allocationNumber: string;
    itemName: string;
    category: string;
    serialNumber: string | null;
    quantity: string;
    allocatedDate: string;
    status: string;
    acknowledgedByEmployee: boolean;
  }>;
  tasks: Array<{
    id: string;
    taskNumber: string;
    title: string;
    status: string;
    dueDate: string;
  }>;
  auditHistory: Array<{
    id: string;
    action: string;
    actorName: string | null;
    createdAt: string;
  }>;
}
