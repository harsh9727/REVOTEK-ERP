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

export type SafeMobileEnvResult =
  | { ok: true; env: MobileEnvConfig }
  | {
      ok: false;
      errorMessage: string;
      appName: string;
      appSlug: string;
      appVersion: string;
      appEnv: AppEnvironment;
      isDevelopment: boolean;
    };

function normalizeAppEnv(raw: string | undefined): AppEnvironment {
  const value = raw?.trim().toLowerCase();
  if (value === 'production' || value === 'staging' || value === 'development') {
    return value;
  }
  return 'development';
}

function getDefaultDevApiBaseUrl(): string {
  // Android emulator maps 10.0.2.2 to host machine loopback; iOS simulator & web use localhost.
  // Physical devices must explicitly set EXPO_PUBLIC_API_BASE_URL to a reachable LAN/tunnel host.
  if (Platform.OS === 'android') {
    return 'http://10.0.2.2:4000/api/v1';
  }
  return 'http://localhost:4000/api/v1';
}

export function validateAndNormalizeApiBaseUrl(
  rawUrl: string,
  appEnv: AppEnvironment,
): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('EXPO_PUBLIC_API_BASE_URL cannot be blank.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(
      'EXPO_PUBLIC_API_BASE_URL must be a valid absolute URL (e.g. https://api.example.com/api/v1).',
    );
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('EXPO_PUBLIC_API_BASE_URL must use http:// or https://.');
  }

  if (!parsed.hostname) {
    throw new Error('EXPO_PUBLIC_API_BASE_URL must include a valid hostname.');
  }

  if (parsed.username || parsed.password) {
    throw new Error(
      'EXPO_PUBLIC_API_BASE_URL must not contain embedded username or password credentials.',
    );
  }

  if (parsed.search || parsed.hash) {
    throw new Error(
      'EXPO_PUBLIC_API_BASE_URL must not contain query parameters or hash fragments.',
    );
  }

  if (appEnv !== 'development' && parsed.protocol !== 'https:') {
    throw new Error(
      `EXPO_PUBLIC_API_BASE_URL must use https:// in ${appEnv} builds.`,
    );
  }

  const normalizedPath = parsed.pathname.replace(/\/+$/, '');
  return `${parsed.origin}${normalizedPath}`;
}

export function resolveMobileEnv(): MobileEnvConfig {
  const appEnv = normalizeAppEnv(process.env.EXPO_PUBLIC_APP_ENV);
  const configuredUrl = process.env.EXPO_PUBLIC_API_BASE_URL?.trim();
  const isDevelopment = appEnv === 'development';

  let apiBaseUrl: string;
  if (configuredUrl) {
    apiBaseUrl = validateAndNormalizeApiBaseUrl(configuredUrl, appEnv);
  } else if (isDevelopment) {
    apiBaseUrl = getDefaultDevApiBaseUrl();
  } else {
    throw new Error(
      'EXPO_PUBLIC_API_BASE_URL must be configured explicitly with an https:// URL for staging and production builds.',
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

export function getMobileEnvSafe(): SafeMobileEnvResult {
  const appEnv = normalizeAppEnv(process.env.EXPO_PUBLIC_APP_ENV);
  try {
    return {
      ok: true,
      env: getMobileEnv(),
    };
  } catch (error) {
    const errorMessage =
      error instanceof Error
        ? error.message
        : 'API environment configuration is invalid or incomplete.';
    return {
      ok: false,
      errorMessage,
      appName: Constants.expoConfig?.name ?? 'Revotek Employee',
      appSlug: Constants.expoConfig?.slug ?? 'revotek-employee',
      appVersion: Constants.expoConfig?.version ?? '1.0.0',
      appEnv,
      isDevelopment: appEnv === 'development',
    };
  }
}

export function resetMobileEnvCache(): void {
  cachedEnv = null;
}
