import { Camera, GeoJSONSource, Layer, Map, type CameraRef } from '@maplibre/maplibre-react-native';
import { useEffect, useRef } from 'react';
import { StyleSheet } from 'react-native';

import { DEFAULT_CENTER, MAP_STYLE } from '@/lib/map';
import { planLayers, routeGeoJSON, stopsBounds, stopsGeoJSON, type PlanMapProps } from '@/lib/plan-map';

/** Route map for a plan (native). Needs a development build. */
export function PlanMap({ stops, route, dark, primary, casing, onSelect }: PlanMapProps) {
  const camera = useRef<CameraRef>(null);
  const layers = planLayers(primary, casing);
  const bounds = stopsBounds(stops);
  const boundsKey = bounds?.join(',');

  useEffect(() => {
    if (bounds) camera.current?.fitBounds(bounds, { padding: { top: 30, right: 30, bottom: 30, left: 30 }, duration: 400 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boundsKey]);

  return (
    // dragPan must be passed even though true is its default: only then does Android's map view
    // stop the page's ScrollView from taking over its gestures (maplibre-react-native 11.5).
    <Map style={StyleSheet.absoluteFill} mapStyle={dark ? MAP_STYLE.dark : MAP_STYLE.light} dragPan>
      <Camera
        ref={camera}
        initialViewState={bounds ? { bounds } : { center: [DEFAULT_CENTER.lng, DEFAULT_CENTER.lat], zoom: 12 }}
      />
      <GeoJSONSource id="route" data={routeGeoJSON(route)}>
        <Layer {...layers.casing} />
        <Layer {...layers.line} />
        <Layer {...layers.walk} />
        <Layer {...layers.arrows} />
      </GeoJSONSource>
      <GeoJSONSource
        id="stops"
        data={stopsGeoJSON(stops)}
        onPress={(e) => {
          const id = e.nativeEvent.features[0]?.properties?.id;
          if (typeof id === 'number') onSelect?.(id);
        }}>
        <Layer {...layers.dots} />
        <Layer {...layers.numbers} />
      </GeoJSONSource>
    </Map>
  );
}
