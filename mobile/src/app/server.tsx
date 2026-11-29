import { router } from 'expo-router';

import { ServerForm } from '@/components/server-form';
import { BackHeader, Screen } from '@/components/ui';
import { useAuth } from '@/stores/auth';

/** Change which DateMate server the app talks to. Reachable signed in or out. */
export default function ServerScreen() {
  const hydrate = useAuth((s) => s.hydrate);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <Screen top>
      <BackHeader title="Server" onBack={back} />
      <ServerForm
        onSaved={async () => {
          await hydrate();
          back();
        }}
      />
    </Screen>
  );
}
