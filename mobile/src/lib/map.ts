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

/** Marker colour per category group, shared by the native and web maps. */
export const CATEGORY_COLORS: Record<string, string> = {
  cafe: '#A0673C', milk_tea: '#A0673C', dessert: '#E07AA5',
  restaurant: '#8F2D4A', fast_food: '#8F2D4A', bar: '#7B4FD8',
  cinema: '#3B6FE0', theater: '#3B6FE0', museum: '#3B6FE0', gallery: '#3B6FE0', heritage: '#3B6FE0',
  park: '#2E9E5B', viewpoint: '#2E9E5B', beach: '#1FA3B8', nature: '#2E9E5B', theme_park: '#F08A24',
  mall: '#D9A400', thrift: '#D9A400', bookstore: '#D9A400', photo: '#D9A400',
  arcade: '#F08A24', bowling: '#F08A24', karaoke: '#F08A24', escape_room: '#F08A24', sports: '#F08A24',
  spa: '#8E6CC9', hotel: '#8E6CC9',
};

const colorExpression = [
  'match',
  ['get', 'category'],
  ...Object.entries(CATEGORY_COLORS).flat(),
  '#8F2D4A',
] as unknown as string;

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
    type: 'circle' as const,
    filter: ['!', ['has', 'point_count']] as unknown as boolean,
    paint: {
      'circle-color': colorExpression,
      'circle-radius': ['case', ['==', ['get', 'id'], selectedId ?? -1], 11, 7] as unknown as number,
      'circle-stroke-width': ['case', ['==', ['get', 'id'], selectedId ?? -1], 3, 2] as unknown as number,
      'circle-stroke-color': '#ffffff',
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
