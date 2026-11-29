import 'maplibre-gl/dist/maplibre-gl.css';

import {
  Map as MapLibreMap,
  setWorkerUrl,
  type GeoJSONSource,
  type LayerSpecification,
  type MapLayerMouseEvent,
} from 'maplibre-gl';
import { useEffect, useRef } from 'react';
import { View } from 'react-native';

import { DEFAULT_ZOOM, MAP_STYLE, placeLayers, type PlacesMapProps } from '@/lib/map';

// Served from public/ (copied there by scripts/copy-maplibre-worker.js on npm install).
setWorkerUrl('/maplibre-gl-worker.mjs');

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

/** Web map using maplibre-gl, so Explore also works in the browser preview. */
export function PlacesMap({ focus, data, selectedId, dark, primary, onRegionChange, onSelect, userLocation }: PlacesMapProps) {
  const container = useRef<HTMLDivElement | null>(null);
  const map = useRef<MapLibreMap | null>(null);
  const ready = useRef(false);
  // Latest callbacks/data, read from map event handlers registered once.
  const latest = useRef({ onRegionChange, onSelect, data, selectedId, userLocation });
  useEffect(() => {
    latest.current = { onRegionChange, onSelect, data, selectedId, userLocation };
  });

  useEffect(() => {
    if (!container.current) return;
    const m = new MapLibreMap({
      container: container.current,
      style: dark ? MAP_STYLE.dark : MAP_STYLE.light,
      center: [focus.lng, focus.lat],
      zoom: focus.zoom ?? DEFAULT_ZOOM,
      attributionControl: { compact: true },
    });
    map.current = m;

    const report = () => {
      const b = m.getBounds();
      const c = m.getCenter();
      latest.current.onRegionChange([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], { lat: c.lat, lng: c.lng });
    };

    m.on('load', () => {
      const layers = placeLayers(latest.current.selectedId, primary);
      m.addSource('places', { type: 'geojson', data: latest.current.data, cluster: true, clusterRadius: 40, clusterMaxZoom: 15 });
      m.addSource('me', { type: 'geojson', data: EMPTY });
      for (const layer of [layers.clusters, layers.clusterCount, layers.points]) {
        m.addLayer({ ...layer, source: 'places' } as unknown as LayerSpecification);
      }
      m.addLayer({
        id: 'me-dot', type: 'circle', source: 'me',
        paint: { 'circle-radius': 7, 'circle-color': '#2F80ED', 'circle-stroke-width': 3, 'circle-stroke-color': '#ffffff' },
      });
      ready.current = true;
      report();
    });

    m.on('moveend', report);
    m.on('click', 'places', (e: MapLayerMouseEvent) => {
      const id = e.features?.[0]?.properties?.id;
      if (typeof id === 'number') latest.current.onSelect(id);
    });
    m.on('click', 'clusters', async (e: MapLayerMouseEvent) => {
      const feature = e.features?.[0];
      const source = m.getSource('places') as GeoJSONSource;
      const zoom = await source.getClusterExpansionZoom(feature?.properties?.cluster_id);
      m.easeTo({ center: (feature!.geometry as GeoJSON.Point).coordinates as [number, number], zoom });
    });
    for (const layer of ['places', 'clusters']) {
      m.on('mouseenter', layer, () => (m.getCanvas().style.cursor = 'pointer'));
      m.on('mouseleave', layer, () => (m.getCanvas().style.cursor = ''));
    }

    return () => {
      ready.current = false;
      m.remove();
    };
    // The map is created once per colour scheme; other props are applied below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dark]);

  useEffect(() => {
    if (ready.current) (map.current?.getSource('places') as GeoJSONSource | undefined)?.setData(data);
  }, [data]);

  useEffect(() => {
    if (!ready.current || !map.current) return;
    const points = placeLayers(selectedId, primary).points.paint;
    map.current.setPaintProperty('places', 'circle-radius', points['circle-radius']);
    map.current.setPaintProperty('places', 'circle-stroke-width', points['circle-stroke-width']);
  }, [selectedId, primary]);

  useEffect(() => {
    const source = map.current?.getSource('me') as GeoJSONSource | undefined;
    if (ready.current && source) {
      source.setData(userLocation ? { type: 'Point', coordinates: [userLocation.lng, userLocation.lat] } : EMPTY);
    }
  }, [userLocation]);

  useEffect(() => {
    map.current?.flyTo({ center: [focus.lng, focus.lat], zoom: focus.zoom ?? DEFAULT_ZOOM });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus.key]);

  return (
    <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}>
      <div ref={container} style={{ width: '100%', height: '100%' }} />
    </View>
  );
}
