import * as Location from 'expo-location';

/** Where the device is. `at` is when it was measured, in ms. */
export type Fix = { lat: number; lng: number; accuracy: number; at: number };

/**
 * Follows the device's position while the app is open (native). Returns a function that stops it.
 * `onError` means no more positions are coming.
 */
export function watchPosition(onFix: (fix: Fix) => void, onError: (message: string) => void): () => void {
  let stopped = false;
  let subscription: Location.LocationSubscription | null = null;

  (async () => {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (stopped) return;
    if (status !== 'granted') return onError('Location permission was not given.');
    const watching = await Location.watchPositionAsync(
      { accuracy: Location.Accuracy.High, distanceInterval: 5, timeInterval: 3000 },
      ({ coords, timestamp }) => {
        if (!stopped) onFix({ lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy ?? 0, at: timestamp });
      },
    );
    // It may have been stopped while the watch was starting.
    if (stopped) watching.remove();
    else subscription = watching;
  })().catch(() => {
    if (!stopped) onError("Couldn't get your location.");
  });

  return () => {
    stopped = true;
    subscription?.remove();
  };
}
