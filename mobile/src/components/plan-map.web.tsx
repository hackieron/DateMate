import 'maplibre-gl/dist/maplibre-gl.css';

import {
  Map as MapLibreMap,
  Marker,
  setWorkerUrl,
  type GeoJSONSource,
  type LayerSpecification,
  type MapLayerMouseEvent,
} from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { serverUrl } from '@/lib/api';
import { DEFAULT_CENTER, MAP_STYLE } from '@/lib/map';
import {
  aheadGeoJSON,
  FLOW_FRAME_MS,
  FLOW_FRAMES,
  flowDash,
  routeGeoJSON,
  routeLayers,
  stopLayers,
  stopsGeoJSON,
  type PlanMapProps,
} from '@/lib/plan-map';

setWorkerUrl('/maplibre-gl-worker.mjs');

const ROUTES = ['route', 'ahead'] as const;

/** Route map for a plan (web). */
export function PlanMap(props: PlanMapProps) {
  const { stops, route, live, view, creditsBottom, dark, primary, casing, still } = props;
  const container = useRef<HTMLDivElement | null>(null);
  const map = useRef<MapLibreMap | null>(null);
  /** Goes up each time a map finishes loading, so everything is drawn onto the new one. */
  const [loaded, setLoaded] = useState(0);
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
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

    m.on('load', () => {
      for (const id of ROUTES) {
        m.addSource(id, { type: 'geojson', data: aheadGeoJSON(null) });
        for (const layer of Object.values(routeLayers(id, primary, casing, { animated: false, faded: false }))) {
          // Without this, maplibre cross-fades each new dash pattern and the movement smears.
          const paint = 'line-dasharray' in layer.paint ? { ...layer.paint, 'line-dasharray-transition': { duration: 0 } } : layer.paint;
          m.addLayer({ ...layer, paint, source: id } as unknown as LayerSpecification);
        }
      }
      const dots = stopLayers(primary);
      m.addSource('stops', { type: 'geojson', data: stopsGeoJSON(latest.current.stops) });
      m.addLayer({ ...dots.dots, source: 'stops' } as unknown as LayerSpecification);
      m.addLayer({ ...dots.numbers, source: 'stops' } as unknown as LayerSpecification);
      map.current = m;
      setLoaded((n) => n + 1);
    });
    m.on('click', 'stop-dots', (e: MapLayerMouseEvent) => {
      const id = e.features?.[0]?.properties?.id;
      if (typeof id === 'number') latest.current.onSelect?.(id);
    });

    return () => {
      map.current = null;
      m.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dark]);

  const stopsKey = JSON.stringify(stops);
  const routeKey = JSON.stringify(route);
  const aheadKey = JSON.stringify(live?.ahead ?? null);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    (m.getSource('stops') as GeoJSONSource).setData(stopsGeoJSON(latest.current.stops));
    (m.getSource('route') as GeoJSONSource).setData(routeGeoJSON(latest.current.route));
    (m.getSource('ahead') as GeoJSONSource).setData(aheadGeoJSON(latest.current.live?.ahead ?? null));
  }, [loaded, stopsKey, routeKey, aheadKey]);

  // Which parts show, and the moving dashes on whichever route is being followed.
  const following = !!live?.ahead;
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    for (const id of ROUTES) {
      const layers = routeLayers(id, primary, casing, { animated: !still, faded: id === 'route' && following });
      for (const layer of Object.values(layers)) {
        m.setLayoutProperty(layer.id, 'visibility', 'visibility' in layer.layout ? layer.layout.visibility : 'visible');
        if ('line-opacity' in layer.paint) m.setPaintProperty(layer.id, 'line-opacity', layer.paint['line-opacity']);
      }
    }
    if (still) return;

    const moving = following ? 'ahead' : 'route';
    let frame = 0;
    let last = 0;
    // Animation frames stop by themselves while the tab is hidden.
    const tick = (time: number) => {
      if (time - last >= FLOW_FRAME_MS) {
        last = time;
        frame = (frame + 1) % FLOW_FRAMES;
        m.setPaintProperty(`${moving}-flow-ride`, 'line-dasharray', flowDash('ride', frame));
        m.setPaintProperty(`${moving}-flow-walk`, 'line-dasharray', flowDash('walk', frame));
      }
      request = requestAnimationFrame(tick);
    };
    let request = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(request);
  }, [loaded, following, still, primary, casing]);

  // Your picture, where you are.
  const marker = useRef<Marker | null>(null);
  const name = live?.me.name;
  const avatarUrl = live?.me.avatarUrl;
  const lat = live?.me.lat;
  const lng = live?.me.lng;

  useEffect(() => {
    const m = map.current;
    const me = latest.current.live?.me;
    if (!m || !me) return;
    marker.current = new Marker({ element: pictureElement(me.name, me.avatarUrl, primary) }).setLngLat([me.lng, me.lat]).addTo(m);

    return () => {
      marker.current?.remove();
      marker.current = null;
    };
  }, [loaded, name, avatarUrl, primary]);

  useEffect(() => {
    if (lat !== undefined && lng !== undefined) marker.current?.setLngLat([lng, lat]);
  }, [lat, lng]);

  useEffect(() => {
    const { view: wanted, padding } = latest.current;
    const b = wanted.bounds;
    if (b) map.current?.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding, duration: 400, maxZoom: 16 });
  }, [loaded, view.key]);

  useEffect(() => {
    container.current
      ?.querySelectorAll<HTMLElement>('.maplibregl-ctrl-bottom-left, .maplibregl-ctrl-bottom-right')
      .forEach((corner) => (corner.style.bottom = `${creditsBottom}px`));
  }, [loaded, creditsBottom]);

  return (
    <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}>
      <div ref={container} style={{ width: '100%', height: '100%' }} />
    </View>
  );
}

/** A round profile picture, or the person's initial when there isn't one. */
function pictureElement(name: string, avatarUrl: string | null, primary: string) {
  const el = document.createElement('div');
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', 'Where you are');
  el.style.cssText =
    `width:44px;height:44px;box-sizing:border-box;border-radius:50%;border:2px solid #fff;padding:3px;background:${primary};` +
    'box-shadow:0 1px 6px rgba(0,0,0,0.35)';

  const inner = document.createElement(avatarUrl ? 'img' : 'div');
  inner.style.cssText =
    'width:100%;height:100%;border-radius:50%;object-fit:cover;display:flex;align-items:center;justify-content:center;' +
    'color:#fff;font:700 16px system-ui,sans-serif';
  if (inner instanceof HTMLImageElement) {
    inner.src = serverUrl(avatarUrl!);
    inner.alt = '';
  } else {
    inner.textContent = name.trim().charAt(0).toUpperCase();
  }
  el.appendChild(inner);

  return el;
}
