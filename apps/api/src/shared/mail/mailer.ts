import tls from 'node:tls';
import nodemailer, { type Transporter } from 'nodemailer';
import { getEnv } from '../../config/env.js';
import { AppError } from '../errors/app-error.js';
import { getLogger } from '../logger/logger.js';

export interface SmtpConfigStatus {
  configured: boolean;
  valid: boolean;
  issues: string[];
  host: string;
  port: number;
  secure: boolean;
  fromAddress: string;
  hasAuth: boolean;
}

function resolveFromAddress(): string {
  const env = getEnv();
  if (env.SMTP_FROM_EMAIL) {
    const name = env.SMTP_FROM_NAME || 'Revotek Elevators';
    return `"${name.replace(/"/g, '')}" <${env.SMTP_FROM_EMAIL}>`;
  }
  if (env.SMTP_FROM) {
    return env.SMTP_FROM;
  }
  if (env.SMTP_USER) {
    const name = env.SMTP_FROM_NAME || 'Revotek Elevators';
    return `"${name.replace(/"/g, '')}" <${env.SMTP_USER}>`;
  }
  return '';
}

export function inspectSmtpConfiguration(): SmtpConfigStatus {
  const env = getEnv();
  const issues: string[] = [];
  const fromAddress = resolveFromAddress();
  const hasAuth = Boolean(env.SMTP_USER && env.SMTP_PASS);

  if (!env.SMTP_HOST) {
    issues.push('SMTP_HOST is not set');
  } else if (env.SMTP_HOST.includes('@')) {
    issues.push('SMTP_HOST appears to be an email address instead of an SMTP hostname');
  }

  if (env.SMTP_PORT === 465 && !env.SMTP_SECURE) {
    issues.push('SMTP_PORT 465 typically requires SMTP_SECURE=true');
  }
  if (env.SMTP_PORT === 587 && env.SMTP_SECURE) {
    issues.push('SMTP_PORT 587 uses STARTTLS and typically requires SMTP_SECURE=false');
  }

  if (env.SMTP_HOST && (!env.SMTP_USER || !env.SMTP_PASS)) {
    issues.push('SMTP_USER or SMTP_PASS is missing');
  }

  if (env.SMTP_HOST && !fromAddress) {
    issues.push('SMTP_FROM_EMAIL (or SMTP_USER) is missing');
  }

  return {
    configured: Boolean(env.SMTP_HOST),
    valid: Boolean(env.SMTP_HOST) && issues.length === 0,
    issues,
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    fromAddress,
    hasAuth,
  };
}

export function isSmtpConfigured(): boolean {
  return inspectSmtpConfiguration().valid;
}

export function validateSmtpStartup(): void {
  const env = getEnv();
  if (env.NODE_ENV === 'test') return;

  const logger = getLogger();
  const status = inspectSmtpConfiguration();

  if (!status.configured) {
    logger.warn('SMTP_HOST is not configured; password reset OTP emails cannot be delivered.');
    return;
  }

  if (!status.valid) {
    logger.warn(
      { host: status.host, port: status.port, secure: status.secure, issues: status.issues },
      'SMTP configuration has validation issues; password reset email delivery may fail.',
    );
    return;
  }

  logger.info(
    { host: status.host, port: status.port, secure: status.secure, fromAddress: status.fromAddress },
    'SMTP email transport configured',
  );
}

function getTrustedCaCertificates(): string[] | undefined {
  const tlsWithSys = tls as typeof tls & {
    getCACertificates?: (type?: 'default' | 'system' | 'bundled' | 'extra') => string[];
  };
  if (typeof tlsWithSys.getCACertificates !== 'function') {
    return undefined;
  }
  try {
    const defaults = tlsWithSys.getCACertificates('default');
    const system = tlsWithSys.getCACertificates('system');
    const combined = Array.from(new Set([...defaults, ...system]));
    return combined.length > 0 ? combined : undefined;
  } catch {
    return undefined;
  }
}

function createSmtpTransporter(): Transporter {
  const env = getEnv();
  const ca = getTrustedCaCertificates();
  return nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    requireTLS: !env.SMTP_SECURE && env.SMTP_PORT === 587,
    ...(ca ? { tls: { ca } } : {}),
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
    auth:
      env.SMTP_USER && env.SMTP_PASS
        ? {
            user: env.SMTP_USER,
            pass: env.SMTP_PASS,
          }
        : undefined,
  });
}

export async function verifySmtpConnection(): Promise<void> {
  const status = inspectSmtpConfiguration();
  if (!status.valid) {
    throw new Error(`Invalid SMTP configuration: ${status.issues.join('; ')}`);
  }
  const transporter = createSmtpTransporter();
  await transporter.verify();
}

export interface MailAttachmentInput {
  filename: string;
  content?: string | Buffer;
  path?: string;
  contentType?: string;
}

export interface MailSendResult {
  messageId: string;
  response: string;
}

export async function sendMailMessage(input: {
  to: string;
  subject: string;
  text: string;
  html: string;
  attachments?: MailAttachmentInput[];
}): Promise<MailSendResult> {
  const logger = getLogger();
  const status = inspectSmtpConfiguration();

  if (!status.valid) {
    logger.error(
      { issues: status.issues },
      'Email delivery aborted because SMTP configuration is missing or invalid',
    );
    throw new AppError({
      statusCode: 503,
      code: 'EMAIL_DELIVERY_UNAVAILABLE',
      message: 'Unable to send verification email right now. Please try again later.',
    });
  }

  const transporter = createSmtpTransporter();

  try {
    const info = await transporter.sendMail({
      from: status.fromAddress,
      to: input.to,
      subject: input.subject,
      text: input.text,
      html: input.html,
      attachments: input.attachments,
    });
    return {
      messageId: info.messageId ?? '',
      response: typeof info.response === 'string' ? info.response : 'accepted',
    };
  } catch (err) {
    const env = getEnv();
    const smtpErr = err as {
      code?: string;
      responseCode?: number;
      command?: string;
      message?: string;
    };
    const rawMessage = smtpErr.message ?? 'Unknown SMTP error';
    const safeMessage = env.SMTP_PASS ? rawMessage.split(env.SMTP_PASS).join('[REDACTED]') : rawMessage;
    logger.error(
      {
        host: status.host,
        port: status.port,
        secure: status.secure,
        smtpCode: smtpErr.code,
        smtpCommand: smtpErr.command,
        smtpResponseCode: smtpErr.responseCode,
        smtpMessage: safeMessage,
      },
      'SMTP email delivery failed',
    );
    throw new AppError({
      statusCode: 503,
      code: 'EMAIL_DELIVERY_FAILED',
      message: 'Unable to send verification email right now. Please try again later.',
    });
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function sendPasswordResetOtpEmail(input: {
  to: string;
  otp: string;
  expiresInMinutes: number;
}): Promise<void> {
  const safeOtp = escapeHtml(input.otp);

  const text = [
    'Hello,',
    '',
    'We received a request to reset your Revotek Elevators ERP account password.',
    '',
    'Your verification OTP is:',
    input.otp,
    '',
    `This OTP is valid for ${input.expiresInMinutes} minutes.`,
    '',
    'For your security:',
    'Do not share this OTP with anyone.',
    'If you did not request this password reset, please ignore this email.',
    '',
    'Regards,',
    'Revotek Elevators',
    'ERP Support Team',
  ].join('\n');

  const html = `
    <div style="font-family:'Segoe UI',Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#F8FAFC;">
      <div style="background:#FFFFFF;border:1px solid #E2E8F0;border-radius:10px;overflow:hidden;">
        <div style="background:#123B70;padding:20px 24px;color:#FFFFFF;">
          <h1 style="margin:0;font-size:18px;font-weight:700;letter-spacing:0.2px;">Revotek Elevators</h1>
          <p style="margin:4px 0 0;font-size:12px;color:#DBEAFE;">Revotek Elevators ERP — Account Security</p>
        </div>
        <div style="padding:24px;color:#111827;">
          <p style="margin:0 0 12px;font-size:14px;line-height:1.6;">Hello,</p>
          <p style="margin:0 0 18px;font-size:14px;line-height:1.6;">
            We received a request to reset your Revotek Elevators ERP account password.
          </p>
          <p style="margin:0 0 8px;font-size:13px;font-weight:600;color:#111827;">Your verification OTP is:</p>
          <div style="margin:0 0 18px;padding:16px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;text-align:center;">
            <span style="font-family:Consolas,Monaco,'Courier New',monospace;font-size:30px;font-weight:700;letter-spacing:8px;color:#123B70;">${safeOtp}</span>
          </div>
          <p style="margin:0 0 16px;font-size:13px;font-weight:600;color:#123B70;">
            This OTP is valid for ${input.expiresInMinutes} minutes.
          </p>
          <div style="padding:12px 14px;background:#F8FAFC;border-left:3px solid #123B70;border-radius:4px;font-size:12px;line-height:1.6;color:#64748B;">
            <strong style="color:#111827;">For your security:</strong><br />
            Do not share this OTP with anyone.<br />
            If you did not request this password reset, please ignore this email.
          </div>
          <p style="margin:20px 0 0;font-size:13px;line-height:1.6;color:#111827;">
            Regards,<br />
            <strong>Revotek Elevators</strong><br />
            <span style="color:#64748B;">ERP Support Team</span>
          </p>
        </div>
      </div>
    </div>
  `;

  await sendMailMessage({
    to: input.to,
    subject: 'Revotek Elevators — Password Reset Verification OTP',
    text,
    html,
  });
}
