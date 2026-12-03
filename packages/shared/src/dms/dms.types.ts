import type {
  DmsApprovalAction,
  DmsDocumentStatus,
  DmsGranteeType,
  DmsRelatedModule,
  DmsVersionStatus,
} from './dms.enums.js';

export interface DmsCategoryItem {
  id: string;
  code: string;
  name: string;
  description: string | null;
  icon: string;
  parentId: string | null;
  parentName?: string | null;
  approvalRequired: boolean;
  approvalLevels: number;
  expiryTrackingEnabled: boolean;
  reminderDays: number[];
  retentionDays: number;
  defaultPermissionRoles: string[];
  isActive: boolean;
  sortOrder: number;
  documentCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface DmsFolderItem {
  id: string;
  name: string;
  slug: string;
  parentId: string | null;
  categoryId: string | null;
  moduleScope: string | null;
  departmentId: string | null;
  departmentName?: string | null;
  permissionRoles: string[];
  isSystem: boolean;
  isArchived: boolean;
  documentCount?: number;
  createdAt: string;
}

export interface DmsDocumentItem {
  id: string;
  documentNumber: string;
  title: string;
  description: string | null;
  categoryId: string;
  categoryName: string;
  categoryCode: string;
  subcategoryId: string | null;
  subcategoryName: string | null;
  folderId: string | null;
  folderName: string | null;
  documentType: string;
  relatedModule: DmsRelatedModule;
  relatedRecordId: string | null;
  relatedRecordLabel: string | null;
  customerId: string | null;
  customerName: string | null;
  employeeId: string | null;
  employeeName: string | null;
  siteId: string | null;
  siteName: string | null;
  elevatorId: string | null;
  elevatorName: string | null;
  amcContractId: string | null;
  amcContractNumber: string | null;
  commercialDocumentId: string | null;
  commercialDocumentNumber: string | null;
  departmentId: string | null;
  departmentName: string | null;
  currentVersionId: string | null;
  currentVersionNumber: number;
  currentMediaAssetId: string;
  fileName: string;
  mimeType: string;
  fileExtension: string;
  fileSizeBytes: number;
  documentDate: string | null;
  expiryDate: string | null;
  isExpired: boolean;
  tags: string[];
  remarks: string | null;
  status: DmsDocumentStatus;
  isConfidential: boolean;
  legalHold: boolean;
  retentionUntil: string | null;
  isFavorite?: boolean;
  uploadedByUserId: string | null;
  uploadedByName: string | null;
  approvedByName: string | null;
  approvedAt: string | null;
  archivedAt: string | null;
  archiveReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DmsVersionItem {
  id: string;
  documentId: string;
  versionNumber: number;
  versionLabel: string;
  mediaAssetId: string;
  fileName: string;
  mimeType: string;
  fileExtension: string;
  fileSizeBytes: number;
  sha256Hash: string | null;
  changeDescription: string | null;
  versionStatus: DmsVersionStatus;
  isCurrent: boolean;
  restoredFromVersionId: string | null;
  uploadedByUserId: string | null;
  uploadedByName: string | null;
  createdAt: string;
}

export interface DmsApprovalLogItem {
  id: string;
  documentId: string;
  versionId: string | null;
  stepNumber: number;
  stepLabel: string | null;
  assignedApproverUserId: string | null;
  assignedApproverName: string | null;
  action: DmsApprovalAction;
  remarks: string | null;
  actedByName: string | null;
  actedAt: string;
}

export interface DmsPermissionItem {
  id: string;
  documentId: string;
  granteeType: DmsGranteeType;
  granteeId: string | null;
  granteeCode: string | null;
  granteeLabel: string;
  canView: boolean;
  canDownload: boolean;
  canEditMetadata: boolean;
  canUploadVersion: boolean;
  canApprove: boolean;
  canArchive: boolean;
  canShare: boolean;
  expiresAt: string | null;
  isRevoked: boolean;
  createdAt: string;
}

export interface DmsShareItem {
  id: string;
  documentId: string;
  shareType: 'internal' | 'external_link';
  recipientUserId: string | null;
  recipientUserName: string | null;
  recipientDepartmentId: string | null;
  recipientDepartmentName: string | null;
  recipientRoleCode: string | null;
  canDownload: boolean;
  canPrint: boolean;
  canEditMetadata: boolean;
  isActive: boolean;
  expiresAt: string | null;
  revokedAt: string | null;
  accessCount: number;
  lastAccessedAt: string | null;
  sharedByName: string | null;
  remarks: string | null;
  createdAt: string;
}

export interface DmsActivityLogItem {
  id: string;
  documentId: string;
  documentNumber?: string | null;
  documentTitle?: string | null;
  versionId: string | null;
  action: string;
  actorUserId: string | null;
  actorName: string | null;
  ipAddress: string | null;
  remarks: string | null;
  createdAt: string;
}

export interface DmsDocumentDetailBundle {
  document: DmsDocumentItem;
  versions: DmsVersionItem[];
  approvals: DmsApprovalLogItem[];
  permissions: DmsPermissionItem[];
  shares: DmsShareItem[];
  activity: DmsActivityLogItem[];
  capabilities: {
    canDownload: boolean;
    canPrint: boolean;
    canEditMetadata: boolean;
    canUploadVersion: boolean;
    canApprove: boolean;
    canArchive: boolean;
    canShare: boolean;
    canDelete: boolean;
  };
}

export interface DmsDashboardResponse {
  summary: {
    totalDocuments: number;
    approvedDocuments: number;
    pendingApproval: number;
    rejectedDocuments: number;
    expiringDocuments: number;
    expiredDocuments: number;
    archivedDocuments: number;
    totalStorageBytes: number;
  };
  recentlyUploaded: DmsDocumentItem[];
  recentlyUpdated: DmsDocumentItem[];
  pendingApprovalList: DmsDocumentItem[];
  expiringSoonList: DmsDocumentItem[];
  myRecentDocuments: DmsDocumentItem[];
  categoryDistribution: Array<{ categoryId: string; categoryName: string; count: number; bytes: number }>;
  departmentDistribution: Array<{ departmentName: string; count: number }>;
  storageOverview: {
    usedBytes: number;
    quotaBytes: number;
    mediaAssetCount: number;
    dmsBytes: number;
    commercialAndOtherBytes: number;
  };
  recentActivity: DmsActivityLogItem[];
}

export interface DmsReportResponse {
  reportType: string;
  title: string;
  description: string;
  columns: Array<{ key: string; header: string }>;
  rows: Array<Record<string, string | number | boolean | null>>;
  summary: Array<{ label: string; value: string }>;
}

export interface DmsStorageOrphanItem {
  mediaAssetId: string;
  publicId: string;
  originalFilename: string;
  category: string;
  bytes: number;
  createdAt: string;
}
