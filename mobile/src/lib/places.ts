import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api';
import type { Bounds, LatLng } from '@/lib/map';
import { queryClient } from '@/lib/query-client';

export type Price = { min: number; max: number; per: 'person' | 'entry' | 'group'; source: string; estimated: boolean };

export type PlaceSummary = {
  id: number;
  name: string;
  category: { key: string; label: string; emoji: string };
  cuisine: string | null;
  setting: 'indoor' | 'outdoor' | 'both';
  lat: number;
  lng: number;
  distance_m: number | null;
  address: string | null;
  city: string | null;
  price: Price | null;
  open_now: boolean | null;
  today_hours: string | null;
  favorite: boolean;
};

export type PlaceDetails = {
  place: PlaceSummary;
  hours: { day: string; hours: string }[] | null;
  hours_raw: string | null;
  phone: string | null;
  website: string | null;
  facts: string[];
  good_for: { slug: string; name: string; emoji: string }[];
  saved_by_me: boolean;
  saved_by_partner: boolean;
  partner_name: string | null;
  my_price_report: number | null;
  price_reports: number;
  osm_url: string;
};

export type Category = { key: string; label: string; emoji: string; setting: string };

export type PlaceFilters = {
  category?: string[];
  setting?: 'indoor' | 'outdoor';
  max_price?: number;
  match?: 'me' | 'couple';
  open_now?: boolean;
  q?: string;
};

function filterParams(f: PlaceFilters): Record<string, string> {
  const p: Record<string, string> = {};
  if (f.category?.length) p.category = f.category.join(',');
  if (f.setting) p.setting = f.setting;
  if (f.max_price) p.max_price = String(f.max_price);
  if (f.match) p.match = f.match;
  if (f.open_now) p.open_at = 'now';
  if (f.q?.trim()) p.q = f.q.trim();
  return p;
}

const qs = (p: Record<string, string>) => new URLSearchParams(p).toString();

/** Rounds coordinates so tiny map nudges reuse the cached result. */
const round = (n: number, d = 3) => Math.round(n * 10 ** d) / 10 ** d;

export const peso = (n: number) => `₱${n.toLocaleString('en-PH')}`;

export function formatPrice(price: Price | null): string | null {
  if (!price) return null;
  if (price.max === 0) return 'Free';
  const range = price.min === price.max ? peso(price.min) : `${peso(price.min)}–${peso(price.max)}`;
  const per = { person: ' / person', entry: ' entry', group: ' for two' }[price.per];
  return `${price.source === 'reports' ? '' : '~'}${range}${per}`;
}

export function formatDistance(m: number | null): string | null {
  if (m === null) return null;
  return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(m < 10_000 ? 1 : 0)} km`;
}

export function useCategories() {
  return useQuery({
    queryKey: ['place-categories'],
    queryFn: () => api<{ categories: Category[] }>('/places/categories').then((r) => r.categories),
    staleTime: Infinity,
  });
}

export function useMapPlaces(bounds: Bounds | null, filters: PlaceFilters) {
  const bbox = bounds?.map((n) => round(n)).join(',');
  return useQuery({
    queryKey: ['places-map', bbox, filters],
    queryFn: () =>
      api<GeoJSON.FeatureCollection & { truncated: boolean }>(`/places/map?${qs({ bbox: bbox!, ...filterParams(filters) })}`),
    enabled: !!bbox,
    placeholderData: keepPreviousData,
  });
}

export function useNearbyPlaces(center: LatLng | null, radiusKm: number, filters: PlaceFilters) {
  const params = center
    ? { lat: String(round(center.lat)), lng: String(round(center.lng)), radius_km: String(round(radiusKm, 1)), limit: '30', ...filterParams(filters) }
    : null;
  return useQuery({
    queryKey: ['places-near', params],
    queryFn: () => api<{ places: PlaceSummary[]; has_more: boolean }>(`/places?${qs(params!)}`),
    enabled: !!params,
    placeholderData: keepPreviousData,
  });
}

export function usePlace(id: number) {
  return useQuery({ queryKey: ['place', id], queryFn: () => api<PlaceDetails>(`/places/${id}`), enabled: id > 0 });
}

export function useFavorites() {
  return useQuery({
    queryKey: ['favorites'],
    queryFn: () =>
      api<{ places: (PlaceSummary & { saved_by_me: boolean; saved_by_partner: boolean })[] }>('/favorites').then((r) => r.places),
  });
}

function refreshAfterPlaceChange(id: number) {
  queryClient.invalidateQueries({ queryKey: ['place', id] });
  queryClient.invalidateQueries({ queryKey: ['favorites'] });
  queryClient.invalidateQueries({ queryKey: ['places-near'] });
}

export function useToggleFavorite(id: number) {
  return useMutation({
    mutationFn: (save: boolean) => api(`/places/${id}/favorite`, { method: save ? 'PUT' : 'DELETE' }),
    onSuccess: () => refreshAfterPlaceChange(id),
  });
}

export function useReportPrice(id: number) {
  return useMutation({
    mutationFn: (amount: number) =>
      api<PlaceDetails>(`/places/${id}/price-report`, { method: 'PUT', body: { amount_per_person: amount } }),
    onSuccess: (data) => {
      queryClient.setQueryData(['place', id], data);
      refreshAfterPlaceChange(id);
    },
  });
}
