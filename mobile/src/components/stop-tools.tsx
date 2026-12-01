import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** The controls inside an opened stop on the plan page. */

type Icon = SymbolViewProps['name'];

/** An icon over a short label. Tiles in a row share its width equally. */
export function ActionTile({
  icon,
  label,
  onPress,
  loading,
  disabled,
  danger,
  accessibilityLabel,
  third,
}: {
  icon: Icon;
  label: string;
  onPress: () => void;
  /** Shows a spinner in place of the icon. */
  loading?: boolean;
  disabled?: boolean;
  /** For actions that take something away. The label has to say so too. */
  danger?: boolean;
  accessibilityLabel?: string;
  /** Three to a line, for groups too big for one. */
  third?: boolean;
}) {
  const c = useTheme();
  const tint = danger ? c.danger : c.primary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled, busy: loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => ({
        flexGrow: 1, flexBasis: third ? '30%' : 0, minWidth: 60, minHeight: 76, alignItems: 'center', justifyContent: 'center', gap: 6,
        paddingHorizontal: Spacing.one, paddingVertical: Spacing.two, borderRadius: Radius.lg, borderWidth: 1,
        borderColor: pressed || loading || danger ? tint : c.border,
        backgroundColor: pressed || loading ? c.backgroundSelected : c.backgroundElement,
        opacity: disabled ? 0.45 : 1,
        // Gives way under the finger.
        transform: [{ scale: pressed ? 0.96 : 1 }],
      })}>
      <View
        style={{
          width: 34, height: 34, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center',
          backgroundColor: c.backgroundSelected,
        }}>
        {loading ? <ActivityIndicator size="small" color={tint} /> : <SymbolView name={icon} tintColor={tint} size={20} />}
      </View>
      <Text numberOfLines={2} style={{ color: danger ? c.danger : c.text, fontSize: 12, fontWeight: '600', textAlign: 'center' }}>
        {label}
      </Text>
    </Pressable>
  );
}

/** A wide button that says what it does in a second line, for the main way to change something. */
export function ActionRow({ icon, title, hint, onPress }: { icon: Icon; title: string; hint: string; onPress: () => void }) {
  const c = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${hint}`}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: Spacing.two,
        borderRadius: Radius.lg, borderWidth: 1, borderColor: c.primary, backgroundColor: c.backgroundSelected,
        opacity: pressed ? 0.75 : 1, transform: [{ scale: pressed ? 0.98 : 1 }],
      })}>
      <View
        style={{
          width: 40, height: 40, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center',
          backgroundColor: c.primary,
        }}>
        <SymbolView name={icon} tintColor={c.primaryText} size={22} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: c.text, fontSize: 15, fontWeight: '800' }}>{title}</Text>
        <Text style={{ color: c.textSecondary, fontSize: 12 }}>{hint}</Text>
      </View>
      <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} tintColor={c.primary} size={22} />
    </Pressable>
  );
}

/** A setting of the stop: an icon and its name above the control. */
export function StopField({ icon, label, children }: { icon: Icon; label: string; children: ReactNode }) {
  const c = useTheme();
  return (
    <View style={{ gap: Spacing.two }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <SymbolView name={icon} tintColor={c.primary} size={16} />
        <Text style={{ color: c.text, fontSize: 14, fontWeight: '700' }}>{label}</Text>
      </View>
      {children}
    </View>
  );
}
