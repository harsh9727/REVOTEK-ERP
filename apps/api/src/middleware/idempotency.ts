import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { and, eq } from 'drizzle-orm';
import { getDb } from '../db/index.js';
import { mobileIdempotencyKeys } from '../db/schema/index.js';
import { getAuthContext } from '../modules/auth/auth.context.js';
import { ConflictError, ValidationError } from '../shared/errors/app-error.js';
import { getLogger } from '../shared/logger/logger.js';

const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => stableStringify(v)).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  return `{${entries
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`)
    .join(',')}}`;
}

function hashPayload(method: string, path: string, body: unknown): string {
  return crypto
    .createHash('sha256')
    .update(`${method.toUpperCase()}:${path}:${stableStringify(body ?? null)}`)
    .digest('hex');
}

export function withMobileIdempotency() {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const rawKey = req.header('idempotency-key');
      if (rawKey === undefined) {
        next();
        return;
      }

      const idempotencyKey = rawKey.trim();
      if (!idempotencyKey || idempotencyKey.length > 128) {
        next(new ValidationError('Idempotency-Key header must be 1 to 128 characters'));
        return;
      }

      const userId = getAuthContext(req)?.user.id;
      if (!userId) {
        next();
        return;
      }

      const db = getDb();
      const method = req.method.toUpperCase();
      const normalizedPath = `${req.baseUrl}${req.path}`.slice(0, 240);
      const requestHash = hashPayload(method, normalizedPath, req.body);
      const now = new Date();
      const expiresAt = new Date(now.getTime() + IDEMPOTENCY_TTL_MS);

      const tryAcquire = async () =>
        db
          .insert(mobileIdempotencyKeys)
          .values({
            idempotencyKey,
            userId,
            method,
            path: normalizedPath,
            requestHash,
            status: 'in_progress',
            expiresAt,
          })
          .onConflictDoNothing({
            target: [
              mobileIdempotencyKeys.userId,
              mobileIdempotencyKeys.method,
              mobileIdempotencyKeys.path,
              mobileIdempotencyKeys.idempotencyKey,
            ],
          })
          .returning({ id: mobileIdempotencyKeys.id });

      let [lockRow] = await tryAcquire();

      if (!lockRow) {
        const [existing] = await db
          .select()
          .from(mobileIdempotencyKeys)
          .where(
            and(
              eq(mobileIdempotencyKeys.userId, userId),
              eq(mobileIdempotencyKeys.method, method),
              eq(mobileIdempotencyKeys.path, normalizedPath),
              eq(mobileIdempotencyKeys.idempotencyKey, idempotencyKey),
            ),
          )
          .limit(1);

        if (existing) {
          if (existing.expiresAt <= now) {
            await db.delete(mobileIdempotencyKeys).where(eq(mobileIdempotencyKeys.id, existing.id));
            [lockRow] = await tryAcquire();
          } else if (existing.requestHash !== requestHash) {
            next(
              new ConflictError('Idempotency-Key cannot be reused with a different request payload'),
            );
            return;
          } else if (existing.status === 'in_progress') {
            next(
              new ConflictError('A request with this Idempotency-Key is currently in progress'),
            );
            return;
          } else if (existing.status === 'completed' && existing.responseStatus != null) {
            res.setHeader('X-Idempotent-Replay', 'true');
            res.status(existing.responseStatus).json(existing.responseBody);
            return;
          }
        }

        if (!lockRow) {
          [lockRow] = await tryAcquire();
          if (!lockRow) {
            next(new ConflictError('Unable to acquire idempotency lock; please retry'));
            return;
          }
        }
      }

      const lockRowId = lockRow.id;
      let finalized = false;

      const originalJson = res.json.bind(res);
      res.json = ((body: unknown) => {
        if (finalized) {
          return originalJson(body);
        }
        finalized = true;
        const status = res.statusCode || 200;
        const persist =
          status >= 200 && status < 300
            ? db
                .update(mobileIdempotencyKeys)
                .set({
                  status: 'completed',
                  responseStatus: status,
                  responseBody: body,
                  updatedAt: new Date(),
                })
                .where(eq(mobileIdempotencyKeys.id, lockRowId))
            : db.delete(mobileIdempotencyKeys).where(eq(mobileIdempotencyKeys.id, lockRowId));

        void persist
          .catch((err) => {
            getLogger().warn(
              { err, path: normalizedPath, method },
              'Failed to persist mobile idempotency response',
            );
          })
          .finally(() => {
            if (!res.headersSent) {
              originalJson(body);
            }
          });
        return res;
      }) as typeof res.json;

      res.on('close', () => {
        if (!finalized && !res.writableEnded) {
          finalized = true;
          void db
            .delete(mobileIdempotencyKeys)
            .where(eq(mobileIdempotencyKeys.id, lockRowId))
            .catch(() => {});
        }
      });

      next();
    } catch (err) {
      next(err);
    }
  };
}
