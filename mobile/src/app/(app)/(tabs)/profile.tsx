import { router } from 'expo-router';
import { View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { Body, Button, ErrorText, ListRow, Screen, SectionTitle, Title } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { THEMES } from '@/constants/themes';
import { useRemoveAvatar, useUploadAvatar } from '@/lib/account';
import { getApiUrl } from '@/lib/api';
import { useCouple } from '@/lib/queries';
import { useAuth } from '@/stores/auth';
import { useThemeStore } from '@/stores/theme';

export default function Profile() {
  const { user, logout } = useAuth();
  const couple = useCouple();
  const themeId = useThemeStore((s) => s.themeId);
  const upload = useUploadAvatar();
  const remove = useRemoveAvatar();

  if (!user) return null;

  const others = couple.data?.members.filter((m) => !m.is_me) ?? [];
  const partnerStatus = couple.isLoading
    ? ''
    : user.mode === 'solo'
      ? 'Just me'
      : others.length
        ? user.mode === 'group'
          ? `Group of ${others.length + 1}`
          : others[0].name
        : couple.data?.invite
          ? 'Invite sent'
          : 'Not linked';
  const error = upload.error ?? remove.error;

  return (
    <Screen top>
      <Title>Settings</Title>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three }}>
        <Avatar name={user.name} url={user.avatar_url} size={80} />
        <View style={{ flex: 1, gap: Spacing.half }}>
          <SectionTitle>{user.name}</SectionTitle>
          <Body muted>{user.email}</Body>
        </View>
      </View>
      <View>
        <Button
          title={user.avatar_url ? 'Change picture' : 'Add picture'}
          variant="secondary"
          loading={upload.isPending}
          onPress={() => {
            remove.reset();
            upload.mutate();
          }}
        />
        {user.avatar_url ? (
          <Button
            title="Remove picture"
            variant="link"
            loading={remove.isPending}
            onPress={() => {
              upload.reset();
              remove.mutate();
            }}
          />
        ) : null}
        <ErrorText>{error?.message}</ErrorText>
      </View>

      <Section title="Account">
        <ListRow label="Name and password" onPress={() => router.push('/account')} />
      </Section>

      <Section title="Together">
        <ListRow label={user.mode === 'couple' ? 'Partner' : 'Planning with'} value={partnerStatus} onPress={() => router.push('/partner')} />
        <ListRow label="Your interests" onPress={() => router.push('/interests')} />
        <ListRow label="Your date style" onPress={() => router.push('/preferences')} />
      </Section>

      <Section title="App">
        <ListRow
          label="Theme"
          value={THEMES.find((t) => t.id === themeId)?.name ?? 'match device'}
          onPress={() => router.push('/theme')}
        />
        <ListRow label="Server" value={new URL(getApiUrl()).host} onPress={() => router.push('/server')} />
      </Section>

      <Button title="Sign out" variant="secondary" onPress={logout} />
    </Screen>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ marginTop: Spacing.two }}>
      <SectionTitle>{title}</SectionTitle>
      {children}
    </View>
  );
}
