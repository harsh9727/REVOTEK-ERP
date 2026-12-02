export const TASK_CATEGORIES = ['office', 'field_service', 'project_installation'] as const;
export type TaskCategory = (typeof TASK_CATEGORIES)[number];

export const TASK_TYPES = [
  // Legacy & core operational types
  'installation',
  'amc_service',
  'breakdown_repair',
  'modernization',
  'inspection',
  'site_survey',
  'general',
  // Office / Internal Task Types
  'general_office',
  'hr_task',
  'accounts_task',
  'sales_followup',
  'customer_followup',
  'documentation',
  'purchase_followup',
  'inventory_work',
  'admin_task',
  'internal_meeting',
  // Field Service Task Types
  'emergency_breakdown',
  'elevator_repair',
  'preventive_maintenance',
  'routine_inspection',
  'testing_commissioning',
  'safety_inspection',
  'material_delivery',
  'material_replacement',
  'revisit',
  // Project / Installation Task Types
  'technical_inspection',
  'material_planning',
  'material_dispatch',
  'installation_prep',
  'mechanical_install',
  'electrical_install',
  'controller_config',
  'door_install',
  'handover',
  'custom',
] as const;
export type TaskType = (typeof TASK_TYPES)[number];

export const TASK_TYPE_CATEGORY_MAP: Record<TaskType, TaskCategory> = {
  installation: 'project_installation',
  amc_service: 'field_service',
  breakdown_repair: 'field_service',
  modernization: 'field_service',
  inspection: 'field_service',
  site_survey: 'project_installation',
  general: 'office',
  general_office: 'office',
  hr_task: 'office',
  accounts_task: 'office',
  sales_followup: 'office',
  customer_followup: 'office',
  documentation: 'office',
  purchase_followup: 'office',
  inventory_work: 'office',
  admin_task: 'office',
  internal_meeting: 'office',
  emergency_breakdown: 'field_service',
  elevator_repair: 'field_service',
  preventive_maintenance: 'field_service',
  routine_inspection: 'field_service',
  testing_commissioning: 'field_service',
  safety_inspection: 'field_service',
  material_delivery: 'field_service',
  material_replacement: 'field_service',
  revisit: 'field_service',
  technical_inspection: 'project_installation',
  material_planning: 'project_installation',
  material_dispatch: 'project_installation',
  installation_prep: 'project_installation',
  mechanical_install: 'project_installation',
  electrical_install: 'project_installation',
  controller_config: 'project_installation',
  door_install: 'project_installation',
  handover: 'project_installation',
  custom: 'office',
};

export const TASK_PRIORITIES = ['low', 'normal', 'medium', 'high', 'urgent', 'emergency'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const TASK_SOURCES = [
  'manual',
  'customer_complaint',
  'amc_schedule',
  'installation_project',
  'modernization_project',
  'internal_department',
  'followup',
  'recurring_task',
] as const;
export type TaskSource = (typeof TASK_SOURCES)[number];

export const TASK_STATUSES = [
  'draft',
  'new',
  'pending',
  'assigned',
  'accepted',
  'scheduled',
  'dispatched',
  'in_progress',
  'on_hold',
  'pending_material',
  'pending_customer',
  'completed',
  'submitted_for_review',
  'approved',
  'verified',
  'reopened',
  'cancelled',
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const CLOSED_TASK_STATUSES: readonly TaskStatus[] = ['completed', 'submitted_for_review', 'approved', 'verified', 'cancelled'];
export const APPROVAL_REQUIRED_TARGET_STATUSES: readonly TaskStatus[] = ['approved', 'verified', 'reopened'];
export const REMARK_REQUIRED_TASK_STATUSES: readonly TaskStatus[] = ['on_hold', 'reopened', 'cancelled'];

export const ALLOWED_TASK_TRANSITIONS: Record<TaskStatus, readonly TaskStatus[]> = {
  draft: ['new', 'pending', 'assigned', 'cancelled'],
  new: ['assigned', 'scheduled', 'in_progress', 'on_hold', 'cancelled'],
  pending: ['assigned', 'scheduled', 'in_progress', 'on_hold', 'cancelled'],
  assigned: ['accepted', 'scheduled', 'dispatched', 'in_progress', 'on_hold', 'pending_material', 'pending_customer', 'completed', 'cancelled'],
  accepted: ['scheduled', 'dispatched', 'in_progress', 'on_hold', 'pending_material', 'pending_customer', 'cancelled'],
  scheduled: ['dispatched', 'in_progress', 'on_hold', 'pending_material', 'pending_customer', 'assigned', 'cancelled'],
  dispatched: ['in_progress', 'on_hold', 'pending_material', 'pending_customer', 'scheduled', 'cancelled'],
  in_progress: ['on_hold', 'pending_material', 'pending_customer', 'completed', 'submitted_for_review', 'cancelled'],
  on_hold: ['assigned', 'accepted', 'scheduled', 'dispatched', 'in_progress', 'pending_material', 'pending_customer', 'cancelled'],
  pending_material: ['in_progress', 'on_hold', 'scheduled', 'dispatched', 'cancelled'],
  pending_customer: ['in_progress', 'on_hold', 'completed', 'submitted_for_review', 'cancelled'],
  completed: ['submitted_for_review', 'approved', 'verified', 'reopened', 'in_progress'],
  submitted_for_review: ['approved', 'verified', 'reopened', 'in_progress'],
  approved: ['reopened'],
  verified: ['reopened'],
  reopened: ['assigned', 'accepted', 'scheduled', 'dispatched', 'in_progress', 'on_hold', 'cancelled'],
  cancelled: ['new', 'pending', 'draft'],
};

export const ASSIGNMENT_ACCEPTANCE_STATUSES = [
  'pending',
  'accepted',
  'rejected',
  'clarification_requested',
  'reassignment_requested',
] as const;
export type AssignmentAcceptanceStatus = (typeof ASSIGNMENT_ACCEPTANCE_STATUSES)[number];

export const TASK_ATTACHMENT_CATEGORIES = [
  'before_work',
  'during_work',
  'after_work',
  'inspection_report',
  'customer_document',
  'technical_report',
  'video',
  'other',
] as const;
export type TaskAttachmentCategory = (typeof TASK_ATTACHMENT_CATEGORIES)[number];

export const CHECKLIST_ITEM_STATUSES = ['pending', 'completed', 'not_applicable', 'failed'] as const;
export type ChecklistItemStatus = (typeof CHECKLIST_ITEM_STATUSES)[number];

export const MATERIAL_REQUEST_STATUSES = [
  'requested',
  'approved',
  'rejected',
  'issued',
  'partially_returned',
  'closed',
] as const;
export type MaterialRequestStatus = (typeof MATERIAL_REQUEST_STATUSES)[number];

export const RECURRENCE_FREQUENCIES = [
  'daily',
  'weekly',
  'monthly',
  'quarterly',
  'half_yearly',
  'yearly',
  'custom',
] as const;
export type RecurrenceFrequency = (typeof RECURRENCE_FREQUENCIES)[number];

export const COMPLAINT_SEVERITIES = ['low', 'normal', 'high', 'urgent', 'emergency'] as const;
export type ComplaintSeverity = (typeof COMPLAINT_SEVERITIES)[number];

export const COMPLAINT_STATUSES = ['open', 'task_created', 'in_progress', 'resolved', 'closed'] as const;
export type ComplaintStatus = (typeof COMPLAINT_STATUSES)[number];

export const TASK_DEPENDENCY_TYPES = ['blocks', 'related'] as const;
export type TaskDependencyType = (typeof TASK_DEPENDENCY_TYPES)[number];

export const TASK_DASHBOARD_PRESETS = ['today', 'yesterday', 'week', 'month', 'custom'] as const;
export type TaskDashboardPreset = (typeof TASK_DASHBOARD_PRESETS)[number];
