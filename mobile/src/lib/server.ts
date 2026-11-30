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

/** A computer on this machine or the local network, which serves plain http in development. */
export function isLocalHost(hostname: string): boolean {
  const h = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  return (
    h === 'localhost' || h === '::1' || h.endsWith('.local') || h.endsWith('.localhost') ||
    /^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h)
  );
}

/**
 * "datemate.trycloudflare.com" → "https://datemate.trycloudflare.com"; "localhost" or
 * "192.168.1.20" → "http://…:8000", the dev API's port, since local servers don't use https.
 */
export function normalizeServerUrl(input: string): string | null {
  let value = input.trim();
  if (!value) return null;
  const typedScheme = /^https?:\/\//i.test(value);
  if (!typedScheme) value = `http://${value}`;
  try {
    const url = new URL(value);
    const local = isLocalHost(url.hostname);
    const protocol = typedScheme ? url.protocol : local ? 'http:' : 'https:';
    const port = url.port ? `:${url.port}` : local && !typedScheme ? ':8000' : '';
    return `${protocol}//${url.hostname}${port}`;
  } catch {
    return null;
  }
}

/** True when a saved address isn't the built-in one. */
export function usingCustomServer(): boolean {
  return getApiUrl() !== DEFAULT_API_URL;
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
