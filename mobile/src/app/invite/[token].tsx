import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { pendingInvite, useAuth } from '@/stores/auth';

/**
 * Opened from an invite link. If the user can't accept yet (signed out, unverified or
 * still onboarding) the invite is saved and offered on Home once they're ready.
 */
export default function InviteLink() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const ready = useAuth((s) => s.status === 'signedIn' && !!s.user?.onboarded);

  useEffect(() => {
    if (!token) return router.replace('/');
    if (ready) {
      router.replace({ pathname: '/join', params: { invite: token } });
    } else {
      pendingInvite.set(token).finally(() => router.replace('/'));
    }
  }, [token, ready]);

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <ActivityIndicator />
    </View>
  );
}
