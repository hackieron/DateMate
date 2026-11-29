import { useIsMutating } from '@tanstack/react-query';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GlassFill } from '@/components/glass';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useToasts, type Toast, type ToastTone } from '@/stores/toast';

/** Long enough to read a two-line message. */
const SHOW_MS = 6000;
/** Quick requests finish before this, so the pill doesn't flash. */
const BUSY_AFTER_MS = 350;
const SLOW_AFTER_MS = 8000;

const ICONS: Record<ToastTone, SymbolViewProps['name']> = {
  error: { ios: 'exclamationmark.circle.fill', android: 'error', web: 'error' },
  success: { ios: 'checkmark.circle.fill', android: 'check_circle', web: 'check_circle' },
  info: { ios: 'info.circle.fill', android: 'info', web: 'info' },
};

/** Glass messages over the top of every screen, plus the "Saving…" pill. Mounted once, in the root layout. */
export function ToastHost() {
  const insets = useSafeAreaInsets();
  const toasts = useToasts((s) => s.toasts);

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: 'absolute', top: insets.top + Spacing.two, left: Spacing.three, right: Spacing.three,
        alignItems: 'center', gap: Spacing.two, zIndex: 100,
      }}>
      <BusyPill />
      {toasts.map((t) => (
        <ToastCard key={t.id} toast={t} />
      ))}
    </View>
  );
}

function ToastCard({ toast }: { toast: Toast }) {
  const c = useTheme();
  const dismiss = useToasts((s) => s.dismiss);
  const color = toast.tone === 'error' ? c.danger : toast.tone === 'success' ? c.success : c.primary;

  useEffect(() => {
    const timer = setTimeout(() => dismiss(toast.id), SHOW_MS);
    return () => clearTimeout(timer);
  }, [toast.id, dismiss]);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${toast.message}. Dismiss`}
      accessibilityLiveRegion="polite"
      onPress={() => dismiss(toast.id)}
      style={{
        width: '100%', maxWidth: 480, minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: Spacing.two,
        paddingHorizontal: Spacing.three, paddingVertical: 12, borderRadius: Radius.lg, borderWidth: 1,
        borderColor: color, overflow: 'hidden',
      }}>
      <GlassFill live />
      <SymbolView name={ICONS[toast.tone]} tintColor={color} size={22} />
      <Text role={toast.tone === 'error' ? 'alert' : undefined} style={{ flex: 1, color: c.text, fontSize: 14, lineHeight: 20 }}>
        {toast.message}
      </Text>
      <SymbolView name={{ ios: 'xmark', android: 'close', web: 'close' }} tintColor={c.textSecondary} size={18} />
    </Pressable>
  );
}

/** Shows that a change is on its way to the server, so a tap never looks ignored. */
function BusyPill() {
  const busy = useIsMutating() > 0;
  // Remounting restarts its timers each time work begins.
  return busy ? <BusyContent /> : null;
}

function BusyContent() {
  const c = useTheme();
  const [stage, setStage] = useState<'hidden' | 'busy' | 'slow'>('hidden');

  useEffect(() => {
    const show = setTimeout(() => setStage('busy'), BUSY_AFTER_MS);
    const slow = setTimeout(() => setStage('slow'), SLOW_AFTER_MS);
    return () => {
      clearTimeout(show);
      clearTimeout(slow);
    };
  }, []);

  if (stage === 'hidden') return null;

  return (
    <View
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      style={{
        flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingHorizontal: Spacing.three, paddingVertical: 8,
        borderRadius: Radius.pill, borderWidth: 1, borderColor: c.glassEdge, overflow: 'hidden',
      }}>
      <GlassFill live />
      <ActivityIndicator size="small" color={c.primary} />
      <Text style={{ color: c.text, fontSize: 13, fontWeight: '600' }}>
        {stage === 'slow' ? 'Still working. The server is slow to answer.' : 'Saving…'}
      </Text>
    </View>
  );
}
