import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, TextInputProps, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GlassBackdrop, GlassFill } from '@/components/glass';
import { Brand, Radius, Spacing } from '@/constants/theme';
import { toast } from '@/stores/toast';

/** Keeps the phone layout from stretching across a wide browser window. */
export const COLUMN = { width: '100%', maxWidth: 440, alignSelf: 'center' } as const;

/** Soft round shapes behind a signed-out screen. */
function Blobs() {
  const blob = (size: number, color: string, place: object) => (
    <View style={{ position: 'absolute', width: size, height: size, borderRadius: Radius.pill, backgroundColor: color, ...place }} />
  );
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, overflow: 'hidden' }}>
      {blob(320, Brand.blob, { top: -140, left: -110 })}
      {blob(260, Brand.blob, { top: 170, right: -150 })}
      {blob(380, Brand.blobDeep, { bottom: -240, right: -130, opacity: 0.6 })}
      {blob(240, Brand.blob, { bottom: -110, left: -100 })}
      {/* Deeper pink behind the form, so the glass has something to blur. */}
      {blob(220, Brand.dotIdle, { top: 250, left: -90, opacity: 0.45 })}
      {blob(200, Brand.dotIdle, { top: 440, right: -80, opacity: 0.4 })}
    </View>
  );
}

export function AuthScreen({ children }: { children: ReactNode }) {
  return (
    <GlassBackdrop color={Brand.background} art={<Blobs />}>
      {/* The background is always light, so the clock and battery icons stay dark. */}
      <StatusBar style="dark" />
      <SafeAreaView style={{ flex: 1 }}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
            <View style={[COLUMN, { flexGrow: 1 }]}>{children}</View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </GlassBackdrop>
  );
}

export function Logo({ size }: { size: number }) {
  return (
    <Image
      source={require('@/assets/images/splash-icon.png')}
      style={{ width: size, height: size }}
      contentFit="contain"
      accessibilityLabel="DateMate logo"
    />
  );
}

/** Logo and name on top, with the form on a rounded panel below. */
export function AuthForm({ title, children }: { title: string; children: ReactNode }) {
  return (
    <AuthScreen>
      <View style={{ alignItems: 'center', paddingTop: Spacing.three, paddingBottom: Spacing.four }}>
        <Logo size={150} />
        <Text style={{ fontSize: 38, fontWeight: '800', color: Brand.ink }}>
          Date<Text style={{ color: Brand.accentSoft }}>Mate</Text>
        </Text>
        <Text style={{ fontSize: 15, color: Brand.muted }}>Plan together. Go further.</Text>
      </View>
      <View
        style={{
          flexGrow: 1, borderTopLeftRadius: 32, borderTopRightRadius: 32, borderWidth: 1, borderBottomWidth: 0,
          borderColor: Brand.glassEdge, overflow: 'hidden', padding: Spacing.four, gap: Spacing.three,
        }}>
        <GlassFill color={Brand.sheet} dark={false} />
        <Text accessibilityRole="header" style={{ fontSize: 22, fontWeight: '800', color: Brand.accent, textAlign: 'center' }}>
          {title}
        </Text>
        {children}
      </View>
    </AuthScreen>
  );
}

type FieldProps = TextInputProps & {
  /** Read by screen readers, and shown as the placeholder. */
  label: string;
  icon: SymbolViewProps['name'];
  error?: string;
};

export function AuthField({ label, icon, error, secureTextEntry, ...props }: FieldProps) {
  const [shown, setShown] = useState(false);
  return (
    <View style={{ gap: Spacing.one }}>
      <View
        style={{
          flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 56, paddingLeft: Spacing.three,
          paddingRight: Spacing.two, borderRadius: 18, borderWidth: 1,
          borderColor: error ? Brand.danger : Brand.fieldBorder, backgroundColor: Brand.field,
        }}>
        <SymbolView name={icon} tintColor={Brand.muted} size={22} />
        <TextInput
          accessibilityLabel={label}
          placeholder={label}
          placeholderTextColor={Brand.muted}
          secureTextEntry={secureTextEntry && !shown}
          style={{ flex: 1, minWidth: 0, fontSize: 16, color: Brand.ink, paddingVertical: 14 }}
          {...props}
        />
        {secureTextEntry ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={shown ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
            onPress={() => setShown((v) => !v)}
            style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <SymbolView
              name={
                shown
                  ? { ios: 'eye', android: 'visibility', web: 'visibility' }
                  : { ios: 'eye.slash', android: 'visibility_off', web: 'visibility_off' }
              }
              tintColor={Brand.muted}
              size={22}
            />
          </Pressable>
        ) : null}
      </View>
      {error ? <AuthError>{error}</AuthError> : null}
    </View>
  );
}

/** Like `ErrorText`: shown as a toast. A field with an error also keeps a red border. */
export function AuthError({ children }: { children?: string }) {
  useEffect(() => {
    if (children) toast(children);
  }, [children]);
  return null;
}

/** The main action: a wide button with an arrow in a circle. */
export function ArrowButton({
  title,
  onPress,
  loading,
  disabled,
  deep,
}: {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  deep?: boolean;
}) {
  const off = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: off }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 58, borderRadius: 20, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.six,
        backgroundColor: deep ? Brand.buttonDeep : Brand.button, opacity: off ? 0.55 : pressed ? 0.85 : 1,
      })}>
      {loading ? (
        <ActivityIndicator color={Brand.buttonText} />
      ) : (
        <Text style={{ color: Brand.buttonText, fontSize: 17, fontWeight: '700' }}>{title}</Text>
      )}
      <View
        style={{
          position: 'absolute', right: 12, width: 36, height: 36, borderRadius: Radius.pill,
          backgroundColor: Brand.accentSoft, alignItems: 'center', justifyContent: 'center',
        }}>
        <SymbolView name={{ ios: 'arrow.right', android: 'arrow_forward', web: 'arrow_forward' }} tintColor={Brand.buttonText} size={20} />
      </View>
    </Pressable>
  );
}

/** "Don't have an account? Sign Up": plain text followed by the tappable part. */
export function AuthLink({ lead, action, onPress }: { lead?: string; action: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="link" onPress={onPress} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontSize: 14, color: Brand.muted, textAlign: 'center' }}>
        {lead ? `${lead} ` : ''}
        <Text style={{ color: Brand.accent, fontWeight: '700' }}>{action}</Text>
      </Text>
    </Pressable>
  );
}
