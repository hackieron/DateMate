import { router } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';

import { PlaceLayoutSwitch, PlaceList, PlaceRow } from '@/components/place-row';
import { Body, Button, LoadFailed, Screen, Title } from '@/components/ui';
import { useFavorites } from '@/lib/places';
import { useCouple } from '@/lib/queries';

export default function Saved() {
  const favorites = useFavorites();
  const couple = useCouple().data;
  // Saved spots are shared with a partner (not with circles).
  const partner = couple?.linked ? couple.members.find((m) => !m.is_me) : undefined;

  return (
    <Screen top>
      <Title subtitle={partner ? `Spots you or ${partner.name} saved.` : 'Spots you saved.'}>Saved spots</Title>
      {favorites.isLoading ? <ActivityIndicator /> : null}
      {favorites.isError ? <LoadFailed message={favorites.error.message} onRetry={() => favorites.refetch()} /> : null}
      {favorites.data?.length ? (
        <>
          <View style={{ alignSelf: 'flex-end' }}>
            <PlaceLayoutSwitch />
          </View>
          <PlaceList
            places={favorites.data}
            render={(p) => <PlaceRow place={p} onPress={() => router.push({ pathname: '/place/[id]', params: { id: String(p.id) } })} />}
          />
        </>
      ) : favorites.data ? (
        <>
          <Body muted>Nothing saved yet. Tap ♡ on a place to keep it here.</Body>
          <Button title="Explore date spots" onPress={() => router.push('/explore')} />
        </>
      ) : null}
    </Screen>
  );
}
