import { z } from 'zod';

export const ACTION_LOCATION_TYPES = [
  'ATTENDANCE_CHECK_IN',
  'ATTENDANCE_CHECK_OUT',
  'VISIT_CHECK_IN',
  'TASK_START',
  'TASK_COMPLETION',
  'VISIT_CHECK_OUT',
] as const;
export type ActionLocationType = (typeof ACTION_LOCATION_TYPES)[number];

export const GEOFENCE_STATUSES = [
  'within_geofence',
  'outside_geofence',
  'site_coords_missing',
  'not_evaluated',
] as const;
export type GeofenceStatus = (typeof GEOFENCE_STATUSES)[number];

export const actionLocationTelemetryShape = {
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  accuracyMeters: z.number().min(0).max(50_000).nullable().optional(),
  altitudeMeters: z.number().min(-1000).max(20_000).nullable().optional(),
  isMockLocation: z.boolean().optional(),
  capturedAt: z.string().datetime({ offset: true }).optional(),
  deviceId: z.string().trim().min(1).max(128).optional(),
  appVersion: z.string().trim().min(1).max(40).optional(),
};

export const optimisticLockShape = {
  expectedUpdatedAt: z.string().datetime({ offset: true }).optional(),
};

export const deltaSyncQueryShape = {
  updatedAfter: z.string().datetime({ offset: true }).optional(),
};

export const updateMyHrProfileSchema = z
  .object({
    phone: z.string().trim().min(7, 'Enter a valid phone number').max(30).optional(),
    alternatePhone: z.string().trim().max(30).nullable().optional(),
    personalEmail: z.string().trim().email('Enter a valid personal email').max(255).nullable().optional().or(z.literal('')),
    address: z.string().trim().max(500).nullable().optional(),
    permanentAddress: z.string().trim().max(500).nullable().optional(),
    city: z.string().trim().max(80).nullable().optional(),
    state: z.string().trim().max(80).nullable().optional(),
    postalCode: z.string().trim().max(20).nullable().optional(),
    country: z.string().trim().max(80).nullable().optional(),
    emergencyContactName: z.string().trim().max(150).nullable().optional(),
    emergencyContactPhone: z.string().trim().max(30).nullable().optional(),
    emergencyContactRelationship: z.string().trim().max(60).nullable().optional(),
    bloodGroup: z.string().trim().max(10).nullable().optional(),
    profileMediaId: z.string().uuid().nullable().optional(),
  })
  .strict();
export type UpdateMyHrProfileInput = z.infer<typeof updateMyHrProfileSchema>;

export interface MobileHomeDashboardResponse {
  generatedAt: string;
  employee: {
    id: string;
    employeeCode: string;
    fullName: string;
    email: string;
    phone: string;
    status: string;
    departmentName: string | null;
    designationName: string | null;
    profileMediaId: string | null;
  } | null;
  attendanceToday: {
    attendanceDate: string;
    hasRecord: boolean;
    recordId: string | null;
    status: string | null;
    checkInAt: string | null;
    checkOutAt: string | null;
    workMinutes: number;
    isFieldVisit: boolean;
    canCheckIn: boolean;
    canCheckOut: boolean;
  };
  tasksSummary: {
    openCount: number;
    inProgressCount: number;
    overdueCount: number;
    dueTodayCount: number;
    completedThisMonthCount: number;
    upcomingTasks: Array<{
      id: string;
      taskCode: string;
      title: string;
      taskType: string;
      priority: string;
      status: string;
      dueDate: string;
      scheduledVisitDate: string | null;
      siteName: string | null;
      isEmergency: boolean;
    }>;
  };
  amcSummary: {
    upcomingVisitsCount: number;
    overdueVisitsCount: number;
    upcomingVisits: Array<{
      id: string;
      visitNumber: string | null;
      visitType: string;
      status: string;
      scheduledDate: string;
      contractNumber: string;
      customerName: string;
      siteName: string | null;
      linkedTaskId: string | null;
    }>;
  };
  notifications: {
    unreadCount: number;
  };
  monthlyAttendance?: {
    presentDays: number;
    lateDays: number;
    halfDays: number;
    absentDays: number;
    overtimeMinutes: number;
  } | null;
  leaveBalancesSummary?: Array<{
    leaveTypeId: string;
    leaveTypeCode: string;
    leaveTypeName: string;
    isPaid: boolean;
    remainingDays: number;
  }>;
  upcomingHolidays?: Array<{
    id: string;
    name: string;
    holidayDate: string;
    holidayType: string;
    isOptional: boolean;
  }>;
  pendingRequestsCount?: number;
  announcementsSummary?: {
    unreadCount: number;
    recent: Array<{
      id: string;
      title: string;
      category: string;
      priority: string;
      isPinned: boolean;
      publishedAt: string | null;
      isRead: boolean;
    }>;
  };
}
