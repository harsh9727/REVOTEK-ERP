import { getDb } from '../../db/index.js';
import { auditLogs } from '../../db/schema/index.js';
import { getLogger } from '../../shared/logger/logger.js';

const SENSITIVE_KEYS = new Set([
  'password',
  'passwordHash',
  'token',
  'tokenHash',
  'csrfToken',
  'otp',
  'otpHash',
  'secret',
  'resetToken',
  'accessToken',
  'refreshToken',
  'authorization',
  'apiKey',
  'bankAccountNumber',
  'bankAccount',
  'ifscCode',
  'routingNumber',
  'aadharNumber',
  'aadhaarNumber',
  'panNumber',
  'pan',
  'gstin',
  'taxId',
  'uanNumber',
  'esicNumber',
  'pfAccountNumber',
  'govIdNumber',
]);

function sanitizeAuditPayload(value: unknown): unknown {
  if (!value || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(sanitizeAuditPayload);

  const result: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEYS.has(key)) {
      result[key] = '[REDACTED]';
    } else {
      result[key] = sanitizeAuditPayload(val);
    }
  }
  return result;
}

export interface AuditEventInput {
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  beforeData?: unknown;
  afterData?: unknown;
  ipAddress?: string | null;
  requestId?: string | null;
}

export async function recordAuditEvent(input: AuditEventInput): Promise<void> {
  try {
    const db = getDb();
    await db.insert(auditLogs).values({
      actorUserId: input.actorUserId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      beforeData: input.beforeData !== undefined ? sanitizeAuditPayload(input.beforeData) : null,
      afterData: input.afterData !== undefined ? sanitizeAuditPayload(input.afterData) : null,
      ipAddress: input.ipAddress ?? null,
      requestId: input.requestId ?? null,
    });
  } catch (err) {
    getLogger().error({ err, action: input.action }, 'Failed to persist audit log entry');
  }
}
