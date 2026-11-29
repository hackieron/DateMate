/** Free vector map styles from OpenFreeMap (no API key, no usage fees). */
export const MAP_STYLE = {
  light: 'https://tiles.openfreemap.org/styles/positron',
  dark: 'https://tiles.openfreemap.org/styles/dark',
};

/** Bonifacio Global City, Taguig: a sensible default before we know where the user is. */
export const DEFAULT_CENTER = { lat: 14.5509, lng: 121.0503 };
export const DEFAULT_ZOOM = 14;

export type LatLng = { lat: number; lng: number };
/** [west, south, east, north] */
export type Bounds = [number, number, number, number];

/** MapLibre layer definitions (style-spec), identical on native and web. */
export const placeLayers = (selectedId: number | null, primary: string) => ({
  clusters: {
    id: 'clusters',
    type: 'circle' as const,
    filter: ['has', 'point_count'] as unknown as boolean,
    paint: {
      'circle-color': primary,
      'circle-opacity': 0.85,
      'circle-radius': ['step', ['get', 'point_count'], 16, 25, 20, 100, 26] as unknown as number,
      'circle-stroke-width': 2,
      'circle-stroke-color': '#ffffff',
    },
  },
  clusterCount: {
    id: 'cluster-count',
    type: 'symbol' as const,
    filter: ['has', 'point_count'] as unknown as boolean,
    layout: {
      'text-field': ['get', 'point_count_abbreviated'] as unknown as string,
      'text-font': ['Noto Sans Bold'],
      'text-size': 13,
      'text-allow-overlap': true,
    },
    paint: { 'text-color': '#ffffff' },
  },
  points: {
    id: 'places',
    type: 'symbol' as const,
    filter: ['!', ['has', 'point_count']] as unknown as boolean,
    layout: {
      // The category's pin (see lib/pins.ts), or the plain one for a category without a picture.
      'icon-image': ['coalesce', ['image', ['concat', 'pin-', ['get', 'category']]], ['image', 'pin-default']] as unknown as string,
      'icon-anchor': 'bottom' as const,
      'icon-allow-overlap': true,
      'icon-size': ['case', ['==', ['get', 'id'], selectedId ?? -1], 1.35, 1] as unknown as number,
    },
  },
});

export type PlacesMapProps = {
  /** Where the map starts; changing `focus.key` moves the camera there. */
  focus: LatLng & { zoom?: number; key: number };
  data: GeoJSON.FeatureCollection;
  selectedId: number | null;
  dark: boolean;
  primary: string;
  onRegionChange: (bounds: Bounds, center: LatLng) => void;
  onSelect: (placeId: number) => void;
  userLocation?: LatLng | null;
  /** Height covered by panels at the bottom, so the map credits stay above them. */
  bottomInset?: number;
};

/** Haversine distance in km, for sizing the list search radius to the visible map. */
export function boundsRadiusKm([w, s, e, n]: Bounds): number {
  const R = 6371;
  const dLat = ((n - s) * Math.PI) / 180;
  const dLng = ((e - w) * Math.PI) / 180;
  const lat = (((n + s) / 2) * Math.PI) / 180;
  const diag = R * Math.sqrt(dLat * dLat + Math.pow(Math.cos(lat) * dLng, 2));
  return Math.min(50, Math.max(0.5, diag / 2));
}
