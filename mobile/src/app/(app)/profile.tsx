import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { BackHeader, Button, Card, Chip, ErrorText, ListRow, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { THEMES } from '@/constants/themes';
import { useTheme } from '@/hooks/use-theme';
import { useRemoveAvatar, useUploadAvatar } from '@/lib/account';
import { getApiUrl } from '@/lib/api';
import { useAuth } from '@/stores/auth';
import { useThemeStore } from '@/stores/theme';

/** Settings. Not a tab: it opens from your picture on Home. */
export default function Profile() {
  const { user, logout } = useAuth();
  const themeId = useThemeStore((s) => s.themeId);

  if (!user) return null;

  return (
    <Screen top>
      <BackHeader title="Settings" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />

      <ProfileCard />

      <Group title="Planning">
        <ListRow
          icon={{ ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' }}
          label="Your interests"
          onPress={() => router.push('/interests')}
        />
        <ListRow
          icon={{ ios: 'slider.horizontal.3', android: 'tune', web: 'tune' }}
          label="Budget, vibe and travel"
          onPress={() => router.push('/preferences')}
          last
        />
      </Group>

      <Group title="Account">
        <ListRow
          icon={{ ios: 'person.crop.circle', android: 'account_circle', web: 'account_circle' }}
          label="Name and password"
          onPress={() => router.push('/account')}
          last
        />
      </Group>

      <Group title="App">
        <ListRow
          icon={{ ios: 'paintpalette', android: 'palette', web: 'palette' }}
          label="Theme"
          value={THEMES.find((t) => t.id === themeId)?.name ?? 'match device'}
          onPress={() => router.push('/theme')}
        />
        <ListRow
          icon={{ ios: 'server.rack', android: 'dns', web: 'dns' }}
          label="Server"
          value={new URL(getApiUrl()).host}
          onPress={() => router.push('/server')}
          last
        />
      </Group>

      <Button title="Sign out" variant="secondary" onPress={logout} />
    </Screen>
  );
}

/** Picture, name and email, with changing the picture. */
function ProfileCard() {
  const c = useTheme();
  const user = useAuth((s) => s.user)!;
  const upload = useUploadAvatar();
  const remove = useRemoveAvatar();
  const error = upload.error ?? remove.error;

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three }}>
        <Avatar name={user.name} url={user.avatar_url} size={72} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text numberOfLines={1} style={{ color: c.text, fontSize: 20, fontWeight: '800' }}>{user.name}</Text>
          <Text numberOfLines={1} style={{ color: c.textSecondary, fontSize: 14 }}>{user.email}</Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
        <Chip
          label={user.avatar_url ? 'Change picture' : 'Add picture'}
          loading={upload.isPending}
          onPress={() => {
            remove.reset();
            upload.mutate();
          }}
        />
        {user.avatar_url ? (
          <Chip
            label="Remove picture"
            loading={remove.isPending}
            onPress={() => {
              upload.reset();
              remove.mutate();
            }}
          />
        ) : null}
      </View>
      <ErrorText>{error?.message}</ErrorText>
    </Card>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  const c = useTheme();
  return (
    <View style={{ gap: Spacing.two }}>
      <Text
        accessibilityRole="header"
        style={{ color: c.textSecondary, fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 }}>
        {title}
      </Text>
      <Card>{children}</Card>
    </View>
  );
}
