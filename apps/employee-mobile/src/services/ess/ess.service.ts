import type {
  AddEmployeeRequestCommentInput,
  AnnouncementCategory,
  AnnouncementItem,
  AttendanceCorrectionRequestItem,
  AttendanceRecordItem,
  CreateEmployeeRequestInput,
  CreateLeaveRequestInput,
  CreateMyAttendanceCorrectionRequestInput,
  DmsDocumentDetailBundle,
  DmsDocumentItem,
  EmployeeDocumentItem,
  EmployeeLoanItem,
  EmployeeRequestCategory,
  EmployeeRequestCommentItem,
  EmployeeRequestDetailBundle,
  EmployeeRequestItem,
  EmployeeRequestStatus,
  HolidayItem,
  LeaveBalanceItem,
  LeaveBalanceTransactionItem,
  LeaveRequestItem,
  LeaveTypeItem,
  MediaAssetItem,
  MediaCategory,
  MediaSignatureResponse,
  MediaSignedUrlResponse,
  MobileHomeDashboardResponse,
  NotificationFeedResponse,
  NotificationItem,
  PayslipItem,
  SalaryAdvanceItem,
  SalaryStructureItem,
  ShiftChangeRequestItem,
  ShiftItem,
  UpdateMyHrProfileInput,
} from '@revotek/shared';
import { getMobileEnv } from '@/config/env';
import { apiClient } from '@/services/api/api-client';
import type { MyHrProfileResponse } from '@/services/auth/auth.types';
import {
  downloadAndShareRemoteFile,
  type SelectedMobileFile,
} from '@/services/ess/file-helper';
import { validateMediaUploadSize } from '@/services/ess/ess.utils';
import { getAccessToken, getOrCreateDeviceId } from '@/services/storage/secure-storage';

export interface MyTodayAttendanceResponse {
  linked: boolean;
  attendanceDate: string;
  employee: {
    id: string;
    employeeCode: string;
    fullName: string;
    assignedShiftId: string | null;
  } | null;
  shift: ShiftItem | null;
  record: (AttendanceRecordItem & { updatedAt?: string | null }) | null;
  canCheckIn: boolean;
  canCheckOut: boolean;
}

export interface MyScheduleResponse {
  linked: boolean;
  employeeId: string | null;
  shift: ShiftItem | null;
  holidays: HolidayItem[];
  shiftChangeRequests: ShiftChangeRequestItem[];
}

export interface AnnouncementsFeedResponse {
  items: AnnouncementItem[];
  unreadCount: number;
}

export const essQueryKeys = {
  dashboard: ['ess', 'dashboard'] as const,
  hrProfile: ['ess', 'hr-profile'] as const,
  attendanceToday: ['ess', 'attendance', 'today'] as const,
  attendanceRecords: (fromDate: string, toDate: string) =>
    ['ess', 'attendance', 'records', fromDate, toDate] as const,
  attendanceCorrections: ['ess', 'attendance', 'corrections'] as const,
  schedule: ['ess', 'schedule'] as const,
  leaveTypes: ['ess', 'leave', 'types'] as const,
  leaveBalances: ['ess', 'leave', 'balances'] as const,
  leaveTransactions: ['ess', 'leave', 'transactions'] as const,
  leaveRequests: (status: string) => ['ess', 'leave', 'requests', status] as const,
  salaryStructure: ['ess', 'payroll', 'structure'] as const,
  advances: ['ess', 'payroll', 'advances'] as const,
  loans: ['ess', 'payroll', 'loans'] as const,
  payslips: ['ess', 'payroll', 'payslips'] as const,
  hrDocuments: ['ess', 'documents', 'hr'] as const,
  dmsDocuments: ['ess', 'documents', 'dms'] as const,
  requests: (category: string, status: string) =>
    ['ess', 'requests', category, status] as const,
  requestDetail: (id: string) => ['ess', 'requests', 'detail', id] as const,
  announcements: (category: string) => ['ess', 'announcements', category] as const,
  notifications: ['ess', 'notifications'] as const,
};

export const essService = {
  // Dashboard & Profile
  async getMyDashboard(): Promise<MobileHomeDashboardResponse> {
    const res = await apiClient.get<MobileHomeDashboardResponse>('/dashboard/my');
    return res.data;
  },

  async getMyHrProfile(): Promise<MyHrProfileResponse> {
    const res = await apiClient.get<MyHrProfileResponse>('/hr/me');
    return res.data;
  },

  async updateMyHrProfile(input: UpdateMyHrProfileInput): Promise<MyHrProfileResponse> {
    const res = await apiClient.patch<MyHrProfileResponse, UpdateMyHrProfileInput>(
      '/hr/me',
      input,
    );
    return res.data;
  },

  // Media Upload (3-step signed upload; never stores or logs private credentials)
  async uploadPrivateMedia(input: {
    category: MediaCategory;
    relatedEntityType: string;
    relatedEntityId: string;
    file: SelectedMobileFile;
  }): Promise<MediaAssetItem> {
    const sizeError = validateMediaUploadSize(input.file);
    if (sizeError) {
      throw new Error(sizeError);
    }

    const sigRes = await apiClient.post<MediaSignatureResponse>('/media/signature', {
      category: input.category,
      relatedEntityType: input.relatedEntityType,
      relatedEntityId: input.relatedEntityId,
      filename: input.file.filename,
      mimeType: input.file.mimeType,
      bytes: input.file.bytes,
    });

    const sig = sigRes.data;
    const form = new FormData();
    form.append('api_key', sig.apiKey);
    form.append('timestamp', String(sig.timestamp));
    form.append('signature', sig.signature);
    form.append('folder', sig.folder);
    form.append(
      'public_id',
      sig.publicId.startsWith(`${sig.folder}/`)
        ? sig.publicId.slice(sig.folder.length + 1)
        : sig.publicId,
    );
    form.append('type', sig.deliveryType);
    if (sig.allowedFormats) {
      form.append('allowed_formats', sig.allowedFormats);
    }
    form.append('file', {
      uri: input.file.uri,
      name: input.file.filename,
      type: input.file.mimeType,
    } as unknown as Blob);

    const cloudRes = await fetch(sig.uploadUrl, {
      method: 'POST',
      body: form,
    });
    if (!cloudRes.ok) {
      throw new Error('Failed to upload file to cloud media storage.');
    }
    const cloudJson = (await cloudRes.json()) as {
      public_id?: string;
      resource_type?: string;
      type?: string;
      secure_url?: string;
      format?: string;
      width?: number;
      height?: number;
      bytes?: number;
    };

    const confirmRes = await apiClient.post<MediaAssetItem>('/media', {
      publicId: cloudJson.public_id ?? sig.publicId,
      resourceType: cloudJson.resource_type ?? 'raw',
      deliveryType: cloudJson.type ?? sig.deliveryType,
      secureUrl: cloudJson.secure_url,
      format: cloudJson.format,
      width: cloudJson.width,
      height: cloudJson.height,
      bytes: cloudJson.bytes ?? input.file.bytes,
      originalFilename: input.file.filename,
      mimeType: input.file.mimeType,
      category: input.category,
      relatedEntityType: input.relatedEntityType,
      relatedEntityId: input.relatedEntityId,
    });
    return confirmRes.data;
  },

  // Attendance & Schedule
  async getMyTodayAttendance(): Promise<MyTodayAttendanceResponse> {
    const res = await apiClient.get<MyTodayAttendanceResponse>('/attendance/me/today');
    return res.data;
  },

  async checkInMe(input: {
    attendanceDate?: string;
    isFieldVisit?: boolean;
    notes?: string;
    latitude?: number | null;
    longitude?: number | null;
    accuracyMeters?: number | null;
    altitudeMeters?: number | null;
    isMockLocation?: boolean;
    capturedAt?: string | null;
    idempotencyKey: string;
  }): Promise<AttendanceRecordItem> {
    const deviceId = await getOrCreateDeviceId();
    const env = getMobileEnv();
    const res = await apiClient.post<AttendanceRecordItem>(
      '/attendance/me/check-in',
      {
        attendanceDate: input.attendanceDate,
        isFieldVisit: Boolean(input.isFieldVisit),
        notes: input.notes?.trim() || undefined,
        ...(input.latitude !== null && input.latitude !== undefined
          ? {
              latitude: input.latitude,
              longitude: input.longitude,
              accuracyMeters: input.accuracyMeters ?? undefined,
              altitudeMeters: input.altitudeMeters ?? undefined,
              isMockLocation: Boolean(input.isMockLocation),
              capturedAt: input.capturedAt ?? new Date().toISOString(),
            }
          : {}),
        deviceId,
        appVersion: env.appVersion,
      },
      { headers: { 'Idempotency-Key': input.idempotencyKey } },
    );
    return res.data;
  },

  async checkOutMe(input: {
    expectedUpdatedAt?: string | null;
    notes?: string;
    latitude?: number | null;
    longitude?: number | null;
    accuracyMeters?: number | null;
    altitudeMeters?: number | null;
    isMockLocation?: boolean;
    capturedAt?: string | null;
    idempotencyKey: string;
  }): Promise<AttendanceRecordItem> {
    const deviceId = await getOrCreateDeviceId();
    const env = getMobileEnv();
    const res = await apiClient.post<AttendanceRecordItem>(
      '/attendance/me/check-out',
      {
        expectedUpdatedAt: input.expectedUpdatedAt ?? undefined,
        notes: input.notes?.trim() || undefined,
        ...(input.latitude !== null && input.latitude !== undefined
          ? {
              latitude: input.latitude,
              longitude: input.longitude,
              accuracyMeters: input.accuracyMeters ?? undefined,
              altitudeMeters: input.altitudeMeters ?? undefined,
              isMockLocation: Boolean(input.isMockLocation),
              capturedAt: input.capturedAt ?? new Date().toISOString(),
            }
          : {}),
        deviceId,
        appVersion: env.appVersion,
      },
      { headers: { 'Idempotency-Key': input.idempotencyKey } },
    );
    return res.data;
  },

  async getMyAttendanceRecords(params: {
    fromDate?: string;
    toDate?: string;
    page?: number;
    pageSize?: number;
  }): Promise<AttendanceRecordItem[]> {
    const res = await apiClient.get<AttendanceRecordItem[]>('/attendance/me/records', {
      params: {
        fromDate: params.fromDate,
        toDate: params.toDate,
        page: params.page ?? 1,
        pageSize: params.pageSize ?? 50,
      },
    });
    return res.data;
  },

  async getMyCorrectionRequests(): Promise<AttendanceCorrectionRequestItem[]> {
    const res = await apiClient.get<AttendanceCorrectionRequestItem[]>(
      '/attendance/me/correction-requests',
    );
    return res.data;
  },

  async createMyCorrectionRequest(
    input: CreateMyAttendanceCorrectionRequestInput,
  ): Promise<AttendanceCorrectionRequestItem> {
    const res = await apiClient.post<AttendanceCorrectionRequestItem>(
      '/attendance/me/correction-requests',
      input,
    );
    return res.data;
  },

  async getMySchedule(): Promise<MyScheduleResponse> {
    const res = await apiClient.get<MyScheduleResponse>('/attendance/me/schedule');
    return res.data;
  },

  // Leave Management
  async getLeaveTypes(): Promise<LeaveTypeItem[]> {
    const res = await apiClient.get<LeaveTypeItem[]>('/attendance/leave-types');
    return res.data;
  },

  async getLeaveBalances(year?: number): Promise<LeaveBalanceItem[]> {
    const res = await apiClient.get<LeaveBalanceItem[]>('/attendance/leave-balances', {
      params: year ? { year } : undefined,
    });
    return res.data;
  },

  async getLeaveBalanceTransactions(): Promise<LeaveBalanceTransactionItem[]> {
    const res = await apiClient.get<LeaveBalanceTransactionItem[]>(
      '/attendance/leave-balances/transactions',
    );
    return res.data;
  },

  async getLeaveRequests(status?: string): Promise<LeaveRequestItem[]> {
    const res = await apiClient.get<LeaveRequestItem[]>('/attendance/leave-requests', {
      params: status && status !== 'all' ? { status } : undefined,
    });
    return res.data;
  },

  async createLeaveRequest(input: CreateLeaveRequestInput): Promise<LeaveRequestItem> {
    const res = await apiClient.post<LeaveRequestItem>('/attendance/leave-requests', input);
    return res.data;
  },

  async cancelLeaveRequest(requestId: string): Promise<LeaveRequestItem> {
    const res = await apiClient.post<LeaveRequestItem>(
      `/attendance/leave-requests/${requestId}/cancel`,
    );
    return res.data;
  },

  // Salary & Payslips
  async getMySalaryStructure(): Promise<SalaryStructureItem | null> {
    const res = await apiClient.get<SalaryStructureItem | null>('/payroll/my-structure');
    return res.data;
  },

  async getMyAdvances(): Promise<SalaryAdvanceItem[]> {
    const res = await apiClient.get<SalaryAdvanceItem[]>('/payroll/my-advances');
    return res.data;
  },

  async getMyLoans(): Promise<EmployeeLoanItem[]> {
    const res = await apiClient.get<EmployeeLoanItem[]>('/payroll/my-loans');
    return res.data;
  },

  async getMyPayslips(): Promise<PayslipItem[]> {
    const res = await apiClient.get<PayslipItem[]>('/payroll/payslips');
    return res.data;
  },

  async downloadPayslipPdf(payslipId: string, payslipNumber: string): Promise<void> {
    const token = await getAccessToken();
    if (!token) {
      throw new Error('Authentication required to download payslip PDF.');
    }
    const env = getMobileEnv();
    const url = `${env.apiBaseUrl}/payroll/payslips/${encodeURIComponent(payslipId)}/pdf`;
    await downloadAndShareRemoteFile({
      url,
      filename: `${payslipNumber}.pdf`,
      mimeType: 'application/pdf',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
  },

  // Employee Documents & Company DMS
  async getMyHrDocuments(): Promise<EmployeeDocumentItem[]> {
    const res = await apiClient.get<EmployeeDocumentItem[]>('/hr/documents');
    return res.data;
  },

  async downloadHrDocument(documentId: string, filename: string): Promise<void> {
    const res = await apiClient.get<MediaSignedUrlResponse>(
      `/hr/documents/${encodeURIComponent(documentId)}/download-url`,
    );
    await downloadAndShareRemoteFile({
      url: res.data.signedUrl,
      filename,
      mimeType: 'application/pdf',
    });
  },

  async getCompanyDmsDocuments(): Promise<DmsDocumentItem[]> {
    const res = await apiClient.get<DmsDocumentItem[]>('/dms/documents', {
      params: { page: 1, pageSize: 50, quickView: 'all' },
    });
    return res.data;
  },

  async getDmsDocumentDetail(docId: string): Promise<DmsDocumentDetailBundle> {
    const res = await apiClient.get<DmsDocumentDetailBundle>(
      `/dms/documents/${encodeURIComponent(docId)}`,
    );
    return res.data;
  },

  async downloadDmsDocument(docId: string, fallbackName: string): Promise<void> {
    const res = await apiClient.get<
      MediaSignedUrlResponse & { fileName?: string; mimeType?: string }
    >(`/dms/documents/${encodeURIComponent(docId)}/download-url`);
    await downloadAndShareRemoteFile({
      url: res.data.signedUrl,
      filename: res.data.fileName ?? fallbackName,
      mimeType: res.data.mimeType ?? 'application/pdf',
    });
  },

  // Employee Requests
  async getMyEmployeeRequests(params?: {
    category?: EmployeeRequestCategory | 'all';
    status?: EmployeeRequestStatus | 'all';
    page?: number;
    pageSize?: number;
  }): Promise<EmployeeRequestItem[]> {
    const res = await apiClient.get<EmployeeRequestItem[]>('/hr/requests', {
      params: {
        scope: 'my',
        category: params?.category ?? 'all',
        status: params?.status ?? 'all',
        page: params?.page ?? 1,
        pageSize: params?.pageSize ?? 50,
      },
    });
    return res.data;
  },

  async createEmployeeRequest(input: CreateEmployeeRequestInput): Promise<EmployeeRequestItem> {
    const res = await apiClient.post<EmployeeRequestItem>('/hr/requests', input);
    return res.data;
  },

  async getEmployeeRequestDetail(requestId: string): Promise<EmployeeRequestDetailBundle> {
    const res = await apiClient.get<EmployeeRequestDetailBundle>(
      `/hr/requests/${encodeURIComponent(requestId)}`,
    );
    return res.data;
  },

  async addEmployeeRequestComment(
    requestId: string,
    input: AddEmployeeRequestCommentInput,
  ): Promise<EmployeeRequestCommentItem> {
    const res = await apiClient.post<EmployeeRequestCommentItem>(
      `/hr/requests/${encodeURIComponent(requestId)}/comment`,
      input,
    );
    return res.data;
  },

  async cancelEmployeeRequest(requestId: string): Promise<EmployeeRequestItem> {
    const res = await apiClient.post<EmployeeRequestItem>(
      `/hr/requests/${encodeURIComponent(requestId)}/cancel`,
    );
    return res.data;
  },

  // Announcements & Notifications
  async getAnnouncements(params?: {
    category?: AnnouncementCategory | 'all';
    unreadOnly?: boolean;
    page?: number;
    pageSize?: number;
  }): Promise<AnnouncementsFeedResponse> {
    const res = await apiClient.get<AnnouncementsFeedResponse>('/announcements', {
      params: {
        scope: 'feed',
        category: params?.category ?? 'all',
        status: 'all',
        unreadOnly: params?.unreadOnly ? 'true' : 'false',
        page: params?.page ?? 1,
        pageSize: params?.pageSize ?? 30,
      },
    });
    return res.data;
  },

  async markAnnouncementRead(announcementId: string): Promise<{ isRead: true; readAt: string }> {
    const res = await apiClient.post<{ isRead: true; readAt: string }>(
      `/announcements/${encodeURIComponent(announcementId)}/read`,
    );
    return res.data;
  },

  async getNotifications(params?: {
    page?: number;
    pageSize?: number;
    unreadOnly?: boolean;
  }): Promise<NotificationFeedResponse> {
    const res = await apiClient.get<NotificationFeedResponse>('/notifications', {
      params: {
        scope: 'my',
        page: params?.page ?? 1,
        pageSize: params?.pageSize ?? 30,
        ...(params?.unreadOnly ? { unreadOnly: true } : {}),
      },
    });
    return res.data;
  },

  async markNotificationRead(id: string): Promise<NotificationItem> {
    const res = await apiClient.post<NotificationItem>(
      `/notifications/${encodeURIComponent(id)}/read`,
    );
    return res.data;
  },

  async markAllNotificationsRead(): Promise<{ updated: boolean }> {
    const res = await apiClient.post<{ updated: boolean }>('/notifications/read-all');
    return res.data;
  },
};
