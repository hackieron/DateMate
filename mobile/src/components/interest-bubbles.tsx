import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, Text, View, type GestureResponderEvent, type ViewStyle } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import Svg, { Defs, Ellipse, Path, RadialGradient, Stop } from 'react-native-svg';

import { Radius, SphereLight, Spacing } from '@/constants/theme';
import { useActiveTheme, useTheme } from '@/hooks/use-theme';
import { ball, fillGaps, packBubbles, relax, squishPath, type Ball, type Held } from '@/lib/bubble-pack';
import { shadeFor, type BallKind } from '@/lib/bubble-shades';
import type { Couple } from '@/lib/queries';

type Interest = Couple['shared_interests'][number];

/** Diameters. The smallest still fits an emoji, two lines of name and a count. */
const SMALL = 78;
const BIG = 158;

/** How tall the window into the map is. */
const HEIGHT = 380;
const MIN_ZOOM = 0.4;
const MAX_ZOOM = 2;
/** How far past the cluster's edge you can drag. */
const SLACK = 48;
/** Room in the drawing around the cluster, for balls pushed outward. */
const MARGIN = 90;

/** Where the map is: how far it's dragged from the middle, and how far it's zoomed. */
type Camera = { x: number; y: number; zoom: number };
const HOME: Camera = { x: 0, y: 0, zoom: 1 };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Web only: stop the page from scrolling or selecting text while the map is dragged. */
const DRAGGABLE = Platform.OS === 'web' ? ({ touchAction: 'none', userSelect: 'none', cursor: 'grab' } as unknown as ViewStyle) : null;

/** Where the fingers are: how many, the point between them, and how far apart the first two are. */
function fingersOf(e: GestureResponderEvent) {
  const { nativeEvent } = e;
  const touches = nativeEvent.touches?.length ? nativeEvent.touches : [nativeEvent];
  const [a, b] = touches;
  return {
    count: touches.length,
    x: touches.reduce((sum, t) => sum + t.pageX, 0) / touches.length,
    y: touches.reduce((sum, t) => sum + t.pageY, 0) / touches.length,
    spread: a && b ? Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) : 0,
  };
}

/**
 * Where every ball rests: one per interest (bigger the more people picked it, the most common in
 * the middle), then blank ones in the gaps. `halfWidth` and `halfHeight` reach the cluster's edges.
 */
function layOut(interests: Interest[]) {
  const counts = interests.map((i) => i.count);
  const most = Math.max(...counts);
  const least = Math.min(...counts);
  // All equally common: one middle size.
  const share = (i: Interest) => (most === least ? 0.35 : (i.count - least) / (most - least));
  const placed = packBubbles(interests, (i) => Math.round(SMALL + share(i) * (BIG - SMALL)) / 2, (i) => i.slug, 1.1);
  const halfWidth = Math.max(...placed.map((p) => Math.abs(p.x) + p.r));
  const halfHeight = Math.max(...placed.map((p) => Math.abs(p.y) + p.r));

  const named = placed.map((p) => ({
    interest: p.item,
    grow: Math.round(share(p.item) * 4),
    kind: (most > least && p.item.count === most ? 'top' : 'named') as BallKind,
  }));
  // The named balls come first, so a ball's number is also its interest's.
  const balls = [
    ...placed.map((p) => ball(p.item.slug, p.x, p.y, p.r)),
    ...fillGaps(placed, halfWidth + 10, halfHeight + 10).map((p) => ball(`blank:${Math.round(p.x)}:${Math.round(p.y)}`, p.x, p.y, p.r)),
  ];
  return { named, balls, halfWidth, halfHeight };
}

/**
 * Shared interests as a cluster of squishy balls you explore like a map. They flatten where they
 * press into each other, and small blank ones fill the gaps. Drag a named ball to shove the others
 * around (they spring back), drag anywhere else to move the map, and pinch or use the buttons to
 * zoom. Sizes compare within this list, and each named ball also says its count.
 */
export function InterestBubbles({ interests, people }: { interests: Interest[]; people: number }) {
  const c = useTheme();
  const { dark } = useActiveTheme();
  const still = useReducedMotion();
  // Gradient names are shared by the whole page on web, so they carry this map's own prefix.
  const prefix = `ball${useId().replace(/\W/g, '')}`;
  const [width, setWidth] = useState(0);
  const [camera, setCamera] = useState<Camera>(HOME);

  const layout = useMemo(() => layOut(interests), [interests]);
  const { named, halfWidth, halfHeight } = layout;
  // Where balls are while they're being played with. A new layout starts from rest.
  const [moved, setMoved] = useState<{ layout: typeof layout; balls: Ball[] } | null>(null);
  const balls = moved?.layout === layout ? moved.balls : layout.balls;

  const shades = useMemo(
    () => layout.balls.map((b, i) => shadeFor(c, dark, b.key, layout.named[i]?.kind ?? 'blank')),
    [layout, c, dark],
  );

  // The animation runs only while a ball is held or still springing back.
  const sim = useRef<{ layout: typeof layout; balls: Ball[] } | null>(null);
  const held = useRef<Held | null>(null);
  const frame = useRef<number | null>(null);
  const stop = () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
  };
  useEffect(
    () => () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    },
    [],
  );
  const step = () => {
    if (!sim.current) return;
    const next = relax(sim.current.balls, held.current);
    sim.current = { layout: sim.current.layout, balls: next.balls };
    setMoved(sim.current);
    frame.current = next.settled ? null : requestAnimationFrame(step);
  };

  /** The zoom that shows every ball at once, never magnified. */
  const fit = clamp(Math.min((width / 2 - Spacing.two) / (halfWidth + 10), (HEIGHT / 2 - Spacing.two) / (halfHeight + 10)), MIN_ZOOM, 1);

  /** Keeps the cluster from being dragged out of sight. */
  const within = ({ x, y, zoom }: Camera): Camera => {
    const maxX = Math.max(0, halfWidth * zoom - width / 2) + SLACK;
    const maxY = Math.max(0, halfHeight * zoom - HEIGHT / 2) + SLACK;
    return { x: clamp(x, -maxX, maxX), y: clamp(y, -maxY, maxY), zoom };
  };
  /** Zooms around the middle of the window. */
  const zoomed = (from: Camera, factor: number): Camera => {
    const zoom = clamp(from.zoom * factor, MIN_ZOOM, MAX_ZOOM);
    const ratio = zoom / from.zoom;
    return within({ x: from.x * ratio, y: from.y * ratio, zoom });
  };

  const release = () => {
    if (!held.current) return;
    held.current = null;
    // With reduced motion, everything goes straight home.
    if (still) {
      stop();
      sim.current = null;
      setMoved(null);
    }
  };

  // The last finger positions, to move by the difference.
  const last = useRef<ReturnType<typeof fingersOf>>(null);
  const onGrab = (e: GestureResponderEvent) => {
    last.current = fingersOf(e);
    // The finger's spot on the map. The map's children take no touches, so it's relative to the window.
    const x = (e.nativeEvent.locationX - width / 2 - camera.x) / camera.zoom;
    const y = (e.nativeEvent.locationY - HEIGHT / 2 - camera.y) / camera.zoom;
    // Only named balls can be picked up. Anywhere else moves the map.
    let index = -1;
    let nearest = 1;
    for (let i = 0; i < named.length; i++) {
      const away = Math.hypot(balls[i].x - x, balls[i].y - y) / balls[i].r;
      if (away <= nearest) {
        index = i;
        nearest = away;
      }
    }
    if (index >= 0 && last.current.count === 1) {
      held.current = { index, x: balls[index].x, y: balls[index].y };
      sim.current = { layout, balls };
      stop();
      frame.current = requestAnimationFrame(step);
    }
    // On Android, keeps the page from scrolling during the drag.
    return true;
  };
  const onDrag = (e: GestureResponderEvent) => {
    const now = fingersOf(e);
    const before = last.current;
    last.current = now;
    // A second finger means zooming, so let go of any ball.
    if (now.count > 1) release();
    // Lifting or adding a finger moves the point between them, so start over from there.
    if (!before || before.count !== now.count) return;
    const dx = now.x - before.x;
    const dy = now.y - before.y;
    if (held.current) {
      held.current = {
        index: held.current.index,
        x: clamp(held.current.x + dx / camera.zoom, -halfWidth, halfWidth),
        y: clamp(held.current.y + dy / camera.zoom, -halfHeight, halfHeight),
      };
      return;
    }
    setCamera((v) => {
      const panned = within({ ...v, x: v.x + dx, y: v.y + dy });
      return before.spread && now.spread ? zoomed(panned, now.spread / before.spread) : panned;
    });
  };

  const control = (label: string, icon: SymbolViewProps['name'], onPress: () => void) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 44, height: 44, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center',
        backgroundColor: c.surfaceSolid, borderWidth: 1, borderColor: c.border, opacity: pressed ? 0.7 : 1,
      })}>
      <SymbolView name={icon} tintColor={c.primary} size={20} />
    </Pressable>
  );

  const drawingWidth = (halfWidth + MARGIN) * 2;
  const drawingHeight = (halfHeight + MARGIN) * 2;
  const paths = balls.map((_, i) => squishPath(i, balls));

  return (
    <View style={{ gap: Spacing.two }}>
      <View
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        style={{
          height: HEIGHT, overflow: 'hidden', borderRadius: Radius.lg, borderWidth: 1, borderColor: c.border,
          backgroundColor: c.backgroundElement,
        }}>
        <View
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          // The page's own scrolling mustn't take over a drag that started on the map.
          onResponderTerminationRequest={() => false}
          onResponderGrant={onGrab}
          onResponderMove={onDrag}
          onResponderRelease={release}
          onResponderTerminate={release}
          style={[{ flex: 1 }, DRAGGABLE]}>
          {width ? (
            <View
              pointerEvents="none"
              style={{
                width, height: HEIGHT,
                transform: [{ translateX: camera.x }, { translateY: camera.y }, { scale: camera.zoom }],
              }}>
              <Svg
                width={drawingWidth}
                height={drawingHeight}
                viewBox={`${-drawingWidth / 2} ${-drawingHeight / 2} ${drawingWidth} ${drawingHeight}`}
                style={{ position: 'absolute', left: width / 2 - drawingWidth / 2, top: HEIGHT / 2 - drawingHeight / 2 }}>
                <Defs>
                  {shades.map((shade, i) => (
                    <RadialGradient key={i} id={`${prefix}-${i}`} cx="38%" cy="32%" rx="68%" ry="68%" fx="38%" fy="32%">
                      <Stop offset="0" stopColor={shade.light} />
                      <Stop offset="0.58" stopColor={shade.base} />
                      <Stop offset="1" stopColor={shade.rim} />
                    </RadialGradient>
                  ))}
                  <RadialGradient id={`${prefix}-gloss`} cx="50%" cy="50%" rx="50%" ry="50%" fx="50%" fy="50%">
                    <Stop offset="0" stopColor={SphereLight.shine} stopOpacity={dark ? 0.28 : 0.9} />
                    <Stop offset="1" stopColor={SphereLight.shine} stopOpacity={0} />
                  </RadialGradient>
                </Defs>
                {/* Soft shadows go under every ball, so they never darken a neighbor. */}
                {paths.map((d, i) => (
                  <Path key={balls[i].key} d={d} transform="translate(0 3)" fill={SphereLight.shadow} fillOpacity={0.1} />
                ))}
                {paths.map((d, i) => (
                  <Path key={balls[i].key} d={d} fill={`url(#${prefix}-${i})`} />
                ))}
                {balls.map((b, i) => {
                  const x = b.x - b.r * 0.32;
                  const y = b.y - b.r * 0.55;
                  return (
                    <Ellipse
                      key={b.key}
                      cx={x}
                      cy={y}
                      rx={b.r * 0.34}
                      ry={b.r * 0.2}
                      transform={`rotate(-28 ${x} ${y})`}
                      // Fainter on the filled ball, whose text is light.
                      opacity={named[i]?.kind === 'top' ? 0.55 : 1}
                      fill={`url(#${prefix}-gloss)`}
                    />
                  );
                })}
              </Svg>
              {/* Names are ordinary text, so they wrap and are read out like any other. */}
              {named.map(({ interest, grow, kind }, i) => {
                const { x, y, r } = balls[i];
                const ink = kind === 'top' ? c.primaryText : c.text;
                return (
                  <View
                    key={interest.slug}
                    accessible
                    accessibilityLabel={`${interest.name}, picked by ${interest.count} of ${people} people`}
                    style={{
                      position: 'absolute', left: width / 2 + x - r, top: HEIGHT / 2 + y - r, width: r * 2, height: r * 2,
                      alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8,
                    }}>
                    <Text style={{ fontSize: Math.round(r * 0.42) }}>{interest.emoji}</Text>
                    <Text numberOfLines={2} style={{ color: ink, textAlign: 'center', fontWeight: '700', fontSize: 11 + grow, lineHeight: 13 + grow }}>
                      {interest.name}
                    </Text>
                    <Text style={{ color: kind === 'top' ? c.primaryText : c.textSecondary, fontSize: 10 + Math.round(grow / 2) }}>
                      {`${interest.count} of ${people}`}
                    </Text>
                  </View>
                );
              })}
            </View>
          ) : null}
        </View>
      </View>
      {/* Under the map, so they never cover a ball. */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
        <Text style={{ flex: 1, color: c.textSecondary, fontSize: 12 }}>Drag a ball to squish it, or drag the space to look around.</Text>
        {control('Zoom out', { ios: 'minus', android: 'remove', web: 'remove' }, () => setCamera((v) => zoomed(v, 1 / 1.3)))}
        {control('Zoom in', { ios: 'plus', android: 'add', web: 'add' }, () => setCamera((v) => zoomed(v, 1.3)))}
        {control('Show all interests', { ios: 'arrow.up.left.and.arrow.down.right', android: 'fit_screen', web: 'fit_screen' }, () =>
          setCamera({ x: 0, y: 0, zoom: fit }),
        )}
      </View>
    </View>
  );
}
