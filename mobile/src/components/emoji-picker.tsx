import { Pressable, Text, View } from 'react-native';

import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** Icons a circle can pick. They are the circle's own data, like a place category's emoji. */
export const CIRCLE_EMOJIS = ['👥', '🎤', '🍜', '🏖️', '🎮', '🏀', '💼', '🎓', '🏡', '⛰️', '🎬', '☕'] as const;

/** A circle's icon. */
export function EmojiPicker({ value, onChange }: { value: string; onChange: (emoji: string) => void }) {
  const c = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Circle icon" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
      {CIRCLE_EMOJIS.map((e) => {
        const selected = e === value;
        return (
          <Pressable
            key={e}
            accessibilityRole="radio"
            aria-checked={selected}
            accessibilityLabel={`Icon ${e}`}
            onPress={() => onChange(e)}
            style={({ pressed }) => ({
              width: 48, height: 48, borderRadius: Radius.lg, alignItems: 'center', justifyContent: 'center',
              borderWidth: selected ? 2 : 1, borderColor: selected ? c.primary : c.border,
              backgroundColor: selected ? c.backgroundSelected : c.backgroundElement, opacity: pressed ? 0.7 : 1,
            })}>
            <Text style={{ fontSize: 24 }}>{e}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
