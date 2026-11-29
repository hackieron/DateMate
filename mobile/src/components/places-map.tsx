import { Camera, GeoJSONSource, Images, Layer, Map, type CameraRef } from '@maplibre/maplibre-react-native';
import { useEffect, useRef } from 'react';
import { StyleSheet } from 'react-native';

import { DEFAULT_ZOOM, MAP_STYLE, placeLayers, type PlacesMapProps } from '@/lib/map';
import { PIN_IMAGES } from '@/lib/pins';

/** Native map (iOS/Android) using MapLibre. Needs a development build, not Expo Go. */
export function PlacesMap({ focus, data, selectedId, dark, primary, onRegionChange, onSelect, userLocation, bottomInset = 0 }: PlacesMapProps) {
  const camera = useRef<CameraRef>(null);
  const layers = placeLayers(selectedId, primary);

  useEffect(() => {
    camera.current?.flyTo({ center: [focus.lng, focus.lat], zoom: focus.zoom ?? DEFAULT_ZOOM, duration: 600 });
    // Only when the caller asks for a new focus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus.key]);

  return (
    <Map
      style={StyleSheet.absoluteFill}
      // The default surface view can't be captured, so the glass panels couldn't blur the map.
      androidView="texture"
      mapStyle={dark ? MAP_STYLE.dark : MAP_STYLE.light}
      logoPosition={{ bottom: bottomInset + 8, left: 8 }}
      attributionPosition={{ bottom: bottomInset + 8, right: 8 }}
      onRegionDidChange={(e) => {
        const { bounds, center } = e.nativeEvent;
        onRegionChange(bounds, { lng: center[0], lat: center[1] });
      }}>
      <Images images={PIN_IMAGES} />
      <Camera ref={camera} initialViewState={{ center: [focus.lng, focus.lat], zoom: focus.zoom ?? DEFAULT_ZOOM }} />

      <GeoJSONSource
        id="places"
        data={data}
        cluster
        clusterRadius={40}
        clusterMaxZoom={15}
        onPress={async (e) => {
          const feature = e.nativeEvent.features[0];
          if (!feature) return;
          if (feature.properties?.cluster) {
            camera.current?.easeTo({
              center: (feature.geometry as GeoJSON.Point).coordinates as [number, number],
              zoom: (focus.zoom ?? DEFAULT_ZOOM) + 2,
              duration: 400,
            });
          } else if (typeof feature.properties?.id === 'number') {
            onSelect(feature.properties.id);
          }
        }}>
        <Layer {...layers.clusters} />
        <Layer {...layers.clusterCount} />
        <Layer {...layers.points} />
      </GeoJSONSource>

      {userLocation ? (
        <GeoJSONSource id="me" data={{ type: 'Point', coordinates: [userLocation.lng, userLocation.lat] }}>
          <Layer id="me-halo" type="circle" paint={{ 'circle-radius': 22, 'circle-color': '#2F80ED', 'circle-opacity': 0.2 }} />
          <Layer id="me-dot" type="circle" paint={{ 'circle-radius': 7, 'circle-color': '#2F80ED', 'circle-stroke-width': 3, 'circle-stroke-color': '#ffffff' }} />
        </GeoJSONSource>
      ) : null}
    </Map>
  );
}
