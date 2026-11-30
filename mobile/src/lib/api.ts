import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * Where the Laravel API lives. Set EXPO_PUBLIC_API_URL in mobile/.env for a real phone
 * (use your PC's LAN IP, e.g. http://192.168.1.20:8000). Defaults work for emulators.
 */
function defaultApiUrl(): string {
  // The dev server host (your PC) as seen from the device, when running through Expo.
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  if (host && host !== 'localhost') return `http://${host}:8000`;
  return Platform.OS === 'android' ? 'http://10.0.2.2:8000' : 'http://localhost:8000';
}

const clean = (url: string) => url.trim().replace(/\/+$/, '');

/** Address baked into this build (or the dev default). */
export const DEFAULT_API_URL = clean(process.env.EXPO_PUBLIC_API_URL || defaultApiUrl());

// Can be changed at runtime from the server screen (e.g. a new tunnel address); see lib/server.ts.
let apiUrl = DEFAULT_API_URL;

export function getApiUrl(): string {
  return apiUrl;
}

/** Full address for a link from the API: uploads are server-relative, outside pictures are already full. */
export function serverUrl(url: string): string {
  return url.startsWith('/') ? `${apiUrl}${url}` : url;
}

export function setApiUrl(url: string | null) {
  apiUrl = url ? clean(url) : DEFAULT_API_URL;
}

export type ValidationErrors = Record<string, string[]>;

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly errors: ValidationErrors = {},
  ) {
    super(message);
  }

  /** First error message for a field, for showing under an input. */
  field(name: string): string | undefined {
    return this.errors[name]?.[0];
  }
}

/** Long enough for the AI planner, which can try more than one provider. */
const TIMEOUT_MS = 90_000;

let authToken: string | null = null;
let onUnauthorized: (() => void) | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export function setUnauthorizedHandler(handler: () => void) {
  onUnauthorized = handler;
}

export async function api<T>(path: string, options: { method?: string; body?: unknown; keepalive?: boolean } = {}): Promise<T> {
  let response: Response;
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  try {
    response = await fetch(`${apiUrl}/api${path}`, {
      method: options.method ?? (options.body ? 'POST' : 'GET'),
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: abort.signal,
      keepalive: options.keepalive,
    });
  } catch {
    throw new ApiError(
      abort.signal.aborted
        ? 'The server took too long to answer. Check your connection, then try again.'
        : `Can't reach the DateMate server at ${apiUrl}.`,
      0,
    );
  } finally {
    clearTimeout(timer);
  }

  const data = response.status === 204 ? null : await response.json().catch(() => null);

  if (!response.ok) {
    if (response.status === 401 && authToken) onUnauthorized?.();
    throw new ApiError(data?.message ?? `Request failed (${response.status}).`, response.status, data?.errors ?? {});
  }

  return data as T;
}
