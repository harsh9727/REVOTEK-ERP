import { z } from 'zod';
import { paginationQuerySchema } from '../api/response.js';
import {
  actionLocationTelemetryShape,
  deltaSyncQueryShape,
  optimisticLockShape,
} from '../mobile/mobile.schema.js';
import {
  ASSIGNMENT_ACCEPTANCE_STATUSES,
  CHECKLIST_ITEM_STATUSES,
  COMPLAINT_SEVERITIES,
  COMPLAINT_STATUSES,
  RECURRENCE_FREQUENCIES,
  TASK_ATTACHMENT_CATEGORIES,
  TASK_CATEGORIES,
  TASK_DASHBOARD_PRESETS,
  TASK_DEPENDENCY_TYPES,
  TASK_PRIORITIES,
  TASK_SOURCES,
  TASK_STATUSES,
  TASK_TYPES,
} from './tasks.enums.js';

export const optionalTaskDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format')
  .optional()
  .or(z.literal(''));

const optionalUuidSchema = z.string().uuid().nullable().optional().or(z.literal(''));

export const createTaskSchema = z.object({
  title: z.string().trim().min(3, 'Task title is required').max(200),
  description: z.string().trim().max(4000).optional().or(z.literal('')),
  taskCategory: z.enum(TASK_CATEGORIES).optional(),
  taskType: z.enum(TASK_TYPES),
  customTaskTypeId: optionalUuidSchema,
  priority: z.enum(TASK_PRIORITIES),
  source: z.enum(TASK_SOURCES).default('manual'),
  departmentId: optionalUuidSchema,
  customerId: optionalUuidSchema,
  siteId: optionalUuidSchema,
  elevatorId: optionalUuidSchema,
  amcContractId: optionalUuidSchema,
  amcVisitId: optionalUuidSchema,
  complaintId: optionalUuidSchema,
  parentTaskId: optionalUuidSchema,
  teamId: optionalUuidSchema,
  teamLeaderEmployeeId: optionalUuidSchema,
  supervisorEmployeeId: optionalUuidSchema,
  dueDate: z.string().trim().min(1, 'Due date is required'),
  expectedStartDate: optionalTaskDateSchema,
  expectedEndDate: optionalTaskDateSchema,
  scheduledVisitDate: optionalTaskDateSchema,
  expectedArrivalTime: z.string().trim().max(16).optional().or(z.literal('')),
  siteName: z.string().trim().max(180).optional().or(z.literal('')),
  siteAddress: z.string().trim().max(500).optional().or(z.literal('')),
  contactPerson: z.string().trim().max(150).optional().or(z.literal('')),
  contactPhone: z.string().trim().max(30).optional().or(z.literal('')),
  estimatedMinutes: z.number().int().min(0).max(100_000).nullable().optional(),
  internalRemarks: z.string().trim().max(2000).optional().or(z.literal('')),
  assignmentInstructions: z.string().trim().max(2000).optional().or(z.literal('')),
  isEmergency: z.boolean().optional(),
  isDraft: z.boolean().optional(),
  slaResponseMinutes: z.number().int().positive().max(10_080).nullable().optional(),
  slaResolutionMinutes: z.number().int().positive().max(43_200).nullable().optional(),
  checklistTemplateId: optionalUuidSchema,
  assigneeIds: z.array(z.string().uuid()).default([]),
});
export type CreateTaskInput = z.infer<typeof createTaskSchema>;

export const updateTaskSchema = z.object({
  title: z.string().trim().min(3).max(200).optional(),
  description: z.string().trim().max(4000).nullable().optional(),
  taskCategory: z.enum(TASK_CATEGORIES).optional(),
  taskType: z.enum(TASK_TYPES).optional(),
  customTaskTypeId: optionalUuidSchema,
  priority: z.enum(TASK_PRIORITIES).optional(),
  source: z.enum(TASK_SOURCES).optional(),
  departmentId: optionalUuidSchema,
  customerId: optionalUuidSchema,
  siteId: optionalUuidSchema,
  elevatorId: optionalUuidSchema,
  teamId: optionalUuidSchema,
  teamLeaderEmployeeId: optionalUuidSchema,
  supervisorEmployeeId: optionalUuidSchema,
  dueDate: z.string().trim().optional(),
  expectedStartDate: optionalTaskDateSchema.nullable(),
  expectedEndDate: optionalTaskDateSchema.nullable(),
  scheduledVisitDate: optionalTaskDateSchema.nullable(),
  expectedArrivalTime: z.string().trim().max(16).nullable().optional(),
  siteName: z.string().trim().max(180).nullable().optional(),
  siteAddress: z.string().trim().max(500).nullable().optional(),
  contactPerson: z.string().trim().max(150).nullable().optional(),
  contactPhone: z.string().trim().max(30).nullable().optional(),
  estimatedMinutes: z.number().int().min(0).max(100_000).nullable().optional(),
  internalRemarks: z.string().trim().max(2000).nullable().optional(),
  isEmergency: z.boolean().optional(),
  slaResponseMinutes: z.number().int().positive().max(10_080).nullable().optional(),
  slaResolutionMinutes: z.number().int().positive().max(43_200).nullable().optional(),
});
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;

export const changeTaskStatusSchema = z.object({
  status: z.enum(TASK_STATUSES),
  remarks: z.string().trim().max(1000).optional().or(z.literal('')),
  ...optimisticLockShape,
});
export type ChangeTaskStatusInput = z.infer<typeof changeTaskStatusSchema>;

export const assignTaskSchema = z.object({
  assigneeIds: z.array(z.string().uuid()).min(1, 'Select at least one employee'),
  departmentId: optionalUuidSchema,
  teamId: optionalUuidSchema,
  teamLeaderEmployeeId: optionalUuidSchema,
  supervisorEmployeeId: optionalUuidSchema,
  dueDate: optionalTaskDateSchema,
  instructions: z.string().trim().max(2000).optional().or(z.literal('')),
  reason: z.string().trim().max(1000).optional().or(z.literal('')),
  overrideConflict: z.boolean().optional().default(false),
});
export type AssignTaskInput = z.infer<typeof assignTaskSchema>;

export const respondAssignmentSchema = z
  .object({
    decision: z.enum(
      ASSIGNMENT_ACCEPTANCE_STATUSES.filter((s) => s !== 'pending') as [
        'accepted',
        'rejected',
        'clarification_requested',
        'reassignment_requested',
      ],
    ),
    remarks: z.string().trim().max(1000).optional().or(z.literal('')),
  })
  .superRefine((d, ctx) => {
    if (d.decision !== 'accepted' && !d.remarks?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['remarks'],
        message: 'Reason / remarks are required for rejection, clarification, or reassignment requests',
      });
    }
  });
export type RespondAssignmentInput = z.infer<typeof respondAssignmentSchema>;

export const scheduleTaskSchema = z.object({
  scheduledDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format'),
  startTime: z.string().trim().max(16).optional().or(z.literal('')),
  endTime: z.string().trim().max(16).optional().or(z.literal('')),
  employeeId: optionalUuidSchema,
  teamId: optionalUuidSchema,
  dispatchNow: z.boolean().default(false),
  remarks: z.string().trim().max(1000).optional().or(z.literal('')),
  overrideConflict: z.boolean().default(false),
});
export type ScheduleTaskInput = z.infer<typeof scheduleTaskSchema>;

export const dispatchTaskSchema = z.object({
  scheduledDate: optionalTaskDateSchema,
  expectedArrivalTime: z.string().trim().max(16).optional().or(z.literal('')),
  remarks: z.string().trim().max(1000).optional().or(z.literal('')),
});
export type DispatchTaskInput = z.infer<typeof dispatchTaskSchema>;

export const siteCheckInSchema = z.object({
  ...actionLocationTelemetryShape,
  ...optimisticLockShape,
  remarks: z.string().trim().max(1000).optional().or(z.literal('')),
  photoMediaId: optionalUuidSchema,
});
export type SiteCheckInInput = z.infer<typeof siteCheckInSchema>;

export const startWorkSchema = z.object({
  ...actionLocationTelemetryShape,
  ...optimisticLockShape,
  workDescription: z.string().trim().max(2000).optional().or(z.literal('')),
  initialElevatorCondition: z.string().trim().max(500).optional().or(z.literal('')),
  initialInspectionNotes: z.string().trim().max(2000).optional().or(z.literal('')),
  problemObserved: z.string().trim().max(2000).optional().or(z.literal('')),
  safetyInspectionPassed: z.boolean().default(true),
  exceptionOverrideReason: z.string().trim().max(500).optional().or(z.literal('')),
});
export type StartWorkInput = z.infer<typeof startWorkSchema>;

export const progressUpdateSchema = z.object({
  workDescription: z.string().trim().min(2, 'Work description is required').max(2000),
  completedActivities: z.string().trim().max(2000).optional().or(z.literal('')),
  pendingActivities: z.string().trim().max(2000).optional().or(z.literal('')),
  problemsFound: z.string().trim().max(2000).optional().or(z.literal('')),
  partsRequiredNotes: z.string().trim().max(1000).optional().or(z.literal('')),
  additionalWorkRequired: z.string().trim().max(1000).optional().or(z.literal('')),
  customerCommunication: z.string().trim().max(1000).optional().or(z.literal('')),
  progressPercent: z.number().int().min(0).max(100).default(0),
  remarks: z.string().trim().max(1000).optional().or(z.literal('')),
  photoMediaIds: z.array(z.string().uuid()).max(10).default([]),
});
export type ProgressUpdateInput = z.infer<typeof progressUpdateSchema>;

export const completeWorkSchema = z.object({
  ...actionLocationTelemetryShape,
  ...optimisticLockShape,
  workPerformed: z.string().trim().min(3, 'Work performed description is required').max(3000),
  partsReplacedSummary: z.string().trim().max(1000).optional().or(z.literal('')),
  testingResults: z.string().trim().max(2000).optional().or(z.literal('')),
  elevatorFinalCondition: z.string().trim().max(500).optional().or(z.literal('')),
  pendingIssues: z.string().trim().max(1000).optional().or(z.literal('')),
  followUpRequired: z.boolean().default(false),
  nextVisitRequired: z.boolean().default(false),
  completionRemarks: z.string().trim().max(2000).optional().or(z.literal('')),
  submitForReview: z.boolean().default(false),
  photoMediaIds: z.array(z.string().uuid()).max(10).default([]),
});
export type CompleteWorkInput = z.infer<typeof completeWorkSchema>;

export const customerConfirmationSchema = z
  .object({
    customerName: z.string().trim().min(2, 'Customer contact name is required').max(150),
    customerContact: z.string().trim().max(40).optional().or(z.literal('')),
    confirmed: z.boolean(),
    feedback: z.string().trim().max(2000).optional().or(z.literal('')),
    remarks: z.string().trim().max(1000).optional().or(z.literal('')),
    rating: z.number().int().min(1).max(5).nullable().optional(),
    signatureMediaId: optionalUuidSchema,
    unavailableOrRefusedReason: z.string().trim().max(500).optional().or(z.literal('')),
    submitForSupervisorReview: z.boolean().default(true),
  })
  .superRefine((d, ctx) => {
    if (!d.confirmed && !d.unavailableOrRefusedReason?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['unavailableOrRefusedReason'],
        message: 'Provide reason when customer confirmation is unavailable or declined',
      });
    }
  });
export type CustomerConfirmationInput = z.infer<typeof customerConfirmationSchema>;

export const siteCheckOutSchema = z.object({
  ...actionLocationTelemetryShape,
  ...optimisticLockShape,
  workSummary: z.string().trim().max(2000).optional().or(z.literal('')),
  pendingWork: z.string().trim().max(1000).optional().or(z.literal('')),
});
export type SiteCheckOutInput = z.infer<typeof siteCheckOutSchema>;

export const createTaskCommentSchema = z.object({
  comment: z.string().trim().min(1, 'Comment cannot be empty').max(2000),
  parentCommentId: optionalUuidSchema,
  isInternal: z.boolean().default(true),
});
export type CreateTaskCommentInput = z.infer<typeof createTaskCommentSchema>;

export const updateTaskCommentSchema = z.object({
  comment: z.string().trim().min(1, 'Comment cannot be empty').max(2000),
  isInternal: z.boolean().optional(),
});
export type UpdateTaskCommentInput = z.infer<typeof updateTaskCommentSchema>;

export const addTaskAttachmentSchema = z.object({
  mediaAssetId: z.string().uuid('Valid media asset is required'),
  attachmentCategory: z.enum(TASK_ATTACHMENT_CATEGORIES).default('other'),
  caption: z.string().trim().max(255).optional().or(z.literal('')),
});
export type AddTaskAttachmentInput = z.infer<typeof addTaskAttachmentSchema>;

export const createTaskDependencySchema = z.object({
  dependsOnTaskId: z.string().uuid('Select prerequisite task'),
  dependencyType: z.enum(TASK_DEPENDENCY_TYPES).default('blocks'),
});
export type CreateTaskDependencyInput = z.infer<typeof createTaskDependencySchema>;

export const createFieldTeamSchema = z.object({
  name: z.string().trim().min(2).max(120),
  departmentId: optionalUuidSchema,
  teamLeaderEmployeeId: optionalUuidSchema,
  memberEmployeeIds: z.array(z.string().uuid()).default([]),
  description: z.string().trim().max(500).optional().or(z.literal('')),
  isActive: z.boolean().default(true),
});
export type CreateFieldTeamInput = z.infer<typeof createFieldTeamSchema>;

export const createChecklistTemplateSchema = z.object({
  name: z.string().trim().min(2).max(150),
  taskType: z.enum(TASK_TYPES),
  description: z.string().trim().max(500).optional().or(z.literal('')),
  isDefault: z.boolean().default(false),
  isActive: z.boolean().default(true),
  items: z
    .array(
      z.object({
        title: z.string().trim().min(2).max(200),
        isRequired: z.boolean().default(true),
        requiresPhoto: z.boolean().default(false),
      }),
    )
    .min(1, 'Add at least one checklist item'),
});
export type CreateChecklistTemplateInput = z.infer<typeof createChecklistTemplateSchema>;

export const updateChecklistItemSchema = z.object({
  status: z.enum(CHECKLIST_ITEM_STATUSES),
  remarks: z.string().trim().max(500).optional().or(z.literal('')),
  photoMediaId: optionalUuidSchema,
});
export type UpdateChecklistItemInput = z.infer<typeof updateChecklistItemSchema>;

export const requestTaskMaterialSchema = z.object({
  itemId: z.string().uuid('Select spare part / material'),
  warehouseId: z.string().uuid('Select warehouse'),
  requestedQty: z.number().positive('Quantity must be greater than zero').max(10_000),
  remarks: z.string().trim().max(500).optional().or(z.literal('')),
});
export type RequestTaskMaterialInput = z.infer<typeof requestTaskMaterialSchema>;

export const reviewMaterialRequestSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  remarks: z.string().trim().max(500).optional().or(z.literal('')),
});
export type ReviewMaterialRequestInput = z.infer<typeof reviewMaterialRequestSchema>;

export const issueMaterialRequestSchema = z.object({
  issuedQty: z.number().positive().max(10_000).optional(),
  remarks: z.string().trim().max(500).optional().or(z.literal('')),
});
export type IssueMaterialRequestInput = z.infer<typeof issueMaterialRequestSchema>;

export const consumeReturnMaterialSchema = z.object({
  consumedQty: z.number().nonnegative().max(10_000),
  returnedQty: z.number().nonnegative().max(10_000).default(0),
  damagedQty: z.number().nonnegative().max(10_000).default(0),
  remarks: z.string().trim().max(500).optional().or(z.literal('')),
});
export type ConsumeReturnMaterialInput = z.infer<typeof consumeReturnMaterialSchema>;

export const createTaskCustomTypeSchema = z.object({
  name: z.string().trim().min(2).max(120),
  category: z.enum(TASK_CATEGORIES),
  description: z.string().trim().max(500).optional().or(z.literal('')),
  defaultSlaMinutes: z.number().int().positive().max(43_200).nullable().optional(),
  isActive: z.boolean().default(true),
});
export type CreateTaskCustomTypeInput = z.infer<typeof createTaskCustomTypeSchema>;

export const createRecurringTaskRuleSchema = z.object({
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().max(2000).optional().or(z.literal('')),
  taskCategory: z.enum(TASK_CATEGORIES),
  taskType: z.enum(TASK_TYPES),
  priority: z.enum(TASK_PRIORITIES).default('normal'),
  frequency: z.enum(RECURRENCE_FREQUENCIES),
  intervalDays: z.number().int().positive().max(365).nullable().optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format'),
  endDate: optionalTaskDateSchema.nullable(),
  departmentId: optionalUuidSchema,
  customerId: optionalUuidSchema,
  siteId: optionalUuidSchema,
  elevatorId: optionalUuidSchema,
  amcContractId: optionalUuidSchema,
  assignedEmployeeId: optionalUuidSchema,
  teamId: optionalUuidSchema,
  isActive: z.boolean().default(true),
});
export type CreateRecurringTaskRuleInput = z.infer<typeof createRecurringTaskRuleSchema>;

export const createServiceComplaintSchema = z.object({
  customerId: z.string().uuid('Select a customer'),
  siteId: z.string().uuid('Select a site'),
  elevatorId: optionalUuidSchema,
  amcContractId: optionalUuidSchema,
  severity: z.enum(COMPLAINT_SEVERITIES).default('high'),
  reportedByName: z.string().trim().min(2).max(150),
  reportedByPhone: z.string().trim().min(7).max(30),
  complaintTitle: z.string().trim().min(3).max(200),
  description: z.string().trim().min(5).max(3000),
  autoCreateEmergencyTask: z.boolean().default(true),
  assignedEmployeeId: optionalUuidSchema,
});
export type CreateServiceComplaintInput = z.infer<typeof createServiceComplaintSchema>;

export const updateServiceComplaintSchema = z.object({
  severity: z.enum(COMPLAINT_SEVERITIES).optional(),
  status: z.enum(COMPLAINT_STATUSES).optional(),
  resolutionSummary: z.string().trim().max(2000).optional().or(z.literal('')),
});
export type UpdateServiceComplaintInput = z.infer<typeof updateServiceComplaintSchema>;

export const taskReviewDecisionSchema = z
  .object({
    decision: z.enum(['approved', 'reopened']),
    remarks: z.string().trim().max(1000).optional().or(z.literal('')),
  })
  .superRefine((d, ctx) => {
    if (d.decision === 'reopened' && !d.remarks?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['remarks'],
        message: 'Remarks are required when reopening a task',
      });
    }
  });
export type TaskReviewDecisionInput = z.infer<typeof taskReviewDecisionSchema>;

export const listTasksQuerySchema = paginationQuerySchema
  .extend({
    scope: z.enum(['all', 'my', 'team', 'field', 'office', 'emergency', 'amc', 'approvals']).default('all'),
    status: z.enum(['all', ...TASK_STATUSES]).default('all'),
    priority: z.enum(['all', ...TASK_PRIORITIES]).default('all'),
    taskCategory: z.enum(['all', ...TASK_CATEGORIES]).default('all'),
    taskType: z.enum(['all', ...TASK_TYPES]).default('all'),
    source: z.enum(['all', ...TASK_SOURCES]).default('all'),
    departmentId: optionalUuidSchema,
    assigneeEmployeeId: optionalUuidSchema,
    customerId: optionalUuidSchema,
    siteId: optionalUuidSchema,
    elevatorId: optionalUuidSchema,
    dueFrom: optionalTaskDateSchema,
    dueTo: optionalTaskDateSchema,
    scheduledFrom: optionalTaskDateSchema,
    scheduledTo: optionalTaskDateSchema,
    overdueOnly: z.coerce.boolean().default(false),
    emergencyOnly: z.coerce.boolean().default(false),
    ...deltaSyncQueryShape,
  })
  .refine((data) => !data.dueFrom || !data.dueTo || data.dueFrom <= data.dueTo, {
    message: 'Due from date cannot be after due to date',
    path: ['dueFrom'],
  });
export type ListTasksQuery = z.infer<typeof listTasksQuerySchema>;

export const taskDashboardQuerySchema = z.object({
  preset: z.enum(TASK_DASHBOARD_PRESETS).default('month'),
  fromDate: optionalTaskDateSchema,
  toDate: optionalTaskDateSchema,
  departmentId: optionalUuidSchema,
  employeeId: optionalUuidSchema,
  taskType: z.enum(['all', ...TASK_TYPES]).default('all'),
  priority: z.enum(['all', ...TASK_PRIORITIES]).default('all'),
  status: z.enum(['all', ...TASK_STATUSES]).default('all'),
  customerId: optionalUuidSchema,
  siteId: optionalUuidSchema,
});
export type TaskDashboardQuery = z.infer<typeof taskDashboardQuerySchema>;

export const taskReportQuerySchema = z.object({
  reportType: z
    .enum([
      'daily',
      'weekly',
      'monthly',
      'employee_wise',
      'department_wise',
      'pending',
      'overdue',
      'completed',
      'field_work',
      'technician_visits',
      'amc_visits',
      'emergency_breakdowns',
      'material_consumption',
      'customer_confirmations',
      'response_time',
      'resolution_time',
    ])
    .default('monthly'),
  fromDate: optionalTaskDateSchema,
  toDate: optionalTaskDateSchema,
  departmentId: optionalUuidSchema,
  employeeId: optionalUuidSchema,
  customerId: optionalUuidSchema,
});
export type TaskReportQuery = z.infer<typeof taskReportQuerySchema>;
