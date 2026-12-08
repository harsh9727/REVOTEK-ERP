import type {
  AssignmentAcceptanceStatus,
  ChecklistItemStatus,
  ComplaintSeverity,
  ComplaintStatus,
  MaterialRequestStatus,
  RecurrenceFrequency,
  TaskAttachmentCategory,
  TaskCategory,
  TaskDependencyType,
  TaskPriority,
  TaskSource,
  TaskStatus,
  TaskType,
} from './tasks.enums.js';

export interface TaskAssigneeSummary {
  employeeId: string;
  employeeCode: string;
  fullName: string;
  role: string;
  acceptanceStatus?: AssignmentAcceptanceStatus;
  acceptanceRemarks?: string | null;
  respondedAt?: string | null;
  isPrimary?: boolean;
}

export interface TaskItem {
  id: string;
  taskNumber: string;
  title: string;
  description: string | null;
  taskCategory?: TaskCategory;
  taskType: TaskType;
  customTaskTypeId?: string | null;
  customTaskTypeName?: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  source?: TaskSource;
  departmentId?: string | null;
  departmentName?: string | null;
  customerId?: string | null;
  customerName?: string | null;
  siteId?: string | null;
  siteName: string | null;
  siteAddress?: string | null;
  elevatorId?: string | null;
  elevatorCode?: string | null;
  elevatorName?: string | null;
  amcContractId?: string | null;
  amcContractNumber?: string | null;
  amcVisitId?: string | null;
  complaintId?: string | null;
  complaintNumber?: string | null;
  parentTaskId?: string | null;
  teamId?: string | null;
  teamName?: string | null;
  teamLeaderEmployeeId?: string | null;
  teamLeaderName?: string | null;
  supervisorEmployeeId?: string | null;
  supervisorName?: string | null;
  dueDate: string;
  expectedStartDate?: string | null;
  expectedEndDate?: string | null;
  scheduledVisitDate?: string | null;
  expectedArrivalTime?: string | null;
  isOverdue: boolean;
  isEmergency?: boolean;
  escalationLevel?: number;
  completedAt: string | null;
  submittedForReviewAt?: string | null;
  approvedAt?: string | null;
  estimatedMinutes: number | null;
  contactPerson?: string | null;
  contactPhone?: string | null;
  internalRemarks?: string | null;
  assignees: TaskAssigneeSummary[];
  subtaskCount?: number;
  subtasksCompletedCount?: number;
  createdAt: string;
  updatedAt?: string;
}

export interface TaskSiteVisitDto {
  id: string;
  taskId: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  checkInAt: string;
  checkInLat: string | null;
  checkInLng: string | null;
  checkInRemarks: string | null;
  workStartedAt: string | null;
  initialElevatorCondition: string | null;
  initialInspectionNotes: string | null;
  problemObserved: string | null;
  safetyInspectionPassed: boolean;
  exceptionOverrideReason: string | null;
  workCompletedAt: string | null;
  workPerformed: string | null;
  testingResults: string | null;
  elevatorFinalCondition: string | null;
  pendingIssues: string | null;
  followUpRequired: boolean;
  nextVisitRequired: boolean;
  completionRemarks: string | null;
  checkOutAt: string | null;
  checkOutLat: string | null;
  checkOutLng: string | null;
  siteDurationMinutes: number | null;
}

export interface TaskProgressUpdateDto {
  id: string;
  taskId: string;
  employeeId: string | null;
  employeeName: string | null;
  workDescription: string;
  completedActivities: string | null;
  pendingActivities: string | null;
  problemsFound: string | null;
  partsRequiredNotes: string | null;
  additionalWorkRequired: string | null;
  customerCommunication: string | null;
  progressPercent: number;
  remarks: string | null;
  createdAt: string;
}

export interface TaskChecklistItemDto {
  id: string;
  title: string;
  status: ChecklistItemStatus;
  isRequired: boolean;
  requiresPhoto: boolean;
  remarks: string | null;
  photoMediaId: string | null;
  photoUrl: string | null;
  completedByName: string | null;
  completedAt: string | null;
}

export interface TaskChecklistDto {
  id: string;
  title: string;
  templateId: string | null;
  items: TaskChecklistItemDto[];
}

export interface TaskMaterialRequestDto {
  id: string;
  taskId: string;
  itemId: string;
  itemSku: string;
  itemName: string;
  unitCode: string;
  warehouseId: string;
  warehouseName: string;
  requestedQty: string;
  approvedQty: string | null;
  issuedQty: string | null;
  consumedQty: string | null;
  returnedQty: string | null;
  damagedQty: string | null;
  status: MaterialRequestStatus;
  requestedByName: string | null;
  approvedByName: string | null;
  issuedByName: string | null;
  remarks: string | null;
  createdAt: string;
}

export interface TaskCustomerConfirmationDto {
  id: string;
  taskId: string;
  customerName: string;
  customerContact: string | null;
  confirmed: boolean;
  feedback: string | null;
  remarks: string | null;
  rating: number | null;
  signatureMediaId: string | null;
  unavailableOrRefusedReason: string | null;
  submittedForSupervisorReview: boolean;
  confirmedAt: string;
}

export interface TaskScheduleDto {
  id: string;
  taskId: string;
  scheduledDate: string;
  startTime: string | null;
  endTime: string | null;
  employeeId: string | null;
  employeeName: string | null;
  dispatchStatus: string;
  dispatchedAt: string | null;
  rescheduleReason: string | null;
  dispatchRemarks: string | null;
  createdAt: string;
}

export interface TaskDetailItem extends TaskItem {
  firstAssignedAt?: string | null;
  dispatchedAt?: string | null;
  firstCheckedInAt?: string | null;
  workStartedAt?: string | null;
  resolvedAt?: string | null;
  slaResponseMinutes?: number | null;
  slaResolutionMinutes?: number | null;
  history: Array<{
    id: string;
    fromStatus: string | null;
    toStatus: string;
    remarks: string | null;
    changedByName: string | null;
    createdAt: string;
  }>;
  assignmentHistory?: Array<{
    id: string;
    employeeName: string | null;
    role: string | null;
    action: string;
    reason: string | null;
    overrideFlag: boolean;
    actorName: string | null;
    createdAt: string;
  }>;
  comments: Array<{
    id: string;
    parentCommentId: string | null;
    comment: string;
    isInternal: boolean;
    authorName: string | null;
    editedAt: string | null;
    createdAt: string;
  }>;
  attachments: Array<{
    id: string;
    mediaAssetId: string;
    originalFilename: string;
    secureUrl: string | null;
    attachmentCategory: TaskAttachmentCategory;
    caption: string | null;
    createdAt: string;
  }>;
  subtasks?: Array<{
    id: string;
    taskNumber: string;
    title: string;
    status: TaskStatus;
    priority: TaskPriority;
    dueDate: string;
  }>;
  dependencies?: Array<{
    id: string;
    dependsOnTaskId: string;
    dependsOnTaskNumber: string;
    dependsOnTitle: string;
    dependsOnStatus: TaskStatus;
    dependencyType: TaskDependencyType;
  }>;
  schedules?: TaskScheduleDto[];
  siteVisits?: TaskSiteVisitDto[];
  progressUpdates?: TaskProgressUpdateDto[];
  checklists?: TaskChecklistDto[];
  materialRequests?: TaskMaterialRequestDto[];
  customerConfirmations?: TaskCustomerConfirmationDto[];
  approvals?: Array<{
    id: string;
    action: string;
    actorName: string | null;
    remarks: string | null;
    createdAt: string;
  }>;
}

export interface TaskDashboardResponse {
  main: {
    totalTasks: number;
    newTasks: number;
    assignedTasks: number;
    acceptedTasks: number;
    inProgressTasks: number;
    pendingTasks: number;
    onHoldTasks: number;
    completedTasks: number;
    underReviewTasks: number;
    overdueTasks: number;
    cancelledTasks: number;
  };
  employee: {
    assignedToMe: number;
    completedToday: number;
    employeesOnFieldWork: number;
    employeesAvailable: number;
    workload: Array<{
      employeeId: string;
      employeeCode: string;
      employeeName: string;
      pendingCount: number;
      inProgressCount: number;
      overdueCount: number;
      completedTodayCount: number;
      isOnFieldWork: boolean;
    }>;
  };
  department: Array<{
    departmentId: string | null;
    departmentName: string;
    totalTasks: number;
    completedTasks: number;
    pendingTasks: number;
    overdueTasks: number;
    avgCompletionMinutes: number | null;
  }>;
  fieldWork: {
    todaysSiteVisits: number;
    scheduledVisits: number;
    techniciansDispatched: number;
    techniciansCheckedIn: number;
    workInProgress: number;
    completedSiteVisits: number;
    pendingCustomerConfirmation: number;
    emergencyComplaints: number;
    amcVisitsDue: number;
    failedOrRescheduledVisits: number;
  };
}

export interface FieldTeamDto {
  id: string;
  name: string;
  departmentId: string | null;
  departmentName: string | null;
  teamLeaderEmployeeId: string | null;
  teamLeaderName: string | null;
  description: string | null;
  isActive: boolean;
  members: Array<{
    employeeId: string;
    employeeCode: string;
    fullName: string;
  }>;
}

export interface ChecklistTemplateDto {
  id: string;
  name: string;
  taskType: TaskType;
  description: string | null;
  isDefault: boolean;
  isActive: boolean;
  items: Array<{
    id: string;
    title: string;
    sortOrder: number;
    isRequired: boolean;
    requiresPhoto: boolean;
  }>;
}

export interface TaskCustomTypeDto {
  id: string;
  code: string;
  name: string;
  category: TaskCategory;
  description: string | null;
  defaultSlaMinutes: number | null;
  isActive: boolean;
}

export interface RecurringTaskRuleDto {
  id: string;
  title: string;
  description: string | null;
  taskCategory: TaskCategory;
  taskType: TaskType;
  priority: TaskPriority;
  frequency: RecurrenceFrequency;
  intervalDays: number | null;
  startDate: string;
  endDate: string | null;
  nextRunDate: string;
  lastRunAt: string | null;
  customerName: string | null;
  siteName: string | null;
  amcContractNumber: string | null;
  assignedEmployeeName: string | null;
  isActive: boolean;
}

export interface ServiceComplaintDto {
  id: string;
  complaintNumber: string;
  customerId: string;
  customerName: string;
  siteId: string;
  siteName: string;
  elevatorId: string | null;
  elevatorName: string | null;
  amcContractId?: string | null;
  amcContractNumber?: string | null;
  amcCoverageOutcome?: string | null;
  severity: ComplaintSeverity;
  reportedByName: string;
  reportedByPhone: string;
  complaintTitle: string;
  description: string;
  reportedAt: string;
  status: ComplaintStatus;
  linkedTaskId: string | null;
  linkedTaskNumber: string | null;
  resolutionSummary: string | null;
}

export interface TaskReportResult {
  reportType: string;
  title: string;
  description: string;
  columns: Array<{ key: string; header: string }>;
  rows: Array<Record<string, string | number | boolean | null>>;
  summary: Array<{ label: string; value: string }>;
}

export interface TaskPerformanceAnalyticsItem {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  departmentName: string;
  totalAssigned: number;
  completed: number;
  pending: number;
  overdue: number;
  avgCompletionMinutes: number | null;
  fieldVisitsCompleted: number;
  amcVisitsCompleted: number;
  breakdownsResolved: number;
  revisitCount: number;
  avgCustomerRating: number | null;
  rejectionCount: number;
  checklistCompletionPercent: number | null;
  externalBlockerDelays: number;
}
