import { useMutation, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api';
import { queryClient } from '@/lib/query-client';
import { useAuth, type Party, type User } from '@/stores/auth';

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
  /** Who the user plans for while not linked with anyone. */
  party?: Party;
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
/** A couple (2 people) or a group (up to `max_members`). */
export type Couple = {
  id: number;
  name: string | null;
  anniversary: string | null;
  kind: 'couple' | 'group';
  max_members: number;
  /** At least two people are in it. */
  linked: boolean;
  /** No room for anyone else. */
  complete: boolean;
  members: CoupleMember[];
  /** Interests at least two people picked, most-picked first. */
  shared_interests: (Omit<Interest, 'id'> & { count: number })[];
  invite: Invite | null;
};
export type InvitePreview = {
  inviter: { name: string; avatar_url: string | null };
  is_own: boolean;
  expires_at: string;
  kind: 'couple' | 'group';
  member_count: number;
};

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

/** Polls while an invite is open, so people see others join. */
export function useCouple() {
  return useQuery({
    queryKey: keys.couple,
    queryFn: () => api<{ couple: Couple | null }>('/couple').then((r) => r.couple),
    // Fast while waiting for the first person, slower while a group's invite stays open.
    refetchInterval: (q) => (q.state.data?.invite ? (q.state.data.linked ? 15000 : 4000) : false),
    // Keep checking even if the tab/app isn't in front while waiting for people to join.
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

/** Switches between planning solo, as a couple or as a group. */
export function useSetMode() {
  return useMutation({
    mutationFn: (mode: Party) => api<{ user: User; couple: Couple | null }>('/me/mode', { method: 'PUT', body: { mode } }),
    onSuccess: ({ user, couple }) => {
      queryClient.setQueryData(keys.couple, couple);
      queryClient.invalidateQueries({ queryKey: keys.profile });
      setUser(user);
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
