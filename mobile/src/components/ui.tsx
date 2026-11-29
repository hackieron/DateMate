import { ReactNode } from 'react';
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
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export function Screen({ children, top }: { children: ReactNode; top?: boolean }) {
  const c = useTheme();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.background }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={[styles.screen, top && { justifyContent: 'flex-start' }]}
          keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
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

export function ErrorText({ children }: { children?: string }) {
  const c = useTheme();
  if (!children) return null;
  return <Text style={{ color: c.danger, fontSize: 14 }}>{children}</Text>;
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
}: {
  title: string;
  onPress: () => void;
  loading?: boolean;
  variant?: 'primary' | 'secondary' | 'link';
  disabled?: boolean;
}) {
  const c = useTheme();
  const isPrimary = variant === 'primary';
  const off = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [
        variant === 'link' ? styles.link : styles.button,
        variant === 'primary' && { backgroundColor: c.primary },
        variant === 'secondary' && { backgroundColor: c.backgroundElement, borderColor: c.border, borderWidth: 1 },
        { opacity: off ? 0.5 : pressed ? 0.8 : 1 },
      ]}>
      {loading ? (
        <ActivityIndicator color={isPrimary ? c.primaryText : c.text} />
      ) : (
        <Text
          style={{
            color: isPrimary ? c.primaryText : variant === 'link' ? c.primary : c.text,
            fontWeight: '700',
            fontSize: 16,
          }}>
          {title}
        </Text>
      )}
    </Pressable>
  );
}

export function Chip({
  label,
  selected,
  strong,
  onPress,
}: {
  label: string;
  selected?: boolean;
  /** Extra emphasis, e.g. "love" on an interest. */
  strong?: boolean;
  onPress?: () => void;
}) {
  const c = useTheme();
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityState={{ selected }}
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: strong ? c.primary : selected ? c.backgroundSelected : c.backgroundElement,
          borderColor: selected || strong ? c.primary : c.border,
          opacity: pressed ? 0.75 : 1,
        },
      ]}>
      <Text style={{ color: strong ? c.primaryText : c.text, fontWeight: selected ? '700' : '500', fontSize: 14 }}>
        {label}
      </Text>
    </Pressable>
  );
}

export function ChipRow({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>{children}</View>;
}

export function Card({ children }: { children: ReactNode }) {
  const c = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: c.backgroundElement, borderColor: c.border }]}>{children}</View>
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

/** A tappable settings line: label on the left, current value and a chevron on the right. */
export function ListRow({ label, value, onPress }: { label: string; value?: string; onPress: () => void }) {
  const c = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: Spacing.three,
        borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border, opacity: pressed ? 0.6 : 1,
      })}>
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
  card: { borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.three, gap: Spacing.two },
  screen: { flexGrow: 1, padding: Spacing.four, gap: Spacing.three, justifyContent: 'center' },
  title: { fontSize: 30, fontWeight: '800' },
  body: { fontSize: 16, lineHeight: 22 },
  input: { borderWidth: 1, borderRadius: Radius.md, paddingHorizontal: Spacing.three, paddingVertical: 14, fontSize: 16 },
  button: { borderRadius: Radius.md, paddingVertical: 16, alignItems: 'center', justifyContent: 'center' },
  link: { paddingVertical: Spacing.two, alignItems: 'center' },
});
