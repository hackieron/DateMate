/** The sums behind live directions: have you arrived, where next, and how much of the way is left. */

export type LatLng = { lat: number; lng: number };
/** [lng, lat], as in GeoJSON. */
type Position = number[];

/** This close to a stop counts as being there. A rough GPS reading widens it, up to the maximum. */
const ARRIVE_M = 75;
const ARRIVE_MAX_M = 150;
/** Once there, you have to get this much further away to count as gone, so GPS jitter can't flicker. */
const LEAVE_EXTRA_M = 40;

export function distanceM(a: LatLng, b: LatLng): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 12_742_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The id of the stop you're at, or null. `previous` is the one you were at a moment ago. */
export function stopYouAreAt(
  stops: (LatLng & { id: number })[],
  me: LatLng & { accuracy: number },
  previous: number | null,
): number | null {
  const reach = Math.min(ARRIVE_MAX_M, Math.max(ARRIVE_M, me.accuracy));
  const was = stops.find((s) => s.id === previous);
  if (was && distanceM(me, was) <= reach + LEAVE_EXTRA_M) return was.id;

  let nearest: number | null = null;
  let best = reach;
  for (const stop of stops) {
    const d = distanceM(me, stop);
    if (d <= best) {
      best = d;
      nearest = stop.id;
    }
  }
  return nearest;
}

/**
 * Where you are along a route line: how far off it, how much of it is still ahead (in metres),
 * and the line still to go, starting from you.
 */
export function progressAlong(line: Position[], me: LatLng): { offM: number; leftM: number; totalM: number; ahead: Position[] } {
  // Flat metres around you: accurate enough over the length of one trip.
  const kx = 111_320 * Math.cos((me.lat * Math.PI) / 180);
  const ky = 110_540;
  const flat = line.map(([lng, lat]) => [(lng - me.lng) * kx, (lat - me.lat) * ky]);

  let offM = Infinity;
  let segment = 0;
  let along = 0;
  for (let i = 0; i < flat.length - 1; i++) {
    const [ax, ay] = flat[i];
    const dx = flat[i + 1][0] - ax;
    const dy = flat[i + 1][1] - ay;
    const length2 = dx * dx + dy * dy;
    // The nearest point of this piece to you, which sits at the origin.
    const t = length2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length2)) : 0;
    const d = Math.hypot(ax + t * dx, ay + t * dy);
    if (d < offM) {
      offM = d;
      segment = i;
      along = t;
    }
  }

  const lengths = flat.slice(1).map(([x, y], i) => Math.hypot(x - flat[i][0], y - flat[i][1]));
  const totalM = lengths.reduce((sum, l) => sum + l, 0);
  const leftM = lengths.slice(segment + 1).reduce((sum, l) => sum + l, 0) + (lengths[segment] ?? 0) * (1 - along);

  const [from, to] = [line[segment], line[segment + 1] ?? line[segment]];
  const onLine = [from[0] + (to[0] - from[0]) * along, from[1] + (to[1] - from[1]) * along];

  return { offM, leftM, totalM, ahead: [[me.lng, me.lat], onLine, ...line.slice(segment + 1)] };
}
