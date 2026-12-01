import type { Fix } from './watch-position';

export type { Fix };

/**
 * Follows the device's position (web). It uses the browser directly: expo-location's web watcher
 * files its callback under a different id from the one the browser reports, which can drop updates.
 */
export function watchPosition(onFix: (fix: Fix) => void, onError: (message: string) => void): () => void {
  if (!window.isSecureContext || !('geolocation' in navigator)) {
    onError('Browsers only share your location over https or on localhost.');
    return () => {};
  }

  let located = false;
  const id = navigator.geolocation.watchPosition(
    ({ coords, timestamp }) => {
      located = true;
      onFix({ lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy, at: timestamp });
    },
    (error) => {
      if (error.code === error.PERMISSION_DENIED) onError('Location permission was not given.');
      // After a first position, a missed update is fine: the next one will come.
      else if (!located) onError("Couldn't get your location.");
    },
    { enableHighAccuracy: true, maximumAge: 5000, timeout: 20_000 },
  );

  return () => navigator.geolocation.clearWatch(id);
}
