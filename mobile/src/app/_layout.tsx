import { QueryClientProvider } from '@tanstack/react-query';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { ServerForm } from '@/components/server-form';
import { ToastHost } from '@/components/toast';
import { Button, Screen, Title } from '@/components/ui';
import { useActiveTheme } from '@/hooks/use-theme';
import { queryClient } from '@/lib/query-client';
import { useAuth } from '@/stores/auth';
import { useThemeStore } from '@/stores/theme';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const theme = useActiveTheme();
  const loadTheme = useThemeStore((s) => s.load);
  const base = theme.dark ? DarkTheme : DefaultTheme;
  const c = theme.colors;
  const navigationTheme = {
    ...base,
    colors: { ...base.colors, primary: c.primary, background: c.background, card: c.background, text: c.text, border: c.border },
  };
  const { status, user, hydrate } = useAuth();

  useEffect(() => {
    // The saved theme loads first, so the first screen doesn't flash the wrong colors.
    void loadTheme().finally(hydrate);
  }, [hydrate, loadTheme]);

  if (status === 'loading') return null;

  if (status === 'unreachable') {
    return (
      <QueryClientProvider client={queryClient}>
        <ThemeProvider value={navigationTheme}>
          <Screen>
            <Title subtitle="You're still signed in. Try again, or enter the server's new address.">
              Can&apos;t reach the server
            </Title>
            <Button title="Try again" onPress={() => hydrate()} />
            <ServerForm onSaved={() => hydrate()} />
          </Screen>
          <ToastHost />
        </ThemeProvider>
      </QueryClientProvider>
    );
  }

  const signedIn = status === 'signedIn';
  const verified = signedIn && !!user?.email_verified;
  const onboarded = verified && !!user?.onboarded;

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider value={navigationTheme}>
        <AnimatedSplashOverlay />
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Protected guard={!signedIn}>
            <Stack.Screen name="(auth)" />
          </Stack.Protected>
          <Stack.Protected guard={signedIn && !verified}>
            <Stack.Screen name="verify-email" />
          </Stack.Protected>
          <Stack.Protected guard={verified && !onboarded}>
            <Stack.Screen name="onboarding" />
          </Stack.Protected>
          <Stack.Protected guard={onboarded}>
            <Stack.Screen name="(app)" />
          </Stack.Protected>
          {/* Deep link target (datemate://invite/<token>); works in any state. */}
          <Stack.Screen name="invite/[token]" />
          <Stack.Screen name="server" />
        </Stack>
        <ToastHost />
      </ThemeProvider>
    </QueryClientProvider>
  );
}
