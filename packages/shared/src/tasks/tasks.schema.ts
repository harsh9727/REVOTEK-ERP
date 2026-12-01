import { z } from 'zod';
import { paginationQuerySchema } from '../api/response.js';

export const TASK_TYPES = [
  'installation',
  'amc_service',
  'breakdown_repair',
  'modernization',
  'inspection',
  'site_survey',
  'general',
] as const;
export type TaskType = (typeof TASK_TYPES)[number];

export const TASK_PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const TASK_STATUSES = [
  'pending',
  'assigned',
  'in_progress',
  'on_hold',
  'completed',
  'verified',
  'cancelled',
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const ALLOWED_TASK_TRANSITIONS: Record<TaskStatus, readonly TaskStatus[]> = {
  pending: ['assigned', 'in_progress', 'on_hold', 'cancelled'],
  assigned: ['in_progress', 'on_hold', 'completed', 'cancelled'],
  in_progress: ['on_hold', 'completed', 'cancelled'],
  on_hold: ['assigned', 'in_progress', 'cancelled'],
  completed: ['verified', 'in_progress'],
  verified: [],
  cancelled: ['pending'],
};

export const createTaskSchema = z.object({
  title: z.string().trim().min(3, 'Task title is required').max(200),
  description: z.string().trim().max(2000).optional().or(z.literal('')),
  taskType: z.enum(TASK_TYPES),
  priority: z.enum(TASK_PRIORITIES),
  dueDate: z.string().trim().min(1, 'Due date is required'),
  siteName: z.string().trim().max(180).optional().or(z.literal('')),
  estimatedMinutes: z.number().int().min(0).max(100_000).nullable().optional(),
  assigneeIds: z.array(z.string().uuid()),
});
export type CreateTaskInput = z.infer<typeof createTaskSchema>;

export const updateTaskSchema = z.object({
  title: z.string().trim().min(3).max(200).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  taskType: z.enum(TASK_TYPES).optional(),
  priority: z.enum(TASK_PRIORITIES).optional(),
  dueDate: z.string().trim().optional(),
  siteName: z.string().trim().max(180).nullable().optional(),
  estimatedMinutes: z.number().int().min(0).max(100_000).nullable().optional(),
});
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;

export const changeTaskStatusSchema = z.object({
  status: z.enum(TASK_STATUSES),
  remarks: z.string().trim().max(500).optional().or(z.literal('')),
});
export type ChangeTaskStatusInput = z.infer<typeof changeTaskStatusSchema>;

export const assignTaskSchema = z.object({
  assigneeIds: z.array(z.string().uuid()).min(1, 'Select at least one employee'),
});
export type AssignTaskInput = z.infer<typeof assignTaskSchema>;

export const createTaskCommentSchema = z.object({
  comment: z.string().trim().min(1, 'Comment cannot be empty').max(2000),
});
export type CreateTaskCommentInput = z.infer<typeof createTaskCommentSchema>;

export const addTaskAttachmentSchema = z.object({
  mediaAssetId: z.string().uuid('Valid media asset is required'),
  caption: z.string().trim().max(255).optional().or(z.literal('')),
});
export type AddTaskAttachmentInput = z.infer<typeof addTaskAttachmentSchema>;

const optionalTaskDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format')
  .optional()
  .or(z.literal(''));

export const listTasksQuerySchema = paginationQuerySchema
  .extend({
    status: z.enum(['all', ...TASK_STATUSES]).default('all'),
    priority: z.enum(['all', ...TASK_PRIORITIES]).default('all'),
    taskType: z.enum(['all', ...TASK_TYPES]).default('all'),
    dueFrom: optionalTaskDateSchema,
    dueTo: optionalTaskDateSchema,
    overdueOnly: z.coerce.boolean().default(false),
  })
  .refine((data) => !data.dueFrom || !data.dueTo || data.dueFrom <= data.dueTo, {
    message: 'Due from date cannot be after due to date',
    path: ['dueFrom'],
  });
export type ListTasksQuery = z.infer<typeof listTasksQuerySchema>;

export interface TaskAssigneeSummary {
  employeeId: string;
  employeeCode: string;
  fullName: string;
  role: string;
}

export interface TaskItem {
  id: string;
  taskNumber: string;
  title: string;
  description: string | null;
  taskType: TaskType;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate: string;
  isOverdue: boolean;
  completedAt: string | null;
  siteName: string | null;
  estimatedMinutes: number | null;
  assignees: TaskAssigneeSummary[];
  createdAt: string;
}

export interface TaskDetailItem extends TaskItem {
  history: Array<{
    id: string;
    fromStatus: string | null;
    toStatus: string;
    remarks: string | null;
    changedByName: string | null;
    createdAt: string;
  }>;
  comments: Array<{
    id: string;
    comment: string;
    authorName: string | null;
    createdAt: string;
  }>;
  attachments: Array<{
    id: string;
    mediaAssetId: string;
    originalFilename: string;
    secureUrl: string | null;
    caption: string | null;
    createdAt: string;
  }>;
}
