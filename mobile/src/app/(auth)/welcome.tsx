import { router } from 'expo-router';
import { Text, View } from 'react-native';

import { Body, Button, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { getApiUrl } from '@/lib/api';

export default function Welcome() {
  const c = useTheme();
  return (
    <Screen>
      <View style={{ gap: Spacing.two, marginBottom: Spacing.five }}>
        <Text style={{ fontSize: 44, fontWeight: '900', color: c.primary }}>DateMate</Text>
        <Body muted>Plan dates together. Pick a budget, browse spots nearby, and let AI build the night around what you both love.</Body>
      </View>
      <Button title="Create an account" onPress={() => router.push('/sign-up')} />
      <Button title="I already have an account" variant="secondary" onPress={() => router.push('/sign-in')} />
      <Button title={`Server: ${new URL(getApiUrl()).host} · Change`} variant="link" onPress={() => router.push('/server')} />
    </Screen>
  );
}
