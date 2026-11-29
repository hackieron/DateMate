import Echo from 'laravel-echo';
import Pusher from 'pusher-js';
import { useEffect, useState } from 'react';

import { API_URL, getAuthToken } from '@/lib/api';
import { queryClient } from '@/lib/query-client';

/**
 * Live updates over Laravel Reverb (WebSockets, Pusher protocol).
 * If Reverb isn't running the app still works; data refreshes on focus and on a timer instead.
 */
let echo: Echo<'reverb'> | null = null;
let echoToken: string | null = null;

function client(): Echo<'reverb'> | null {
  const key = process.env.EXPO_PUBLIC_REVERB_KEY;
  const token = getAuthToken();
  if (!key || !token) return null;

  // Reconnect when the signed-in user changes.
  if (echo && echoToken === token) return echo;
  echo?.disconnect();

  const url = new URL(API_URL);
  // Production runs behind HTTPS (wss on 443 via Caddy); local dev talks to Reverb on 8080.
  const secure = url.protocol === 'https:';
  const port = Number(process.env.EXPO_PUBLIC_REVERB_PORT ?? (secure ? 443 : 8080));
  echoToken = token;
  echo = new Echo({
    broadcaster: 'reverb',
    Pusher,
    key,
    wsHost: url.hostname,
    wsPort: port,
    wssPort: port,
    forceTLS: secure,
    enabledTransports: ['ws', 'wss'],
    authEndpoint: `${API_URL}/api/broadcasting/auth`,
    bearerToken: token,
  });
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
