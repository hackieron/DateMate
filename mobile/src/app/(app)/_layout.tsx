import { Stack } from 'expo-router';

import { usePlanUpdates } from '@/lib/realtime';
import { useAuth } from '@/stores/auth';

export default function AppLayout() {
  // Live plan updates from the partner, for as long as the user is in the app.
  usePlanUpdates(useAuth((s) => s.user?.id));

  return <Stack screenOptions={{ headerShown: false }} />;
}
