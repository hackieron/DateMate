import { SymbolView } from 'expo-symbols';
import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Platform, Pressable, Text, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { Avatar } from '@/components/avatar';
import { GlassFill } from '@/components/glass';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type MapNode = {
  key: string;
  label: string;
  /** What's in the circle: a picture, an emoji or an icon. */
  art: ReactNode;
  accessibilityLabel: string;
  selected?: boolean;
  /** New plans start here: a star on the node and a solid line to it. */
  usual?: boolean;
  /** Nothing there yet, like inviting a partner or adding a circle. */
  empty?: boolean;
  /** Leave out for nodes that only show something, like a circle's members. */
  onPress?: () => void;
};

const RADIUS_Y = 134;
const NODE_WIDTH = 92;
const DISC = 60;
const CENTER = 88;
/** Room for a node's name, and space around the edges. */
const LABEL = 26;
const EDGE = 20;

/**
 * A small mind map: one thing in the middle and what's connected to it around it. Nodes spread
 * from the middle when `viewKey` changes. It holds at most 8 nodes; the caller folds the rest
 * into a "+N" node.
 */
export function PeopleMap({
  viewKey,
  center,
  nodes,
  onBack,
  caption,
}: {
  viewKey: string;
  center: Omit<MapNode, 'key' | 'usual' | 'empty'>;
  nodes: MapNode[];
  /** Shows a way back from a closer look. */
  onBack?: () => void;
  caption: ReactNode;
}) {
  const c = useTheme();
  const [width, setWidth] = useState(0);
  const still = useReducedMotion();
  const [spread] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (still) return spread.setValue(1);
    spread.setValue(0);
    const animation = Animated.spring(spread, { toValue: 1, friction: 7, tension: 60, useNativeDriver: Platform.OS !== 'web' });
    animation.start();
    return () => animation.stop();
  }, [viewKey, still, spread]);

  const middle = width / 2;
  const radiusX = Math.min((width - NODE_WIDTH) / 2 - 4, 180);
  const placed = nodes.map((node, i) => {
    // Evenly around the middle, starting at the top.
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / nodes.length;
    return { node, dx: Math.cos(angle) * radiusX, dy: Math.sin(angle) * RADIUS_Y };
  });
  // Only as tall as the nodes need, so a map with a few people has no empty half.
  const middleY = EDGE + Math.max(CENTER / 2, ...placed.map((p) => DISC / 2 - p.dy));
  const height = middleY + EDGE + LABEL + Math.max(CENTER / 2, ...placed.map((p) => p.dy + DISC / 2));

  return (
    <View style={{ overflow: 'hidden', borderRadius: Radius.xl, borderWidth: 1, borderColor: c.glassEdge }}>
      <GlassFill />
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height }}>
        {width > 0 ? (
          <>
            {/* Lines go first, so every node sits on top of them. */}
            <Animated.View pointerEvents="none" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, opacity: spread }}>
              {placed.map(({ node, dx, dy }) => {
                const length = Math.hypot(dx, dy);
                const strong = node.usual || node.selected;
                const thick = strong ? 4 : 2;
                return (
                  <View
                    key={node.key}
                    style={{
                      position: 'absolute', width: length, height: thick, borderRadius: Radius.pill,
                      left: middle + dx / 2 - length / 2, top: middleY + dy / 2 - thick / 2,
                      backgroundColor: c.primary, opacity: strong ? 1 : node.empty ? 0.2 : 0.4,
                      transform: [{ rotate: `${Math.atan2(dy, dx)}rad` }],
                    }}
                  />
                );
              })}
            </Animated.View>

            {placed.map(({ node, dx, dy }) => (
              <Animated.View
                key={node.key}
                style={{
                  position: 'absolute', width: NODE_WIDTH, left: middle + dx - NODE_WIDTH / 2, top: middleY + dy - DISC / 2,
                  opacity: spread,
                  transform: [
                    { translateX: spread.interpolate({ inputRange: [0, 1], outputRange: [-dx, 0] }) },
                    { translateY: spread.interpolate({ inputRange: [0, 1], outputRange: [-dy, 0] }) },
                  ],
                }}>
                <Node node={node} size={DISC} />
              </Animated.View>
            ))}

            <View
              pointerEvents="box-none"
              style={{ position: 'absolute', width: NODE_WIDTH + 24, left: middle - (NODE_WIDTH + 24) / 2, top: middleY - CENTER / 2 }}>
              <Node node={{ ...center, key: 'center' }} size={CENTER} main />
            </View>
          </>
        ) : null}

        {onBack ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back to everyone"
            onPress={onBack}
            style={({ pressed }) => ({
              position: 'absolute', top: Spacing.two, left: Spacing.two, minHeight: 44, flexDirection: 'row', alignItems: 'center',
              gap: 2, paddingLeft: Spacing.two, paddingRight: Spacing.three, borderRadius: Radius.pill, borderWidth: 1,
              borderColor: c.border, backgroundColor: c.surfaceSolid, opacity: pressed ? 0.7 : 1,
            })}>
            <SymbolView name={{ ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' }} tintColor={c.primary} size={18} />
            <Text style={{ color: c.primary, fontWeight: '700', fontSize: 13 }}>Everyone</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={{ paddingHorizontal: Spacing.three, paddingBottom: 12 }}>{caption}</View>
    </View>
  );
}

/** A round node with its name under it. Fills are solid, so the lines stop at its edge. */
function Node({ node, size, main }: { node: MapNode; size: number; main?: boolean }) {
  const c = useTheme();
  return (
    <Pressable
      accessibilityRole={node.onPress ? 'button' : 'image'}
      accessibilityLabel={node.accessibilityLabel}
      accessibilityState={node.onPress ? { selected: !!node.selected } : undefined}
      disabled={!node.onPress}
      onPress={node.onPress}
      style={({ pressed }) => ({ alignItems: 'center', gap: Spacing.one, opacity: pressed ? 0.75 : 1 })}>
      <View style={{ width: size, height: size }}>
        <View
          style={{
            width: size, height: size, borderRadius: Radius.pill, overflow: 'hidden', backgroundColor: c.surfaceSolid,
            borderWidth: main || node.selected ? 3 : 2, borderStyle: node.empty ? 'dashed' : 'solid',
            borderColor: main || node.selected ? c.primary : c.border,
          }}>
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: node.selected && !main ? c.backgroundSelected : undefined }}>
            {node.art}
          </View>
        </View>
        {node.usual ? (
          <View
            style={{
              position: 'absolute', top: -4, right: -6, width: 24, height: 24, borderRadius: Radius.pill,
              alignItems: 'center', justifyContent: 'center', backgroundColor: c.primary,
            }}>
            <SymbolView name={{ ios: 'star.fill', android: 'star', web: 'star' }} tintColor={c.primaryText} size={15} />
          </View>
        ) : null}
      </View>
      <View
        style={{
          maxWidth: '100%', paddingHorizontal: Spacing.two, paddingVertical: 2, borderRadius: Radius.pill,
          backgroundColor: node.selected || main ? c.primary : c.surfaceSolid,
        }}>
        <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ color: node.selected || main ? c.primaryText : c.text, fontSize: 12, fontWeight: '700' }}>
          {node.label}
        </Text>
      </View>
    </Pressable>
  );
}

/** A person's picture sized to fill a node. */
export function NodeAvatar({ name, url, main }: { name: string; url: string | null; main?: boolean }) {
  return <Avatar name={name} url={url} size={main ? CENTER - 10 : DISC - 8} />;
}

export function NodeEmoji({ emoji, main }: { emoji: string; main?: boolean }) {
  return <Text style={{ fontSize: main ? 40 : 26 }}>{emoji}</Text>;
}
