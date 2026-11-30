import Echo from 'laravel-echo';
import PusherImport from 'pusher-js';
import { useEffect, useState } from 'react';

import { getApiUrl, getAuthToken } from '@/lib/api';
import { queryClient } from '@/lib/query-client';

// The React Native build of pusher-js exports { Pusher }; the web build exports the class itself.
// The package types only describe the web shape, so TypeScript can't catch this.
const Pusher = (PusherImport as unknown as { Pusher?: typeof PusherImport }).Pusher ?? PusherImport;

/**
 * Live updates over Laravel Reverb (WebSockets, Pusher protocol).
 * If Reverb isn't running the app still works; data refreshes on focus and on a timer instead.
 */
let echo: Echo<'reverb'> | null = null;
let echoToken: string | null = null;
let echoUrl: string | null = null;

function client(): Echo<'reverb'> | null {
  const key = process.env.EXPO_PUBLIC_REVERB_KEY;
  const token = getAuthToken();
  if (!key || !token) return null;

  // Reconnect when the signed-in user or the server address changes.
  if (echo && echoToken === token && echoUrl === getApiUrl()) return echo;
  echo?.disconnect();
  echo = null;

  // Live updates are optional: an error here must never take the app down.
  try {
    const url = new URL(getApiUrl());
    // HTTPS servers (production, Cloudflare tunnel) carry WebSockets on 443 through the proxy;
    // plain-HTTP local dev talks to Reverb directly (8080 unless EXPO_PUBLIC_REVERB_PORT says otherwise).
    const secure = url.protocol === 'https:';
    const port = secure ? 443 : Number(process.env.EXPO_PUBLIC_REVERB_PORT ?? 8080);
    echo = new Echo({
      broadcaster: 'reverb',
      Pusher,
      key,
      wsHost: url.hostname,
      wsPort: port,
      wssPort: port,
      forceTLS: secure,
      enabledTransports: ['ws', 'wss'],
      authEndpoint: `${getApiUrl()}/api/broadcasting/auth`,
      bearerToken: token,
    });
    echoToken = token;
    echoUrl = getApiUrl();
  } catch (e) {
    console.warn('Live updates are unavailable:', e);
  }
  return echo;
}

export function disconnectRealtime() {
  echo?.disconnect();
  echo = null;
  echoToken = null;
}

type PlanChangedEvent = { plan_id: number; by: number; change: 'updated' | 'deleted' };

/** Refreshes plan data whenever the partner (or another device) changes a plan. */
export function usePlanUpdates(userId: number | undefined) {
  useEffect(() => {
    const e = userId ? client() : null;
    if (!e || !userId) return;

    const channel = `user.${userId}`;
    e.private(channel).listen('.plan.changed', (event: PlanChangedEvent) => {
      queryClient.invalidateQueries({ queryKey: ['plans'] });
      queryClient.invalidateQueries({ queryKey: ['circles'] });
      queryClient.invalidateQueries({ queryKey: ['plan', event.plan_id] });
    });
    return () => e.leave(channel);
  }, [userId]);
}

export type Viewer = { id: number; name: string };

/** Who else has this plan open right now. */
export function usePlanViewers(planId: number): Viewer[] {
  const [viewers, setViewers] = useState<Viewer[]>([]);

  useEffect(() => {
    const e = client();
    if (!e) return;

    const channel = `plan.${planId}`;
    e.join(channel)
      .here((users: Viewer[]) => setViewers(users))
      .joining((u: Viewer) => setViewers((cur) => [...cur.filter((v) => v.id !== u.id), u]))
      .leaving((u: Viewer) => setViewers((cur) => cur.filter((v) => v.id !== u.id)));
    return () => {
      e.leave(channel);
      setViewers([]);
    };
  }, [planId]);

  return viewers;
}
