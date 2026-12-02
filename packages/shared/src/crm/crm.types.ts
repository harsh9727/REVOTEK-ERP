import type {
  AmcOpportunityStatus,
  CommunicationType,
  CrmCustomerType,
  CrmPriority,
  EnquiryCategory,
  EnquiryStage,
  FollowUpStatus,
  FollowUpType,
  LeadRequirementType,
  LeadStage,
  PipelineStage,
  SiteVisitPurpose,
  SiteVisitStatus,
} from './crm.enums.js';

export interface LeadSourceItem {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  leadCount: number;
}

export interface LeadItem {
  id: string;
  leadNumber: string;
  leadDate?: string | null;
  leadName?: string | null;
  contactName: string;
  companyName: string | null;
  email: string | null;
  phone: string;
  alternatePhone?: string | null;
  whatsappNumber?: string | null;
  customerType?: CrmCustomerType | null;
  address?: string | null;
  area?: string | null;
  city: string | null;
  state?: string | null;
  postalCode?: string | null;
  buildingName: string | null;
  requirementType: LeadRequirementType;
  interestedServiceName?: string | null;
  elevatorCount: number;
  estimatedValue: string;
  expectedClosingDate?: string | null;
  sourceId: string | null;
  sourceName: string | null;
  assignedEmployeeId: string | null;
  assignedEmployeeName: string | null;
  departmentId?: string | null;
  departmentName?: string | null;
  priority?: CrmPriority;
  stage: LeadStage;
  lostReason: string | null;
  nextFollowUpDate: string | null;
  convertedCustomerId: string | null;
  notes?: string | null;
  internalRemarks?: string | null;
  createdAt: string;
}

export interface LeadDetailItem extends LeadItem {
  enquiries: CrmEnquiryItem[];
  opportunities: CrmOpportunityItem[];
  followUps: FollowUpItem[];
  siteVisits: CrmSiteVisitItem[];
  quotations: Array<{
    id: string;
    documentNumber: string;
    issueDate: string;
    validUntil: string | null;
    totalAmount: string;
    status: string;
  }>;
  tasks: Array<{
    id: string;
    taskNumber: string;
    title: string;
    status: string;
    dueDate: string;
  }>;
  communications: CrmCommunicationItem[];
  activityHistory: Array<{
    id: string;
    action: string;
    actorName: string | null;
    remarks: string | null;
    createdAt: string;
  }>;
}

export interface CrmEnquiryItem {
  id: string;
  enquiryNumber: string;
  enquiryDate: string;
  leadId: string | null;
  leadNumber: string | null;
  customerId: string | null;
  customerName: string | null;
  contactPerson: string;
  contactPhone: string | null;
  enquiryType: EnquiryCategory;
  buildingType: CrmCustomerType;
  floorsCount: number;
  elevatorsCount: number;
  elevatorCapacityKg: number | null;
  elevatorSpeedMps: string | null;
  siteLocation: string | null;
  budget: string;
  expectedRequirementDate: string | null;
  description: string | null;
  assignedEmployeeId: string | null;
  assignedEmployeeName: string | null;
  priority: CrmPriority;
  stage: EnquiryStage;
  createdAt: string;
}

export interface CrmOpportunityItem {
  id: string;
  opportunityNumber: string;
  opportunityName: string;
  leadId: string | null;
  leadNumber: string | null;
  enquiryId: string | null;
  customerId: string | null;
  customerName: string | null;
  serviceCategory: EnquiryCategory;
  estimatedValue: string;
  expectedClosingDate: string | null;
  assignedEmployeeId: string | null;
  assignedEmployeeName: string | null;
  probabilityPercent: number;
  weightedValue: string;
  stage: PipelineStage;
  competitorInfo: string | null;
  lostReason: string | null;
  orderConfirmationRef: string | null;
  remarks: string | null;
  ageDays: number;
  createdAt: string;
}

export interface FollowUpItem {
  id: string;
  leadId: string | null;
  leadNumber: string | null;
  enquiryId?: string | null;
  opportunityId?: string | null;
  customerId?: string | null;
  customerName?: string | null;
  contactName: string;
  followUpType: FollowUpType;
  communicationMethod?: string | null;
  scheduledAt: string;
  completedAt: string | null;
  discussionSummary?: string | null;
  customerResponse?: string | null;
  outcome: string | null;
  nextFollowUpDate?: string | null;
  nextFollowUpTime?: string | null;
  status: FollowUpStatus;
  isOverdue?: boolean;
  assignedEmployeeId?: string | null;
  assignedEmployeeName: string | null;
  remarks?: string | null;
}

export interface CrmSiteVisitItem {
  id: string;
  visitNumber: string;
  leadId: string | null;
  leadNumber: string | null;
  enquiryId: string | null;
  opportunityId: string | null;
  customerId: string | null;
  customerName: string | null;
  siteId: string | null;
  siteName: string | null;
  visitDate: string;
  visitTime: string | null;
  assignedEmployeeId: string | null;
  assignedEmployeeName: string | null;
  supportingEmployeeName: string | null;
  purpose: SiteVisitPurpose;
  status: SiteVisitStatus;
  buildingInfo: string | null;
  elevatorInfo: string | null;
  customerRequirements: string | null;
  existingCondition: string | null;
  technicalObservations: string | null;
  requiredWork: string | null;
  estimatedMaterial: string | null;
  recommendation: string | null;
  nextAction: string | null;
  remarks: string | null;
  createdAt: string;
}

export interface CrmCommunicationItem {
  id: string;
  leadId: string | null;
  enquiryId: string | null;
  opportunityId: string | null;
  customerId: string | null;
  customerName: string | null;
  leadNumber: string | null;
  communicationType: CommunicationType;
  communicationAt: string;
  summary: string;
  outcome: string | null;
  nextAction: string | null;
  isInternal: boolean;
  authorName: string | null;
  remarks: string | null;
}

export interface ServiceCatalogueItem {
  id: string;
  code: string;
  name: string;
  category: EnquiryCategory;
  description: string | null;
  defaultPriceReference: string | null;
  isActive: boolean;
}

export interface AmcOpportunityItem {
  id: string;
  opportunityNumber: string;
  customerId: string;
  customerName: string;
  siteId: string | null;
  siteName: string | null;
  elevatorId: string | null;
  existingContractNumber: string | null;
  existingProvider: string | null;
  currentExpiryDate: string | null;
  proposedAmcType: string;
  elevatorsCount: number;
  expectedAmount: string;
  assignedEmployeeName: string | null;
  nextFollowUpDate: string | null;
  status: AmcOpportunityStatus;
  lostReason: string | null;
  notes: string | null;
  createdAt: string;
}

export interface CrmDashboardResponse {
  leads: {
    total: number;
    newCount: number;
    contacted: number;
    qualified: number;
    siteVisitScheduled: number;
    quotationSent: number;
    negotiation: number;
    converted: number;
    lost: number;
    overdueFollowUps: number;
  };
  enquiries: {
    total: number;
    newCount: number;
    pending: number;
    inProgress: number;
    converted: number;
    closed: number;
  };
  customers: {
    total: number;
    active: number;
    newCount: number;
    potential: number;
    inactive: number;
    amcCustomers: number;
    nonAmcCustomers: number;
  };
  sales: {
    totalQuotations: number;
    quotationsSent: number;
    quotationsPending: number;
    quotationsApproved: number;
    quotationsRejected: number;
    confirmedOrders: number;
    totalSalesValue: number;
    expectedSalesValue: number;
    conversionRatePercent: number;
  };
  followUps: {
    today: number;
    upcoming: number;
    overdue: number;
    completed: number;
    byEmployee: Array<{
      employeeName: string;
      scheduledCount: number;
      completedCount: number;
      overdueCount: number;
    }>;
  };
  amc: {
    newOpportunities: number;
    amcQuotations: number;
    contractsWon: number;
    contractsLost: number;
    upcomingRenewals: number;
  };
}

export interface CrmReportResult {
  reportType: string;
  title: string;
  description: string;
  columns: Array<{ key: string; header: string }>;
  rows: Array<Record<string, string | number | boolean | null>>;
  summary: Array<{ label: string; value: string }>;
}
