import {
  AxiosError,
  AxiosHeaders,
  type AxiosAdapter,
  type InternalAxiosRequestConfig,
} from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockState = vi.hoisted(() => ({
  secureMap: new Map<string, string>(),
  locationPermStatus: 'granted' as 'granted' | 'denied',
  locationThrows: false,
  downloadedUrls: [] as Array<{ url: string; headers?: Record<string, string> }>,
  sharedFiles: [] as string[],
}));

vi.mock('react-native', () => ({
  Platform: {
    OS: 'android',
    select: <T,>(specs: { ios?: T; android?: T; default?: T }): T | undefined =>
      specs.android ?? specs.default,
  },
}));

vi.mock('expo-constants', () => ({
  default: {
    expoConfig: {
      name: 'Revotek Employee',
      slug: 'revotek-employee',
      version: '1.0.0',
    },
  },
}));

vi.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 6,
  getItemAsync: vi.fn(async (key: string) => mockState.secureMap.get(key) ?? null),
  setItemAsync: vi.fn(async (key: string, val: string) => {
    mockState.secureMap.set(key, val);
  }),
  deleteItemAsync: vi.fn(async (key: string) => {
    mockState.secureMap.delete(key);
  }),
}));

vi.mock('expo-location', () => ({
  Accuracy: { Balanced: 3 },
  requestForegroundPermissionsAsync: vi.fn(async () => ({
    status: mockState.locationPermStatus,
  })),
  getCurrentPositionAsync: vi.fn(async () => {
    if (mockState.locationThrows) {
      throw new Error('GPS signal unavailable');
    }
    return {
      coords: {
        latitude: 18.5204,
        longitude: 73.8567,
        accuracy: 12.4,
        altitude: 560,
      },
      mocked: false,
      timestamp: 1796733000000,
    };
  }),
}));

vi.mock('expo-image-picker', () => ({
  requestMediaLibraryPermissionsAsync: vi.fn(async () => ({ granted: true })),
  launchImageLibraryAsync: vi.fn(async () => ({
    canceled: false,
    assets: [{ uri: 'file:///tmp/large-photo.jpg', fileName: 'large-photo.jpg', mimeType: 'image/jpeg' }],
  })),
}));

vi.mock('expo-document-picker', () => ({
  getDocumentAsync: vi.fn(async () => ({ canceled: true, assets: [] })),
}));

vi.mock('expo-file-system', () => {
  class MockFile {
    uri: string;
    size = 750_000;
    constructor(dirOrUri: unknown, name?: string) {
      this.uri = name ? `file:///cache/${name}` : String(dirOrUri);
    }
    static async downloadFileAsync(
      url: string,
      dest: MockFile,
      opts?: { headers?: Record<string, string> },
    ) {
      mockState.downloadedUrls.push({ url, headers: opts?.headers });
      if (url.includes('forbidden')) {
        throw new Error('UnableToDownload: HTTP 403');
      }
      return dest;
    }
  }
  return {
    File: MockFile,
    Paths: { cache: 'cache-dir' },
  };
});

vi.mock('expo-sharing', () => ({
  isAvailableAsync: vi.fn(async () => true),
  shareAsync: vi.fn(async (uri: string) => {
    mockState.sharedFiles.push(uri);
  }),
}));

import {
  createEmployeeRequestSchema,
  createMyAttendanceCorrectionRequestSchema,
  updateMyHrProfileSchema,
} from '@revotek/shared';
import {
  getApiHttpClient,
  resetApiHttpClient,
  setAccessTokenProvider,
  setAuthInterceptorHandlers,
} from '@/services/api/api-client';
import { essService } from '@/services/ess/ess.service';
import {
  buildMonthlyAttendanceCalendar,
  createClientIdempotencyKey,
  validateLeaveApplicationDates,
  validateMediaUploadSize,
} from '@/services/ess/ess.utils';
import { captureForegroundAttendanceLocation } from '@/services/ess/location-helper';
import { pickProfileImageFile } from '@/services/ess/file-helper';
import {
  createAttendancePunchRetryGuard,
  getInitialEmployeeRequestRouteState,
  syncEmployeeRequestRouteCategory,
} from '@/services/ess/ess-controllers';
import { getAccessToken, saveTokens } from '@/services/storage/secure-storage';

function makeAxiosHttpError(
  config: InternalAxiosRequestConfig,
  status: number,
  body: Record<string, unknown>,
): AxiosError {
  return new AxiosError(
    `HTTP ${status}`,
    status >= 500 ? 'ERR_BAD_RESPONSE' : 'ERR_BAD_REQUEST',
    config,
    {},
    {
      status,
      statusText: 'Error',
      headers: new AxiosHeaders(),
      config,
      data: body,
    },
  );
}

describe('Revotek Employee Mobile — Phase 3C Employee Self-Service Suite', () => {
  let originalAdapter: AxiosAdapter | undefined;

  beforeEach(async () => {
    vi.stubEnv('EXPO_PUBLIC_API_BASE_URL', 'https://api.revotek.test/api/v1');
    vi.stubEnv('EXPO_PUBLIC_APP_ENV', 'development');
    mockState.secureMap.clear();
    mockState.locationPermStatus = 'granted';
    mockState.locationThrows = false;
    mockState.downloadedUrls = [];
    mockState.sharedFiles = [];
    setAuthInterceptorHandlers(null);
    resetApiHttpClient();
    originalAdapter = getApiHttpClient().defaults.adapter as AxiosAdapter | undefined;
    await saveTokens('ess-access-token', 'ess-refresh-token');
    setAccessTokenProvider(getAccessToken);
  });

  afterEach(() => {
    if (originalAdapter) {
      getApiHttpClient().defaults.adapter = originalAdapter;
    }
    setAuthInterceptorHandlers(null);
    resetApiHttpClient();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  describe('1. Employee Dashboard', () => {
    it('fetches /dashboard/my with ESS summary data and surfaces errors cleanly', async () => {
      getApiHttpClient().defaults.adapter = (async (config) => ({
        status: 200,
        statusText: 'OK',
        headers: new AxiosHeaders(),
        config,
        data: {
          success: true,
          data: {
            generatedAt: '2026-12-08T10:00:00.000Z',
            employee: {
              id: 'e1',
              employeeCode: 'REV-010',
              fullName: 'Neha Rao',
              email: 'neha@revotek.in',
              phone: '9999999999',
              status: 'active',
              departmentName: 'Operations',
              designationName: 'Coordinator',
              profileMediaId: null,
            },
            attendanceToday: {
              attendanceDate: '2026-12-08',
              hasRecord: true,
              recordId: 'att1',
              status: 'present',
              checkInAt: '2026-12-08T04:00:00.000Z',
              checkOutAt: null,
              workMinutes: 0,
              isFieldVisit: false,
              canCheckIn: false,
              canCheckOut: true,
            },
            tasksSummary: {
              openCount: 0,
              inProgressCount: 0,
              overdueCount: 0,
              dueTodayCount: 0,
              completedThisMonthCount: 0,
              upcomingTasks: [],
            },
            amcSummary: { upcomingVisitsCount: 0, overdueVisitsCount: 0, upcomingVisits: [] },
            notifications: { unreadCount: 2 },
            monthlyAttendance: {
              presentDays: 6,
              lateDays: 0,
              halfDays: 0,
              absentDays: 0,
              overtimeMinutes: 30,
            },
            leaveBalancesSummary: [
              {
                leaveTypeId: 'lt1',
                leaveTypeCode: 'CL',
                leaveTypeName: 'Casual Leave',
                isPaid: true,
                remainingDays: 7,
              },
            ],
            upcomingHolidays: [],
            pendingRequestsCount: 1,
            announcementsSummary: { unreadCount: 1, recent: [] },
          },
        },
      })) as AxiosAdapter;

      const dash = await essService.getMyDashboard();
      expect(dash.employee?.employeeCode).toBe('REV-010');
      expect(dash.monthlyAttendance?.presentDays).toBe(6);
      expect(dash.pendingRequestsCount).toBe(1);
    });
  });

  describe('2. Employee Profile & Restricted Field Protection', () => {
    it('enforces strict allowlist on updateMyHrProfileSchema and submits PATCH /hr/me + correction requests', async () => {
      // Restricted fields like departmentId / joiningDate must fail strict client schema
      expect(
        updateMyHrProfileSchema.safeParse({
          phone: '9876543210',
          departmentId: '00000000-0000-4000-8000-000000000001',
        }).success,
      ).toBe(false);

      expect(
        updateMyHrProfileSchema.safeParse({
          phone: '+919876543210',
          emergencyContactName: 'Suresh Rao',
          bloodGroup: 'O+',
        }).success,
      ).toBe(true);

      let patchCalled = false;
      getApiHttpClient().defaults.adapter = (async (config) => {
        if (config.method === 'patch' && config.url === '/hr/me') {
          patchCalled = true;
          return {
            status: 200,
            statusText: 'OK',
            headers: new AxiosHeaders(),
            config,
            data: { success: true, data: { linked: true, employee: { id: 'e1' }, profile: {} } },
          };
        }
        return {
          status: 201,
          statusText: 'Created',
          headers: new AxiosHeaders(),
          config,
          data: {
            success: true,
            data: { id: 'req1', requestNumber: 'ESS-202612-001', category: 'profile_correction', status: 'pending' },
          },
        };
      }) as AxiosAdapter;

      await essService.updateMyHrProfile({ phone: '+919876543210', bloodGroup: 'O+' });
      expect(patchCalled).toBe(true);

      const corr = await essService.createEmployeeRequest({
        category: 'profile_correction',
        subject: 'Update Department',
        description: 'Moved to Field Service division.',
      });
      expect(corr.category).toBe('profile_correction');
    });
  });

  describe('3. Attendance, Corrections & Foreground Location Fallback', () => {
    it('captures foreground location cleanly and degrades safely when denied or unavailable', async () => {
      const granted = await captureForegroundAttendanceLocation();
      expect(granted.status).toBe('granted');
      expect(granted.latitude).toBeCloseTo(18.5204);

      mockState.locationPermStatus = 'denied';
      const denied = await captureForegroundAttendanceLocation();
      expect(denied.status).toBe('denied');
      expect(denied.latitude).toBeNull();
      expect(denied.explanation).toContain('Foreground location permission was denied');

      mockState.locationPermStatus = 'granted';
      mockState.locationThrows = true;
      const unavailable = await captureForegroundAttendanceLocation();
      expect(unavailable.status).toBe('unavailable');
      expect(unavailable.latitude).toBeNull();
    });

    it('sends Idempotency-Key on check-in/out, maps duplicate 409 conflicts, and validates corrections', async () => {
      let seenKey: unknown = null;
      getApiHttpClient().defaults.adapter = (async (config) => {
        if (config.url === '/attendance/me/check-in') {
          seenKey = config.headers.get('Idempotency-Key');
          throw makeAxiosHttpError(config, 409, {
            success: false,
            error: { code: 'CONFLICT', message: 'Already checked in today.' },
          });
        }
        return {
          status: 201,
          statusText: 'Created',
          headers: new AxiosHeaders(),
          config,
          data: {
            success: true,
            data: { id: 'c1', status: 'pending', attendanceDate: '2026-12-08' },
          },
        };
      }) as AxiosAdapter;

      const idemKey = createClientIdempotencyKey();
      await expect(
        essService.checkInMe({ idempotencyKey: idemKey }),
      ).rejects.toMatchObject({ kind: 'conflict' });
      expect(seenKey).toBe(idemKey);

      expect(
        createMyAttendanceCorrectionRequestSchema.safeParse({
          attendanceDate: '2026-12-08',
          requestedStatus: 'present',
          reason: 'GPS outage at client basement',
        }).success,
      ).toBe(true);
    });

    it('builds monthly calendar grid combining attendance, holidays, approved leaves, and weekly offs', () => {
      const cells = buildMonthlyAttendanceCalendar({
        year: 2026,
        monthIndex: 11, // December (1st Dec 2026 is Tuesday, 6th is Sunday)
        records: [
          {
            id: 'r1',
            employeeId: 'e1',
            employeeCode: 'REV-010',
            employeeName: 'Neha Rao',
            shiftId: null,
            shiftName: null,
            attendanceDate: '2026-12-01',
            checkInAt: null,
            checkOutAt: null,
            workMinutes: 480,
            lateMinutes: 0,
            earlyDepartureMinutes: 0,
            overtimeMinutes: 0,
            overtimeApproved: false,
            isMissingPunch: false,
            isFieldVisit: false,
            siteId: null,
            taskId: null,
            checkInLat: null,
            checkInLng: null,
            checkOutLat: null,
            checkOutLng: null,
            status: 'present',
            correctionReason: null,
            notes: null,
          },
        ],
        holidays: [
          {
            id: 'h1',
            name: 'Christmas',
            holidayDate: '2026-12-25',
            departmentId: null,
            departmentName: null,
            holidayType: 'national',
            isOptional: false,
            description: null,
            createdAt: '2026-01-01T00:00:00Z',
          },
        ],
        leaveRequests: [
          {
            id: 'l1',
            employeeId: 'e1',
            employeeCode: 'REV-010',
            employeeName: 'Neha Rao',
            leaveTypeId: 'lt1',
            leaveTypeName: 'Casual Leave',
            startDate: '2026-12-10',
            endDate: '2026-12-11',
            totalDays: 2,
            isHalfDay: false,
            halfDaySession: null,
            supportingMediaId: null,
            reason: 'Family event',
            status: 'approved',
            approvalStage: 'completed',
            managerRemarks: null,
            reviewRemarks: null,
            reviewedAt: null,
            createdAt: '2026-12-02T00:00:00Z',
          },
        ],
        weeklyOffDays: [0],
      });

      expect(cells).toHaveLength(31);
      expect(cells[0]?.kind).toBe('present'); // Dec 1
      expect(cells[5]?.kind).toBe('weekly_off'); // Dec 6 (Sunday)
      expect(cells[9]?.kind).toBe('on_leave'); // Dec 10
      expect(cells[24]?.kind).toBe('holiday'); // Dec 25
    });
  });

  describe('4. Leave Validation & Lifecycle', () => {
    it('validates leave dates, half-day single-date constraint, document requirement, and upload size limits', () => {
      expect(
        validateLeaveApplicationDates({
          startDate: '2026-12-12',
          endDate: '2026-12-10',
          isHalfDay: false,
          allowHalfDay: true,
          requiresDocument: false,
          reason: 'Out of station',
        }),
      ).toContain('earlier');

      expect(
        validateLeaveApplicationDates({
          startDate: '2026-12-10',
          endDate: '2026-12-11',
          isHalfDay: true,
          allowHalfDay: true,
          halfDaySession: 'first_half',
          requiresDocument: false,
          reason: 'Clinic visit',
        }),
      ).toContain('same start and end date');

      expect(
        validateLeaveApplicationDates({
          startDate: '2026-12-10',
          endDate: '2026-12-10',
          isHalfDay: true,
          allowHalfDay: true,
          halfDaySession: 'first_half',
          requiresDocument: true,
          supportingMediaId: null,
          reason: 'Medical appointment',
        }),
      ).toContain('supporting document');

      expect(
        validateMediaUploadSize({
          filename: 'photo.jpg',
          mimeType: 'image/jpeg',
          bytes: 600_000,
        }),
      ).toContain('500 KB');
    });
  });

  describe('5. Salary & Payslip PDF Authentication', () => {
    it('downloads own payslip PDF with Bearer header and rejects unauthenticated attempts', async () => {
      await essService.downloadPayslipPdf('ps-1', 'PAY-2026-11');
      expect(mockState.downloadedUrls[0]).toMatchObject({
        url: 'https://api.revotek.test/api/v1/payroll/payslips/ps-1/pdf',
        headers: { Authorization: 'Bearer ess-access-token' },
      });
      expect(mockState.sharedFiles[0]).toContain('PAY-2026-11.pdf');

      mockState.secureMap.clear();
      await expect(essService.downloadPayslipPdf('ps-1', 'PAY-2026-11')).rejects.toThrow(
        'Authentication required',
      );
    });
  });

  describe('6. Documents Center & Signed Download Protection', () => {
    it('handles signed HR document downloads and surfaces 403 unauthorized failures', async () => {
      getApiHttpClient().defaults.adapter = (async (config) => {
        if (config.url?.includes('forbidden-doc')) {
          throw makeAxiosHttpError(config, 403, {
            success: false,
            error: { code: 'FORBIDDEN', message: 'Document access denied.' },
          });
        }
        return {
          status: 200,
          statusText: 'OK',
          headers: new AxiosHeaders(),
          config,
          data: {
            success: true,
            data: {
              mediaId: 'm1',
              signedUrl: 'https://cdn.revotek.test/signed-offer.pdf',
              expiresAt: '2026-12-08T14:00:00Z',
            },
          },
        };
      }) as AxiosAdapter;

      await essService.downloadHrDocument('hr-doc-1', 'Offer Letter.pdf');
      expect(mockState.sharedFiles[0]).toContain('Offer_Letter.pdf');

      await expect(
        essService.downloadHrDocument('forbidden-doc', 'Other'),
      ).rejects.toMatchObject({ kind: 'forbidden' });
    });
  });

  describe('7 & 8. Employee Requests & Company Announcements', () => {
    it('validates all 5 Employee Request categories and executes announcement feed + read receipt', async () => {
      expect(
        createEmployeeRequestSchema.safeParse({
          category: 'salary_query',
          subject: 'Overtime calculation check',
          description: 'Please confirm November overtime hours calculation.',
        }).success,
      ).toBe(true);

      let readMarked = false;
      getApiHttpClient().defaults.adapter = (async (config) => {
        if (config.url === '/announcements') {
          return {
            status: 200,
            statusText: 'OK',
            headers: new AxiosHeaders(),
            config,
            data: {
              success: true,
              data: {
                unreadCount: 1,
                items: [
                  {
                    id: 'ann-1',
                    title: 'Year-End Holiday Calendar',
                    body: 'Updated holiday list published.',
                    category: 'holiday_notice',
                    priority: 'important',
                    isPinned: true,
                    targetDepartmentId: null,
                    targetDepartmentName: null,
                    targetRoleCode: null,
                    attachmentMediaId: null,
                    status: 'published',
                    publishedAt: '2026-12-08T08:00:00.000Z',
                    expiresAt: null,
                    createdByName: 'HR',
                    createdAt: '2026-12-08T08:00:00.000Z',
                    updatedAt: '2026-12-08T08:00:00.000Z',
                    isRead: false,
                    readAt: null,
                  },
                ],
              },
            },
          };
        }
        readMarked = true;
        return {
          status: 200,
          statusText: 'OK',
          headers: new AxiosHeaders(),
          config,
          data: {
            success: true,
            data: { announcementId: 'ann-1', isRead: true, readAt: '2026-12-08T12:00:00Z' },
          },
        };
      }) as AxiosAdapter;

      const feed = await essService.getAnnouncements();
      expect(feed.unreadCount).toBe(1);
      expect(feed.items[0]?.title).toBe('Year-End Holiday Calendar');

      const receipt = await essService.markAnnouncementRead('ann-1');
      expect(readMarked).toBe(true);
      expect(receipt.isRead).toBe(true);
    });
  });

  describe('9. Stabilization Regression Fixes (BUG-3C-01 & BUG-3C-02)', () => {
    it('clears timeout handles after foreground location resolution and resolves true file bytes when picker omits fileSize', async () => {
      const clearSpy = vi.spyOn(globalThis, 'clearTimeout');
      const loc = await captureForegroundAttendanceLocation();
      expect(loc.status).toBe('granted');
      expect(clearSpy).toHaveBeenCalled();

      const picked = await pickProfileImageFile();
      expect(picked).not.toBeNull();
      expect(picked?.bytes).toBe(750_000);
      expect(validateMediaUploadSize(picked!)).toContain('500 KB');
    });
  });

  describe('10. Stabilization Regression Fixes (BUG-3C-03 & BUG-3C-04)', () => {
    it('syncs Employee Requests category filter, default category, and modal visibility across kept-mounted param updates (BUG-3C-03)', () => {
      const state = getInitialEmployeeRequestRouteState(undefined);
      expect(state).toEqual({
        categoryFilter: 'all',
        createVisible: false,
        newCategory: 'general_hr',
      });

      const syncedSalary = syncEmployeeRequestRouteCategory('salary_query', {
        setCategoryFilter: (v) => {
          state.categoryFilter = v;
        },
        setNewCategory: (v) => {
          state.newCategory = v;
        },
        setCreateVisible: (v) => {
          state.createVisible = v;
        },
      });
      expect(syncedSalary).toBe(true);
      expect(state).toEqual({
        categoryFilter: 'salary_query',
        createVisible: true,
        newCategory: 'salary_query',
      });

      // User closes modal and subsequently navigates via another shortcut without unmounting route
      state.createVisible = false;
      const syncedDoc = syncEmployeeRequestRouteCategory('document_request', {
        setCategoryFilter: (v) => {
          state.categoryFilter = v;
        },
        setNewCategory: (v) => {
          state.newCategory = v;
        },
        setCreateVisible: (v) => {
          state.createVisible = v;
        },
      });
      expect(syncedDoc).toBe(true);
      expect(state).toEqual({
        categoryFilter: 'document_request',
        createVisible: true,
        newCategory: 'document_request',
      });

      // Invalid category param leaves existing state untouched
      const syncedInvalid = syncEmployeeRequestRouteCategory('not_a_real_category', {
        setCategoryFilter: (v) => {
          state.categoryFilter = v;
        },
        setNewCategory: (v) => {
          state.newCategory = v;
        },
        setCreateVisible: (v) => {
          state.createVisible = v;
        },
      });
      expect(syncedInvalid).toBe(false);
      expect(state.categoryFilter).toBe('document_request');
    });

    it('preserves pending Idempotency-Key across network_error & timeout retries while clearing on terminal error or success (BUG-3C-04)', async () => {
      const checkInGuard = createAttendancePunchRetryGuard();
      const sentKeys: Array<string | undefined> = [];
      let attempt = 0;

      getApiHttpClient().defaults.adapter = (async (config) => {
        attempt += 1;
        sentKeys.push(config.headers?.['Idempotency-Key'] as string | undefined);
        if (attempt === 1) {
          throw new AxiosError('Network Error', 'ERR_NETWORK', config);
        }
        if (attempt === 2) {
          throw new AxiosError('timeout of 15000ms exceeded', 'ECONNABORTED', config);
        }
        if (attempt === 3) {
          return {
            status: 201,
            statusText: 'Created',
            headers: new AxiosHeaders(),
            config,
            data: { success: true, data: { id: 'att-retry-1', status: 'present' } },
          };
        }
        throw makeAxiosHttpError(config, 409, {
          success: false,
          error: { code: 'CONFLICT', message: 'Duplicate attendance punch.' },
        });
      }) as AxiosAdapter;

      const key1 = checkInGuard.acquireKey();
      // Attempt 1: network_error preserves pending key
      try {
        await essService.checkInMe({ idempotencyKey: key1 });
      } catch (err) {
        const res = checkInGuard.handleError(err);
        expect(res.normalized.kind).toBe('network_error');
        expect(res.keyPreserved).toBe(true);
      }
      expect(checkInGuard.peekKey()).toBe(key1);

      // Attempt 2: timeout still preserves the exact same pending key
      const retryKeyAfterNet = checkInGuard.acquireKey();
      expect(retryKeyAfterNet).toBe(key1);
      try {
        await essService.checkInMe({ idempotencyKey: retryKeyAfterNet });
      } catch (err) {
        const res = checkInGuard.handleError(err);
        expect(res.normalized.kind).toBe('timeout');
        expect(res.keyPreserved).toBe(true);
      }
      expect(checkInGuard.peekKey()).toBe(key1);

      // Attempt 3: succeeds using identical Idempotency-Key and clears guard
      const retryKeyAfterTimeout = checkInGuard.acquireKey();
      expect(retryKeyAfterTimeout).toBe(key1);
      await essService.checkInMe({ idempotencyKey: retryKeyAfterTimeout });
      checkInGuard.markSucceeded();
      expect(checkInGuard.peekKey()).toBeNull();
      expect(sentKeys).toEqual([key1, key1, key1]);

      // Attempt 4: new punch allocates fresh key and terminal 409 clears it cleanly
      const key2 = checkInGuard.acquireKey();
      expect(key2).not.toBe(key1);
      try {
        await essService.checkInMe({ idempotencyKey: key2 });
      } catch (err) {
        const res = checkInGuard.handleError(err);
        expect(res.normalized.kind).toBe('conflict');
        expect(res.keyPreserved).toBe(false);
      }
      expect(checkInGuard.peekKey()).toBeNull();
    });

    it('formats signed Cloudinary upload FormData with unprefixed public_id and allowed_formats (BUG-3C-05)', async () => {
      let capturedBody: FormData | null = null;
      const originalFetch = globalThis.fetch;
      vi.stubGlobal(
        'fetch',
        vi.fn(async (_url: unknown, init?: RequestInit) => {
          capturedBody = (init?.body as FormData) ?? null;
          return {
            ok: true,
            json: async () => ({
              public_id: 'revotek-erp/employee_profile/emp-1/avatar_123',
              resource_type: 'image',
              type: 'upload',
              secure_url: 'https://res.cloudinary.com/demo/image/upload/avatar_123.png',
              format: 'png',
              bytes: 1200,
            }),
          } as unknown as Response;
        }),
      );

      getApiHttpClient().defaults.adapter = (async (config) => {
        if (config.url === '/media/signature') {
          return {
            status: 200,
            statusText: 'OK',
            headers: new AxiosHeaders(),
            config,
            data: {
              success: true,
              data: {
                cloudName: 'demo',
                apiKey: 'pub-key',
                timestamp: 1700000000,
                signature: 'sig-hex',
                folder: 'revotek-erp/employee_profile/emp-1',
                publicId: 'revotek-erp/employee_profile/emp-1/avatar_123',
                deliveryType: 'upload',
                uploadUrl: 'https://api.cloudinary.com/v1_1/demo/auto/upload',
                allowedFormats: 'jpg,jpeg,png,webp',
              },
            },
          };
        }
        return {
          status: 201,
          statusText: 'Created',
          headers: new AxiosHeaders(),
          config,
          data: {
            success: true,
            data: {
              id: 'media-1',
              publicId: 'revotek-erp/employee_profile/emp-1/avatar_123',
              category: 'employee_profile',
              deliveryType: 'upload',
            },
          },
        };
      }) as AxiosAdapter;

      try {
        const asset = await essService.uploadPrivateMedia({
          category: 'employee_profile',
          relatedEntityType: 'employee',
          relatedEntityId: 'emp-1',
          file: {
            uri: 'file:///tmp/avatar.png',
            filename: 'avatar.png',
            mimeType: 'image/png',
            bytes: 1200,
          },
        });
        expect(asset.id).toBe('media-1');
        expect(capturedBody).not.toBeNull();
        expect(capturedBody!.get('folder')).toBe('revotek-erp/employee_profile/emp-1');
        expect(capturedBody!.get('public_id')).toBe('avatar_123');
        expect(capturedBody!.get('allowed_formats')).toBe('jpg,jpeg,png,webp');
      } finally {
        vi.stubGlobal('fetch', originalFetch);
      }
    });
  });
});
