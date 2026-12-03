import type {
  CustomerAddressType,
  CustomerDocumentCategory,
  CustomerDocumentStatus,
  CustomerStatus,
  CustomerType,
  ElevatorDriveType,
  ElevatorStatus,
  ElevatorType,
} from './customers.enums.js';

export interface CustomerItem {
  id: string;
  customerCode: string;
  companyName: string;
  customerType: CustomerType;
  customerCategory?: string | null;
  customerStatus?: CustomerStatus;
  registrationDate?: string | null;
  contactPersonName?: string | null;
  contactDesignation?: string | null;
  gstin: string | null;
  pan?: string | null;
  businessRegDetails?: string | null;
  taxCategory?: string | null;
  primaryPhone: string;
  alternatePhone?: string | null;
  whatsappNumber?: string | null;
  email: string | null;
  alternateEmail?: string | null;
  preferredMethod?: string | null;
  billingAddress?: string | null;
  communicationAddress?: string | null;
  sameAsBillingAddress?: boolean;
  city: string | null;
  state: string | null;
  postalCode?: string | null;
  country?: string | null;
  accountManagerEmployeeId?: string | null;
  accountManagerName?: string | null;
  customerSource?: string | null;
  profilePhotoMediaId?: string | null;
  companyLogoMediaId?: string | null;
  notes?: string | null;
  isActive: boolean;
  isArchived?: boolean;
  archivedAt?: string | null;
  archiveReason?: string | null;
  amcSummary?: string | null;
  sitesCount: number;
  elevatorsCount: number;
  createdAt: string;
}

export interface CustomerAddressItem {
  id: string;
  customerId: string;
  addressType: CustomerAddressType;
  addressLine1: string;
  addressLine2: string | null;
  area: string | null;
  city: string;
  district: string | null;
  state: string | null;
  postalCode: string | null;
  country: string;
  isPrimary: boolean;
}

export interface CustomerStatusHistoryItem {
  id: string;
  customerId: string;
  previousStatus: string | null;
  newStatus: string;
  reason: string | null;
  changedByName: string | null;
  changedAt: string;
}

export interface CustomerDocumentItem {
  id: string;
  documentCode: string;
  customerId: string;
  customerName?: string | null;
  siteId: string | null;
  siteName?: string | null;
  elevatorId: string | null;
  mediaAssetId: string;
  category: CustomerDocumentCategory;
  documentName: string;
  originalFilename: string;
  mimeType: string;
  bytes: number;
  expiryDate: string | null;
  status: CustomerDocumentStatus;
  isConfidential: boolean;
  remarks: string | null;
  uploadedByName: string | null;
  createdAt: string;
}

export interface CustomerActivityItem {
  id: string;
  customerId?: string;
  customerName?: string | null;
  entityType: string;
  entityId?: string | null;
  action: string;
  actorName: string | null;
  remarks: string | null;
  createdAt: string;
}

export interface CustomerContactItem {
  id: string;
  contactCode?: string | null;
  customerId: string;
  customerName: string;
  siteId?: string | null;
  siteName?: string | null;
  fullName: string;
  designation: string | null;
  department?: string | null;
  phone: string;
  alternatePhone?: string | null;
  whatsappNumber?: string | null;
  email: string | null;
  preferredMethod?: string | null;
  isPrimary: boolean;
  isActive?: boolean;
  isArchived?: boolean;
  remarks?: string | null;
}

export interface SiteItem {
  id: string;
  siteCode: string;
  customerId: string;
  customerName: string;
  siteName: string;
  buildingName?: string | null;
  buildingType?: string | null;
  address: string;
  area?: string | null;
  city: string;
  state?: string | null;
  postalCode?: string | null;
  floorsCount: number;
  buildingsCount?: number;
  contactPerson?: string | null;
  contactPhone?: string | null;
  siteManagerEmployeeId?: string | null;
  siteManagerName?: string | null;
  remarks?: string | null;
  isActive: boolean;
  isArchived?: boolean;
  elevatorsCount: number;
}

export interface ElevatorItem {
  id: string;
  elevatorCode: string;
  siteId: string;
  siteName: string;
  customerId?: string;
  customerName: string;
  elevatorName: string;
  serialNumber: string | null;
  brand?: string | null;
  makeModel: string;
  elevatorType: ElevatorType;
  driveType: ElevatorDriveType;
  capacityKg: number;
  stopsCount: number;
  speedMps?: string | null;
  controllerDetails?: string | null;
  installationDate: string | null;
  warrantyStartDate?: string | null;
  warrantyExpiryDate: string | null;
  currentCondition?: string | null;
  existingMaintenanceProvider?: string | null;
  technicalRemarks?: string | null;
  amcStatus?: string | null;
  status: ElevatorStatus;
}

export interface ElevatorServiceHistoryItem {
  id: string;
  elevatorId: string;
  elevatorCode: string;
  elevatorName: string;
  siteName: string;
  customerName?: string;
  serviceDate: string;
  serviceType: string;
  technicianEmployeeId?: string | null;
  technicianName: string | null;
  summary: string;
  partsReplaced: string | null;
}

export interface CustomerDashboardResponse {
  customers: {
    total: number;
    active: number;
    potential: number;
    inactive: number;
    onHold: number;
    blacklisted: number;
    archived: number;
    newThisMonth: number;
    newThisYear: number;
    byType: Array<{ type: string; count: number }>;
    byCity: Array<{ city: string; count: number }>;
  };
  sitesAndElevators: {
    totalSites: number;
    activeSites: number;
    inactiveSites: number;
    totalBuildings: number;
    totalElevators: number;
    activeElevators: number;
    inactiveElevators: number;
  };
  amc: {
    customersWithActiveAmc: number;
    customersWithoutAmc: number;
    expiringAmcCustomers: number;
    expiredAmcCustomers: number;
    upcomingRenewals: number;
  };
  financial: {
    canViewFinance: boolean;
    totalCustomerSales: number;
    totalInvoicedAmount: number;
    totalReceivedAmount: number;
    totalOutstandingAmount: number;
    advancePayments: number;
    pendingPaymentsCount: number;
  };
  service: {
    totalComplaints: number;
    openComplaints: number;
    resolvedComplaints: number;
    pendingComplaints: number;
    totalServiceVisits: number;
    upcomingServiceVisits: number;
  };
}

export interface CustomerReportResult {
  reportType: string;
  title: string;
  description: string;
  columns: Array<{ key: string; header: string }>;
  rows: Array<Record<string, string | number | boolean | null>>;
  summary: Array<{ label: string; value: string }>;
}

export interface Customer360Profile {
  customer: CustomerItem;
  permissions: {
    canViewFinance: boolean;
    canViewTaxIdentity: boolean;
    canViewConfidentialDocs: boolean;
  };
  overviewCards: {
    totalSites: number;
    totalElevators: number;
    activeAmcContracts: number;
    totalComplaints: number;
    openComplaints: number;
    totalQuotations: number;
    totalInvoices: number;
    outstandingAmount: number;
  };
  financialSummary: {
    totalSales: number;
    totalInvoiced: number;
    totalReceived: number;
    totalOutstanding: number;
    advancePayments: number;
    creditBalance: number;
    lastPaymentDate: string | null;
    lastInvoiceDate: string | null;
  };
  addresses: CustomerAddressItem[];
  statusHistory: CustomerStatusHistoryItem[];
  contacts: CustomerContactItem[];
  sites: SiteItem[];
  elevators: ElevatorItem[];
  enquiries: Array<{
    id: string;
    enquiryNumber: string;
    enquiryType: string;
    stage: string;
    budget: string;
    enquiryDate: string;
  }>;
  opportunities: Array<{
    id: string;
    opportunityNumber: string;
    opportunityName: string;
    stage: string;
    estimatedValue: string;
    expectedClosingDate: string | null;
  }>;
  quotations: Array<{
    id: string;
    documentNumber: string;
    subject: string;
    issueDate: string;
    totalAmount: string;
    status: string;
  }>;
  orders: Array<{
    id: string;
    documentNumber: string;
    documentType: string;
    subject: string;
    issueDate: string;
    totalAmount: string;
    status: string;
  }>;
  invoices: Array<{
    id: string;
    documentNumber: string;
    subject: string;
    issueDate: string;
    dueDate: string | null;
    totalAmount: string;
    paidAmount: string;
    outstandingAmount: string;
    status: string;
  }>;
  amcContracts: Array<{
    id: string;
    contractNumber: string;
    planType: string;
    startDate: string;
    endDate: string;
    contractValue: string;
    status: string;
  }>;
  serviceHistory: ElevatorServiceHistoryItem[];
  complaints: Array<{
    id: string;
    complaintNumber: string;
    complaintTitle: string;
    severity: string;
    status: string;
    reportedAt: string;
  }>;
  tasks: Array<{
    id: string;
    taskNumber: string;
    title: string;
    status: string;
    dueDate: string;
  }>;
  payments: Array<{
    id: string;
    receiptNumber: string;
    amount: string;
    paymentDate: string;
    paymentMethod: string;
  }>;
  documents: CustomerDocumentItem[];
  followUps: Array<{
    id: string;
    followUpType: string;
    scheduledAt: string;
    status: string;
    outcome: string | null;
  }>;
  communications: Array<{
    id: string;
    communicationType: string;
    communicationAt: string;
    summary: string;
    authorName: string | null;
  }>;
  activityTimeline: CustomerActivityItem[];
}
