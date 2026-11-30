import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { create } from 'zustand';

import { api, ApiError, DEFAULT_API_URL, setAuthToken, setUnauthorizedHandler } from '@/lib/api';
import { clearPlanEdits } from '@/lib/plan-edits';
import { loadServerUrl, saveServerUrl, testServer, usingCustomServer } from '@/lib/server';
import { queryClient } from '@/lib/query-client';

/** Planning alone, as a couple, or as a group. */
export type Party = 'solo' | 'couple' | 'group';

export type User = {
  id: number;
  name: string;
  email: string;
  email_verified: boolean;
  avatar_url: string | null;
  birthday: string | null;
  has_password: boolean;
  onboarded: boolean;
  /** Linked with a partner. */
  has_partner: boolean;
  /** Who the user usually plans for: the default audience of new plans. */
  mode: Party;
  /** How many circles (groups) they're in. */
  circles_count: number;
};

type AuthResponse = { token: string; user: User };

const TOKEN_KEY = 'datemate.token';
const INVITE_KEY = 'datemate.pendingInvite';

// SecureStore is native-only; fall back to localStorage when running on web.
export const storage = {
  get: (key: string): Promise<string | null> =>
    Platform.OS === 'web' ? Promise.resolve(globalThis.localStorage?.getItem(key) ?? null) : SecureStore.getItemAsync(key),
  set: (key: string, v: string) =>
    Platform.OS === 'web' ? Promise.resolve(globalThis.localStorage?.setItem(key, v)) : SecureStore.setItemAsync(key, v),
  clear: (key: string) =>
    Platform.OS === 'web' ? Promise.resolve(globalThis.localStorage?.removeItem(key)) : SecureStore.deleteItemAsync(key),
};

/** An invite link opened before the user could accept it (signed out, unverified or still onboarding). */
export const pendingInvite = {
  get: () => storage.get(INVITE_KEY),
  set: (invite: string) => storage.set(INVITE_KEY, invite),
  clear: () => storage.clear(INVITE_KEY),
};

type AuthState = {
  /** unreachable: signed in, but the server can't be reached (e.g. the tunnel address changed). */
  status: 'loading' | 'signedOut' | 'signedIn' | 'unreachable';
  user: User | null;
  hydrate: () => Promise<void>;
  register: (input: { name: string; email: string; password: string; password_confirmation: string }) => Promise<void>;
  login: (input: { email: string; password: string }) => Promise<void>;
  verifyEmail: (code: string) => Promise<void>;
  resendCode: () => Promise<void>;
  logout: () => Promise<void>;
};

async function clearSession(set: (s: Partial<AuthState>) => void) {
  // Imported lazily: realtime.ts pulls in pusher-js, which isn't needed until sign-in.
  (await import('@/lib/realtime')).disconnectRealtime();
  setAuthToken(null);
  await storage.clear(TOKEN_KEY);
  clearPlanEdits();
  queryClient.clear();
  set({ status: 'signedOut', user: null });
}

export const useAuth = create<AuthState>((set) => {
  const startSession = async ({ token, user }: AuthResponse) => {
    setAuthToken(token);
    await storage.set(TOKEN_KEY, token);
    set({ status: 'signedIn', user });
  };

  setUnauthorizedHandler(() => void clearSession(set));

  return {
    status: 'loading',
    user: null,

    hydrate: async () => {
      await loadServerUrl();
      const token = await storage.get(TOKEN_KEY);
      if (!token) return set({ status: 'signedOut' });
      setAuthToken(token);
      const me = async () => set({ status: 'signedIn', user: await api<User>('/auth/me') });
      try {
        await me();
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 0)) return clearSession(set);
        // A saved address that stopped answering (like an expired tunnel): go back to the
        // built-in one if that works.
        if (usingCustomServer() && (await testServer(DEFAULT_API_URL))) {
          await saveServerUrl(null);
          try {
            return await me();
          } catch (again) {
            if (!(again instanceof ApiError && again.status === 0)) return clearSession(set);
          }
        }
        // Server down or moved: keep the session and let the user fix the address or sign out.
        set({ status: 'unreachable' });
      }
    },

    register: async (input) => startSession(await api<AuthResponse>('/auth/register', { body: { ...input, device_name: Platform.OS } })),

    login: async (input) => startSession(await api<AuthResponse>('/auth/login', { body: { ...input, device_name: Platform.OS } })),

    verifyEmail: async (code) => set({ user: await api<User>('/auth/email/verify', { body: { code } }) }),

    resendCode: async () => {
      await api('/auth/email/resend', { method: 'POST' });
    },

    logout: async () => {
      // The server may be unreachable (one reason to sign out), so don't wait long for it.
      await Promise.race([api('/auth/logout', { method: 'POST' }).catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
      await clearSession(set);
    },
  };
});
