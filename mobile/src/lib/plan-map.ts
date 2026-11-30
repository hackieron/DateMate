/** Shared props and layer specs for the plan route map (native + web). */
import type { PlanRoute } from '@/lib/plans';

export type PlanMapStop = { id: number; n: number; lat: number; lng: number; done: boolean };

export type PlanMapProps = {
  stops: PlanMapStop[];
  route: PlanRoute | null;
  dark: boolean;
  primary: string;
  /** Outline around the route and the color of its arrows: the map's own background. */
  casing: string;
  onSelect?: (stopId: number) => void;
};

export function stopsGeoJSON(stops: PlanMapStop[]): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: stops.map((s) => ({
      type: 'Feature',
      id: s.id,
      geometry: { type: 'Point', coordinates: [s.lng, s.lat] },
      properties: { id: s.id, n: String(s.n), done: s.done },
    })),
  };
}

/** One line per leg, so walking parts can be drawn differently from rides. */
export function routeGeoJSON(route: PlanRoute | null): GeoJSON.FeatureCollection {
  if (!route) return { type: 'FeatureCollection', features: [] };
  const legs = route.legs?.length ? route.legs : [{ mode: 'drive' as const, start: 0, end: route.coordinates.length - 1 }];
  return {
    type: 'FeatureCollection',
    features: legs.map((leg) => ({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: route.coordinates.slice(leg.start, leg.end + 1) },
      properties: { mode: leg.mode },
    })),
  };
}

/** [west, south, east, north] around all stops, padded; null when there are none. */
export function stopsBounds(stops: PlanMapStop[]): [number, number, number, number] | null {
  if (!stops.length) return null;
  const lngs = stops.map((s) => s.lng);
  const lats = stops.map((s) => s.lat);
  const pad = 0.004;
  return [Math.min(...lngs) - pad, Math.min(...lats) - pad, Math.max(...lngs) + pad, Math.max(...lats) + pad];
}

const WALK = ['==', ['get', 'mode'], 'walk'] as unknown as boolean;
const RIDE = ['!=', ['get', 'mode'], 'walk'] as unknown as boolean;

/** Layers drawn bottom to top: outline, ride line, walking dashes, direction arrows, stops. */
export const planLayers = (primary: string, casing: string) => ({
  casing: {
    id: 'route-casing',
    type: 'line' as const,
    layout: { 'line-cap': 'round' as const, 'line-join': 'round' as const },
    paint: { 'line-color': casing, 'line-width': 8, 'line-opacity': 0.9 },
  },
  line: {
    id: 'route-line',
    type: 'line' as const,
    filter: RIDE,
    layout: { 'line-cap': 'round' as const, 'line-join': 'round' as const },
    paint: { 'line-color': primary, 'line-width': 5 },
  },
  walk: {
    id: 'route-walk',
    type: 'line' as const,
    filter: WALK,
    layout: { 'line-cap': 'round' as const, 'line-join': 'round' as const },
    // Dots of the route color: walking reads differently from riding without relying on color.
    paint: { 'line-color': primary, 'line-width': 5, 'line-dasharray': [0.1, 1.8] },
  },
  arrows: {
    id: 'route-arrows',
    type: 'symbol' as const,
    layout: {
      'symbol-placement': 'line' as const,
      'symbol-spacing': 70,
      // A plain '>' is in every map font; fancier arrows (›, →) aren't in OpenFreeMap's glyph sets.
      'text-field': '>',
      'text-font': ['Noto Sans Bold'],
      'text-size': 18,
      'text-keep-upright': false,
      'text-allow-overlap': true,
      'text-ignore-placement': true,
    },
    paint: { 'text-color': casing },
  },
  dots: {
    id: 'stop-dots',
    type: 'circle' as const,
    paint: {
      'circle-radius': 13,
      'circle-color': ['case', ['get', 'done'], '#2E9E5B', primary] as unknown as string,
      'circle-stroke-width': 2,
      'circle-stroke-color': '#ffffff',
    },
  },
  numbers: {
    id: 'stop-numbers',
    type: 'symbol' as const,
    layout: {
      'text-field': ['get', 'n'] as unknown as string,
      'text-font': ['Noto Sans Bold'],
      'text-size': 13,
      'text-allow-overlap': true,
      'icon-allow-overlap': true,
    },
    paint: { 'text-color': '#ffffff' },
  },
});
