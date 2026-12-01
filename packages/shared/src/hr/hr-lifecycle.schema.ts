import { z } from 'zod';
import { isoDateSchema, optionalIsoDateSchema } from './hr.schema.js';

export const RECRUITMENT_JOB_STATUSES = ['open', 'on_hold', 'closed'] as const;
export type RecruitmentJobStatus = (typeof RECRUITMENT_JOB_STATUSES)[number];

export const CANDIDATE_STAGES = [
  'applied',
  'shortlisted',
  'interview_scheduled',
  'interview_completed',
  'selected',
  'rejected',
  'offer_released',
  'joined',
] as const;
export type CandidateStage = (typeof CANDIDATE_STAGES)[number];

export const INTERVIEW_STATUSES = ['scheduled', 'completed', 'cancelled', 'no_show'] as const;
export type InterviewStatus = (typeof INTERVIEW_STATUSES)[number];

export const EXIT_STATUSES = [
  'submitted',
  'manager_approved',
  'hr_approved',
  'clearance_pending',
  'completed',
  'withdrawn',
] as const;
export type EmployeeExitStatus = (typeof EXIT_STATUSES)[number];

export const SKILL_LEVELS = ['beginner', 'intermediate', 'expert'] as const;
export type SkillLevel = (typeof SKILL_LEVELS)[number];

export const ASSET_ALLOCATION_STATUSES = ['allocated', 'returned', 'damaged', 'lost'] as const;
export type AssetAllocationStatus = (typeof ASSET_ALLOCATION_STATUSES)[number];

export const createRecruitmentJobSchema = z.object({
  title: z.string().trim().min(2, 'Job title is required').max(150),
  departmentId: z.string().uuid().nullable().optional(),
  designationId: z.string().uuid().nullable().optional(),
  requiredExperience: z.string().trim().max(80).optional().or(z.literal('')),
  requiredSkills: z.string().trim().max(500).optional().or(z.literal('')),
  description: z.string().trim().min(5, 'Job description is required').max(3000),
  openingsCount: z.number().int().min(1).max(100),
  status: z.enum(RECRUITMENT_JOB_STATUSES).default('open'),
});
export type CreateRecruitmentJobInput = z.infer<typeof createRecruitmentJobSchema>;

export const updateRecruitmentJobSchema = createRecruitmentJobSchema.partial();
export type UpdateRecruitmentJobInput = z.infer<typeof updateRecruitmentJobSchema>;

export const createCandidateSchema = z.object({
  jobId: z.string().uuid('Select a job vacancy'),
  candidateName: z.string().trim().min(2, 'Candidate name is required').max(150),
  email: z.string().trim().email('Enter a valid email').toLowerCase(),
  phone: z.string().trim().min(7, 'Valid phone number is required').max(30),
  experienceSummary: z.string().trim().max(255).optional().or(z.literal('')),
  skills: z.string().trim().max(500).optional().or(z.literal('')),
  resumeMediaId: z.string().uuid().nullable().optional(),
  appliedDate: isoDateSchema,
  notes: z.string().trim().max(1000).optional().or(z.literal('')),
});
export type CreateCandidateInput = z.infer<typeof createCandidateSchema>;

export const updateCandidateStageSchema = z.object({
  stage: z.enum(CANDIDATE_STAGES),
  notes: z.string().trim().max(1000).optional().or(z.literal('')),
});
export type UpdateCandidateStageInput = z.infer<typeof updateCandidateStageSchema>;

export const scheduleInterviewSchema = z.object({
  candidateId: z.string().uuid(),
  interviewerEmployeeId: z.string().uuid().nullable().optional(),
  scheduledAt: z.string().trim().min(1, 'Interview date/time is required'),
  mode: z.enum(['in_person', 'video', 'phone']).default('in_person'),
  locationOrLink: z.string().trim().max(255).optional().or(z.literal('')),
});
export type ScheduleInterviewInput = z.infer<typeof scheduleInterviewSchema>;

export const updateInterviewFeedbackSchema = z.object({
  status: z.enum(INTERVIEW_STATUSES),
  feedback: z.string().trim().max(2000).optional().or(z.literal('')),
  rating: z.number().int().min(1).max(5).nullable().optional(),
});
export type UpdateInterviewFeedbackInput = z.infer<typeof updateInterviewFeedbackSchema>;

export const convertCandidateToEmployeeSchema = z.object({
  departmentId: z.string().uuid('Select department'),
  designationId: z.string().uuid('Select designation'),
  joiningDate: isoDateSchema,
  employmentType: z.enum(['permanent', 'probation', 'contract', 'intern']).default('probation'),
  workLocation: z.string().trim().max(120).optional().or(z.literal('')),
});
export type ConvertCandidateToEmployeeInput = z.infer<typeof convertCandidateToEmployeeSchema>;

export const initiateOnboardingSchema = z.object({
  employeeId: z.string().uuid(),
  dueDate: optionalIsoDateSchema,
  notes: z.string().trim().max(500).optional().or(z.literal('')),
});
export type InitiateOnboardingInput = z.infer<typeof initiateOnboardingSchema>;

export const updateOnboardingItemSchema = z.object({
  isCompleted: z.boolean(),
  assignedToUserId: z.string().uuid().nullable().optional(),
  remarks: z.string().trim().max(500).optional().or(z.literal('')),
});
export type UpdateOnboardingItemInput = z.infer<typeof updateOnboardingItemSchema>;

export const createEmployeeExitSchema = z.object({
  employeeId: z.string().uuid('Select an employee'),
  resignationDate: isoDateSchema,
  noticePeriodDays: z.number().int().min(0).max(180).default(30),
  lastWorkingDay: isoDateSchema,
  reason: z.string().trim().min(5, 'Reason is required').max(1000),
});
export type CreateEmployeeExitInput = z.infer<typeof createEmployeeExitSchema>;

export const updateEmployeeExitSchema = z.object({
  status: z.enum(EXIT_STATUSES).optional(),
  lastWorkingDay: optionalIsoDateSchema,
  exitInterviewNotes: z.string().trim().max(2000).optional().or(z.literal('')),
  assetsReturned: z.boolean().optional(),
  toolsReturned: z.boolean().optional(),
  pendingTasksCleared: z.boolean().optional(),
  finalSettlementAmount: z.number().nonnegative().optional(),
  settlementStatus: z.enum(['pending', 'calculated', 'settled']).optional(),
});
export type UpdateEmployeeExitInput = z.infer<typeof updateEmployeeExitSchema>;

export const createSkillSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(32)
    .regex(/^[A-Z0-9_-]+$/, 'Use uppercase letters, numbers, hyphens, or underscores')
    .optional()
    .or(z.literal('')),
  name: z.string().trim().min(2).max(120),
  category: z.string().trim().min(2).max(64).default('technical'),
  description: z.string().trim().max(500).optional().or(z.literal('')),
  isActive: z.boolean().default(true),
});
export type CreateSkillInput = z.infer<typeof createSkillSchema>;

export const updateSkillSchema = createSkillSchema.partial();
export type UpdateSkillInput = z.infer<typeof updateSkillSchema>;

export const assignEmployeeSkillSchema = z.object({
  employeeId: z.string().uuid('Select an employee'),
  skillId: z.string().uuid('Select a skill'),
  level: z.enum(SKILL_LEVELS),
  assessedDate: isoDateSchema,
  notes: z.string().trim().max(500).optional().or(z.literal('')),
});
export type AssignEmployeeSkillInput = z.infer<typeof assignEmployeeSkillSchema>;

export const createTrainingProgramSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(32)
    .regex(/^[A-Z0-9_-]+$/, 'Use uppercase letters, numbers, hyphens, or underscores')
    .optional()
    .or(z.literal('')),
  title: z.string().trim().min(2).max(160),
  skillId: z.string().uuid().nullable().optional(),
  trainerName: z.string().trim().min(2).max(120),
  scheduledDate: isoDateSchema,
  durationHours: z.number().positive().max(200),
  location: z.string().trim().max(120).optional().or(z.literal('')),
  status: z.enum(['scheduled', 'completed', 'cancelled']).default('scheduled'),
  description: z.string().trim().max(1000).optional().or(z.literal('')),
});
export type CreateTrainingProgramInput = z.infer<typeof createTrainingProgramSchema>;

export const enrollTrainingSchema = z.object({
  programId: z.string().uuid(),
  employeeId: z.string().uuid(),
});
export type EnrollTrainingInput = z.infer<typeof enrollTrainingSchema>;

export const updateTrainingEnrollmentSchema = z.object({
  attendanceStatus: z.enum(['enrolled', 'attended', 'absent']).optional(),
  assessmentScore: z.number().int().min(0).max(100).nullable().optional(),
  assessmentResult: z.enum(['pending', 'passed', 'failed']).optional(),
  certificateMediaId: z.string().uuid().nullable().optional(),
  certificateIssuedDate: optionalIsoDateSchema,
  certificateExpiryDate: optionalIsoDateSchema,
});
export type UpdateTrainingEnrollmentInput = z.infer<typeof updateTrainingEnrollmentSchema>;

export const allocateEmployeeAssetSchema = z.object({
  employeeId: z.string().uuid('Select an employee'),
  itemId: z.string().uuid('Select an inventory item'),
  warehouseId: z.string().uuid('Select source warehouse'),
  category: z.enum(['tool', 'uniform', 'safety_equipment', 'company_device', 'other']).default('tool'),
  serialNumber: z.string().trim().max(80).optional().or(z.literal('')),
  quantity: z.number().positive().max(1000).default(1),
  allocatedDate: isoDateSchema,
  expectedReturnDate: optionalIsoDateSchema,
  conditionOnIssue: z.string().trim().max(80).default('good'),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
});
export type AllocateEmployeeAssetInput = z.infer<typeof allocateEmployeeAssetSchema>;

export const returnEmployeeAssetSchema = z.object({
  returnedDate: isoDateSchema,
  status: z.enum(['returned', 'damaged', 'lost']).default('returned'),
  conditionOnReturn: z.string().trim().min(2).max(80),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
});
export type ReturnEmployeeAssetInput = z.infer<typeof returnEmployeeAssetSchema>;

export interface RecruitmentJobItem {
  id: string;
  jobCode: string;
  title: string;
  departmentId: string | null;
  departmentName: string | null;
  designationId: string | null;
  designationName: string | null;
  requiredExperience: string | null;
  requiredSkills: string | null;
  description: string;
  openingsCount: number;
  candidateCount: number;
  status: RecruitmentJobStatus;
  createdAt: string;
}

export interface RecruitmentCandidateItem {
  id: string;
  jobId: string;
  jobTitle: string;
  candidateName: string;
  email: string;
  phone: string;
  experienceSummary: string | null;
  skills: string | null;
  resumeMediaId: string | null;
  appliedDate: string;
  stage: CandidateStage;
  linkedEmployeeId: string | null;
  notes: string | null;
  createdAt: string;
}

export interface CandidateInterviewItem {
  id: string;
  candidateId: string;
  candidateName: string;
  jobTitle: string;
  interviewerEmployeeId: string | null;
  interviewerName: string | null;
  scheduledAt: string;
  mode: string;
  locationOrLink: string | null;
  feedback: string | null;
  rating: number | null;
  status: InterviewStatus;
}

export interface OnboardingChecklistItemDto {
  id: string;
  onboardingId: string;
  employeeId: string;
  taskKey: string;
  title: string;
  category: string;
  assignedToUserId: string | null;
  isCompleted: boolean;
  completedAt: string | null;
  dueDate: string | null;
  remarks: string | null;
}

export interface EmployeeOnboardingDto {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  status: string;
  completedCount: number;
  totalCount: number;
  startedAt: string;
  completedAt: string | null;
  items: OnboardingChecklistItemDto[];
}

export interface EmployeeExitItem {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  departmentName: string;
  resignationDate: string;
  noticePeriodDays: number;
  lastWorkingDay: string;
  reason: string;
  status: EmployeeExitStatus;
  exitInterviewNotes: string | null;
  assetsReturned: boolean;
  toolsReturned: boolean;
  pendingTasksCleared: boolean;
  outstandingAdvanceAmount: string;
  finalSettlementAmount: string;
  settlementStatus: string;
  relievingLetterNumber: string | null;
  experienceLetterNumber: string | null;
  createdAt: string;
}

export interface SkillItem {
  id: string;
  code: string;
  name: string;
  category: string;
  description: string | null;
  isActive: boolean;
}

export interface EmployeeSkillItem {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  skillId: string;
  skillName: string;
  category: string;
  level: SkillLevel;
  assessedDate: string;
  notes: string | null;
}

export interface TrainingProgramItem {
  id: string;
  code: string;
  title: string;
  skillId: string | null;
  skillName: string | null;
  trainerName: string;
  scheduledDate: string;
  durationHours: string;
  location: string | null;
  status: string;
  enrollmentCount: number;
}

export interface TrainingEnrollmentItem {
  id: string;
  programId: string;
  programTitle: string;
  scheduledDate: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  attendanceStatus: string;
  assessmentScore: number | null;
  assessmentResult: string;
  certificateMediaId: string | null;
  certificateIssuedDate: string | null;
  certificateExpiryDate: string | null;
}

export interface EmployeeAssetAllocationItem {
  id: string;
  allocationNumber: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  itemId: string;
  itemSku: string;
  itemName: string;
  warehouseId: string;
  warehouseName: string;
  category: string;
  serialNumber: string | null;
  quantity: string;
  allocatedDate: string;
  expectedReturnDate: string | null;
  returnedDate: string | null;
  conditionOnIssue: string;
  conditionOnReturn: string | null;
  acknowledgedByEmployee: boolean;
  status: AssetAllocationStatus;
  notes: string | null;
}
