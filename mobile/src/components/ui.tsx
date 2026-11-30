import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { ReactNode, useEffect } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppBackground } from '@/components/app-background';
import { useTabBarSpace } from '@/components/floating-tab-bar';
import { GlassBackdrop, GlassFill, GlassNest } from '@/components/glass';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { toast } from '@/stores/toast';

export function Screen({ children, top }: { children: ReactNode; top?: boolean }) {
  const c = useTheme();
  // On a tab, the last content has to scroll clear of the floating bar.
  const tabBarSpace = useTabBarSpace();
  return (
    <GlassBackdrop color={c.background} art={<AppBackground />}>
      <SafeAreaView style={{ flex: 1 }}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            contentContainerStyle={[
              styles.screen,
              top && { justifyContent: 'flex-start' },
              tabBarSpace > 0 && { paddingBottom: Spacing.three + tabBarSpace },
            ]}
            keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </GlassBackdrop>
  );
}

/** One part of a form: an icon, a heading and its control, grouped in a card. */
export function SectionCard({
  icon,
  title,
  hint,
  children,
}: {
  icon: SymbolViewProps['name'];
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  const c = useTheme();
  return (
    <View style={[styles.sectionCard, { borderColor: c.glassEdge }]}>
      <GlassFill />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three }}>
        <View
          style={{
            width: 48, height: 48, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center',
            backgroundColor: c.backgroundSelected,
          }}>
          <SymbolView name={icon} tintColor={c.primary} size={24} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text accessibilityRole="header" style={{ color: c.text, fontWeight: '800', fontSize: 18 }}>
            {title}
          </Text>
          {hint ? <Text style={{ color: c.textSecondary, fontSize: 13 }}>{hint}</Text> : null}
        </View>
      </View>
      <GlassNest>{children}</GlassNest>
    </View>
  );
}

/** One choice in a pick-one group. A check mark shows the pick, so it doesn't rely on color. */
export function ChoiceTile({
  label,
  icon,
  selected,
  onPress,
  style,
}: {
  label: string;
  icon?: SymbolViewProps['name'];
  selected: boolean;
  onPress: () => void;
  style?: ViewStyle;
}) {
  const c = useTheme();
  const ink = selected ? c.primaryText : c.text;
  return (
    <Pressable
      accessibilityRole="radio"
      aria-checked={selected}
      onPress={onPress}
      style={({ pressed }) => [
        styles.choice,
        {
          backgroundColor: selected ? c.primary : c.backgroundElement,
          borderColor: selected ? c.primary : c.border,
          opacity: pressed ? 0.75 : 1,
        },
        style,
      ]}>
      {icon ? <SymbolView name={icon} tintColor={selected ? c.primaryText : c.primary} size={18} /> : null}
      <Text style={{ color: ink, fontWeight: '700', fontSize: 14 }}>{label}</Text>
      {selected ? (
        <SymbolView name={{ ios: 'checkmark.circle.fill', android: 'check_circle', web: 'check_circle' }} tintColor={ink} size={16} />
      ) : null}
    </Pressable>
  );
}

/** A screen's main action, as a wide rounded button with an arrow. */
export function ArrowAction({ title, onPress, loading }: { title: string; onPress: () => void; loading?: boolean }) {
  const c = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: loading }}
      disabled={loading}
      onPress={onPress}
      style={({ pressed }) => [styles.arrowAction, { backgroundColor: c.primary, opacity: loading ? 0.6 : pressed ? 0.85 : 1 }]}>
      {loading ? (
        <ActivityIndicator color={c.primaryText} />
      ) : (
        <Text style={{ color: c.primaryText, fontSize: 18, fontWeight: '800' }}>{title}</Text>
      )}
      <View style={[styles.arrowCircle, { backgroundColor: c.primaryText }]}>
        <SymbolView name={{ ios: 'arrow.right', android: 'arrow_forward', web: 'arrow_forward' }} tintColor={c.primary} size={20} />
      </View>
    </Pressable>
  );
}

export function Title({ children, subtitle }: { children: ReactNode; subtitle?: string }) {
  const c = useTheme();
  return (
    <View style={{ gap: Spacing.two, marginBottom: Spacing.three }}>
      <Text style={[styles.title, { color: c.text }]}>{children}</Text>
      {subtitle ? <Text style={[styles.body, { color: c.textSecondary }]}>{subtitle}</Text> : null}
    </View>
  );
}

export function Body({ children, muted }: { children: ReactNode; muted?: boolean }) {
  const c = useTheme();
  return <Text style={[styles.body, { color: muted ? c.textSecondary : c.text }]}>{children}</Text>;
}

/** An error message. Nothing is printed in the page: it appears as a toast each time it changes. */
export function ErrorText({ children }: { children?: string }) {
  useEffect(() => {
    if (children) toast(children);
  }, [children]);
  return null;
}

/** In place of content that couldn't load: the reason goes to a toast, and this offers another try. */
export function LoadFailed({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View style={{ gap: Spacing.two }}>
      <ErrorText>{message}</ErrorText>
      <Body muted>This didn&apos;t load.</Body>
      <Button title="Try again" variant="secondary" onPress={onRetry} />
    </View>
  );
}

export function Field({ label, error, ...props }: TextInputProps & { label: string; error?: string }) {
  const c = useTheme();
  return (
    <View style={{ gap: Spacing.one }}>
      <Text style={{ color: c.text, fontWeight: '600', fontSize: 14 }}>{label}</Text>
      <TextInput
        placeholderTextColor={c.textSecondary}
        style={[
          styles.input,
          { color: c.text, backgroundColor: c.backgroundElement, borderColor: error ? c.danger : c.border },
        ]}
        {...props}
      />
      <ErrorText>{error}</ErrorText>
    </View>
  );
}

export function Button({
  title,
  onPress,
  loading,
  variant = 'primary',
  disabled,
  icon,
  trailingIcon,
  small,
  accessibilityHint,
}: {
  title: string;
  onPress: () => void;
  loading?: boolean;
  variant?: 'primary' | 'secondary' | 'link';
  disabled?: boolean;
  /** Shown before the title. */
  icon?: SymbolViewProps['name'];
  /** Shown after the title, e.g. "opens another app". */
  trailingIcon?: SymbolViewProps['name'];
  /** A compact button for actions inside a list or card. Still at least 44 tall. */
  small?: boolean;
  accessibilityHint?: string;
}) {
  const c = useTheme();
  const isPrimary = variant === 'primary';
  const off = disabled || loading;
  const color = isPrimary ? c.primaryText : variant === 'link' ? c.primary : c.text;
  const size = small ? 14 : 16;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [
        variant === 'link' ? styles.link : styles.button,
        small && styles.buttonSmall,
        variant === 'primary' && { backgroundColor: c.primary },
        variant === 'secondary' && { backgroundColor: c.backgroundElement, borderColor: c.border, borderWidth: 1 },
        { opacity: off ? 0.5 : pressed ? 0.8 : 1 },
      ]}>
      {loading ? (
        <ActivityIndicator color={isPrimary ? c.primaryText : c.text} />
      ) : (
        <>
          {icon ? <SymbolView name={icon} tintColor={variant === 'secondary' ? c.primary : color} size={size + 4} /> : null}
          <Text style={{ color, fontWeight: small ? '600' : '700', fontSize: size }}>{title}</Text>
          {trailingIcon ? <SymbolView name={trailingIcon} tintColor={c.textSecondary} size={size} /> : null}
        </>
      )}
    </Pressable>
  );
}

export function Chip({
  label,
  selected,
  strong,
  loading,
  onPress,
  accessibilityLabel,
}: {
  label: string;
  /** For chips whose label is a symbol, like "−". */
  accessibilityLabel?: string;
  selected?: boolean;
  /** Extra emphasis, e.g. "love" on an interest. */
  strong?: boolean;
  /** Shows a spinner while this choice is being saved. */
  loading?: boolean;
  onPress?: () => void;
}) {
  const c = useTheme();
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected, busy: loading }}
      onPress={onPress}
      disabled={!onPress || loading}
      style={({ pressed }) => [
        styles.chip,
        { flexDirection: 'row', alignItems: 'center', gap: 6 },
        {
          backgroundColor: strong ? c.primary : selected ? c.backgroundSelected : c.backgroundElement,
          borderColor: selected || strong ? c.primary : c.border,
          opacity: pressed ? 0.75 : 1,
        },
      ]}>
      {loading ? <ActivityIndicator size="small" color={strong ? c.primaryText : c.primary} /> : null}
      <Text style={{ color: strong ? c.primaryText : c.text, fontWeight: selected ? '700' : '500', fontSize: 14 }}>
        {label}
      </Text>
    </Pressable>
  );
}

/** A row of equal choices where exactly one is on: view tabs, or a short setting. */
export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  role = 'radio',
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  role?: 'radio' | 'tab';
}) {
  const c = useTheme();
  return (
    <View
      accessibilityRole={role === 'tab' ? 'tablist' : 'radiogroup'}
      style={{
        flexDirection: 'row', gap: Spacing.one, padding: Spacing.one, borderRadius: Radius.lg,
        borderWidth: 1, borderColor: c.border, backgroundColor: c.backgroundElement,
      }}>
      {options.map((o) => {
        const chosen = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole={role}
            aria-checked={role === 'radio' ? chosen : undefined}
            aria-selected={role === 'tab' ? chosen : undefined}
            onPress={() => onChange(o.value)}
            style={({ pressed }) => ({
              flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.one,
              borderRadius: Radius.md, backgroundColor: chosen ? c.primary : 'transparent', opacity: pressed ? 0.7 : 1,
            })}>
            <Text numberOfLines={1} style={{ color: chosen ? c.primaryText : c.text, fontSize: 13, fontWeight: chosen ? '800' : '500' }}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function ChipRow({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>{children}</View>;
}

export function Card({ children }: { children: ReactNode }) {
  const c = useTheme();
  return (
    <View style={[styles.card, { borderColor: c.glassEdge }]}>
      <GlassFill />
      <GlassNest>{children}</GlassNest>
    </View>
  );
}

export function SectionTitle({ children, hint }: { children: ReactNode; hint?: string }) {
  const c = useTheme();
  return (
    <View style={{ gap: 2 }}>
      <Text style={{ color: c.text, fontWeight: '700', fontSize: 17 }}>{children}</Text>
      {hint ? <Text style={{ color: c.textSecondary, fontSize: 14 }}>{hint}</Text> : null}
    </View>
  );
}

/** A tappable settings line: optional icon, label on the left, current value and a chevron on the right. */
export function ListRow({
  label,
  value,
  onPress,
  icon,
  last,
}: {
  label: string;
  value?: string;
  onPress: () => void;
  icon?: SymbolViewProps['name'];
  /** No divider under the last row of a group. */
  last?: boolean;
}) {
  const c = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: Spacing.three,
        borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderBottomColor: c.border, opacity: pressed ? 0.6 : 1,
      })}>
      {icon ? (
        <View style={{ width: 32, height: 32, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: c.backgroundSelected }}>
          <SymbolView name={icon} tintColor={c.primary} size={18} />
        </View>
      ) : null}
      <Text style={{ color: c.text, fontSize: 16 }}>{label}</Text>
      <Text numberOfLines={1} style={{ flex: 1, textAlign: 'right', color: c.textSecondary, fontSize: 14 }}>
        {value}
      </Text>
      <Text style={{ color: c.textSecondary, fontSize: 20 }}>›</Text>
    </Pressable>
  );
}

/** Simple top bar with a back arrow, for screens pushed on top of Home. */
export function BackHeader({ title, onBack }: { title: string; onBack: () => void }) {
  const c = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} hitSlop={12}>
        <Text style={{ color: c.primary, fontSize: 26, fontWeight: '700' }}>‹</Text>
      </Pressable>
      <Text style={{ color: c.text, fontSize: 20, fontWeight: '800' }}>{title}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: { borderWidth: 1, borderRadius: Radius.sm, paddingHorizontal: 14, paddingVertical: 8 },
  card: { overflow: 'hidden', borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.three, gap: Spacing.two },
  screen: { flexGrow: 1, padding: Spacing.four, gap: Spacing.three, justifyContent: 'center' },
  title: { fontSize: 30, fontWeight: '800' },
  body: { fontSize: 16, lineHeight: 22 },
  input: { borderWidth: 1, borderRadius: Radius.md, paddingHorizontal: Spacing.three, paddingVertical: 14, fontSize: 16 },
  button: { borderRadius: Radius.md, paddingVertical: 16, flexDirection: 'row', gap: Spacing.two, alignItems: 'center', justifyContent: 'center' },
  buttonSmall: { paddingVertical: 10, paddingHorizontal: Spacing.three, minHeight: 44 },
  link: { paddingVertical: Spacing.two, alignItems: 'center' },
  sectionCard: { overflow: 'hidden', borderWidth: 1, borderRadius: Radius.xl, padding: Spacing.three, gap: Spacing.three },
  choice: {
    minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    paddingHorizontal: Spacing.two, borderRadius: Radius.lg, borderWidth: 1,
  },
  arrowAction: { minHeight: 60, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.six },
  arrowCircle: {
    position: 'absolute', right: 12, width: 36, height: 36, borderRadius: Radius.pill,
    alignItems: 'center', justifyContent: 'center',
  },
});
