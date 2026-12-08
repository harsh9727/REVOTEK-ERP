import { Platform } from 'react-native';
import { getMobileEnv } from '@/config/env';

export const API_DEFAULT_TIMEOUT_MS = 15_000;

export function createRequestId(): string {
  const randomPart = Math.random().toString(36).slice(2, 10);
  const timePart = Date.now().toString(36);
  return `mob-${timePart}-${randomPart}`;
}

export function getDefaultApiHeaders(): Record<string, string> {
  const env = getMobileEnv();
  return {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    'X-Client-Platform': Platform.OS,
    'X-Client-App': env.appSlug,
    'X-App-Version': env.appVersion,
  };
}
