import { useMutation, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api';
import { queryClient } from '@/lib/query-client';
import { useAuth, type User } from '@/stores/auth';

export type Interest = { id: number; slug: string; name: string; emoji: string };
export type InterestCategory = { category: string; interests: Interest[] };
export type PickedInterest = Interest & { weight: number };

export type Diet = 'vegetarian' | 'vegan' | 'halal' | 'no_pork' | 'no_seafood' | 'no_alcohol' | 'no_spicy';
export type Preferences = {
  budget_per_date: number;
  vibe: number;
  setting: 'indoor' | 'outdoor' | 'any';
  transport: 'car' | 'commute' | 'walk';
  max_travel_km: number;
  diet: Diet[];
};

export type Profile = { user: User; interests: PickedInterest[]; preferences: Preferences | null };

export type Invite = { code: string; link: string; expires_at: string };
export type CoupleMember = {
  id: number;
  name: string;
  avatar_url: string | null;
  is_me: boolean;
  interests: (Omit<Interest, 'id'> & { weight: number })[];
};
export type Couple = {
  id: number;
  name: string | null;
  anniversary: string | null;
  complete: boolean;
  members: CoupleMember[];
  shared_interests: Omit<Interest, 'id'>[];
  invite: Invite | null;
};
export type InvitePreview = { inviter: { name: string; avatar_url: string | null }; is_own: boolean; expires_at: string };

const keys = {
  interests: ['interests'] as const,
  profile: ['profile'] as const,
  couple: ['couple'] as const,
};

/** Keeps the signed-in user (onboarded / has_partner flags drive navigation) in sync. */
function setUser(user: User) {
  useAuth.setState({ user });
}

export function useInterestCatalog() {
  return useQuery({
    queryKey: keys.interests,
    queryFn: () => api<{ categories: InterestCategory[] }>('/interests').then((r) => r.categories),
    staleTime: Infinity,
  });
}

export function useProfile() {
  return useQuery({ queryKey: keys.profile, queryFn: () => api<Profile>('/me/profile') });
}

function onProfileSaved(profile: Profile) {
  queryClient.setQueryData(keys.profile, profile);
  queryClient.invalidateQueries({ queryKey: keys.couple });
  setUser(profile.user);
}

export function useSaveInterests() {
  return useMutation({
    mutationFn: (interests: { id: number; weight: number }[]) =>
      api<Profile>('/me/interests', { method: 'PUT', body: { interests } }),
    onSuccess: onProfileSaved,
  });
}

export function useSavePreferences() {
  return useMutation({
    mutationFn: (prefs: Preferences) => api<Profile>('/me/preferences', { method: 'PUT', body: prefs }),
    onSuccess: onProfileSaved,
  });
}

/** Polls while an invite is waiting, so the inviter sees their partner join. */
export function useCouple() {
  return useQuery({
    queryKey: keys.couple,
    queryFn: () => api<{ couple: Couple | null }>('/couple').then((r) => r.couple),
    refetchInterval: (q) => (q.state.data && !q.state.data.complete ? 4000 : false),
    // Keep checking even if the tab/app isn't in front while waiting for a partner.
    refetchIntervalInBackground: true,
  });
}

export async function refreshMe() {
  setUser(await api<User>('/auth/me'));
}

export function useCreateInvite() {
  return useMutation({
    mutationFn: () => api<Invite>('/couple/invites', { method: 'POST' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.couple }),
  });
}

export function useInvitePreview(invite: string | undefined) {
  return useQuery({
    queryKey: ['invite', invite],
    queryFn: () => api<InvitePreview>(`/invites/${encodeURIComponent(invite!)}`),
    enabled: !!invite,
    retry: false,
  });
}

export function useAcceptInvite() {
  return useMutation({
    mutationFn: (invite: string) => api<{ couple: Couple }>('/invites/accept', { body: { invite } }),
    onSuccess: async ({ couple }) => {
      queryClient.setQueryData(keys.couple, couple);
      await refreshMe();
    },
  });
}

export function useLeaveCouple() {
  return useMutation({
    mutationFn: () => api('/couple', { method: 'DELETE' }),
    onSuccess: async () => {
      queryClient.setQueryData(keys.couple, null);
      await refreshMe();
    },
  });
}
