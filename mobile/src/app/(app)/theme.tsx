import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { BackHeader, Body, Screen } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { THEMES, type Theme } from '@/constants/themes';
import { useActiveTheme, useTheme } from '@/hooks/use-theme';
import { useThemeStore } from '@/stores/theme';

/**
 * Monkeytype-style theme picker: search, each row drawn in its own colors, and the whole app
 * previews a theme while you hover it (web) or arrow through the list. Tap or Enter to keep it.
 */
export default function ThemePicker() {
  const c = useTheme();
  const active = useActiveTheme();
  const { themeId, select, preview } = useThemeStore();
  const [search, setSearch] = useState('');
  const [highlight, setHighlight] = useState(-1);

  // Leaving the screen drops any preview that wasn't chosen.
  useEffect(() => () => preview(null), [preview]);

  const query = search.trim().toLowerCase();
  const matches = THEMES.filter((t) => t.name.includes(query));

  const move = (step: number) => {
    if (!matches.length) return;
    const next = highlight < 0 ? (step > 0 ? 0 : matches.length - 1) : (highlight + step + matches.length) % matches.length;
    setHighlight(next);
    preview(matches[next].id);
  };

  const onKey = (key: string) => {
    if (key === 'ArrowDown') move(1);
    else if (key === 'ArrowUp') move(-1);
    else if (key === 'Escape') {
      setHighlight(-1);
      preview(null);
    }
  };

  return (
    <Screen top>
      <BackHeader title="Theme" onBack={router.back} />
      <TextInput
        value={search}
        onChangeText={(v) => {
          setSearch(v);
          setHighlight(-1);
          preview(null);
        }}
        onKeyPress={(e) => onKey(e.nativeEvent.key)}
        onSubmitEditing={() => {
          const pick = matches[Math.max(highlight, 0)];
          if (pick) select(pick.id);
        }}
        submitBehavior="submit"
        placeholder="Search themes"
        placeholderTextColor={c.textSecondary}
        accessibilityLabel="Search themes"
        autoCapitalize="none"
        autoCorrect={false}
        style={{
          backgroundColor: c.backgroundElement, color: c.text, borderColor: c.border, borderWidth: 1,
          borderRadius: Radius.md, paddingHorizontal: Spacing.three, paddingVertical: 12, fontSize: 16,
        }}
      />

      <View style={{ gap: Spacing.two }}>
        {!query ? (
          <SystemRow
            selected={themeId === 'system'}
            onPress={() => {
              setHighlight(-1);
              select('system');
            }}
          />
        ) : null}
        {matches.map((t, i) => (
          <ThemeRow
            key={t.id}
            theme={t}
            selected={themeId === t.id}
            highlighted={highlight === i || active.id === t.id}
            onPress={() => {
              setHighlight(-1);
              select(t.id);
            }}
            onHoverIn={() => preview(t.id)}
            onHoverOut={() => preview(null)}
          />
        ))}
        {!matches.length ? <Body muted>No theme matches “{search}”.</Body> : null}
      </View>
      <Body muted>Your theme is saved on this device only.</Body>
    </Screen>
  );
}

function SystemRow({ selected, onPress }: { selected: boolean; onPress: () => void }) {
  const c = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={{
        minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
        paddingHorizontal: Spacing.three, borderRadius: Radius.md, borderWidth: 1, borderColor: selected ? c.primary : c.border,
      }}>
      <Text style={{ color: c.text, fontSize: 16, fontWeight: selected ? '700' : '500' }}>match device</Text>
      {selected ? <Text style={{ color: c.primary, fontWeight: '700' }}>Selected</Text> : null}
    </Pressable>
  );
}

function ThemeRow({
  theme,
  selected,
  highlighted,
  ...handlers
}: {
  theme: Theme;
  selected: boolean;
  highlighted: boolean;
  onPress: () => void;
  onHoverIn: () => void;
  onHoverOut: () => void;
}) {
  const t = theme.colors;
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={`${theme.name} theme`}
      {...handlers}
      style={{
        minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: Spacing.two,
        paddingHorizontal: Spacing.three, borderRadius: Radius.md, borderWidth: 2,
        backgroundColor: t.background, borderColor: highlighted ? t.primary : t.border,
      }}>
      <Text style={{ flex: 1, color: t.text, fontSize: 16, fontWeight: selected ? '700' : '500' }}>{theme.name}</Text>
      {selected ? <Text style={{ color: t.primary, fontWeight: '700' }}>Selected</Text> : null}
      <View style={{ flexDirection: 'row', gap: Spacing.one }}>
        {[t.primary, t.textSecondary, t.text].map((color, i) => (
          <View key={i} style={{ width: 14, height: 14, borderRadius: Radius.pill, backgroundColor: color }} />
        ))}
      </View>
    </Pressable>
  );
}
