import { router, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { ActivityIndicator, Linking, Pressable, Text, View } from 'react-native';

import { AddToPlan } from '@/components/add-to-plan';
import { PlaceInfo } from '@/components/place-details';
import { PlaceHero } from '@/components/place-hero';
import { BackHeader, LoadFailed, Screen } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ApiError } from '@/lib/api';
import { usePlace, useToggleFavorite } from '@/lib/places';

export default function PlaceScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const placeId = Number(id);
  const c = useTheme();
  const details = usePlace(placeId);
  const favorite = useToggleFavorite(placeId);

  if (details.isLoading) {
    return (
      <Screen>
        <ActivityIndicator />
      </Screen>
    );
  }
  if (!details.data) {
    return (
      <Screen top>
        <BackHeader title="Place" onBack={router.back} />
        <LoadFailed
          message={details.error instanceof ApiError ? details.error.message : "Couldn't load this place."}
          onRetry={() => details.refetch()}
        />
      </Screen>
    );
  }

  const d = details.data;
  const saved = d.saved_by_me;
  const pill = {
    height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    borderRadius: Radius.pill, borderWidth: 1, borderColor: c.border,
  } as const;

  return (
    <Screen top>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => router.back()}
          style={({ pressed }) => [pill, { width: 44, backgroundColor: c.backgroundElement, opacity: pressed ? 0.7 : 1 }]}>
          <SymbolView name={{ ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' }} tintColor={c.primary} size={24} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={saved ? 'Saved. Remove from saved places' : 'Save for later'}
          accessibilityState={{ selected: saved, busy: favorite.isPending }}
          disabled={favorite.isPending}
          onPress={() => favorite.mutate(!saved)}
          style={({ pressed }) => [
            pill,
            {
              minWidth: 96, paddingHorizontal: Spacing.three, opacity: pressed ? 0.7 : 1,
              backgroundColor: saved ? c.backgroundSelected : c.backgroundElement,
              borderColor: saved ? c.primary : c.border,
            },
          ]}>
          {favorite.isPending ? (
            <ActivityIndicator size="small" color={c.primary} />
          ) : (
            <>
              <SymbolView
                name={saved
                  ? { ios: 'heart.fill', android: 'favorite', web: 'favorite' }
                  : { ios: 'heart', android: 'favorite_border', web: 'favorite_border' }}
                tintColor={c.primary}
                size={18}
              />
              <Text style={{ color: c.text, fontSize: 14, fontWeight: '700' }}>{saved ? 'Saved' : 'Save'}</Text>
            </>
          )}
        </Pressable>
      </View>

      <PlaceHero details={d} />
      <AddToPlan placeId={d.place.id} />
      <PlaceInfo details={d} />

      <Text style={{ color: c.textSecondary, fontSize: 12, textAlign: 'center' }}>
        Place data © OpenStreetMap contributors.{' '}
        <Text accessibilityRole="link" style={{ color: c.primary }} onPress={() => Linking.openURL(d.osm_url)}>
          Fix something on the map
        </Text>
      </Text>
    </Screen>
  );
}
