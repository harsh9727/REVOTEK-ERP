import type {
  AmcBillingFrequency,
  AmcBillingMilestoneStatus,
  AmcContractType,
  AmcCoverageOutcome,
  AmcDiscountType,
  AmcPlanType,
  AmcRenewalFollowupStatus,
  AmcServiceScheduleMode,
  AmcStatus,
  AmcVisitFrequency,
  AmcVisitStatus,
  AmcVisitType,
} from './amc.enums.js';

export interface AmcPackageItem {
  id: string;
  code: string;
  name: string;
  planType: AmcPlanType;
  defaultBillingFrequency: AmcBillingFrequency;
  defaultVisitFrequency: AmcVisitFrequency;
  defaultDurationMonths: number;
  defaultPricePerElevator: string;
  defaultTaxRatePercent: string;
  sparePartsIncluded: boolean;
  emergencyCalloutIncluded: boolean;
  includedCalloutsCount: number;
  responseSlaHours: number;
  resolutionSlaHours: number;
  scopeSummary: string | null;
  exclusionsSummary: string | null;
  termsAndConditions: string | null;
  defaultChecklistItems: Array<{
    title: string;
    required: boolean;
    requiresPhoto: boolean;
  }>;
  isActive: boolean;
  createdAt: string;
}

export interface AmcContractItem {
  id: string;
  contractNumber: string;
  contractType: AmcContractType;
  customerId: string;
  customerName: string;
  siteId: string;
  siteName: string;
  buildingId: string | null;
  buildingName: string | null;
  packageId: string | null;
  packageName: string | null;
  planType: AmcPlanType;
  billingFrequency: AmcBillingFrequency;
  visitFrequency: AmcVisitFrequency;
  startDate: string;
  endDate: string;
  baseAmount: string;
  discountType: AmcDiscountType;
  discountValue: string;
  taxRatePercent: string;
  taxAmount: string;
  isInterstateGst: boolean;
  contractValue: string;
  status: AmcStatus;
  daysRemaining: number;
  elevatorCount: number;
  elevatorsCompletedVisitsCount?: number;
  elevatorNames?: string[];
  technicianEmployeeId: string | null;
  technicianName: string | null;
  backupTechnicianEmployeeId: string | null;
  backupTechnicianName: string | null;
  salesOwnerId: string | null;
  salesOwnerName: string | null;
  sparePartsIncluded: boolean;
  emergencyCalloutIncluded: boolean;
  includedCalloutsCount: number;
  responseSlaHours: number;
  resolutionSlaHours: number;
  autoRenewal: boolean;
  previousContractId: string | null;
  previousContractNumber: string | null;
  totalVisitsScheduled?: number;
  totalVisitsCompleted?: number;
  invoicedAmount?: string;
  collectedAmount?: string;
  notes: string | null;
  createdAt: string;
}

export interface AmcContractDetailItem extends AmcContractItem {
  customVisitIntervalDays: number | null;
  preferredVisitDay: number | null;
  scheduleMode: AmcServiceScheduleMode;
  supervisorEmployeeId: string | null;
  supervisorName: string | null;
  checklistTemplateId: string | null;
  sourceEstimateId: string | null;
  sourceAmcOpportunityId: string | null;
  signedDocumentMediaId: string | null;
  coverageScope: string | null;
  exclusions: string | null;
  paymentTerms: string | null;
  slaNotes: string | null;
  approvedByUserId: string | null;
  approvedAt: string | null;
  elevators: Array<{
    elevatorId: string;
    elevatorCode: string;
    elevatorName: string;
    buildingName: string | null;
    floorRange: string | null;
    serialNumber: string | null;
    allocatedValue: string | null;
    scheduledVisitsCount: number;
    completedVisitsCount: number;
    lastServicedDate: string | null;
  }>;
  visits: AmcVisitItem[];
  billingMilestones: AmcBillingMilestoneItem[];
  statusHistory: Array<{
    id: string;
    fromStatus: string | null;
    toStatus: string;
    reason: string;
    changedByName: string | null;
    createdAt: string;
  }>;
  amendments: Array<{
    id: string;
    amendmentNumber: string;
    amendmentType: string;
    summary: string;
    previousValue: string | null;
    newValue: string | null;
    changedByName: string | null;
    createdAt: string;
  }>;
  renewalChain: Array<{
    id: string;
    contractNumber: string;
    startDate: string;
    endDate: string;
    contractValue: string;
    status: AmcStatus;
  }>;
  complaints: Array<{
    id: string;
    complaintNumber: string;
    elevatorName: string | null;
    severity: string;
    status: string;
    coverageOutcome: string | null;
    reportedAt: string;
  }>;
  documents: Array<{
    id: string;
    documentNumber: string;
    title: string;
    category: string;
    fileSizeBytes: number;
    createdAt: string;
  }>;
  profitability: {
    contractValue: number;
    invoicedTotal: number;
    collectedTotal: number;
    outstandingTotal: number;
    directExpensesTotal: number;
    sparePartsCostTotal: number;
    totalCost: number;
    netMargin: number;
    marginPercent: number;
  };
}

export interface AmcVisitItem {
  id: string;
  visitNumber: string | null;
  visitGroupCode: string | null;
  amcContractId: string;
  contractNumber: string;
  customerId: string;
  customerName: string;
  siteId: string;
  siteName: string;
  elevatorId: string | null;
  elevatorCode: string | null;
  elevatorName: string | null;
  visitType: AmcVisitType;
  scheduledDate: string;
  completedDate: string | null;
  technicianEmployeeId: string | null;
  technicianName: string | null;
  assignedEmployeeName?: string | null;
  linkedTaskId: string | null;
  linkedTaskNumber: string | null;
  linkedTaskStatus: string | null;
  status: AmcVisitStatus;
  isOverdue: boolean;
  technicianSummary: string | null;
  elevatorConditionOnExit: string | null;
  customerConfirmed: boolean | null;
  verifiedByName: string | null;
  verifiedAt: string | null;
  notes: string | null;
}

export interface AmcBillingMilestoneItem {
  id: string;
  amcContractId: string;
  contractNumber: string;
  customerId: string;
  customerName: string;
  milestoneNumber: number;
  milestoneLabel: string;
  dueDate: string;
  amountBeforeTax: string;
  taxRatePercent: string;
  taxAmount: string;
  totalAmount: string;
  status: AmcBillingMilestoneStatus;
  commercialDocumentId: string | null;
  invoiceNumber: string | null;
  invoiceStatus: string | null;
  paidAmount: string;
  notes: string | null;
}

export interface AmcRenewalQueueItem {
  contractId: string;
  contractNumber: string;
  customerId: string;
  customerName: string;
  siteName: string;
  planType: AmcPlanType;
  endDate: string;
  daysRemaining: number;
  currentValue: string;
  elevatorCount: number;
  salesOwnerName: string | null;
  followupStatus: AmcRenewalFollowupStatus;
  followupDate: string | null;
  proposedValue: string | null;
  lostReason: string | null;
  notes: string | null;
}

export interface AmcCoverageCheckResult {
  covered: boolean;
  outcome: AmcCoverageOutcome;
  amcContractId: string | null;
  contractNumber: string | null;
  planType: AmcPlanType | null;
  sparePartsIncluded: boolean;
  emergencyCalloutIncluded: boolean;
  includedCalloutsCount: number;
  usedCalloutsCount: number;
  responseSlaHours: number | null;
  resolutionSlaHours: number | null;
  message: string;
}

export interface AmcDashboardSummary {
  kpis: {
    activeContracts: number;
    expiring30: number;
    expiring60: number;
    expiring90: number;
    expiredContracts: number;
    pendingApprovalContracts: number;
    totalCoveredElevators: number;
    activeContractValue: number;
    monthlyRecurringRevenue: number;
    pendingVisits: number;
    overdueVisits: number;
    completedVisitsThisMonth: number;
    pmCompliancePercent: number;
    renewalRatePercent: number;
    pendingBillingAmount: number;
    collectedAmountThisMonth: number;
  };
  contractsByPlanType: Array<{ planType: AmcPlanType; count: number; value: number }>;
  contractsByStatus: Array<{ status: AmcStatus; count: number }>;
  monthlyVisitsTrend: Array<{ month: string; scheduled: number; completed: number; missed: number }>;
  monthlyRevenueTrend: Array<{ month: string; invoiced: number; collected: number }>;
  technicianWorkload: Array<{
    employeeId: string;
    technicianName: string;
    assignedVisits: number;
    completedVisits: number;
    overdueVisits: number;
  }>;
  upcomingExpirations: AmcContractItem[];
  overdueVisitsList: AmcVisitItem[];
  topProfitableContracts: Array<{
    contractId: string;
    contractNumber: string;
    customerName: string;
    contractValue: number;
    totalCost: number;
    netMargin: number;
  }>;
}

export interface AmcSettingsItem {
  defaultTaxRatePercent: number;
  defaultResponseSlaHours: number;
  defaultResolutionSlaHours: number;
  defaultGraceDaysAfterExpiry: number;
  reminderLeadDays: number[];
  autoGenerateVisitsOnActivation: boolean;
  autoDispatchTaskDaysBefore: number;
  skipSundaysOnSchedule: boolean;
  skipCompanyHolidaysOnSchedule: boolean;
  requireApprovalForDiscountPercentAbove: number;
  defaultScheduleMode: AmcServiceScheduleMode;
  defaultTermsAndConditions: string;
}
