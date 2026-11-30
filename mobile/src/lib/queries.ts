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
  joined_at: string | null;
  interests: (Omit<Interest, 'id'> & { weight: number })[];
};
/** A couple (2 people) or a circle (`kind: 'group'`, up to `max_members`). */
export type Couple = {
  id: number;
  name: string | null;
  /** A circle's icon. */
  emoji: string | null;
  anniversary: string | null;
  kind: 'couple' | 'group';
  max_members: number;
  /** Who runs a circle (can remove people). */
  owner_id: number;
  is_owner: boolean;
  /** At least two people are in it. */
  linked: boolean;
  /** No room for anyone else. */
  complete: boolean;
  members: CoupleMember[];
  /** Interests at least two people picked, most-picked first. */
  shared_interests: (Omit<Interest, 'id'> & { count: number })[];
  invite: Invite | null;
};
/** A named group. A user can be in many. */
export type Circle = Couple & { kind: 'group'; upcoming_plans?: number };
export type CirclePlan = { id: number; title: string; date: string; start_time: string; party_size: number; created_by: string };

export type InvitePreview = {
  inviter: { name: string; avatar_url: string | null };
  is_own: boolean;
  expires_at: string;
  kind: 'couple' | 'group';
  /** A circle's name and icon. */
  name: string | null;
  emoji: string | null;
  member_count: number;
  already_member: boolean;
};

const keys = {
  interests: ['interests'] as const,
  profile: ['profile'] as const,
  couple: ['couple'] as const,
  circles: ['circles'] as const,
  circle: (id: number) => ['circles', id] as const,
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

/** The partner link. Polls while an invite is open, so the inviter sees their partner join. */
export function useCouple() {
  return useQuery({
    queryKey: keys.couple,
    queryFn: () => api<{ couple: Couple | null }>('/couple').then((r) => r.couple),
    refetchInterval: (q) => (q.state.data?.invite ? 4000 : false),
    // Keep checking even if the tab/app isn't in front while waiting for a partner.
    refetchIntervalInBackground: true,
  });
}

/** Every circle the user is in, newest joined first. */
export function useCircles() {
  return useQuery({
    queryKey: keys.circles,
    queryFn: () => api<{ circles: Circle[]; max_circles: number }>('/circles'),
  });
}

/** One circle and its upcoming plans. Checks for new members now and then. */
export function useCircle(id: number) {
  return useQuery({
    queryKey: keys.circle(id),
    queryFn: () => api<{ circle: Circle; plans: CirclePlan[] }>(`/circles/${id}`),
    enabled: Number.isFinite(id),
    refetchInterval: 15000,
  });
}

function onCircleChanged(circle?: Circle) {
  if (circle) queryClient.setQueryData(keys.circle(circle.id), (old: { plans: CirclePlan[] } | undefined) => ({ plans: [], ...old, circle }));
  queryClient.invalidateQueries({ queryKey: keys.circles });
  void refreshMe();
}

export function useCreateCircle() {
  return useMutation({
    mutationFn: (body: { name: string; emoji: string | null }) => api<{ circle: Circle }>('/circles', { body }),
    onSuccess: ({ circle }) => onCircleChanged(circle),
  });
}

export function useUpdateCircle(id: number) {
  return useMutation({
    mutationFn: (body: { name?: string; emoji?: string | null }) => api<{ circle: Circle }>(`/circles/${id}`, { method: 'PATCH', body }),
    onSuccess: ({ circle }) => onCircleChanged(circle),
  });
}

/** A new code for a circle; the old one stops working. */
export function useCircleInvite(id: number) {
  return useMutation({
    mutationFn: () => api<Invite>(`/circles/${id}/invites`, { method: 'POST' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.circle(id) }),
  });
}

export function useLeaveCircle(id: number) {
  return useMutation({
    mutationFn: () => api(`/circles/${id}/members/me`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: keys.circle(id) });
      // Its plans leave the lists too.
      queryClient.invalidateQueries({ queryKey: ['plans'] });
      onCircleChanged();
    },
  });
}

/** The circle's owner removes someone. */
export function useRemoveFromCircle(id: number) {
  return useMutation({
    mutationFn: (userId: number) => api<{ circle: Circle }>(`/circles/${id}/members/${userId}`, { method: 'DELETE' }),
    onSuccess: ({ circle }) => onCircleChanged(circle),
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

/** Joins a partner or a circle, whichever the code belongs to. */
export function useAcceptInvite() {
  return useMutation({
    mutationFn: (invite: string) =>
      api<{ kind: 'couple'; couple: Couple } | { kind: 'group'; circle: Circle }>('/invites/accept', { body: { invite } }),
    onSuccess: async (result) => {
      if (result.kind === 'couple') queryClient.setQueryData(keys.couple, result.couple);
      else onCircleChanged(result.circle);
      queryClient.invalidateQueries({ queryKey: ['plans'] });
      await refreshMe();
    },
  });
}

/** Who the user usually plans for: the default for new plans. Each plan still picks its own. */
export function useSetMode() {
  return useMutation({
    mutationFn: (mode: Party) => api<{ user: User }>('/me/mode', { method: 'PUT', body: { mode } }),
    onSuccess: ({ user }) => {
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
