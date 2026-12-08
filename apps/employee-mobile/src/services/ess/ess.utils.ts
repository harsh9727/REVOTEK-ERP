import {
  isImageUpload,
  MAX_DOCUMENT_UPLOAD_BYTES,
  MAX_IMAGE_UPLOAD_BYTES,
  type AnnouncementCategory,
  type AnnouncementPriority,
  type AttendanceRecordItem,
  type EmployeeRequestCategory,
  type EmployeeRequestStatus,
  type HolidayItem,
  type LeaveRequestItem,
} from '@revotek/shared';
import type { StatusTone } from '@/types/common';

export const DAY_OF_WEEK_LABELS = [
  'Sun',
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
] as const;

export const REQUEST_CATEGORY_LABELS: Record<EmployeeRequestCategory, string> = {
  profile_correction: 'Profile Correction',
  document_request: 'Document Request',
  salary_query: 'Salary Query',
  leave_query: 'Leave Query',
  general_hr: 'General HR Request',
};

export const ANNOUNCEMENT_CATEGORY_LABELS: Record<AnnouncementCategory, string> = {
  announcement: 'Announcement',
  hr_notice: 'HR Notice',
  holiday_notice: 'Holiday Notice',
  policy_update: 'Policy Update',
  safety_notice: 'Safety Notice',
};

export function createClientIdempotencyKey(): string {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    return cryptoObj.randomUUID();
  }
  const part = () => Math.floor((1 + Math.random()) * 0x10000).toString(16).slice(1);
  return `${part()}${part()}-${part()}-4${part().slice(1)}-8${part().slice(1)}-${part()}${part()}${part()}`;
}

export function getStatusTone(status: string): StatusTone {
  switch (status) {
    case 'present':
    case 'approved':
    case 'resolved':
    case 'verified':
    case 'paid':
    case 'published':
    case 'active':
      return 'success';
    case 'pending':
    case 'in_review':
    case 'late':
    case 'half_day':
    case 'wfh':
    case 'important':
      return 'warning';
    case 'rejected':
    case 'absent':
    case 'urgent':
    case 'overdue':
      return 'danger';
    case 'on_leave':
    case 'holiday':
    case 'normal':
      return 'info';
    default:
      return 'neutral';
  }
}

export function getAnnouncementPriorityTone(priority: AnnouncementPriority): StatusTone {
  return getStatusTone(priority);
}

export function getRequestStatusTone(status: EmployeeRequestStatus): StatusTone {
  return getStatusTone(status);
}

export function formatMinutesToHours(totalMinutes: number | null | undefined): string {
  if (!totalMinutes || totalMinutes <= 0) {
    return '0h 00m';
  }
  const hrs = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return `${hrs}h ${String(mins).padStart(2, '0')}m`;
}

export function formatCurrencyInr(raw: string | number | null | undefined): string {
  const value = typeof raw === 'number' ? raw : Number(raw ?? 0);
  if (!Number.isFinite(value)) {
    return '₹0.00';
  }
  return `₹${value.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatIsoTimestampTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatIsoDateShort(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  return dateStr.slice(0, 10);
}

export function getCurrentMonthRange(refDate = new Date()): {
  year: number;
  monthIndex: number;
  monthPrefix: string;
  fromDate: string;
  toDate: string;
  monthLabel: string;
} {
  const year = refDate.getFullYear();
  const monthIndex = refDate.getMonth();
  const monthNum = String(monthIndex + 1).padStart(2, '0');
  const lastDay = new Date(year, monthIndex + 1, 0).getDate();
  const monthLabel = refDate.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });
  return {
    year,
    monthIndex,
    monthPrefix: `${year}-${monthNum}`,
    fromDate: `${year}-${monthNum}-01`,
    toDate: `${year}-${monthNum}-${String(lastDay).padStart(2, '0')}`,
    monthLabel,
  };
}

export function validateLeaveApplicationDates(input: {
  startDate: string;
  endDate: string;
  isHalfDay: boolean;
  allowHalfDay: boolean;
  halfDaySession?: 'first_half' | 'second_half' | null;
  requiresDocument: boolean;
  supportingMediaId?: string | null;
  reason: string;
}): string | null {
  const isoPattern = /^\d{4}-\d{2}-\d{2}$/;
  if (!isoPattern.test(input.startDate.trim()) || !isoPattern.test(input.endDate.trim())) {
    return 'Use YYYY-MM-DD date format for start and end dates.';
  }
  if (input.endDate.trim() < input.startDate.trim()) {
    return 'End date cannot be earlier than start date.';
  }
  if (input.isHalfDay) {
    if (!input.allowHalfDay) {
      return 'Selected leave type does not permit half-day applications.';
    }
    if (input.startDate.trim() !== input.endDate.trim()) {
      return 'Half-day leave must use the same start and end date.';
    }
    if (!input.halfDaySession) {
      return 'Choose First Half or Second Half for half-day leave.';
    }
  }
  if (input.requiresDocument && !input.supportingMediaId) {
    return 'This leave type requires a supporting document attachment.';
  }
  if (input.reason.trim().length < 3) {
    return 'Provide a brief reason (minimum 3 characters).';
  }
  return null;
}

export function validateMediaUploadSize(input: {
  filename: string;
  mimeType: string;
  bytes: number;
}): string | null {
  if (input.bytes <= 0) {
    return 'Selected file is empty.';
  }
  if (isImageUpload(input.mimeType, input.filename)) {
    if (input.bytes >= MAX_IMAGE_UPLOAD_BYTES) {
      return 'Selected image must be smaller than 500 KB.';
    }
    return null;
  }
  if (input.bytes > MAX_DOCUMENT_UPLOAD_BYTES) {
    return 'Selected document exceeds the 10 MB maximum file size.';
  }
  return null;
}

export type CalendarDayKind =
  | 'present'
  | 'late'
  | 'half_day'
  | 'absent'
  | 'wfh'
  | 'on_leave'
  | 'holiday'
  | 'weekly_off'
  | 'unmarked';

export interface AttendanceCalendarCell {
  day: number;
  dateStr: string;
  kind: CalendarDayKind;
  label: string;
}

export function buildMonthlyAttendanceCalendar(input: {
  year: number;
  monthIndex: number;
  records: AttendanceRecordItem[];
  holidays: HolidayItem[];
  leaveRequests: LeaveRequestItem[];
  weeklyOffDays: number[];
}): AttendanceCalendarCell[] {
  const daysInMonth = new Date(input.year, input.monthIndex + 1, 0).getDate();
  const monthPrefix = `${input.year}-${String(input.monthIndex + 1).padStart(2, '0')}`;

  const recordByDate = new Map<string, AttendanceRecordItem>();
  for (const rec of input.records) {
    recordByDate.set(rec.attendanceDate, rec);
  }

  const holidayByDate = new Map<string, HolidayItem>();
  for (const hol of input.holidays) {
    if (hol.holidayDate.startsWith(monthPrefix)) {
      holidayByDate.set(hol.holidayDate, hol);
    }
  }

  const approvedLeaveDates = new Set<string>();
  for (const req of input.leaveRequests) {
    if (req.status !== 'approved') continue;
    for (let d = 1; d <= daysInMonth; d += 1) {
      const dateStr = `${monthPrefix}-${String(d).padStart(2, '0')}`;
      if (dateStr >= req.startDate && dateStr <= req.endDate) {
        approvedLeaveDates.add(dateStr);
      }
    }
  }

  const weeklyOffSet = new Set(input.weeklyOffDays);
  const cells: AttendanceCalendarCell[] = [];

  for (let d = 1; d <= daysInMonth; d += 1) {
    const dateStr = `${monthPrefix}-${String(d).padStart(2, '0')}`;
    const record = recordByDate.get(dateStr);
    const holiday = holidayByDate.get(dateStr);
    const dow = new Date(input.year, input.monthIndex, d).getDay();

    if (record) {
      cells.push({
        day: d,
        dateStr,
        kind: (record.status as CalendarDayKind) || 'present',
        label: record.status.replace('_', ' '),
      });
    } else if (holiday) {
      cells.push({
        day: d,
        dateStr,
        kind: 'holiday',
        label: holiday.name,
      });
    } else if (approvedLeaveDates.has(dateStr)) {
      cells.push({
        day: d,
        dateStr,
        kind: 'on_leave',
        label: 'On Leave',
      });
    } else if (weeklyOffSet.has(dow)) {
      cells.push({
        day: d,
        dateStr,
        kind: 'weekly_off',
        label: 'Weekly Off',
      });
    } else {
      cells.push({
        day: d,
        dateStr,
        kind: 'unmarked',
        label: 'Working Day',
      });
    }
  }

  return cells;
}
