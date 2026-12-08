import Constants from 'expo-constants';
import { Platform } from 'react-native';
import type { AppEnvironment } from '@/types/common';

export interface MobileEnvConfig {
  appName: string;
  appSlug: string;
  appVersion: string;
  appEnv: AppEnvironment;
  apiBaseUrl: string;
  isDevelopment: boolean;
}

function normalizeAppEnv(raw: string | undefined): AppEnvironment {
  const value = raw?.trim().toLowerCase();
  if (value === 'production' || value === 'staging' || value === 'development') {
    return value;
  }
  return 'development';
}

function getDefaultDevApiBaseUrl(): string {
  // Android emulator maps 10.0.2.2 to host machine loopback; iOS simulator & web use localhost.
  if (Platform.OS === 'android') {
    return 'http://10.0.2.2:4000/api/v1';
  }
  return 'http://localhost:4000/api/v1';
}

function sanitizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

export function resolveMobileEnv(): MobileEnvConfig {
  const appEnv = normalizeAppEnv(process.env.EXPO_PUBLIC_APP_ENV);
  const configuredUrl = process.env.EXPO_PUBLIC_API_BASE_URL?.trim();
  const isDevelopment = appEnv === 'development';

  let apiBaseUrl: string;
  if (configuredUrl) {
    apiBaseUrl = sanitizeBaseUrl(configuredUrl);
  } else if (isDevelopment) {
    apiBaseUrl = getDefaultDevApiBaseUrl();
  } else {
    throw new Error(
      'EXPO_PUBLIC_API_BASE_URL must be configured explicitly for staging and production builds.',
    );
  }

  return {
    appName: Constants.expoConfig?.name ?? 'Revotek Employee',
    appSlug: Constants.expoConfig?.slug ?? 'revotek-employee',
    appVersion: Constants.expoConfig?.version ?? '1.0.0',
    appEnv,
    apiBaseUrl,
    isDevelopment,
  };
}

let cachedEnv: MobileEnvConfig | null = null;

export function getMobileEnv(): MobileEnvConfig {
  if (!cachedEnv) {
    cachedEnv = resolveMobileEnv();
  }
  return cachedEnv;
}

export function resetMobileEnvCache(): void {
  cachedEnv = null;
}
