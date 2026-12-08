import type {
  AuthenticatedUserSummary,
  ChangePasswordInput,
  ForgotPasswordInput,
  ForgotPasswordResponse,
  LoginInput,
  ResetPasswordInput,
  ResetPasswordResponse,
  VerifyResetOtpInput,
  VerifyResetOtpResponse,
} from '@revotek/shared';
import { getEnv } from '../../config/env.js';
import { BadRequestError, UnauthorizedError } from '../../shared/errors/app-error.js';
import { getLogger } from '../../shared/logger/logger.js';
import { sendPasswordResetOtpEmail } from '../../shared/mail/mailer.js';
import {
  adminSecurityService,
  DEFAULT_SECURITY_POLICY,
} from '../admin/admin-security.service.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import { dispatchDomainEvent } from '../notifications/notification-dispatcher.service.js';
import { authRepository } from './auth.repository.js';
import {
  generateOpaqueToken,
  generateOtpCode,
  hashOtpCode,
  hashPassword,
  hashSessionToken,
  timingSafeHexEquals,
  verifyPassword,
} from './password.js';

const PASSWORD_RESET_GRANT_TTL_MINUTES = 15;
const PASSWORD_RESET_PURPOSE = 'password_reset';
const GENERIC_FORGOT_PASSWORD_MESSAGE =
  'If an account exists with this email, a verification OTP has been sent.';

async function issueAndSendResetOtp(
  email: string,
  meta: { ipAddress: string | null; userAgent: string | null; requestId: string },
  auditAction: 'auth.password_reset_otp_requested' | 'auth.password_reset_otp_resent',
): Promise<ForgotPasswordResponse> {
  const env = getEnv();
  const expiresInMinutes = env.RESET_OTP_EXPIRY_MINUTES;
  const user = await authRepository.findUserByEmail(email);

  if (!user || user.status !== 'active') {
    return {
      message: GENERIC_FORGOT_PASSWORD_MESSAGE,
      expiresInMinutes,
    };
  }

  const otp = generateOtpCode();
  const tokenHash = hashOtpCode(user.email, otp);
  const expiresAt = new Date(Date.now() + expiresInMinutes * 60_000);

  const tokenId = await authRepository.createPasswordResetOtp({
    userId: user.id,
    tokenHash,
    requestedIp: meta.ipAddress,
    expiresAt,
    purpose: PASSWORD_RESET_PURPOSE,
  });

  try {
    await sendPasswordResetOtpEmail({
      to: user.email,
      otp,
      expiresInMinutes,
    });
  } catch (err) {
    // Clean up unsent OTP so no misleading active reset flow remains
    try {
      await authRepository.deletePasswordResetTokenById(tokenId);
    } catch (cleanupErr) {
      getLogger().error(
        { err: cleanupErr, userId: user.id, requestId: meta.requestId },
        'Failed to clean up unsent password reset OTP',
      );
    }

    await recordAuditEvent({
      actorUserId: user.id,
      action: 'auth.password_reset_otp_delivery_failed',
      entityType: 'user',
      entityId: user.id,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    throw err;
  }

  await recordAuditEvent({
    actorUserId: user.id,
    action: auditAction,
    entityType: 'user',
    entityId: user.id,
    ipAddress: meta.ipAddress,
    requestId: meta.requestId,
  });

  return {
    message: GENERIC_FORGOT_PASSWORD_MESSAGE,
    expiresInMinutes,
  };
}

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
      const policy = await adminSecurityService
        .getSecurityPolicy()
        .catch(() => DEFAULT_SECURITY_POLICY);
      const maxAttempts = policy.maxFailedLoginAttempts;
      const lockMinutes = policy.lockoutDurationMinutes;
      const nextAttempts = user.failedLoginAttempts + 1;
      const lockedUntil =
        nextAttempts >= maxAttempts
          ? new Date(Date.now() + lockMinutes * 60_000)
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
      if (lockedUntil) {
        void adminSecurityService
          .recordSecurityEvent({
            eventType: 'account_lockout',
            severity: 'high',
            userId: user.id,
            userEmail: user.email,
            ipAddress: meta.ipAddress,
            description: `Account ${user.email} locked for ${lockMinutes} mins after ${nextAttempts} failed login attempts.`,
            metadata: { attempts: nextAttempts, lockMinutes },
          })
          .catch(() => {});
        void dispatchDomainEvent({
          module: 'system',
          eventType: 'security.account_locked',
          priority: 'critical',
          title: `Account Temporarily Locked: ${user.email}`,
          message: `Account ${user.email} reached ${nextAttempts} failed login attempts and was locked for ${lockMinutes} minutes.`,
          actionPath: '/admin/login-history',
          relatedEntityType: 'user',
          relatedEntityId: user.id,
          requiredPermission: 'users.read',
        }).catch(() => {});
      }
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

    await adminSecurityService.assertPasswordMeetsPolicy(input.newPassword);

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

  async requestPasswordReset(
    input: ForgotPasswordInput,
    meta: { ipAddress: string | null; userAgent: string | null; requestId: string },
  ): Promise<ForgotPasswordResponse> {
    return issueAndSendResetOtp(input.email, meta, 'auth.password_reset_otp_requested');
  },

  async resendPasswordResetOtp(
    input: ForgotPasswordInput,
    meta: { ipAddress: string | null; userAgent: string | null; requestId: string },
  ): Promise<ForgotPasswordResponse> {
    return issueAndSendResetOtp(input.email, meta, 'auth.password_reset_otp_resent');
  },

  async verifyResetOtp(
    input: VerifyResetOtpInput,
    meta: { ipAddress: string | null; requestId: string },
  ): Promise<VerifyResetOtpResponse> {
    const env = getEnv();
    const maxAttempts = env.RESET_OTP_MAX_ATTEMPTS;
    const record = await authRepository.findActivePasswordResetOtpByEmail(
      input.email,
      PASSWORD_RESET_PURPOSE,
    );
    if (!record) {
      throw new BadRequestError('Invalid or expired verification OTP.');
    }

    if (record.attempts >= maxAttempts) {
      await authRepository.recordOtpAttemptFailure(record.tokenId, record.attempts, true);
      throw new BadRequestError(
        'Too many incorrect attempts. Please request a new verification OTP.',
      );
    }

    const candidateHash = hashOtpCode(record.email, input.otp);
    if (!timingSafeHexEquals(candidateHash, record.tokenHash)) {
      const nextAttempts = record.attempts + 1;
      const exhausted = nextAttempts >= maxAttempts;
      await authRepository.recordOtpAttemptFailure(record.tokenId, nextAttempts, exhausted);
      throw new BadRequestError(
        exhausted
          ? 'Too many incorrect attempts. Please request a new verification OTP.'
          : 'Invalid or expired verification OTP.',
      );
    }

    const rawResetToken = generateOpaqueToken(32);
    const grantTokenHash = hashSessionToken(rawResetToken);
    const expiresAt = new Date(Date.now() + PASSWORD_RESET_GRANT_TTL_MINUTES * 60_000);

    const granted = await authRepository.consumeOtpAndCreateResetGrant({
      otpTokenId: record.tokenId,
      userId: record.userId,
      grantTokenHash,
      requestedIp: meta.ipAddress,
      expiresAt,
      purpose: PASSWORD_RESET_PURPOSE,
    });

    if (!granted) {
      throw new BadRequestError('This verification OTP has already been used.');
    }

    await recordAuditEvent({
      actorUserId: record.userId,
      action: 'auth.password_reset_otp_verified',
      entityType: 'user',
      entityId: record.userId,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    return {
      message: 'OTP verified successfully.',
      resetToken: rawResetToken,
    };
  },

  async resetPassword(
    input: ResetPasswordInput,
    meta: { ipAddress: string | null; userAgent: string | null; requestId: string },
  ): Promise<ResetPasswordResponse> {
    const tokenHash = hashSessionToken(input.resetToken);
    const record = await authRepository.findActivePasswordResetToken(
      tokenHash,
      PASSWORD_RESET_PURPOSE,
    );
    if (!record) {
      throw new BadRequestError('This password reset session is invalid or has expired.');
    }

    await adminSecurityService.assertPasswordMeetsPolicy(input.newPassword);

    const nextHash = await hashPassword(input.newPassword);
    const completed = await authRepository.completePasswordReset({
      tokenId: record.tokenId,
      userId: record.userId,
      passwordHash: nextHash,
      purpose: PASSWORD_RESET_PURPOSE,
    });

    if (!completed) {
      throw new BadRequestError('This password reset session has already been used.');
    }

    await authRepository.insertLoginEvent({
      userId: record.userId,
      email: record.email,
      eventType: 'session_revoked',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      failureReason: 'password_reset',
      requestId: meta.requestId,
    });

    await recordAuditEvent({
      actorUserId: record.userId,
      action: 'auth.password_reset_completed',
      entityType: 'user',
      entityId: record.userId,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    return { message: 'Password reset successfully.' };
  },
};
