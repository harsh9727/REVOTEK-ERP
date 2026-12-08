import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * Reserved keys for Phase 3B session credentials.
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
