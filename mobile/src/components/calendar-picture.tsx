import { Text, View } from 'react-native';

import { Radius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** Two people and a heart on a calendar page, drawn with views so it follows the theme. */
export function CalendarPicture() {
  const c = useTheme();
  const person = (opacity: number) => (
    <View style={{ alignItems: 'center', gap: 2, opacity }}>
      <View style={{ width: 16, height: 16, borderRadius: Radius.pill, backgroundColor: c.primary }} />
      <View style={{ width: 28, height: 15, borderTopLeftRadius: 14, borderTopRightRadius: 14, backgroundColor: c.primary }} />
    </View>
  );
  const ring = (left: number) => (
    <View style={{ position: 'absolute', top: 0, left, width: 8, height: 20, borderRadius: Radius.pill, backgroundColor: c.primary }} />
  );

  return (
    <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: 88, paddingTop: 8 }}>
      <View style={{ borderRadius: Radius.lg, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceSolid, overflow: 'hidden' }}>
        <View style={{ height: 20, backgroundColor: c.backgroundSelected }} />
        <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-end', gap: 6, paddingVertical: 10 }}>
          {person(1)}
          {person(0.6)}
        </View>
        <Text allowFontScaling={false} style={{ position: 'absolute', top: 21, alignSelf: 'center', color: c.primary, fontSize: 15 }}>
          {'♥︎'}
        </Text>
      </View>
      {ring(20)}
      {ring(60)}
    </View>
  );
}
