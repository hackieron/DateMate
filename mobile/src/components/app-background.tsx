import { Text, View, type TextStyle, type ViewStyle } from 'react-native';

import { Radius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * The soft shapes and hearts behind signed-in screens. Every color comes from the active theme,
 * so it changes with the theme picker. Plain views: no images or native modules.
 *
 * It's the art inside `GlassBackdrop` (components/glass.tsx), which `Screen` already uses.
 */
export function AppBackground() {
  const c = useTheme();

  // A circle stretched sideways and tilted reads as a wave.
  const wave = (size: number, color: string, opacity: number, place: ViewStyle, tilt: string) => (
    <View
      style={{
        position: 'absolute', width: size, height: size, borderRadius: Radius.pill, backgroundColor: color, opacity,
        transform: [{ rotate: tilt }, { scaleX: 1.6 }], ...place,
      }}
    />
  );
  const mark = (glyph: string, size: number, opacity: number, place: TextStyle) => (
    <Text allowFontScaling={false} style={{ position: 'absolute', color: c.primary, fontSize: size, opacity, ...place }}>
      {glyph}
    </Text>
  );
  // The variation selector keeps Android from drawing the heart as a color emoji.
  const heart = '♥︎';

  return (
    <View
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, overflow: 'hidden' }}>
      {/* Tint shapes use backgroundSelected, a surface every theme keeps readable under text. */}
      {wave(300, c.backgroundSelected, 0.9, { top: -170, right: -100 }, '28deg')}
      {wave(220, c.primary, c.wash * 0.8, { top: -90, left: -130 }, '-20deg')}
      {/* Color behind the middle of the screen gives the glass panels something to blur. */}
      {wave(230, c.primary, c.wash * 0.9, { top: 170, right: -150 }, '-35deg')}
      {wave(190, c.primary, c.wash * 0.75, { top: 400, left: -130 }, '30deg')}
      {wave(340, c.backgroundSelected, 1, { bottom: -240, left: -130 }, '18deg')}
      {wave(300, c.primary, c.wash, { bottom: -170, right: -130 }, '-22deg')}

      {mark(heart, 30, 0.2, { top: 66, left: '52%' })}
      {mark(heart, 26, 0.18, { top: 210, right: 14 })}
      {mark(heart, 38, 0.16, { bottom: 112, left: 20 })}
      {mark(heart, 30, 0.2, { bottom: 40, right: 26 })}
      {mark('✦', 18, 0.22, { top: 40, right: 24 })}
      {mark('✦', 12, 0.2, { top: 128, left: '62%' })}
    </View>
  );
}
