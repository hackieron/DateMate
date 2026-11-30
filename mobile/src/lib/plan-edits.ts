import { useMemo } from 'react';
import { AppState } from 'react-native';
import { create } from 'zustand';

import { api, ApiError } from '@/lib/api';
import { addMinutes, planScope, savePlan, type Plan } from '@/lib/plans';
import { queryClient } from '@/lib/query-client';
import { toast } from '@/stores/toast';

/**
 * Edits made by tapping steppers: they show at once and are saved after a short pause, so a run of
 * taps sends one request with the final value. They live outside the screen, so closing a panel
 * doesn't lose them, and they're laid over the plan from the server until it has saved them, so a
 * refetch or live update can't put an old value back.
 */
export type PlanEdit = { start_time?: string; duration_min?: number; party_size?: number };

/** How long after the last tap the change is sent. */
const SAVE_AFTER_MS = 800;

/** `path` is `/plans/{id}` or `/stops/{id}`. Once `sent`, later taps start a new entry. */
type Entry = { key: number; planId: number; path: string; body: PlanEdit; sent: boolean };

const useEdits = create<{ entries: Entry[] }>(() => ({ entries: [] }));
const timers = new Map<number, ReturnType<typeof setTimeout>>();
let lastKey = 0;

const setEntries = (change: (entries: Entry[]) => Entry[]) => useEdits.setState((s) => ({ entries: change(s.entries) }));
const remove = (key: number) => setEntries((all) => all.filter((e) => e.key !== key));

/** Shows the change now and saves it once the taps stop. */
export function editPlan(planId: number, path: string, body: PlanEdit) {
  const waiting = useEdits.getState().entries.find((e) => !e.sent && e.path === path);
  const key = waiting?.key ?? ++lastKey;

  setEntries((all) =>
    waiting
      ? all.map((e) => (e.key === key ? { ...e, body: { ...e.body, ...body } } : e))
      : [...all, { key, planId, path, body, sent: false }],
  );
  clearTimeout(timers.get(key));
  timers.set(key, setTimeout(() => send(key), SAVE_AFTER_MS));
}

function send(key: number) {
  clearTimeout(timers.get(key));
  timers.delete(key);
  const entry = useEdits.getState().entries.find((e) => e.key === key);
  if (!entry || entry.sent) return;

  // The plan or stop may have been removed (or the user signed out) while this waited.
  const plan = queryClient.getQueryData<Plan>(['plan', entry.planId]);
  if (!plan || (entry.path.startsWith('/stops/') && !plan.stops.some((s) => entry.path === `/stops/${s.id}`))) {
    remove(key);
    return;
  }

  setEntries((all) => all.map((e) => (e.key === key ? { ...e, sent: true } : e)));
  // A real mutation, so it gets the "Saving…" pill and failures are reported like any other save.
  queryClient
    .getMutationCache()
    .build(queryClient, {
      scope: planScope(entry.planId),
      // keepalive lets a save that has started finish when the web page is closed.
      mutationFn: () => api<{ plan: Plan }>(entry.path, { method: 'PATCH', body: entry.body, keepalive: true }),
      onSuccess: async ({ plan: saved }) => {
        await savePlan(saved);
        remove(key);
      },
      onError: (error) => {
        // Back to the server's value. The mutation cache already reports everything but 422s.
        remove(key);
        if (error instanceof ApiError && error.status === 422) toast(error.message);
        void queryClient.invalidateQueries({ queryKey: ['plan', entry.planId] });
      },
    })
    .execute(undefined)
    .catch(() => {});
}

/**
 * Sends waiting edits right away: all of them, or one plan's. Call it before any other change to the
 * plan, so an older edit can't arrive afterwards and undo it.
 */
export function flushPlanEdits(planId?: number) {
  for (const e of useEdits.getState().entries) {
    if (!e.sent && (planId === undefined || e.planId === planId)) send(e.key);
  }
}

/** Forgets everything, for sign-out. */
export function clearPlanEdits() {
  timers.forEach(clearTimeout);
  timers.clear();
  useEdits.setState({ entries: [] });
}

// Don't sit on a change while the app goes to the background or the browser tab is hidden or closed.
AppState.addEventListener('change', (state) => {
  if (state !== 'active') flushPlanEdits();
});

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** The plan with `edits` applied, including the end times and estimate that follow from them. */
function withEdits(plan: Plan, edits: Entry[]): Plan {
  let next = plan;
  for (const { path, body } of edits) {
    if (path === `/plans/${plan.id}`) {
      next = { ...next, ...body };
      if (body.party_size !== undefined) {
        const estimated = next.stops.reduce((sum, s) => sum + (s.est_cost ?? 0) * body.party_size!, 0);
        next = { ...next, totals: { ...next.totals, estimated } };
      }
      continue;
    }
    const stops = next.stops.map((s) => {
      if (path !== `/stops/${s.id}`) return s;
      const stop = { ...s, ...body };
      return { ...stop, end_time: addMinutes(stop.start_time, stop.duration_min) };
    });
    // The latest finish. Counted from the start, so a stop running past midnight stays the latest.
    const latest = stops.reduce<(typeof stops)[number] | null>(
      (a, b) => (a && minutes(a.start_time) + a.duration_min >= minutes(b.start_time) + b.duration_min ? a : b),
      null,
    );
    next = { ...next, stops, totals: { ...next.totals, end_time: latest?.end_time ?? null } };
  }
  return next;
}

/** The plan as it should be shown: the server's copy plus edits that aren't saved yet. */
export function usePlanWithEdits(plan: Plan | undefined): Plan | undefined {
  const entries = useEdits((s) => s.entries);
  return useMemo(() => {
    if (!plan) return plan;
    const mine = entries.filter((e) => e.planId === plan.id);
    return mine.length ? withEdits(plan, mine) : plan;
  }, [plan, entries]);
}
