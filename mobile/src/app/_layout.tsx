import { QueryClientProvider } from '@tanstack/react-query';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { ServerForm } from '@/components/server-form';
import { Button, Screen, Title } from '@/components/ui';
import { queryClient } from '@/lib/query-client';
import { useAuth } from '@/stores/auth';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const { status, user, hydrate } = useAuth();

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  if (status === 'loading') return null;

  if (status === 'unreachable') {
    return (
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
        <Screen>
          <Title subtitle="You're still signed in. Try again, or enter the server's new address.">
            Can&apos;t reach the server
          </Title>
          <Button title="Try again" onPress={() => hydrate()} />
          <ServerForm onSaved={() => hydrate()} />
        </Screen>
      </ThemeProvider>
    );
  }

  const signedIn = status === 'signedIn';
  const verified = signedIn && !!user?.email_verified;
  const onboarded = verified && !!user?.onboarded;

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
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
      </ThemeProvider>
    </QueryClientProvider>
  );
}
