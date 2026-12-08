import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * Reserved keys for mobile session credentials.
 * Tokens must only live inside OS hardware-backed keystore/keychain via SecureStore.
 * Never store credentials in AsyncStorage or plaintext logs.
 */
export const SECURE_STORAGE_KEYS = {
  accessToken: 'revotek_mobile_access_token',
  refreshToken: 'revotek_mobile_refresh_token',
  deviceId: 'revotek_mobile_device_id',
} as const;

export type SecureStorageKey =
  (typeof SECURE_STORAGE_KEYS)[keyof typeof SECURE_STORAGE_KEYS];

// Web preview falls back to non-persistent memory so tokens never touch browser localStorage.
const webEphemeralMemoryStore = new Map<string, string>();

const DEFAULT_STORE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

export interface SecureStorageAdapter {
  getItem(key: SecureStorageKey | string): Promise<string | null>;
  setItem(key: SecureStorageKey | string, value: string): Promise<boolean>;
  deleteItem(key: SecureStorageKey | string): Promise<boolean>;
}

export const secureStorage: SecureStorageAdapter = {
  async getItem(key: SecureStorageKey | string): Promise<string | null> {
    if (!key) {
      return null;
    }
    try {
      if (Platform.OS === 'web') {
        return webEphemeralMemoryStore.get(key) ?? null;
      }
      return await SecureStore.getItemAsync(key, DEFAULT_STORE_OPTIONS);
    } catch {
      // Never log stored key names/values; fail safely as missing item.
      return null;
    }
  },

  async setItem(
    key: SecureStorageKey | string,
    value: string,
  ): Promise<boolean> {
    if (!key) {
      return false;
    }
    try {
      if (Platform.OS === 'web') {
        webEphemeralMemoryStore.set(key, value);
        return true;
      }
      await SecureStore.setItemAsync(key, value, DEFAULT_STORE_OPTIONS);
      return true;
    } catch {
      return false;
    }
  },

  async deleteItem(key: SecureStorageKey | string): Promise<boolean> {
    if (!key) {
      return false;
    }
    try {
      if (Platform.OS === 'web') {
        return webEphemeralMemoryStore.delete(key);
      }
      await SecureStore.deleteItemAsync(key, DEFAULT_STORE_OPTIONS);
      return true;
    } catch {
      return false;
    }
  },
};

export async function getAccessToken(): Promise<string | null> {
  const token = await secureStorage.getItem(SECURE_STORAGE_KEYS.accessToken);
  const trimmed = token?.trim();
  return trimmed ? trimmed : null;
}

export async function getRefreshToken(): Promise<string | null> {
  const token = await secureStorage.getItem(SECURE_STORAGE_KEYS.refreshToken);
  const trimmed = token?.trim();
  return trimmed ? trimmed : null;
}

/**
 * Persists both access and refresh tokens cleanly. If writing the refresh token fails
 * after saving the access token, rolls back the access token so no partial session remains.
 */
export async function saveTokens(
  accessToken: string,
  refreshToken: string,
): Promise<boolean> {
  const normalizedAccess = typeof accessToken === 'string' ? accessToken.trim() : '';
  const normalizedRefresh = typeof refreshToken === 'string' ? refreshToken.trim() : '';

  if (!normalizedAccess || !normalizedRefresh) {
    return false;
  }

  const accessSaved = await secureStorage.setItem(
    SECURE_STORAGE_KEYS.accessToken,
    normalizedAccess,
  );
  if (!accessSaved) {
    return false;
  }

  const refreshSaved = await secureStorage.setItem(
    SECURE_STORAGE_KEYS.refreshToken,
    normalizedRefresh,
  );
  if (!refreshSaved) {
    await secureStorage.deleteItem(SECURE_STORAGE_KEYS.accessToken);
    return false;
  }

  return true;
}

export async function clearTokens(): Promise<void> {
  await Promise.allSettled([
    secureStorage.deleteItem(SECURE_STORAGE_KEYS.accessToken),
    secureStorage.deleteItem(SECURE_STORAGE_KEYS.refreshToken),
  ]);
}

export async function hasStoredSession(): Promise<boolean> {
  const [accessToken, refreshToken] = await Promise.all([
    getAccessToken(),
    getRefreshToken(),
  ]);
  return Boolean(accessToken || refreshToken);
}

function generateDeviceIdentifier(): string {
  const cryptoUuid = globalThis.crypto?.randomUUID?.();
  if (cryptoUuid) {
    return `rev-mob-${cryptoUuid}`;
  }
  const timePart = Date.now().toString(36);
  const randA = Math.random().toString(36).slice(2, 10);
  const randB = Math.random().toString(36).slice(2, 10);
  return `rev-mob-${timePart}-${randA}${randB}`;
}

export async function getOrCreateDeviceId(): Promise<string> {
  const existing = await secureStorage.getItem(SECURE_STORAGE_KEYS.deviceId);
  const trimmed = existing?.trim();
  if (trimmed) {
    return trimmed;
  }
  const generated = generateDeviceIdentifier();
  await secureStorage.setItem(SECURE_STORAGE_KEYS.deviceId, generated);
  return generated;
}
