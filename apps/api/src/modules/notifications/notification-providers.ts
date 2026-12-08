import type { NotificationProviderReadiness } from '@revotek/shared';
import { getEnv } from '../../config/env.js';
import { inspectSmtpConfiguration, sendMailMessage, type MailAttachmentInput } from '../../shared/mail/mailer.js';

export interface ChannelDispatchOutcome {
  ok: boolean;
  status: 'sent' | 'delivered' | 'failed' | 'retrying' | 'cancelled';
  providerName: string;
  providerMessageId?: string;
  providerResponse?: Record<string, unknown>;
  failureReason?: string;
  isPermanentFailure: boolean;
}

export function getProviderReadiness(): NotificationProviderReadiness {
  const env = getEnv();
  const smtp = inspectSmtpConfiguration();

  return {
    smtpConfigured: smtp.valid,
    whatsappConfigured: Boolean(
      env.WHATSAPP_API_URL && env.WHATSAPP_ACCESS_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID,
    ),
    smsConfigured: Boolean(
      (env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_FROM) ||
        (env.SMS_PROVIDER_URL && env.SMS_API_KEY),
    ),
    browserPushConfigured: Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY),
    mobilePushConfigured: Boolean(env.MOBILE_PUSH_WEBHOOK_URL && env.MOBILE_PUSH_API_KEY),
    vapidPublicKey: env.VAPID_PUBLIC_KEY || null,
  };
}

export async function dispatchEmailChannel(params: {
  toEmail: string | null | undefined;
  subject: string;
  text: string;
  html: string;
  attachments?: MailAttachmentInput[];
}): Promise<ChannelDispatchOutcome> {
  if (!params.toEmail) {
    return {
      ok: false,
      status: 'failed',
      providerName: 'smtp',
      failureReason: 'Recipient has no email address.',
      isPermanentFailure: true,
    };
  }

  const smtpStatus = inspectSmtpConfiguration();
  if (!smtpStatus.valid) {
    return {
      ok: false,
      status: 'failed',
      providerName: 'smtp',
      failureReason: `SMTP not configured (${smtpStatus.issues.join('; ') || 'missing credentials'}).`,
      isPermanentFailure: true,
    };
  }

  try {
    const result = await sendMailMessage({
      to: params.toEmail,
      subject: params.subject,
      text: params.text,
      html: params.html,
      attachments: params.attachments,
    });
    return {
      ok: true,
      status: 'sent',
      providerName: 'smtp',
      providerMessageId: result.messageId || undefined,
      providerResponse: { response: result.response },
      isPermanentFailure: false,
    };
  } catch (err) {
    return {
      ok: false,
      status: 'retrying',
      providerName: 'smtp',
      failureReason: err instanceof Error ? err.message : 'SMTP delivery error',
      isPermanentFailure: false,
    };
  }
}

export async function dispatchWhatsAppChannel(params: {
  toPhone: string | null | undefined;
  messageBody: string;
  templateName?: string;
}): Promise<ChannelDispatchOutcome> {
  if (!params.toPhone) {
    return {
      ok: false,
      status: 'failed',
      providerName: 'whatsapp_cloud_api',
      failureReason: 'Recipient has no WhatsApp/phone number.',
      isPermanentFailure: true,
    };
  }

  const env = getEnv();
  if (!env.WHATSAPP_API_URL || !env.WHATSAPP_ACCESS_TOKEN || !env.WHATSAPP_PHONE_NUMBER_ID) {
    return {
      ok: false,
      status: 'failed',
      providerName: 'whatsapp_cloud_api',
      failureReason: 'WhatsApp Business API credentials are not configured in environment.',
      isPermanentFailure: true,
    };
  }

  const normalizedPhone = params.toPhone.replace(/[^\d+]/g, '');
  const endpoint = `${env.WHATSAPP_API_URL.replace(/\/$/, '')}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`;

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: normalizedPhone,
        type: 'text',
        text: { body: params.messageBody.slice(0, 4096) },
      }),
    });
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const permanent = res.status >= 400 && res.status < 500 && res.status !== 429;
      return {
        ok: false,
        status: permanent ? 'failed' : 'retrying',
        providerName: 'whatsapp_cloud_api',
        providerResponse: body,
        failureReason: `WhatsApp API HTTP ${res.status}`,
        isPermanentFailure: permanent,
      };
    }

    const msgArr = Array.isArray(body.messages) ? body.messages : [];
    const firstMsg = (msgArr[0] ?? {}) as { id?: string };
    return {
      ok: true,
      status: 'sent',
      providerName: 'whatsapp_cloud_api',
      providerMessageId: firstMsg.id,
      providerResponse: body,
      isPermanentFailure: false,
    };
  } catch (err) {
    return {
      ok: false,
      status: 'retrying',
      providerName: 'whatsapp_cloud_api',
      failureReason: err instanceof Error ? err.message : 'WhatsApp network failure',
      isPermanentFailure: false,
    };
  }
}

export async function dispatchSmsChannel(params: {
  toPhone: string | null | undefined;
  messageBody: string;
}): Promise<ChannelDispatchOutcome> {
  if (!params.toPhone) {
    return {
      ok: false,
      status: 'failed',
      providerName: 'sms',
      failureReason: 'Recipient has no phone number.',
      isPermanentFailure: true,
    };
  }

  const env = getEnv();
  if (env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_FROM) {
    const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}/Messages.json`;
    const auth = Buffer.from(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`).toString('base64');
    const form = new URLSearchParams({
      To: params.toPhone,
      From: env.TWILIO_FROM,
      Body: params.messageBody.slice(0, 1600),
    });

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
      });
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) {
        const permanent = res.status >= 400 && res.status < 500 && res.status !== 429;
        return {
          ok: false,
          status: permanent ? 'failed' : 'retrying',
          providerName: 'twilio_sms',
          providerResponse: data,
          failureReason: `Twilio SMS HTTP ${res.status}`,
          isPermanentFailure: permanent,
        };
      }
      return {
        ok: true,
        status: 'sent',
        providerName: 'twilio_sms',
        providerMessageId: typeof data.sid === 'string' ? data.sid : undefined,
        providerResponse: data,
        isPermanentFailure: false,
      };
    } catch (err) {
      return {
        ok: false,
        status: 'retrying',
        providerName: 'twilio_sms',
        failureReason: err instanceof Error ? err.message : 'Twilio network error',
        isPermanentFailure: false,
      };
    }
  }

  if (env.SMS_PROVIDER_URL && env.SMS_API_KEY) {
    try {
      const res = await fetch(env.SMS_PROVIDER_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.SMS_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: env.SMS_FROM || 'REVOTEK',
          to: params.toPhone,
          message: params.messageBody.slice(0, 1600),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) {
        const permanent = res.status >= 400 && res.status < 500 && res.status !== 429;
        return {
          ok: false,
          status: permanent ? 'failed' : 'retrying',
          providerName: 'http_sms',
          providerResponse: data,
          failureReason: `SMS gateway HTTP ${res.status}`,
          isPermanentFailure: permanent,
        };
      }
      return {
        ok: true,
        status: 'sent',
        providerName: 'http_sms',
        providerMessageId: typeof data.messageId === 'string' ? data.messageId : undefined,
        providerResponse: data,
        isPermanentFailure: false,
      };
    } catch (err) {
      return {
        ok: false,
        status: 'retrying',
        providerName: 'http_sms',
        failureReason: err instanceof Error ? err.message : 'SMS gateway network error',
        isPermanentFailure: false,
      };
    }
  }

  return {
    ok: false,
    status: 'failed',
    providerName: 'sms',
    failureReason: 'SMS provider credentials are not configured in environment.',
    isPermanentFailure: true,
  };
}

export async function dispatchPushRelayChannel(params: {
  platform: 'browser_push' | 'mobile_push';
  devices: Array<{
    platform?: string | null;
    deviceId?: string | null;
    endpoint: string | null;
    pushToken: string | null;
    p256dh: string | null;
    authKey: string | null;
  }>;
  title: string;
  body: string;
  actionPath: string | null;
  data?: Record<string, unknown>;
}): Promise<ChannelDispatchOutcome> {
  if (params.devices.length === 0) {
    return {
      ok: false,
      status: 'cancelled',
      providerName: params.platform,
      failureReason: 'No active registered push devices for recipient.',
      isPermanentFailure: true,
    };
  }

  const env = getEnv();
  if (params.platform === 'browser_push') {
    if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) {
      return {
        ok: false,
        status: 'failed',
        providerName: 'web_push_vapid',
        failureReason: 'VAPID keys are not configured in environment.',
        isPermanentFailure: true,
      };
    }
    // Real VAPID web-push gateway integration hook when MOBILE_PUSH_WEBHOOK_URL or push relay is configured
    return {
      ok: false,
      status: 'failed',
      providerName: 'web_push_vapid',
      failureReason: 'Web Push VAPID relay endpoint is not enabled without push worker transport.',
      isPermanentFailure: true,
    };
  }

  const allTokens = params.devices.map((d) => d.pushToken).filter((t): t is string => Boolean(t));
  const expoTokens = allTokens.filter(
    (t) => t.startsWith('ExponentPushToken[') || t.startsWith('ExpoPushToken['),
  );
  const nonExpoTokens = allTokens.filter(
    (t) => !t.startsWith('ExponentPushToken[') && !t.startsWith('ExpoPushToken['),
  );

  // Native Expo Push Notification service for Expo React Native Android & iOS tokens
  if (expoTokens.length > 0 && (!env.MOBILE_PUSH_WEBHOOK_URL || nonExpoTokens.length === 0)) {
    try {
      const headers: Record<string, string> = {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      };
      if (env.EXPO_ACCESS_TOKEN) {
        headers.Authorization = `Bearer ${env.EXPO_ACCESS_TOKEN}`;
      }
      const messages = expoTokens.map((to) => ({
        to,
        sound: 'default',
        title: params.title,
        body: params.body,
        data: {
          actionPath: params.actionPath ?? '/notifications',
          ...(params.data ?? {}),
        },
      }));
      const res = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers,
        body: JSON.stringify(messages),
      });
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) {
        return {
          ok: false,
          status: res.status >= 400 && res.status < 500 ? 'failed' : 'retrying',
          providerName: 'expo_push',
          providerResponse: data,
          failureReason: `Expo Push HTTP ${res.status}`,
          isPermanentFailure: res.status >= 400 && res.status < 500,
        };
      }
      const ticketData = Array.isArray(data.data) ? data.data : [];
      const firstId =
        ticketData[0] && typeof (ticketData[0] as Record<string, unknown>).id === 'string'
          ? ((ticketData[0] as Record<string, unknown>).id as string)
          : undefined;
      return {
        ok: true,
        status: 'sent',
        providerName: 'expo_push',
        providerMessageId: firstId,
        providerResponse: data,
        isPermanentFailure: false,
      };
    } catch (err) {
      return {
        ok: false,
        status: 'retrying',
        providerName: 'expo_push',
        failureReason: err instanceof Error ? err.message : 'Expo Push network error',
        isPermanentFailure: false,
      };
    }
  }

  if (!env.MOBILE_PUSH_WEBHOOK_URL || !env.MOBILE_PUSH_API_KEY) {
    return {
      ok: false,
      status: 'failed',
      providerName: 'mobile_push',
      failureReason: 'Mobile Push relay credentials are not configured in environment.',
      isPermanentFailure: true,
    };
  }

  try {
    const res = await fetch(env.MOBILE_PUSH_WEBHOOK_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.MOBILE_PUSH_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        tokens: allTokens,
        platforms: params.devices.map((d) => d.platform ?? 'unknown'),
        title: params.title,
        body: params.body,
        deepLink: params.actionPath ?? '/notifications',
        data: params.data ?? {},
      }),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return {
        ok: false,
        status: res.status >= 400 && res.status < 500 ? 'failed' : 'retrying',
        providerName: 'mobile_push',
        providerResponse: data,
        failureReason: `Mobile Push HTTP ${res.status}`,
        isPermanentFailure: res.status >= 400 && res.status < 500,
      };
    }
    return {
      ok: true,
      status: 'sent',
      providerName: 'mobile_push',
      providerMessageId: typeof data.id === 'string' ? data.id : undefined,
      providerResponse: data,
      isPermanentFailure: false,
    };
  } catch (err) {
    return {
      ok: false,
      status: 'retrying',
      providerName: 'mobile_push',
      failureReason: err instanceof Error ? err.message : 'Mobile Push network error',
      isPermanentFailure: false,
    };
  }
}
