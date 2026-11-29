import { Pressable, ScrollView, Text, View } from 'react-native';

import { Chip } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { addMinutes, formatTime, localIsoDate } from '@/lib/plans';

/** Horizontal strip of the next few weeks. No native date picker needed (works on web too). */
export function DateStrip({ value, onChange, days = 28 }: { value: string; onChange: (iso: string) => void; days?: number }) {
  const today = new Date();
  const options = Array.from({ length: days }, (_, i) => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
    const label =
      i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : d.toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric' });
    return { iso: localIsoDate(d), label };
  });
  // Keep an existing plan's date selectable even if it's outside the strip.
  if (!options.some((o) => o.iso === value)) options.unshift({ iso: value, label: value });

  return (
    // A horizontal ScrollView grows to fill the screen's height by default, stretching the chips with it.
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ flexGrow: 0 }}
      contentContainerStyle={{ gap: Spacing.two, alignItems: 'center' }}>
      {options.map((o) => (
        <Chip key={o.iso} label={o.label} selected={o.iso === value} onPress={() => onChange(o.iso)} />
      ))}
    </ScrollView>
  );
}

/** − 6:30 PM + in 15-minute steps. */
export function TimeStepper({ value, onChange, step = 15 }: { value: string; onChange: (hhmm: string) => void; step?: number }) {
  const c = useTheme();
  const button = (label: string, delta: number) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={delta < 0 ? `${step} minutes earlier` : `${step} minutes later`}
      onPress={() => onChange(addMinutes(value, delta))}
      style={({ pressed }) => ({
        width: 44, height: 44, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center',
        backgroundColor: c.backgroundElement, borderWidth: 1, borderColor: c.border, opacity: pressed ? 0.7 : 1,
      })}>
      <Text style={{ color: c.text, fontSize: 22, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three }}>
      {button('−', -step)}
      <Text style={{ color: c.text, fontSize: 22, fontWeight: '800', minWidth: 110, textAlign: 'center' }}>{formatTime(value)}</Text>
      {button('+', step)}
    </View>
  );
}

/** − 1h 30m + for stop length. */
export function DurationStepper({ value, onChange }: { value: number; onChange: (min: number) => void }) {
  const c = useTheme();
  const label = value >= 60 ? `${Math.floor(value / 60)}h${value % 60 ? ` ${value % 60}m` : ''}` : `${value} min`;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
      <Chip label="−" onPress={() => onChange(Math.max(15, value - 15))} />
      <Text style={{ color: c.text, fontWeight: '700', minWidth: 70, textAlign: 'center' }}>{label}</Text>
      <Chip label="+" onPress={() => onChange(Math.min(720, value + 15))} />
    </View>
  );
}
