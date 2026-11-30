import 'maplibre-gl/dist/maplibre-gl.css';

import { Map as MapLibreMap, setWorkerUrl, type GeoJSONSource, type LayerSpecification, type MapLayerMouseEvent } from 'maplibre-gl';
import { useEffect, useRef } from 'react';
import { View } from 'react-native';

import { DEFAULT_CENTER, MAP_STYLE } from '@/lib/map';
import { planLayers, routeGeoJSON, stopsBounds, stopsGeoJSON, type PlanMapProps } from '@/lib/plan-map';

setWorkerUrl('/maplibre-gl-worker.mjs');

/** Route map for a plan (web). */
export function PlanMap({ stops, route, dark, primary, casing, onSelect }: PlanMapProps) {
  const container = useRef<HTMLDivElement | null>(null);
  const map = useRef<MapLibreMap | null>(null);
  const ready = useRef(false);
  const latest = useRef({ stops, route, onSelect });
  useEffect(() => {
    latest.current = { stops, route, onSelect };
  });

  useEffect(() => {
    if (!container.current) return;
    const m = new MapLibreMap({
      container: container.current,
      style: dark ? MAP_STYLE.dark : MAP_STYLE.light,
      center: [DEFAULT_CENTER.lng, DEFAULT_CENTER.lat],
      zoom: 12,
      attributionControl: { compact: true },
    });
    map.current = m;

    m.on('load', () => {
      const layers = planLayers(primary, casing);
      m.addSource('route', { type: 'geojson', data: routeGeoJSON(latest.current.route) });
      m.addSource('stops', { type: 'geojson', data: stopsGeoJSON(latest.current.stops) });
      for (const layer of [layers.casing, layers.line, layers.walk, layers.arrows]) {
        m.addLayer({ ...layer, source: 'route' } as unknown as LayerSpecification);
      }
      m.addLayer({ ...layers.dots, source: 'stops' } as unknown as LayerSpecification);
      m.addLayer({ ...layers.numbers, source: 'stops' } as unknown as LayerSpecification);
      ready.current = true;
      fit(m, latest.current.stops);
    });
    m.on('click', 'stop-dots', (e: MapLayerMouseEvent) => {
      const id = e.features?.[0]?.properties?.id;
      if (typeof id === 'number') latest.current.onSelect?.(id);
    });

    return () => {
      ready.current = false;
      m.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dark]);

  useEffect(() => {
    const m = map.current;
    if (!ready.current || !m) return;
    (m.getSource('stops') as GeoJSONSource).setData(stopsGeoJSON(stops));
    (m.getSource('route') as GeoJSONSource).setData(routeGeoJSON(route));
    fit(m, stops);
  }, [stops, route]);

  return (
    <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}>
      <div ref={container} style={{ width: '100%', height: '100%' }} />
    </View>
  );
}

function fit(m: MapLibreMap, stops: PlanMapProps['stops']) {
  const b = stopsBounds(stops);
  if (b) m.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 30, duration: 400, maxZoom: 16 });
}
