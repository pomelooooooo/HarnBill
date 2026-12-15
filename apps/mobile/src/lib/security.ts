import { Platform } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';

const memoryPinFallback = new Map<string, string>();

function pinStorageKey(userId: string): string {
  const safeId = userId.replace(/[^a-zA-Z0-9._-]/g, '_');
  return `harnbill_pin_v1_${safeId}`;
}

/**
 * Deterministic salted hash for 6-digit PINs across iOS/Android/Web runtimes.
 */
export function computePinDigest(pin: string, userId = 'default'): string {
  const input = `harnbill::${userId}::${pin}::tino2026`;
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const hex1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const hex2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${hex1}${hex2}`;
}

async function readSecureItem(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    return memoryPinFallback.get(key) ?? null;
  }
  try {
    const available = await SecureStore.isAvailableAsync();
    if (!available) {
      return memoryPinFallback.get(key) ?? null;
    }
    return await SecureStore.getItemAsync(key);
  } catch {
    return memoryPinFallback.get(key) ?? null;
  }
}

async function writeSecureItem(key: string, value: string): Promise<void> {
  memoryPinFallback.set(key, value);
  if (Platform.OS === 'web') return;
  try {
    const available = await SecureStore.isAvailableAsync();
    if (available) {
      await SecureStore.setItemAsync(key, value);
    }
  } catch {
    // Fallback already stored in memoryPinFallback
  }
}

async function deleteSecureItem(key: string): Promise<void> {
  memoryPinFallback.delete(key);
  if (Platform.OS === 'web') return;
  try {
    const available = await SecureStore.isAvailableAsync();
    if (available) {
      await SecureStore.deleteItemAsync(key);
    }
  } catch {
    // Ignore
  }
}

export async function savePinHash(
  pin: string,
  userId = 'default',
): Promise<string> {
  const hash = computePinDigest(pin, userId);
  await writeSecureItem(pinStorageKey(userId), hash);
  return hash;
}

export async function verifyPin(
  pin: string,
  userId = 'default',
): Promise<boolean> {
  const stored = await readSecureItem(pinStorageKey(userId));
  if (!stored) return false;
  return stored === computePinDigest(pin, userId);
}

export async function hasPin(userId = 'default'): Promise<boolean> {
  const stored = await readSecureItem(pinStorageKey(userId));
  return Boolean(stored);
}

export async function clearPin(userId = 'default'): Promise<void> {
  await deleteSecureItem(pinStorageKey(userId));
}

export interface BiometricAuthResult {
  success: boolean;
  supported: boolean;
  error?: string;
}

export async function authenticateWithBiometrics(
  promptMessage = 'สแกนใบหน้าหรือลายนิ้วมือเพื่อปลดล็อก HarnBill',
): Promise<BiometricAuthResult> {
  try {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    const isEnrolled = await LocalAuthentication.isEnrolledAsync();
    if (!hasHardware || !isEnrolled) {
      return {
        success: false,
        supported: false,
        error: 'อุปกรณ์นี้ยังไม่ได้เปิดใช้งาน Face ID / ลายนิ้วมือ',
      };
    }

    const result = await LocalAuthentication.authenticateAsync({
      promptMessage,
      cancelLabel: 'ใช้รหัส PIN',
      disableDeviceFallback: false,
    });

    if (result.success) {
      return { success: true, supported: true };
    }
    return {
      success: false,
      supported: true,
      error: result.error,
    };
  } catch {
    return {
      success: false,
      supported: false,
      error: 'ไม่สามารถเรียกใช้ระบบสแกนชีวมิติได้',
    };
  }
}
