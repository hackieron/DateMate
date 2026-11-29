import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { DEFAULT_API_URL, getApiUrl, setApiUrl } from '@/lib/api';
import { disconnectRealtime } from '@/lib/realtime';

/**
 * The server address chosen in the app, saved on the device. Lets one APK follow a server
 * whose address changes (like a temporary Cloudflare tunnel) without rebuilding.
 */
const KEY = 'datemate.server';

const store = {
  get: (): Promise<string | null> =>
    Platform.OS === 'web' ? Promise.resolve(globalThis.localStorage?.getItem(KEY) ?? null) : SecureStore.getItemAsync(KEY),
  set: (v: string) => (Platform.OS === 'web' ? Promise.resolve(globalThis.localStorage?.setItem(KEY, v)) : SecureStore.setItemAsync(KEY, v)),
  clear: () => (Platform.OS === 'web' ? Promise.resolve(globalThis.localStorage?.removeItem(KEY)) : SecureStore.deleteItemAsync(KEY)),
};

/** Applies a saved address, if any. Call before the first API request. */
export async function loadServerUrl() {
  setApiUrl(await store.get().catch(() => null));
}

/** "datemate.trycloudflare.com" → "https://datemate.trycloudflare.com" */
export function normalizeServerUrl(input: string): string | null {
  let value = input.trim();
  if (!value) return null;
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`;
  try {
    const url = new URL(value);
    return `${url.protocol}//${url.host}`;
  } catch {
    return null;
  }
}

/** Checks that a DateMate API answers at this address. */
export async function testServer(url: string): Promise<boolean> {
  try {
    const res = await fetch(`${url}/api/ping`, { headers: { Accept: 'application/json' } });
    return res.ok && (await res.json())?.app === 'datemate';
  } catch {
    return false;
  }
}

export async function saveServerUrl(url: string | null) {
  if (url && url !== DEFAULT_API_URL) await store.set(url);
  else await store.clear();
  setApiUrl(url);
  disconnectRealtime();
}

export { DEFAULT_API_URL, getApiUrl };
