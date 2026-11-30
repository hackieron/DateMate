import { QueryClientProvider } from '@tanstack/react-query';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { ServerForm } from '@/components/server-form';
import { ToastHost } from '@/components/toast';
import { Button, Screen, Title } from '@/components/ui';
import { useActiveTheme } from '@/hooks/use-theme';
import { getApiUrl } from '@/lib/api';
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
  const { status, user, hydrate, logout } = useAuth();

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
            <Title subtitle={`Tried ${getApiUrl()}. You're still signed in. Try again, enter the server's current address, or sign out.`}>
              Can&apos;t reach the server
            </Title>
            <Button title="Try again" onPress={() => hydrate()} />
            <ServerForm onSaved={() => hydrate()} />
            {/* Always a way out, so this screen can't trap anyone. */}
            <Button title="Sign out" variant="link" onPress={() => void logout()} />
          </Screen>
          <ToastHost />
        </ThemeProvider>
      </QueryClientProvider>
    );
  }

  const signedIn = status === 'signedIn';
  const verified = signedIn && !!user?.email_verified;
  const onboarded = verified && !!user?.onboarded;
  // Where each state belongs. A guard that closes sends people here; without it the router falls
  // back to the first open screen by file name, which was /server (always open) and not
  // /verify-email, so new accounts never saw the code screen.
  const home = !signedIn ? '/welcome' : !verified ? '/verify-email' : !onboarded ? '/onboarding/interests' : '/';

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider value={navigationTheme}>
        <AnimatedSplashOverlay />
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Protected guard={!signedIn} redirectTo={home}>
            <Stack.Screen name="(auth)" />
          </Stack.Protected>
          <Stack.Protected guard={signedIn && !verified} redirectTo={home}>
            <Stack.Screen name="verify-email" />
          </Stack.Protected>
          <Stack.Protected guard={verified && !onboarded} redirectTo={home}>
            <Stack.Screen name="onboarding" />
          </Stack.Protected>
          <Stack.Protected guard={onboarded} redirectTo={home}>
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
