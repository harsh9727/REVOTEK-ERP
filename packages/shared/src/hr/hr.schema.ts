import { z } from 'zod';
import { paginationQuerySchema } from '../api/response.js';

export const EMPLOYMENT_TYPES = ['full_time', 'part_time', 'contract', 'intern'] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];

export const EMPLOYEE_STATUSES = [
  'active',
  'on_leave',
  'probation',
  'resigned',
  'terminated',
  'archived',
] as const;
export type EmployeeStatus = (typeof EMPLOYEE_STATUSES)[number];

export const DOCUMENT_TYPES = [
  'aadhaar',
  'pan',
  'passport',
  'driving_license',
  'offer_letter',
  'experience_letter',
  'certificate',
  'other',
] as const;
export type EmployeeDocumentType = (typeof DOCUMENT_TYPES)[number];

export const DOCUMENT_VERIFICATION_STATUSES = ['pending', 'verified', 'rejected'] as const;
export type DocumentVerificationStatus = (typeof DOCUMENT_VERIFICATION_STATUSES)[number];

export const PERFORMANCE_REVIEW_STATUSES = ['draft', 'submitted', 'acknowledged'] as const;
export type PerformanceReviewStatus = (typeof PERFORMANCE_REVIEW_STATUSES)[number];

export const createDepartmentSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, 'Code is required')
    .max(32)
    .regex(/^[A-Z0-9_-]+$/, 'Use uppercase letters, numbers, hyphens, or underscores'),
  name: z.string().trim().min(2, 'Department name is required').max(120),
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
    .min(2, 'Code is required')
    .max(32)
    .regex(/^[A-Z0-9_-]+$/, 'Use uppercase letters, numbers, hyphens, or underscores'),
  name: z.string().trim().min(2, 'Designation name is required').max(120),
  departmentId: z.string().uuid().nullable().optional(),
  level: z.number().int().min(1).max(20),
  description: z.string().trim().max(500).optional().or(z.literal('')),
  isActive: z.boolean(),
});
export type CreateDesignationInput = z.infer<typeof createDesignationSchema>;

export const updateDesignationSchema = createDesignationSchema.partial();
export type UpdateDesignationInput = z.infer<typeof updateDesignationSchema>;

export const createEmployeeSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required').max(150),
  email: z.string().trim().email('Enter a valid email address').toLowerCase(),
  phone: z.string().trim().min(7, 'Valid phone number is required').max(30),
  alternatePhone: z.string().trim().max(30).optional().or(z.literal('')),
  departmentId: z.string().uuid('Select a department'),
  designationId: z.string().uuid('Select a designation'),
  reportingManagerId: z.string().uuid().nullable().optional(),
  userId: z.string().uuid().nullable().optional(),
  employmentType: z.enum(EMPLOYMENT_TYPES),
  status: z.enum(EMPLOYEE_STATUSES),
  joiningDate: z.string().trim().min(1, 'Joining date is required'),
  dateOfBirth: z.string().trim().optional().or(z.literal('')),
  gender: z.string().trim().max(24).optional().or(z.literal('')),
  address: z.string().trim().max(500).optional().or(z.literal('')),
  city: z.string().trim().max(80).optional().or(z.literal('')),
  state: z.string().trim().max(80).optional().or(z.literal('')),
  postalCode: z.string().trim().max(20).optional().or(z.literal('')),
  emergencyContactName: z.string().trim().max(150).optional().or(z.literal('')),
  emergencyContactPhone: z.string().trim().max(30).optional().or(z.literal('')),
  notes: z.string().trim().max(1000).optional().or(z.literal('')),
});
export type CreateEmployeeInput = z.infer<typeof createEmployeeSchema>;

export const updateEmployeeSchema = createEmployeeSchema.partial();
export type UpdateEmployeeInput = z.infer<typeof updateEmployeeSchema>;

export const listEmployeesQuerySchema = paginationQuerySchema.extend({
  status: z.enum(['all', ...EMPLOYEE_STATUSES]).default('all'),
  departmentId: z.string().uuid().optional(),
});
export type ListEmployeesQuery = z.infer<typeof listEmployeesQuerySchema>;

export const createEmployeeDocumentSchema = z.object({
  employeeId: z.string().uuid('Select an employee'),
  documentType: z.enum(DOCUMENT_TYPES),
  title: z.string().trim().min(2, 'Document title is required').max(150),
  documentNumber: z.string().trim().max(100).optional().or(z.literal('')),
  issuedDate: z.string().trim().optional().or(z.literal('')),
  expiryDate: z.string().trim().optional().or(z.literal('')),
  mediaAssetId: z.string().uuid().nullable().optional(),
  verificationStatus: z.enum(DOCUMENT_VERIFICATION_STATUSES),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
});
export type CreateEmployeeDocumentInput = z.infer<typeof createEmployeeDocumentSchema>;

export const updateEmployeeDocumentSchema = createEmployeeDocumentSchema
  .omit({ employeeId: true })
  .partial();
export type UpdateEmployeeDocumentInput = z.infer<typeof updateEmployeeDocumentSchema>;

export const createPerformanceReviewSchema = z.object({
  employeeId: z.string().uuid('Select an employee'),
  reviewerEmployeeId: z.string().uuid().nullable().optional(),
  reviewPeriod: z.string().trim().min(2, 'Review period is required').max(64),
  reviewDate: z.string().trim().min(1, 'Review date is required'),
  rating: z.number().int().min(1).max(5),
  goalsSummary: z.string().trim().min(2, 'Goals summary is required').max(2000),
  strengths: z.string().trim().max(2000).optional().or(z.literal('')),
  areasForImprovement: z.string().trim().max(2000).optional().or(z.literal('')),
  status: z.enum(PERFORMANCE_REVIEW_STATUSES),
});
export type CreatePerformanceReviewInput = z.infer<typeof createPerformanceReviewSchema>;

export const updatePerformanceReviewSchema = createPerformanceReviewSchema
  .omit({ employeeId: true })
  .partial();
export type UpdatePerformanceReviewInput = z.infer<typeof updatePerformanceReviewSchema>;

export interface DepartmentItem {
  id: string;
  code: string;
  name: string;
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
  level: number;
  description: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface EmployeeItem {
  id: string;
  employeeCode: string;
  userId: string | null;
  fullName: string;
  email: string;
  phone: string;
  alternatePhone: string | null;
  departmentId: string;
  departmentName: string;
  designationId: string;
  designationName: string;
  reportingManagerId: string | null;
  employmentType: EmploymentType;
  status: EmployeeStatus;
  joiningDate: string;
  exitDate: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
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
  notes: string | null;
  createdAt: string;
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
  status: PerformanceReviewStatus;
  createdAt: string;
}
