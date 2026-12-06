import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetEnvCache } from '../config/env.js';
import { accessRequestsService } from '../modules/admin/access-requests.service.js';
import { escapeCsvCell, sanitizeDownloadFilename } from '../shared/utils/csv.js';
import { escapeHtml } from '../shared/utils/html.js';
import * as dbModule from '../db/index.js';

describe('Cleanup & Security Hardening Verification', () => {
  afterEach(() => {
    resetEnvCache();
    vi.restoreAllMocks();
  });

  it('neutralizes CSV spreadsheet formula injection payloads', () => {
    expect(escapeCsvCell('=CMD("calc")')).toBe('"\'=CMD(""calc"")"');
    expect(escapeCsvCell('+1234')).toBe("'+1234");
    expect(escapeCsvCell('-SUM(A1:A2)')).toBe("'-SUM(A1:A2)");
    expect(escapeCsvCell('@SUM(1,1)')).toBe('"\'@SUM(1,1)"');
    expect(escapeCsvCell('\tcmd')).toBe("'\tcmd");
    expect(escapeCsvCell('Normal Text')).toBe('Normal Text');
  });

  it('sanitizes untrusted filenames for Content-Disposition headers', () => {
    expect(sanitizeDownloadFilename('../../secret\r\n"file".pdf')).toBe('secret-file-.pdf');
    expect(sanitizeDownloadFilename('', 'fallback')).toBe('fallback');
    expect(sanitizeDownloadFilename('PO-2026-001')).toBe('PO-2026-001');
  });

  it('escapes HTML injection payloads in email templates', () => {
    expect(escapeHtml('<script>alert("xss")</script>')).toBe(
      '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;',
    );
  });

  it('blocks unauthorized employee from deciding manager approval stage of an access request', async () => {
    const fakeSelectChain = {
      from: vi.fn().mockReturnThis(),
      innerJoin: vi.fn().mockReturnThis(),
      leftJoin: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue([
        {
          id: 'req-1',
          requestNumber: 'AR-202612-0001',
          requesterUserId: 'requester-user-id',
          requesterName: 'Test User',
          requesterEmail: 'user@revotek.in',
          requestType: 'temporary_access',
          managerApproverUserId: 'real-manager-user-id',
          status: 'pending_manager',
          targetModule: 'Finance',
          targetPermissionCode: 'finance.export',
          targetRoleId: null,
          targetRoleName: null,
          targetDepartmentId: null,
          targetDepartmentName: null,
          reason: 'Test',
          durationDays: 7,
          expiresAt: null,
          requiresCeoApproval: false,
          managerComments: null,
          adminComments: null,
          ceoComments: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ]),
    };

    vi.spyOn(dbModule, 'getDb').mockReturnValue({
      select: vi.fn(() => fakeSelectChain),
    } as unknown as ReturnType<typeof dbModule.getDb>);

    await expect(
      accessRequestsService.decideRequest(
        'req-1',
        'manager',
        { decision: 'approve', comments: 'Attempted unauthorized manager approval' },
        {
          actorUserId: 'random-other-employee-id',
          actorRoleCodes: ['field_technician'],
          actorPermissions: ['tasks.read'],
          ipAddress: '127.0.0.1',
          requestId: 'req-test-1',
        },
      ),
    ).rejects.toThrow(/designated reporting manager|authorized approver/i);
  });
});
