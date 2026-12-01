import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { useTheme, withAlpha } from '@/hooks/use-theme';

/** The moving, squishy parts of the bottom bar. With reduced motion, everything just snaps. */

/** Loose enough to overshoot a few times, which is what reads as jelly. */
const JELLY = { mass: 1, damping: 7, stiffness: 260 };
/** The liquid's front runs ahead and its tail catches up, so it stretches on the way. */
const LEAD = { mass: 1, damping: 19, stiffness: 340 };
const TAIL = { mass: 1, damping: 17, stiffness: 150 };

/**
 * How squashed something is: above 0 is wide and short, below 0 is narrow and tall.
 * It sinks while held and wobbles back to rest when let go.
 */
function useJelly(depth: number) {
  const still = useReducedMotion();
  const squish = useSharedValue(0);
  return {
    squish,
    pressIn: () => {
      if (!still) squish.set(withTiming(depth, { duration: 90 }));
    },
    pressOut: () => {
      // Finishes the squash first, so even a very quick tap wobbles.
      if (!still) squish.set(withSequence(withTiming(depth, { duration: 50 }), withSpring(0, JELLY)));
    },
  };
}

const BLOB_HEIGHT = 46;

/** The drop of liquid behind the open tab. `slot` is one tab's width and `index` its place in the bar. */
export function LiquidBlob({ index, slot, inset, height }: { index: number; slot: number; inset: number; height: number }) {
  const c = useTheme();
  const still = useReducedMotion();
  const gap = 3;
  const width = slot - gap * 2;
  const target = inset + index * slot + gap;
  const left = useSharedValue(target);
  const right = useSharedValue(target + width);
  const last = useRef({ target, slot });

  useEffect(() => {
    const from = last.current;
    last.current = { target, slot };
    // A new bar width (rotation, window size) moves it without a show.
    if (still || from.slot !== slot) {
      left.set(target);
      right.set(target + width);
    } else if (from.target !== target) {
      const forward = target > from.target;
      left.set(withSpring(target, forward ? TAIL : LEAD));
      right.set(withSpring(target + width, forward ? LEAD : TAIL));
    }
  }, [target, slot, width, still, left, right]);

  const style = useAnimatedStyle(() => {
    const now = Math.max(right.get() - left.get(), width * 0.6);
    // The longer it stretches, the thinner it gets, like it holds the same amount of liquid.
    const thin = interpolate(now / width, [0.6, 1, 2.6], [1.12, 1, 0.62], 'clamp');
    return { left: left.get(), width: now, transform: [{ scaleY: thin }] };
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: 'absolute', top: (height - BLOB_HEIGHT) / 2, height: BLOB_HEIGHT, borderRadius: 18,
          // A faint tint with no outline, so it melts into whatever is behind the glass.
          backgroundColor: withAlpha(c.primary, 0.12),
        },
        style,
      ]}
    />
  );
}

/** An icon only. `label` is what screen readers say. */
export function TabButton({
  label, icon, focused, height, onPress,
}: {
  label: string;
  icon: SymbolViewProps['name'];
  focused: boolean;
  height: number;
  onPress: () => void;
}) {
  const c = useTheme();
  const still = useReducedMotion();
  const { squish, pressIn, pressOut } = useJelly(0.2);
  const hop = useSharedValue(0);
  const wasFocused = useRef(focused);

  // The icon jumps when its tab opens.
  useEffect(() => {
    const opened = focused && !wasFocused.current;
    wasFocused.current = focused;
    if (opened && !still) {
      hop.set(withSequence(withTiming(-9, { duration: 130, easing: Easing.out(Easing.quad) }), withSpring(0, JELLY)));
    }
  }, [focused, still, hop]);

  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: hop.get() }, { scaleX: 1 + squish.get() }, { scaleY: 1 - squish.get() }],
  }));

  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={label}
      aria-selected={focused}
      onPress={onPress}
      onPressIn={pressIn}
      onPressOut={pressOut}
      style={({ pressed }) => ({
        flex: 1, height, alignItems: 'center', justifyContent: 'center', opacity: pressed && still ? 0.6 : 1,
      })}>
      <Animated.View style={iconStyle}>
        <SymbolView name={icon} tintColor={focused ? c.primary : c.textSecondary} size={26} />
      </Animated.View>
    </Pressable>
  );
}

/** Where the splash droplets fly, in degrees (-90 is straight up), with how far and how big. */
const DROPS = [
  { angle: -172, reach: 52, size: 6 },
  { angle: -140, reach: 60, size: 10 },
  { angle: -108, reach: 54, size: 7 },
  { angle: -72, reach: 62, size: 9 },
  { angle: -40, reach: 55, size: 6 },
  { angle: -8, reach: 52, size: 8 },
];
const SPLASH_MS = 520;
/** How long the splash gets before the next screen covers it. */
const OPEN_DELAY_MS = 130;

const ADD = 58;
const ADD_RADIUS = 21;
/** The gap of screen color around the add button, which sets it apart from the bar. */
const RING = 5;
export const ADD_OUTER = ADD + RING * 2;

/** The "new plan" button: the bar's own color, bigger, and standing partly above it. */
export function JellyAddButton({ label, onPress }: { label: string; onPress: () => void }) {
  const c = useTheme();
  const still = useReducedMotion();
  const { squish, pressIn, pressOut } = useJelly(0.16);
  const turn = useSharedValue(0);
  const turns = useRef(0);
  const splash = useSharedValue(1);
  const opening = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Stays pink until the next screen opens, so even a quick tap shows it.
  const [chosen, setChosen] = useState(false);

  useEffect(() => () => clearTimeout(opening.current), []);

  const press = () => {
    if (still) return onPress();
    // One tap, one screen, however fast the taps come.
    if (opening.current) return;
    setChosen(true);
    // A plus looks the same every quarter turn, so it can keep spinning the same way.
    turns.current += 1;
    turn.set(withSpring(turns.current * 180, { mass: 1, damping: 12, stiffness: 170 }));
    splash.set(0);
    splash.set(withTiming(1, { duration: SPLASH_MS, easing: Easing.out(Easing.cubic) }));
    opening.current = setTimeout(() => {
      opening.current = undefined;
      setChosen(false);
      onPress();
    }, OPEN_DELAY_MS);
  };

  const bodyStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: 1 + squish.get() }, { scaleY: 1 - squish.get() }],
  }));
  const iconStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get()}deg` }] }));

  return (
    <View pointerEvents="box-none" style={{ width: ADD_OUTER, height: ADD_OUTER }}>
      {DROPS.map((drop) => (
        <Droplet key={drop.angle} {...drop} splash={splash} center={ADD_OUTER / 2} />
      ))}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={press}
        onPressIn={pressIn}
        onPressOut={pressOut}>
        {({ pressed }) => {
          const lit = pressed || chosen;
          return (
            <Animated.View
              style={[
                {
                  width: ADD_OUTER, height: ADD_OUTER, padding: RING, borderRadius: ADD_RADIUS + RING,
                  backgroundColor: c.background, transformOrigin: 'bottom', opacity: pressed && still ? 0.8 : 1,
                },
                bodyStyle,
              ]}>
              {/* Solid, since see-through layers over the bar would darken where they overlap. */}
              <View style={{ width: ADD, height: ADD, borderRadius: ADD_RADIUS, backgroundColor: c.surfaceSolid, overflow: 'hidden' }}>
                <View
                  style={{
                    flex: 1, alignItems: 'center', justifyContent: 'center',
                    backgroundColor: lit ? withAlpha(c.primary, 0.12) : 'transparent',
                  }}>
                  <Animated.View style={iconStyle}>
                    <SymbolView name={{ ios: 'plus', android: 'add', web: 'add' }} tintColor={lit ? c.primary : c.textSecondary} size={32} />
                  </Animated.View>
                </View>
              </View>
            </Animated.View>
          );
        }}
      </Pressable>
    </View>
  );
}

function Droplet({
  angle, reach, size, splash, center,
}: (typeof DROPS)[number] & { splash: SharedValue<number>; center: number }) {
  const c = useTheme();
  const style = useAnimatedStyle(() => {
    const t = splash.get();
    const distance = interpolate(t, [0, 1], [center * 0.7, reach]);
    const radians = (angle * Math.PI) / 180;
    return {
      opacity: interpolate(t, [0, 0.6, 1], [1, 0.9, 0], 'clamp'),
      transform: [
        { translateX: Math.cos(radians) * distance },
        // They sag a little at the end, like drops falling.
        { translateY: Math.sin(radians) * distance + t * t * 10 },
        { scale: interpolate(t, [0, 0.35, 1], [0.6, 1, 0.2]) },
      ],
    };
  });
  return (
    <Animated.View
      aria-hidden
      pointerEvents="none"
      style={[
        {
          position: 'absolute', left: center - size / 2, top: center - size / 2,
          width: size, height: size, borderRadius: size / 2,
          backgroundColor: withAlpha(c.primary, 0.3),
        },
        style,
      ]}
    />
  );
}
