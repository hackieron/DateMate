import { Camera, GeoJSONSource, Layer, Map, Marker, type CameraRef } from '@maplibre/maplibre-react-native';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { DEFAULT_CENTER, MAP_STYLE } from '@/lib/map';
import {
  aheadGeoJSON,
  flowGeoJSON,
  routeGeoJSON,
  routeLayers,
  SHEEN_MS,
  sheenLayer,
  stopLayers,
  stopsGeoJSON,
  type PlanMapProps,
} from '@/lib/plan-map';

/** Route map for a plan (native). Needs a development build. */
export function PlanMap({ stops, route, live, view, padding, creditsBottom, dark, primary, casing, still, onSelect }: PlanMapProps) {
  const camera = useRef<CameraRef>(null);
  const following = !!live?.ahead;
  const dots = stopLayers(primary);

  useEffect(() => {
    if (view.bounds) camera.current?.fitBounds(view.bounds, { padding, duration: 400 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.key]);

  return (
    <Map
      style={StyleSheet.absoluteFill}
      // The default surface view can't be captured, so the glass panels couldn't blur the map.
      androidView="texture"
      mapStyle={dark ? MAP_STYLE.dark : MAP_STYLE.light}
      logoPosition={{ bottom: creditsBottom + 8, left: 8 }}
      attributionPosition={{ bottom: creditsBottom + 8, right: 8 }}>
      <Camera
        ref={camera}
        initialViewState={view.bounds ? { bounds: view.bounds } : { center: [DEFAULT_CENTER.lng, DEFAULT_CENTER.lat], zoom: 12 }}
      />
      <RouteLine
        id="route"
        data={routeGeoJSON(route)}
        flow={flowGeoJSON(route?.coordinates)}
        primary={primary}
        casing={casing}
        dark={dark}
        still={still}
        faded={following}
        lit={!following}
      />
      <RouteLine
        id="ahead"
        data={aheadGeoJSON(live?.ahead ?? null)}
        flow={flowGeoJSON(live?.ahead?.coordinates)}
        primary={primary}
        casing={casing}
        dark={dark}
        still={still}
        faded={false}
        lit={following}
      />
      <GeoJSONSource
        id="stops"
        data={stopsGeoJSON(stops)}
        onPress={(e) => {
          const id = e.nativeEvent.features[0]?.properties?.id;
          if (typeof id === 'number') onSelect?.(id);
        }}>
        <Layer {...dots.dots} />
        <Layer {...dots.numbers} />
      </GeoJSONSource>
      {live ? (
        <Marker id="me" lngLat={[live.me.lng, live.me.lat]}>
          <View collapsable={false} style={{ padding: 3, borderRadius: 999, backgroundColor: primary, borderWidth: 2, borderColor: '#ffffff' }}>
            <Avatar name={live.me.name} url={live.me.avatarUrl} size={34} />
          </View>
        </Marker>
      ) : null}
    </Map>
  );
}

/** How often the phone redraws the shine: about 30 times a second. */
const FRAME_MS = 33;

/** One route and the shine on it. It animates on its own, so the rest of the map doesn't redraw. */
function RouteLine({
  id,
  data,
  flow,
  primary,
  casing,
  dark,
  still,
  faded,
  lit,
}: {
  id: 'route' | 'ahead';
  data: GeoJSON.FeatureCollection;
  flow: GeoJSON.FeatureCollection;
  primary: string;
  casing: string;
  dark: boolean;
  still: boolean;
  faded: boolean;
  /** This is the route being followed, so the shine runs along it. */
  lit: boolean;
}) {
  const [phase, setPhase] = useState(0);
  const moving = !still && lit && flow.features.length > 0;

  useEffect(() => {
    if (!moving) return;
    // Placed by the clock, so a late frame doesn't slow the shine down.
    const timer = setInterval(() => setPhase((Date.now() % SHEEN_MS) / SHEEN_MS), FRAME_MS);
    return () => clearInterval(timer);
  }, [moving]);

  const layers = routeLayers(id, primary, casing, { animated: !still, faded, dark });

  return (
    <>
      {/* Both routes' layers exist from the start, so they stay in this order under the stops. */}
      <GeoJSONSource id={id} data={data}>
        <Layer {...layers.body} />
        <Layer {...layers.edge} />
        <Layer {...layers.walk} />
        <Layer {...layers.arrows} />
      </GeoJSONSource>
      <GeoJSONSource id={`${id}-flow`} data={flow} lineMetrics>
        <Layer {...sheenLayer(id, { moving, phase })} />
      </GeoJSONSource>
    </>
  );
}
