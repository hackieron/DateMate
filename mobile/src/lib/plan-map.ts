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
  /** The outline around the route's arrows: the map's own background. */
  casing: string;
  /** No moving shine, for people who've asked for less motion. */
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

/** The whole route as one line, so its shine runs from start to end instead of restarting at each stop. */
export function flowGeoJSON(coordinates: number[][] | undefined): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features:
      coordinates && coordinates.length > 1
        ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates }, properties: {} }]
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

/** A maplibre expression coloring a line by how far along it each point is. */
type LineGradient = ['interpolate', ['linear'], ['line-progress'], number, string, ...(number | string)[]];

/** How long the shine takes to pass from the start of a route to its end. */
export const SHEEN_MS = 3200;
/** How much of the route the shine covers, and how white its middle gets. */
const SHEEN_LENGTH = 0.28;
const SHEEN_PEAK = 0.6;
/** The route's width, which the shine fills. */
const ROUTE_WIDTH = 2.7;

/**
 * The shine on a route at one moment: a soft white highlight that fades out evenly at both ends.
 * `phase` runs from 0 to 1 and carries it toward the destination, from just before the line to
 * just past it, so the loop has no jump. The gradient's points move with the highlight, rather
 * than sitting at fixed places, so the movement is smooth at any speed.
 */
export function sheenGradient(phase: number): LineGradient {
  const half = SHEEN_LENGTH / 2;
  const middle = -half + phase * (1 + SHEEN_LENGTH);
  const points = [0, 1];
  for (let i = -4; i <= 4; i++) points.push(middle + (i / 4) * half);
  const sorted = points.filter((p) => p >= 0 && p <= 1).sort((a, b) => a - b);

  const stops: (number | string)[] = [];
  let previous = -1;
  for (const at of sorted) {
    // Each point has to come after the one before it.
    if (at - previous < 0.00001) continue;
    previous = at;
    const away = Math.abs(at - middle);
    const light = away < half ? SHEEN_PEAK * Math.cos((Math.PI / 2) * (away / half)) ** 2 : 0;
    stops.push(at, `rgba(255,255,255,${light.toFixed(3)})`);
  }
  return ['interpolate', ['linear'], ['line-progress'], ...stops] as unknown as LineGradient;
}

/**
 * One route's layers, bottom to top: a flat see-through line like tinted glass, its thin white
 * edge, walking dots and arrows. `animated` leaves out the arrows, as the shine shows the way.
 * `faded` pushes a route into the background while another one is being followed.
 */
export function routeLayers(
  prefix: 'route' | 'ahead',
  primary: string,
  casing: string,
  { animated, faded, dark }: { animated: boolean; faded: boolean; dark: boolean },
) {
  const show = (on: boolean) => (on ? ('visible' as const) : ('none' as const));
  const round = { 'line-cap': 'round' as const, 'line-join': 'round' as const };

  return {
    body: {
      id: `${prefix}-body`,
      type: 'line' as const,
      filter: RIDE,
      layout: round,
      // See-through, so the streets under it still show.
      paint: { 'line-color': primary, 'line-width': ROUTE_WIDTH, 'line-opacity': faded ? 0.25 : 0.72 },
    },
    edge: {
      id: `${prefix}-edge`,
      type: 'line' as const,
      filter: RIDE,
      layout: round,
      // A gap as wide as the line draws one thin rim along each side. A bright rim would glare on a dark map.
      paint: {
        'line-color': '#ffffff',
        'line-width': 0.4,
        'line-gap-width': ROUTE_WIDTH,
        'line-opacity': (faded ? 0.35 : 0.95) * (dark ? 0.55 : 1),
      },
    },
    walk: {
      id: `${prefix}-walk`,
      type: 'line' as const,
      filter: WALK,
      layout: round,
      // Dots of the route color: walking reads differently from riding without relying on color.
      paint: { 'line-color': primary, 'line-width': 2, 'line-dasharray': [0.1, 2], 'line-opacity': faded ? 0.35 : 1 },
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
        'text-size': 13,
        'text-keep-upright': false,
        'text-allow-overlap': true,
        'text-ignore-placement': true,
      },
      paint: { 'text-color': primary, 'text-halo-color': casing, 'text-halo-width': 1.5 },
    },
  };
}

/** The moving shine, drawn over a route from its one-line source (which needs `lineMetrics`). */
export function sheenLayer(prefix: 'route' | 'ahead', { moving, phase }: { moving: boolean; phase: number }) {
  return {
    id: `${prefix}-sheen`,
    type: 'line' as const,
    layout: {
      'line-cap': 'round' as const,
      'line-join': 'round' as const,
      visibility: moving ? ('visible' as const) : ('none' as const),
    },
    paint: { 'line-width': ROUTE_WIDTH, 'line-gradient': sheenGradient(phase) },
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
