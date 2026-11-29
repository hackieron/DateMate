/** Shared props and layer specs for the plan route map (native + web). */
export type PlanMapStop = { id: number; n: number; lat: number; lng: number; done: boolean };

export type PlanMapProps = {
  stops: PlanMapStop[];
  route: GeoJSON.LineString | null;
  dark: boolean;
  primary: string;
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

export function routeGeoJSON(route: GeoJSON.LineString | null): GeoJSON.FeatureCollection {
  return { type: 'FeatureCollection', features: route ? [{ type: 'Feature', geometry: route, properties: {} }] : [] };
}

/** [west, south, east, north] around all stops, padded; null when there are none. */
export function stopsBounds(stops: PlanMapStop[]): [number, number, number, number] | null {
  if (!stops.length) return null;
  const lngs = stops.map((s) => s.lng);
  const lats = stops.map((s) => s.lat);
  const pad = 0.004;
  return [Math.min(...lngs) - pad, Math.min(...lats) - pad, Math.max(...lngs) + pad, Math.max(...lats) + pad];
}

export const planLayers = (primary: string) => ({
  line: {
    id: 'route-line',
    type: 'line' as const,
    layout: { 'line-cap': 'round' as const, 'line-join': 'round' as const },
    paint: { 'line-color': primary, 'line-width': 4, 'line-opacity': 0.8 },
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
