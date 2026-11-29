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
  transport: Transport;
  status: 'planned' | 'in_progress' | 'done';
  notes: string | null;
  ai_summary: string | null;
  created_by: { id: number; name: string };
  stops: PlanStop[];
  checklist: { id: number; label: string; done: boolean; done_by: number | null }[];
  totals: { estimated: number; spent: number; stops_done: number; stops: number; end_time: string | null };
  issues: PlanIssue[];
  route: (GeoJSON.LineString & { source: 'osrm' | 'estimate' }) | null;
};

export type PlanListItem = {
  id: number;
  title: string;
  date: string;
  start_time: string;
  status: Plan['status'];
  budget_total: number | null;
  party_size: number;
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
  /** Leave out to use the default for solo (1), couple (2) or group. */
  party_size?: number;
};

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

function savePlan(plan: Plan) {
  queryClient.setQueryData(['plan', plan.id], plan);
  queryClient.invalidateQueries({ queryKey: ['plans'] });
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

export function addMinutes(hhmm: string, delta: number): string {
  const [h, m] = hhmm.split(':').map(Number);
  const t = (((h * 60 + m + delta) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

export function localIsoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
