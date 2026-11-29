import { BlurTargetView, BlurView } from 'expo-blur';
import { createContext, useContext, useRef, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { useActiveTheme, useTheme, withAlpha } from '@/hooks/use-theme';

/**
 * The frosted glass look. Change the recipe here and every panel follows.
 *
 * A glass panel puts <GlassFill /> first, has `overflow: 'hidden'`, no `backgroundColor`
 * of its own, and a `c.glassEdge` border.
 */

const BLUR_INTENSITY = 40;

/** How solid the color over the blur is. Higher is easier to read and less see-through. */
const ALPHA = {
  /** A panel over the still background. */
  panel: { light: 0.4, dark: 0.45 },
  /** Over scrolling content or the map, which is busier. */
  live: { light: 0.6, dark: 0.6 },
  /** A panel inside another panel: color only. */
  nested: { light: 0.5, dark: 0.5 },
  /** No blur here, so the color alone has to keep text readable. */
  panelNoBlur: { light: 0.8, dark: 0.82 },
  liveNoBlur: { light: 0.95, dark: 0.95 },
} as const;

/** Android needs 12 or later to blur at a reasonable speed. */
const CAN_BLUR = Platform.OS !== 'android' || Number(Platform.Version) >= 31;
/** Android divides the blur strength by this. The library's default, 4, is barely visible. */
const ANDROID_BLUR_REDUCTION = 2;
/** Android's blur is softer than the web's, so less color goes over a live one. */
const ANDROID_LIVE_ALPHA = 0.5;

type Target = RefObject<ComponentRef<typeof View> | null>;
const Backdrop = createContext<Target | undefined>(undefined);
const LiveBackdrop = createContext<Target | undefined>(undefined);
const Nested = createContext(false);

/**
 * A screen's background. Android can only blur what's inside a BlurTargetView, and the panels
 * must stay outside it, so the background art goes in and `children` sit on top.
 */
export function GlassBackdrop({ color, art, children }: { color: string; art: ReactNode; children: ReactNode }) {
  const target = useRef<ComponentRef<typeof View>>(null);
  return (
    <View style={{ flex: 1, backgroundColor: color }}>
      {/* Drawn first, so it's ready before any panel asks for it. */}
      <BlurTargetView ref={target} pointerEvents="none" style={StyleSheet.absoluteFill}>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: color }]} />
        {art}
      </BlurTargetView>
      <Backdrop.Provider value={target}>{children}</Backdrop.Provider>
    </View>
  );
}

/**
 * For panels floating over something that moves, like the map. `content` is what gets blurred
 * and stays touchable; `children` are the panels, drawn over it. Without this, `live` panels
 * on Android get a nearly solid tint instead.
 */
export function GlassLiveBackdrop({ content, children }: { content: ReactNode; children: ReactNode }) {
  const target = useRef<ComponentRef<typeof View>>(null);
  return (
    <>
      <BlurTargetView ref={target} style={StyleSheet.absoluteFill}>
        {content}
      </BlurTargetView>
      <LiveBackdrop.Provider value={target}>{children}</LiveBackdrop.Provider>
    </>
  );
}

/** Wrap a glass panel's content, so panels inside it don't blur a second time. */
export function GlassNest({ children }: { children: ReactNode }) {
  return <Nested.Provider value>{children}</Nested.Provider>;
}

export function GlassFill({
  live,
  color,
  dark: forceDark,
}: {
  /** Set for panels floating over scrolling content or the map. */
  live?: boolean;
  /** A solid "#RRGGBB" to tint with, instead of the theme's surface. */
  color?: string;
  /** For screens that don't follow the theme. */
  dark?: boolean;
}) {
  const c = useTheme();
  const themeDark = useActiveTheme().dark;
  const dark = forceDark ?? themeDark;
  const stillTarget = useContext(Backdrop);
  const liveTarget = useContext(LiveBackdrop);
  const target = live ? liveTarget : stillTarget;
  const nested = useContext(Nested);

  // Android can only blur a marked target. The web and iOS blur whatever is behind.
  const blur = !nested && CAN_BLUR && (Platform.OS !== 'android' || !!target);
  const kind = nested ? 'nested' : live ? (blur ? 'live' : 'liveNoBlur') : blur ? 'panel' : 'panelNoBlur';
  const alpha = kind === 'live' && Platform.OS === 'android' ? ANDROID_LIVE_ALPHA : ALPHA[kind][dark ? 'dark' : 'light'];

  return (
    // Behind the panel's content, above its (empty) background.
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: -1 }]}>
      {blur ? (
        <BlurView
          intensity={BLUR_INTENSITY}
          tint={dark ? 'dark' : 'light'}
          blurTarget={target}
          blurMethod="dimezisBlurViewSdk31Plus"
          blurReductionFactor={ANDROID_BLUR_REDUCTION}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      <View
        style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(color ?? c.surfaceSolid, alpha) }]}
      />
    </View>
  );
}
