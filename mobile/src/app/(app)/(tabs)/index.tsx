import { router } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';

import { Body, Button, Card, Chip, ChipRow, Screen, SectionTitle, Title } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { PlaceRow } from '@/components/place-row';
import { getApiUrl } from '@/lib/api';
import { useFavorites } from '@/lib/places';
import { refreshMe, useCouple, useProfile } from '@/lib/queries';
import { pendingInvite, useAuth } from '@/stores/auth';

const peso = (n: number) => `₱${n.toLocaleString('en-PH')}`;
const SETTING = { indoor: 'Indoor', outdoor: 'Outdoor', any: 'Indoor & outdoor' } as const;
const TRANSPORT = { car: 'by car', commute: 'by commute', walk: 'on foot' } as const;

export default function Home() {
  const { user, logout } = useAuth();
  const couple = useCouple();
  const profile = useProfile();
  const favorites = useFavorites();

  // An invite link opened before sign-up/onboarding: offer it now.
  useEffect(() => {
    pendingInvite.get().then((invite) => {
      if (invite) router.push({ pathname: '/join', params: { invite } });
    });
  }, []);

  // The partner joined while we were polling.
  const complete = !!couple.data?.complete;
  const loaded = couple.isSuccess;
  useEffect(() => {
    if (loaded && complete !== user?.has_partner) void refreshMe();
  }, [loaded, complete, user?.has_partner]);

  const partner = couple.data?.members.find((m) => !m.is_me);
  const prefs = profile.data?.preferences;

  return (
    <Screen top>
      <Title subtitle={partner ? `You & ${partner.name}` : 'Ready when you are.'}>Hi, {user?.name}!</Title>

      <Card>
        {partner ? (
          <>
            <SectionTitle hint="Interests you both picked, best matches first.">What you both love</SectionTitle>
            {couple.data!.shared_interests.length ? (
              <ChipRow>
                {couple.data!.shared_interests.map((i) => (
                  <Chip key={i.slug} label={`${i.emoji} ${i.name}`} selected />
                ))}
              </ChipRow>
            ) : (
              <Body muted>No overlap yet. Perfect excuse to try each other&apos;s favorites!</Body>
            )}
            <Button title="Partner settings" variant="link" onPress={() => router.push('/partner')} />
          </>
        ) : (
          <>
            <SectionTitle hint="Plan together and get suggestions that fit you both.">Invite your partner</SectionTitle>
            {couple.data?.invite ? <Body muted>Waiting for them to join with code {couple.data.invite.code}…</Body> : null}
            <Button
              title={couple.data?.invite ? 'Show invite' : 'Invite or enter a code'}
              onPress={() => router.push('/partner')}
            />
          </>
        )}
      </Card>

      <Card>
        <SectionTitle>Your interests</SectionTitle>
        <ChipRow>
          {profile.data?.interests.map((i) => (
            <Chip key={i.id} label={`${i.emoji} ${i.name}${i.weight >= 2 ? ' ♥' : ''}`} strong={i.weight >= 2} />
          ))}
        </ChipRow>
        <Button title="Edit interests" variant="link" onPress={() => router.push('/interests')} />
      </Card>

      {prefs ? (
        <Card>
          <SectionTitle>Your date style</SectionTitle>
          <Body muted>
            About {peso(prefs.budget_per_date)} per date · {SETTING[prefs.setting]} · within {prefs.max_travel_km} km{' '}
            {TRANSPORT[prefs.transport]}
          </Body>
          <Button title="Edit date style" variant="link" onPress={() => router.push('/preferences')} />
        </Card>
      ) : null}

      <Card>
        <SectionTitle hint={partner ? `Spots you or ${partner.name} saved.` : 'Spots you saved for a date.'}>Saved spots</SectionTitle>
        {favorites.data?.length ? (
          favorites.data.slice(0, 5).map((p) => (
            <PlaceRow key={p.id} place={p} onPress={() => router.push({ pathname: '/place/[id]', params: { id: String(p.id) } })} />
          ))
        ) : (
          <Body muted>Nothing saved yet. Tap ♡ on a place to keep it here.</Body>
        )}
        <Button title="Explore date spots" onPress={() => router.push('/explore')} />
      </Card>

      <View style={{ gap: Spacing.two }}>
        <Body muted>Coming next: build a date plan together with a schedule and checklist.</Body>
        <Button title="Sign out" variant="secondary" onPress={logout} />
        <Button title={`Server: ${new URL(getApiUrl()).host} · Change`} variant="link" onPress={() => router.push('/server')} />
      </View>
    </Screen>
  );
}
