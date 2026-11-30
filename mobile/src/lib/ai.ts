import { useMutation, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api';
import { planScope, putPlan, type PartyType, type Plan } from '@/lib/plans';
import { queryClient } from '@/lib/query-client';

export type AiResult = { plan: Plan; planner: 'gemini' | 'groq' | 'rules'; note: string | null };

export type TweakAction = 'swap' | 'cheaper' | 'closer' | 'romantic' | 'indoor' | 'outdoor';

export type GenerateOptions = {
  lat: number;
  lng: number;
  stops: number;
  vibe: number;
  setting?: 'indoor' | 'outdoor';
  radius_km?: number;
  /** Who it's for, picked in the planner. Only the plan's creator can change it. */
  party_type?: PartyType;
  group_id?: number | null;
  party_size?: number;
};

/** Popular date areas, so planning works without location permission. */
export const AREAS = [
  { key: 'bgc', label: 'BGC', lat: 14.5509, lng: 121.0503 },
  { key: 'makati', label: 'Makati', lat: 14.5526, lng: 121.0216 },
  { key: 'ortigas', label: 'Ortigas / Kapitolyo', lat: 14.5733, lng: 121.061 },
  { key: 'qc', label: 'QC (Maginhawa)', lat: 14.646, lng: 121.059 },
  { key: 'manila', label: 'Intramuros / Manila Bay', lat: 14.5896, lng: 120.9747 },
  { key: 'tagaytay', label: 'Tagaytay', lat: 14.1153, lng: 120.9621 },
  { key: 'cebu', label: 'Cebu IT Park', lat: 10.3305, lng: 123.9058 },
  { key: 'davao', label: 'Davao', lat: 7.0731, lng: 125.6128 },
] as const;

export function useAiUsage() {
  return useQuery({
    queryKey: ['ai-usage'],
    queryFn: () => api<{ ai_enabled: boolean; plans_left: number; tweaks_left: number }>('/ai/usage'),
  });
}

async function onAiResult(result: AiResult) {
  await putPlan(result.plan);
  queryClient.invalidateQueries({ queryKey: ['plans'] });
  queryClient.invalidateQueries({ queryKey: ['ai-usage'] });
}

export function useGeneratePlan(planId: number) {
  return useMutation({
    scope: planScope(planId),
    mutationFn: (options: GenerateOptions) => api<AiResult>(`/plans/${planId}/generate`, { body: options }),
    onSuccess: onAiResult,
  });
}

export function useTweakStop(planId: number) {
  return useMutation({
    scope: planScope(planId),
    mutationFn: ({ stopId, action }: { stopId: number; action: TweakAction }) =>
      api<AiResult>(`/stops/${stopId}/tweak`, { body: { action } }),
    onSuccess: onAiResult,
  });
}

export const plannerLabel = (planner: AiResult['planner']) =>
  planner === 'rules' ? "DateMate's built-in planner" : planner === 'gemini' ? 'AI (Gemini)' : 'AI (Groq)';
