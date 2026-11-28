import type { AuthenticatedUserSummary, ChangePasswordInput, LoginInput } from '@revotek/shared';
import { getEnv } from '../../config/env.js';
import { BadRequestError, UnauthorizedError } from '../../shared/errors/app-error.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import { authRepository } from './auth.repository.js';
import { generateOpaqueToken, hashPassword, hashSessionToken, verifyPassword } from './password.js';

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MINUTES = 15;

export interface LoginResult {
  summary: AuthenticatedUserSummary;
  rawSessionToken: string;
  expiresAt: Date;
}

export const authService = {
  async login(
    input: LoginInput,
    meta: { ipAddress: string | null; userAgent: string | null; requestId: string },
  ): Promise<LoginResult> {
    const env = getEnv();
    const user = await authRepository.findUserByEmail(input.email);

    if (!user) {
      await authRepository.insertLoginEvent({
        userId: null,
        email: input.email,
        eventType: 'login_failed',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        failureReason: 'unknown_email',
        requestId: meta.requestId,
      });
      throw new UnauthorizedError('Invalid email or password');
    }

    if (user.status !== 'active') {
      await authRepository.insertLoginEvent({
        userId: user.id,
        email: user.email,
        eventType: 'login_failed',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        failureReason: `account_${user.status}`,
        requestId: meta.requestId,
      });
      throw new UnauthorizedError('Account is inactive or locked. Contact your administrator.');
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      await authRepository.insertLoginEvent({
        userId: user.id,
        email: user.email,
        eventType: 'login_failed',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        failureReason: 'temporarily_locked',
        requestId: meta.requestId,
      });
      throw new UnauthorizedError('Too many failed attempts. Please try again later.');
    }

    const valid = await verifyPassword(input.password, user.passwordHash);
    if (!valid) {
      const nextAttempts = user.failedLoginAttempts + 1;
      const lockedUntil =
        nextAttempts >= MAX_FAILED_ATTEMPTS
          ? new Date(Date.now() + LOCK_DURATION_MINUTES * 60_000)
          : null;

      await authRepository.recordLoginFailure(user.id, nextAttempts, lockedUntil);
      await authRepository.insertLoginEvent({
        userId: user.id,
        email: user.email,
        eventType: 'login_failed',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        failureReason: 'invalid_password',
        requestId: meta.requestId,
      });
      throw new UnauthorizedError('Invalid email or password');
    }

    await authRepository.recordLoginSuccess(user.id);
    const { roles, permissions } = await authRepository.getUserRolesAndPermissions(user.id);

    const rawSessionToken = generateOpaqueToken(32);
    const tokenHash = hashSessionToken(rawSessionToken);
    const csrfToken = generateOpaqueToken(24);
    const expiresAt = new Date(Date.now() + env.SESSION_TTL_HOURS * 3_600_000);

    await authRepository.createSession({
      userId: user.id,
      tokenHash,
      csrfToken,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      expiresAt,
    });

    await authRepository.insertLoginEvent({
      userId: user.id,
      email: user.email,
      eventType: 'login_success',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });

    await recordAuditEvent({
      actorUserId: user.id,
      action: 'auth.login',
      entityType: 'user',
      entityId: user.id,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    return {
      rawSessionToken,
      expiresAt,
      summary: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        phone: user.phone,
        status: user.status,
        mustChangePassword: user.mustChangePassword,
        lastLoginAt: new Date().toISOString(),
        roles,
        permissions,
        csrfToken,
      },
    };
  },

  async logout(
    sessionId: string,
    userId: string,
    email: string,
    meta: { ipAddress: string | null; userAgent: string | null; requestId: string },
  ): Promise<void> {
    await authRepository.revokeSessionById(sessionId);
    await authRepository.insertLoginEvent({
      userId,
      email,
      eventType: 'logout',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });
    await recordAuditEvent({
      actorUserId: userId,
      action: 'auth.logout',
      entityType: 'session',
      entityId: sessionId,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
  },

  async changePassword(
    userId: string,
    input: ChangePasswordInput,
    meta: { ipAddress: string | null; requestId: string },
  ): Promise<void> {
    const user = await authRepository.findUserById(userId);
    if (!user) {
      throw new UnauthorizedError('User not found');
    }

    const matches = await verifyPassword(input.currentPassword, user.passwordHash);
    if (!matches) {
      throw new BadRequestError('Current password is incorrect');
    }

    const nextHash = await hashPassword(input.newPassword);
    await authRepository.updateUserPassword(userId, nextHash);
    await authRepository.revokeAllUserSessions(userId);

    await recordAuditEvent({
      actorUserId: userId,
      action: 'auth.password_changed',
      entityType: 'user',
      entityId: userId,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
  },
};
