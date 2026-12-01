import { Camera, GeoJSONSource, Layer, Map, Marker, type CameraRef } from '@maplibre/maplibre-react-native';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar';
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
      <RouteLine id="route" data={routeGeoJSON(route)} primary={primary} casing={casing} still={still} faded={following} />
      <RouteLine id="ahead" data={aheadGeoJSON(live?.ahead ?? null)} primary={primary} casing={casing} still={still} faded={false} />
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

/** One route with its moving dashes. It animates on its own, so the rest of the map doesn't redraw. */
function RouteLine({
  id,
  data,
  primary,
  casing,
  still,
  faded,
}: {
  id: 'route' | 'ahead';
  data: GeoJSON.FeatureCollection;
  primary: string;
  casing: string;
  still: boolean;
  faded: boolean;
}) {
  const [frame, setFrame] = useState(0);
  const moving = !still && !faded && data.features.length > 0;

  useEffect(() => {
    if (!moving) return;
    const timer = setInterval(() => setFrame((f) => (f + 1) % FLOW_FRAMES), FLOW_FRAME_MS);
    return () => clearInterval(timer);
  }, [moving]);

  const layers = routeLayers(id, primary, casing, { animated: !still, faded });

  return (
    <GeoJSONSource id={id} data={data}>
      {/* Both routes' layers exist from the start, so they stay in this order under the stops. */}
      <Layer {...layers.casing} />
      <Layer {...layers.line} />
      <Layer {...layers.walk} />
      <Layer {...layers.flowRide} paint={{ ...layers.flowRide.paint, 'line-dasharray': flowDash('ride', frame) }} />
      <Layer {...layers.flowWalk} paint={{ ...layers.flowWalk.paint, 'line-dasharray': flowDash('walk', frame) }} />
      <Layer {...layers.arrows} />
    </GeoJSONSource>
  );
}
