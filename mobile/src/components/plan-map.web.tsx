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
  flowGeoJSON,
  routeGeoJSON,
  routeLayers,
  SHEEN_MS,
  sheenGradient,
  sheenLayer,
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
  /** The camera has something new to frame that the map couldn't show yet. */
  const unframed = useRef(false);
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
        for (const layer of Object.values(routeLayers(id, primary, casing, { animated: false, faded: false, dark }))) {
          m.addLayer({ ...layer, source: id } as unknown as LayerSpecification);
        }
        m.addSource(`${id}-flow`, { type: 'geojson', data: flowGeoJSON(undefined), lineMetrics: true });
        m.addLayer({ ...sheenLayer(id, { moving: false, phase: 0 }), source: `${id}-flow` } as unknown as LayerSpecification);
      }
      const dots = stopLayers(primary);
      m.addSource('stops', { type: 'geojson', data: stopsGeoJSON(latest.current.stops) });
      m.addLayer({ ...dots.dots, source: 'stops' } as unknown as LayerSpecification);
      m.addLayer({ ...dots.numbers, source: 'stops' } as unknown as LayerSpecification);
      map.current = m;
      setLoaded((n) => n + 1);
    });
    // Back from behind another screen: frame what changed while it was away.
    m.on('resize', () => {
      if (unframed.current) requestAnimationFrame(() => map.current === m && frame(m, latest.current, unframed));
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
    (m.getSource('route-flow') as GeoJSONSource).setData(flowGeoJSON(latest.current.route?.coordinates));
    (m.getSource('ahead-flow') as GeoJSONSource).setData(flowGeoJSON(latest.current.live?.ahead?.coordinates));
  }, [loaded, stopsKey, routeKey, aheadKey]);

  // Which parts show, and the shine passing along whichever route is being followed.
  const following = !!live?.ahead;
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const moving = following ? 'ahead' : 'route';
    for (const id of ROUTES) {
      const layers = routeLayers(id, primary, casing, { animated: !still, faded: id === 'route' && following, dark });
      for (const layer of Object.values(layers)) {
        m.setLayoutProperty(layer.id, 'visibility', 'visibility' in layer.layout ? layer.layout.visibility : 'visible');
        if ('line-opacity' in layer.paint) m.setPaintProperty(layer.id, 'line-opacity', layer.paint['line-opacity']);
      }
      const sheen = sheenLayer(id, { moving: !still && id === moving, phase: 0 });
      m.setLayoutProperty(sheen.id, 'visibility', sheen.layout.visibility);
    }
    if (still) return;

    // Every screen refresh, placed by the clock, so the shine glides. It stops while the tab is hidden.
    const tick = (time: number) => {
      m.setPaintProperty(`${moving}-sheen`, 'line-gradient', sheenGradient((time % SHEEN_MS) / SHEEN_MS), { validate: false });
      request = requestAnimationFrame(tick);
    };
    let request = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(request);
  }, [loaded, following, still, primary, casing, dark]);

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
    const m = map.current;
    if (!m) return;
    unframed.current = true;
    // It may not have noticed a new size yet.
    m.resize();
    frame(m, latest.current, unframed);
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

/** Moves the camera to what should be in view. Behind another screen the map has no size, so it waits. */
function frame(m: MapLibreMap, { view, padding }: PlanMapProps, unframed: { current: boolean }) {
  const b = view.bounds;
  if (!unframed.current || !b || !m.getContainer().clientWidth || !m.getContainer().clientHeight) return;
  unframed.current = false;
  m.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding, duration: 400, maxZoom: 16 });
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
