/** A circle placed in the bubble map. `x` and `y` are its center, from the middle of the cluster. */
export type Placed<T> = { item: T; x: number; y: number; r: number };

/** The same text always gives the same number from 0 up to 1, so the map doesn't reshuffle. */
export function seeded(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/** How far touching circles sink into each other, like soft balls pressed together. */
const PRESS = 3;

type Point = { x: number; y: number };

/** The points where a circle of radius `r` would touch both `a` and `b`. */
function touchingBoth(a: Placed<unknown>, b: Placed<unknown>, r: number): Point[] {
  const toA = a.r + r - PRESS;
  const toB = b.r + r - PRESS;
  const apart = Math.hypot(b.x - a.x, b.y - a.y);
  // Too far apart (or too nested) for one circle to reach both.
  if (!apart || apart > toA + toB || apart < Math.abs(toA - toB)) return [];
  const along = (toA * toA - toB * toB + apart * apart) / (2 * apart);
  const off = Math.sqrt(Math.max(0, toA * toA - along * along));
  const ux = (b.x - a.x) / apart;
  const uy = (b.y - a.y) / apart;
  return [-1, 1].map((side) => ({ x: a.x + ux * along - uy * off * side, y: a.y + uy * along + ux * off * side }));
}

/**
 * Packs circles into a cluster with each one pressed against its neighbors. The first goes in the
 * middle and the second beside it, at an angle picked by its key; each next one takes the free
 * spot nearest the middle where it touches two others. `stretch` over 1 makes the cluster taller
 * than wide.
 */
export function packBubbles<T>(
  items: T[],
  radius: (item: T) => number,
  key: (item: T) => string,
  stretch = 1,
): Placed<T>[] {
  const placed: Placed<T>[] = [];
  const nearness = (p: Point) => Math.hypot(p.x, p.y / stretch);

  for (const item of items) {
    const r = radius(item);
    let spot: Point = { x: 0, y: 0 };
    if (placed.length === 1) {
      const angle = seeded(key(item)) * Math.PI * 2;
      const distance = placed[0].r + r - PRESS;
      spot = { x: Math.cos(angle) * distance, y: Math.sin(angle) * distance };
    } else if (placed.length > 1) {
      let best: Point | null = null;
      for (let i = 0; i < placed.length; i++) {
        for (let j = i + 1; j < placed.length; j++) {
          for (const point of touchingBoth(placed[i], placed[j], r)) {
            if (best && nearness(point) >= nearness(best)) continue;
            // A hair of slack, so rounding doesn't reject the two it touches.
            if (placed.every((p) => Math.hypot(p.x - point.x, p.y - point.y) >= p.r + r - PRESS - 0.01)) best = point;
          }
        }
      }
      // The outermost pair always has a free side.
      spot = best!;
    }
    placed.push({ item, r, ...spot });
  }

  // Center the whole cluster on 0, 0.
  const midX = (Math.min(...placed.map((p) => p.x - p.r)) + Math.max(...placed.map((p) => p.x + p.r))) / 2;
  const midY = (Math.min(...placed.map((p) => p.y - p.r)) + Math.max(...placed.map((p) => p.y + p.r))) / 2;
  return placed.map((p) => ({ ...p, x: p.x - midX, y: p.y - midY }));
}

/** A ball on the map: where it is now (`x`, `y`, `swell`) and where it rests (`homeX`, `homeY`). */
export type Ball = {
  key: string;
  x: number;
  y: number;
  r: number;
  homeX: number;
  homeY: number;
  /** 1 at rest. A held ball puffs up a little, so even a poke pushes its neighbors. */
  swell: number;
};

export const ball = (key: string, x: number, y: number, r: number): Ball => ({ key, x, y, r, homeX: x, homeY: y, swell: 1 });

/** Blank balls: the smallest gap worth one, the biggest size, and the most there can be. */
const FILL_MIN = 6;
const FILL_MAX = 28;
const FILL_COUNT = 60;
const FILL_STEP = 4;

/**
 * Blank balls for the empty spots, inside an oval reaching `halfWidth` by `halfHeight` from the
 * middle. Each goes in the biggest spot left.
 */
export function fillGaps(
  taken: readonly { x: number; y: number; r: number }[],
  halfWidth: number,
  halfHeight: number,
): { x: number; y: number; r: number }[] {
  // How much room each grid point has: up to the oval's edge, or the nearest ball.
  const spots: { x: number; y: number; room: number }[] = [];
  for (let y = -halfHeight; y <= halfHeight; y += FILL_STEP) {
    for (let x = -halfWidth; x <= halfWidth; x += FILL_STEP) {
      const inside = 1 - Math.hypot(x / halfWidth, y / halfHeight);
      let room = Math.min(inside * Math.min(halfWidth, halfHeight), FILL_MAX);
      for (const b of taken) {
        if (room < FILL_MIN) break;
        room = Math.min(room, Math.hypot(b.x - x, b.y - y) - b.r);
      }
      if (room >= FILL_MIN) spots.push({ x, y, room });
    }
  }

  const added: { x: number; y: number; r: number }[] = [];
  while (added.length < FILL_COUNT) {
    let best: (typeof spots)[number] | undefined;
    for (const spot of spots) if (spot.room >= FILL_MIN && (!best || spot.room > best.room)) best = spot;
    if (!best) break;
    // Slightly bigger than the gap, so it gets squeezed in.
    const next = { x: best.x, y: best.y, r: best.room + 1.5 };
    added.push(next);
    for (const spot of spots) spot.room = Math.min(spot.room, Math.hypot(next.x - spot.x, next.y - spot.y) - next.r);
  }
  return added;
}

/** How much bigger than its space a ball is drawn before its neighbors flatten it. */
const INFLATE = 1.13;
const OUTLINE_POINTS = 48;
const SMOOTHING = 3;

/**
 * The outline of one ball as an SVG path: a slightly oversized circle, cut flat along the line
 * where it meets each neighbor it overlaps (both cut along the same line, so the faces match),
 * with the corners smoothed round.
 */
export function squishPath(index: number, balls: readonly Ball[]): string {
  const me = balls[index];
  const radius = me.r * me.swell * INFLATE;
  let points = Array.from({ length: OUTLINE_POINTS }, (_, i) => {
    const angle = (i / OUTLINE_POINTS) * Math.PI * 2;
    return [me.x + Math.cos(angle) * radius, me.y + Math.sin(angle) * radius];
  });

  for (let j = 0; j < balls.length; j++) {
    if (j === index) continue;
    const other = balls[j];
    const otherRadius = other.r * other.swell * INFLATE;
    const dx = other.x - me.x;
    const dy = other.y - me.y;
    const apart = Math.hypot(dx, dy);
    if (apart < 0.01 || apart >= radius + otherRadius) continue;
    const ux = dx / apart;
    const uy = dy / apart;
    // Never cut away so much that the ball turns inside out.
    const cut = Math.max(me.r * 0.35, (apart * apart + radius * radius - otherRadius * otherRadius) / (2 * apart) - 0.7);
    for (const point of points) {
      const over = (point[0] - me.x) * ux + (point[1] - me.y) * uy - cut;
      if (over > 0) {
        point[0] -= ux * over;
        point[1] -= uy * over;
      }
    }
  }

  for (let pass = 0; pass < SMOOTHING; pass++) {
    points = points.map(([x, y], i) => {
      const [beforeX, beforeY] = points[(i + OUTLINE_POINTS - 1) % OUTLINE_POINTS];
      const [afterX, afterY] = points[(i + 1) % OUTLINE_POINTS];
      return [(beforeX + 2 * x + afterX) / 4, (beforeY + 2 * y + afterY) / 4];
    });
  }
  return `M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z`;
}

/** A ball under a finger: which one, and where the finger wants it. */
export type Held = { index: number; x: number; y: number };

const SPRING = 0.14;
const HELD_SWELL = 1.08;

/**
 * One animation step. The held ball follows the finger and shoves the balls it runs into; every
 * other ball springs back toward home. `settled` is true once nothing is held and all are home.
 */
export function relax(balls: readonly Ball[], held: Held | null): { balls: Ball[]; settled: boolean } {
  const holder = held ? balls[held.index] : null;
  let settled = !held;
  const next = balls.map((b, i) => {
    if (held && i === held.index) {
      return { ...b, x: held.x, y: held.y, swell: b.swell + (HELD_SWELL - b.swell) * 0.35 };
    }
    let x = b.x + (b.homeX - b.x) * SPRING;
    let y = b.y + (b.homeY - b.y) * SPRING;
    if (held && holder) {
      const dx = x - held.x;
      const dy = y - held.y;
      const apart = Math.hypot(dx, dy) || 1;
      // Balls give a little before they move: that's the squish.
      const push = (holder.r + b.r) * 0.9 - apart;
      if (push > 0) {
        x += (dx / apart) * push * 0.45;
        y += (dy / apart) * push * 0.45;
      }
    }
    const swell = b.swell + (1 - b.swell) * 0.25;
    if (Math.abs(x - b.homeX) > 0.4 || Math.abs(y - b.homeY) > 0.4 || Math.abs(swell - 1) > 0.004) settled = false;
    return { ...b, x, y, swell };
  });
  return { balls: settled ? next.map((b) => ({ ...b, x: b.homeX, y: b.homeY, swell: 1 })) : next, settled };
}
