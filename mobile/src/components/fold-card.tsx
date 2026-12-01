import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useState, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';

import { GlassFill, GlassNest } from '@/components/glass';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** A section card that folds up. Its summary stays under the title, so a folded one still says something. */
export function FoldCard({
  icon,
  title,
  summary,
  startOpen = false,
  children,
}: {
  icon: SymbolViewProps['name'];
  title: string;
  summary: string;
  startOpen?: boolean;
  children: ReactNode;
}) {
  const c = useTheme();
  const [open, setOpen] = useState(startOpen);

  return (
    <View style={{ overflow: 'hidden', borderRadius: Radius.xl, borderWidth: 1, borderColor: c.glassEdge, padding: Spacing.three, gap: Spacing.three }}>
      <GlassFill />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title}, ${summary}`}
        accessibilityHint={open ? 'Hides this section' : 'Shows this section'}
        accessibilityState={{ expanded: open }}
        aria-expanded={open}
        onPress={() => setOpen(!open)}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: Spacing.three, opacity: pressed ? 0.7 : 1 })}>
        <View
          style={{
            width: 48, height: 48, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center',
            backgroundColor: c.backgroundSelected,
          }}>
          <SymbolView name={icon} tintColor={c.primary} size={24} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: c.text, fontWeight: '800', fontSize: 18 }}>{title}</Text>
          <Text style={{ color: c.textSecondary, fontSize: 13 }}>{summary}</Text>
        </View>
        <SymbolView
          name={open
            ? { ios: 'chevron.up', android: 'keyboard_arrow_up', web: 'keyboard_arrow_up' }
            : { ios: 'chevron.down', android: 'keyboard_arrow_down', web: 'keyboard_arrow_down' }}
          tintColor={c.primary}
          size={24}
        />
      </Pressable>
      {open ? (
        <GlassNest>
          <View style={{ gap: Spacing.two }}>{children}</View>
        </GlassNest>
      ) : null}
    </View>
  );
}
