import { useMutation, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api';
import type { PlaceSummary } from '@/lib/places';
import { queryClient } from '@/lib/query-client';

export type Transport = 'car' | 'commute' | 'walk';

export type PlanStop = {
  id: number;
  position: number;
  name: string;
  place: PlaceSummary | null;
  start_time: string;
  end_time: string;
  duration_min: number;
  est_cost: number | null;
  travel_min: number | null;
  travel_m: number | null;
  notes: string | null;
  ai_reason: string | null;
  completed_at: string | null;
  completed_by: number | null;
  spent_total: number | null;
};

export type PlanIssue = {
  type: 'tight' | 'gap' | 'closed' | 'closes_early' | 'over_budget' | 'no_meal';
  severity: 'warning' | 'info';
  stop_id: number | null;
  message: string;
  fix:
    | { action: 'set_start'; stop_id: number; start_time: string }
    | { action: 'auto_schedule' }
    | { action: 'add_food' }
    | null;
};

export type Plan = {
  id: number;
  title: string;
  date: string;
  start_time: string;
  budget_total: number | null;
  /** How many people go. Totals and budgets cover all of them. */
  party_size: number;
  /** Who it's for. Only its creator can change it. */
  party: PlanParty;
  can_change_party: boolean;
  transport: Transport;
  status: 'planned' | 'in_progress' | 'done';
  notes: string | null;
  ai_summary: string | null;
  created_by: { id: number; name: string };
  stops: PlanStop[];
  checklist: { id: number; label: string; done: boolean; done_by: number | null }[];
  totals: { estimated: number; spent: number; stops_done: number; stops: number; end_time: string | null };
  issues: PlanIssue[];
  route: PlanRoute | null;
};

/** One part of the trip between two stops. `start`/`end` index into the route line's coordinates. */
export type RouteLeg = {
  from_stop: number;
  to_stop: number;
  mode: 'drive' | 'walk';
  minutes: number;
  meters: number;
  /** ors/osrm follow real streets; estimate is a straight line. */
  source: 'ors' | 'osrm' | 'estimate';
  start: number;
  end: number;
  steps: { text: string; meters: number }[];
};

/** The line through every stop. `legs` is missing from older servers. */
export type PlanRoute = GeoJSON.LineString & {
  source: RouteLeg['source'];
  legs?: RouteLeg[];
  /** Why some legs are straight lines (no_key, bad_key, quota, unavailable, no_route), with a sentence to show. */
  problem?: string | null;
  problem_text?: string | null;
};

export type PlanListItem = {
  id: number;
  title: string;
  date: string;
  start_time: string;
  status: Plan['status'];
  budget_total: number | null;
  party_size: number;
  party: PlanParty;
  stops: number;
  stops_done: number;
  created_by: string;
  /** From one of the plan's spots, for its picture. `url` is null when that spot has no photo. */
  cover: { category: string; url: string | null; credit: string | null } | null;
};

/** How a plan shows on the calendar. A date that has gone by without being finished is "past". */
export type PlanKind = 'planned' | 'done' | 'past';

export function planKind(plan: Pick<PlanListItem, 'date' | 'status'>, today: string): PlanKind {
  if (plan.status === 'done') return 'done';
  return plan.date >= today ? 'planned' : 'past';
}

export type NewPlan = {
  title: string;
  date: string;
  start_time: string;
  budget_total: number | null;
  transport: Transport;
  /** Leave out to use the default for the audience: solo 1, couple 2, a circle its size. */
  party_size?: number;
  party_type?: PartyType;
  group_id?: number | null;
};

/** Who a plan is for: just its creator, them and their partner, or one circle. */
export type PartyType = 'solo' | 'couple' | 'group';
export type PlanParty = { type: PartyType; group: { id: number; name: string | null; emoji: string | null } | null };

/** "Just you", "With Ben", "🎤 Barkada". */
export function audienceLabel(party: PlanParty, partnerName?: string | null) {
  if (party.type === 'solo') return 'Just you';
  if (party.type === 'group') return party.group ? `${party.group.emoji ?? '👥'} ${party.group.name ?? 'Circle'}` : 'A circle you left';
  return partnerName ? `With ${partnerName}` : 'Couple';
}

export const MAX_PARTY = 20;

/** Who a total covers: "for you", "for two", "for 5". */
export function partyLabel(size: number) {
  return size <= 1 ? 'for you' : size === 2 ? 'for two' : `for ${size}`;
}

/** Only the next few upcoming plans and the latest past ones. */
export function usePlans() {
  return useQuery({
    queryKey: ['plans'],
    queryFn: () => api<{ upcoming: PlanListItem[]; past: PlanListItem[] }>('/plans'),
  });
}

/** The plans dated from `from` to `to`, both included. The server allows a year at most. */
export function usePlansInRange(from: string, to: string) {
  return useQuery({
    // Starts with 'plans', so plan edits and live updates refresh it too.
    queryKey: ['plans', 'range', from, to],
    queryFn: () => api<{ plans: PlanListItem[]; truncated: boolean }>(`/plans?from=${from}&to=${to}`),
  });
}

export function usePlan(id: number) {
  return useQuery({
    queryKey: ['plan', id],
    queryFn: () => api<{ plan: Plan }>(`/plans/${id}`).then((r) => r.plan),
    // Safety net when live updates aren't connected.
    refetchInterval: 20_000,
  });
}

/** One plan's saves go to the server one at a time, in the order they were made. */
export const planScope = (planId: number) => ({ id: `plan-${planId}` });

/** Stores a plan the server just returned. */
export async function putPlan(plan: Plan) {
  const filter = { queryKey: ['plan', plan.id], exact: true };
  // A reload that began before this save could answer later with the old values.
  const reloading = queryClient.isFetching(filter) > 0;
  if (reloading) await queryClient.cancelQueries(filter);
  queryClient.setQueryData(['plan', plan.id], plan);
  // Ask again, in case that reload was for someone else's change.
  if (reloading) void queryClient.invalidateQueries(filter);
}

export async function savePlan(plan: Plan) {
  await putPlan(plan);
  queryClient.invalidateQueries({ queryKey: ['plans'] });
  // Circle pages list their upcoming plans.
  queryClient.invalidateQueries({ queryKey: ['circles'] });
}

export function useCreatePlan() {
  return useMutation({
    mutationFn: (data: NewPlan) => api<{ plan: Plan }>('/plans', { body: data }).then((r) => r.plan),
    onSuccess: savePlan,
  });
}

/** Any plan edit: every endpoint returns the fresh plan. */
export function usePlanAction(planId: number) {
  return useMutation({
    scope: planScope(planId),
    mutationFn: ({ path, method = 'POST', body }: { path: string; method?: string; body?: unknown }) =>
      api<{ plan: Plan }>(path, { method, body }).then((r) => r.plan),
    onSuccess: savePlan,
    // Not returned: waiting for the reload would keep spinners going after the save has already failed.
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: ['plan', planId] });
    },
  });
}

export function useDeletePlan() {
  return useMutation({
    mutationFn: (id: number) => api(`/plans/${id}`, { method: 'DELETE' }),
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: ['plan', id] });
      queryClient.invalidateQueries({ queryKey: ['plans'] });
      queryClient.invalidateQueries({ queryKey: ['circles'] });
    },
  });
}

/** "18:30" → "6:30 PM" */
export function formatTime(hhmm: string | null): string {
  if (!hhmm) return '';
  const [h, m] = hhmm.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/** "2026-12-05" → "Sat, Dec 5" */
export function formatDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric' });
}

/**
 * Reads a typed time as "HH:MM", or null if it isn't one: "7", "730pm", "7:30 PM", "19:30".
 * Without AM or PM, 1 to 12 keeps the half of the day that `current` is in.
 */
export function parseTime(typed: string, current: string): string | null {
  const match = typed.replace(/\s/g, '').toLowerCase().match(/^(\d{1,2})(?:[:.h]?(\d{2}))?(?:([ap])\.?(?:m\.?)?)?$/);
  if (!match) return null;
  const [, hours, mins = '00', half] = match;
  let h = Number(hours);
  if (Number(mins) > 59) return null;

  if (half) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (half === 'p' ? 12 : 0);
  } else if (h >= 1 && h <= 12 && !hours.startsWith('0')) {
    h = (h % 12) + (Number(current.slice(0, 2)) >= 12 ? 12 : 0);
  } else if (h > 23) {
    return null;
  }
  return `${String(h).padStart(2, '0')}:${mins}`;
}

export function addMinutes(hhmm: string, delta: number): string {
  const [h, m] = hhmm.split(':').map(Number);
  const t = (((h * 60 + m + delta) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

export function localIsoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
