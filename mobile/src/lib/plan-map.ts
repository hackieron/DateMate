/** Shared props and layer specs for the plan route map (native + web). */
import type { PlanRoute } from '@/lib/plans';

export type PlanMapStop = { id: number; n: number; lat: number; lng: number; done: boolean };

/** [west, south, east, north] */
export type Bounds = [number, number, number, number];

/** You on the map, and the way ahead of you when there is one. */
export type PlanMapLive = {
  me: { lat: number; lng: number; name: string; avatarUrl: string | null };
  ahead: { coordinates: number[][]; mode: 'drive' | 'walk' } | null;
};

export type PlanMapProps = {
  stops: PlanMapStop[];
  route: PlanRoute | null;
  live: PlanMapLive | null;
  /** What the camera should show. It only moves when `key` changes, so it can be panned freely. */
  view: { key: string; bounds: Bounds | null };
  /** How much of each edge the panels over the map take, so the camera frames what's left. */
  padding: { top: number; right: number; bottom: number; left: number };
  /** Lifts the map credits clear of a panel along the bottom. They must stay visible. */
  creditsBottom: number;
  dark: boolean;
  primary: string;
  /** Outline around the route and the color of its arrows: the map's own background. */
  casing: string;
  /** No moving dashes, for people who've asked for less motion. */
  still: boolean;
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

/** The way ahead of you, in the same shape as the plan's route. */
export function aheadGeoJSON(ahead: PlanMapLive['ahead']): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: ahead
      ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: ahead.coordinates }, properties: { mode: ahead.mode } }]
      : [],
  };
}

/** [west, south, east, north] around the points, padded; null when there are none. */
export function boundsOf(points: { lat: number; lng: number }[]): Bounds | null {
  if (!points.length) return null;
  const lngs = points.map((s) => s.lng);
  const lats = points.map((s) => s.lat);
  const pad = 0.004;
  return [Math.min(...lngs) - pad, Math.min(...lats) - pad, Math.max(...lngs) + pad, Math.max(...lats) + pad];
}

const WALK = ['==', ['get', 'mode'], 'walk'] as unknown as boolean;
const RIDE = ['!=', ['get', 'mode'], 'walk'] as unknown as boolean;

/** Dash and gap lengths of the moving lines, in line widths. */
const FLOW = { ride: [2, 3], walk: [1, 1] } as const;
export const FLOW_FRAMES = 12;
export const FLOW_FRAME_MS = 70;

/**
 * The dash pattern for one animation frame. Each frame slides the dashes a little further along
 * the line, which runs from start to destination, so they move the way you should go.
 */
export function flowDash(kind: keyof typeof FLOW, frame: number): number[] {
  const [dash, gap] = FLOW[kind];
  const shift = ((frame % FLOW_FRAMES) / FLOW_FRAMES) * (dash + gap);
  return shift <= gap ? [0, shift, dash, gap - shift] : [shift - gap, gap, dash - (shift - gap), 0];
}

/**
 * One route's layers, bottom to top: outline, ride line, walking dots, moving dashes, arrows.
 * `animated` swaps the still dots and arrows for moving dashes. `faded` pushes a route into the
 * background while another one is being followed.
 */
export function routeLayers(
  prefix: 'route' | 'ahead',
  primary: string,
  casing: string,
  { animated, faded }: { animated: boolean; faded: boolean },
) {
  const opacity = faded ? 0.35 : 1;
  const moving = animated && !faded;
  const show = (on: boolean) => (on ? ('visible' as const) : ('none' as const));
  const round = { 'line-cap': 'round' as const, 'line-join': 'round' as const };
  // Square ends keep the moving dashes' gaps open.
  const butt = { 'line-cap': 'butt' as const, 'line-join': 'round' as const };

  return {
    casing: {
      id: `${prefix}-casing`,
      type: 'line' as const,
      layout: round,
      paint: { 'line-color': casing, 'line-width': 8, 'line-opacity': faded ? 0.35 : 0.9 },
    },
    line: {
      id: `${prefix}-line`,
      type: 'line' as const,
      filter: RIDE,
      layout: round,
      paint: { 'line-color': primary, 'line-width': 5, 'line-opacity': opacity },
    },
    walk: {
      id: `${prefix}-walk`,
      type: 'line' as const,
      filter: WALK,
      layout: { ...round, visibility: show(!moving) },
      // Dots of the route color: walking reads differently from riding without relying on color.
      paint: { 'line-color': primary, 'line-width': 5, 'line-dasharray': [0.1, 1.8], 'line-opacity': opacity },
    },
    flowRide: {
      id: `${prefix}-flow-ride`,
      type: 'line' as const,
      filter: RIDE,
      layout: { ...butt, visibility: show(moving) },
      paint: { 'line-color': casing, 'line-width': 2.5, 'line-dasharray': flowDash('ride', 0) },
    },
    flowWalk: {
      id: `${prefix}-flow-walk`,
      type: 'line' as const,
      filter: WALK,
      layout: { ...butt, visibility: show(moving) },
      paint: { 'line-color': primary, 'line-width': 5, 'line-dasharray': flowDash('walk', 0) },
    },
    arrows: {
      id: `${prefix}-arrows`,
      type: 'symbol' as const,
      layout: {
        visibility: show(!animated && !faded),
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
  };
}

/** The numbered stops, drawn over both routes. */
export const stopLayers = (primary: string) => ({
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
