import * as ImagePicker from 'expo-image-picker';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, Text, View } from 'react-native';

import { PlacePhoto } from '@/components/place-photo';
import { Card, ErrorText } from '@/components/ui';
import { Brand, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ApiError } from '@/lib/api';
import { googleMapsUrl, useAddPlacePhoto, useDeletePlacePhoto, type PlaceDetails } from '@/lib/places';

const THUMB = { width: 104, height: 104, borderRadius: Radius.lg } as const;
const SHOT = { width: 144, height: 108, borderRadius: Radius.md } as const;

/**
 * The top of the place screen: its picture, name and hours, then directions, Google Maps and adding
 * a photo. Photos from you and the people you plan with open under it from the picture.
 */
export function PlaceHero({ details }: { details: PlaceDetails }) {
  const c = useTheme();
  const { place: p, photos } = details;
  const add = useAddPlacePhoto(p.id);
  const remove = useDeletePlacePhoto(p.id);
  const [showPhotos, setShowPhotos] = useState(false);
  const [confirming, setConfirming] = useState<number>();
  // With no uploads, the cover (if any) is the Wikimedia photo, which has to be credited.
  const open = photos.length ? null : p.photo;
  const failure = add.error ?? remove.error;
  const savedBy = details.saved_by_others;

  const directions = Platform.select({
    ios: `http://maps.apple.com/?daddr=${p.lat},${p.lng}`,
    android: `geo:${p.lat},${p.lng}?q=${p.lat},${p.lng}(${encodeURIComponent(p.name)})`,
    default: `https://www.openstreetmap.org/directions?to=${p.lat},${p.lng}`,
  });

  const choose = async () => {
    remove.reset();
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7, base64: true });
    const image = result.canceled ? null : result.assets[0].base64;
    if (image) add.mutate(image, { onSuccess: () => setShowPhotos(true) });
  };

  return (
    <Card>
      <View style={{ flexDirection: 'row', gap: Spacing.three }}>
        <Pressable
          accessibilityRole={photos.length ? 'button' : undefined}
          accessibilityLabel={photos.length ? `${photos.length} ${photos.length === 1 ? 'photo' : 'photos'}` : undefined}
          accessibilityState={photos.length ? { expanded: showPhotos } : undefined}
          disabled={!photos.length}
          onPress={() => setShowPhotos(!showPhotos)}
          style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}>
          <PlacePhoto category={p.category.key} url={photos[0]?.url ?? p.photo?.url} label={p.name} style={THUMB} />
          {photos.length ? (
            <View
              style={{
                position: 'absolute', left: 6, bottom: 6, flexDirection: 'row', alignItems: 'center', gap: 4,
                paddingHorizontal: Spacing.two, paddingVertical: 3, borderRadius: Radius.pill, backgroundColor: Brand.scrim,
              }}>
              <SymbolView name={{ ios: 'photo', android: 'image', web: 'image' }} tintColor={Brand.buttonText} size={14} />
              <Text style={{ color: Brand.buttonText, fontSize: 12, fontWeight: '700' }}>{photos.length}</Text>
              <SymbolView
                name={showPhotos
                  ? { ios: 'chevron.up', android: 'keyboard_arrow_up', web: 'keyboard_arrow_up' }
                  : { ios: 'chevron.down', android: 'keyboard_arrow_down', web: 'keyboard_arrow_down' }}
                tintColor={Brand.buttonText}
                size={14}
              />
            </View>
          ) : null}
        </Pressable>

        <View style={{ flex: 1, gap: Spacing.one, justifyContent: 'center' }}>
          <Text accessibilityRole="header" style={{ color: c.text, fontSize: 21, fontWeight: '800' }}>
            {p.name}
          </Text>
          <Text style={{ color: c.textSecondary, fontSize: 13 }}>
            {[p.cuisine ?? p.category.label, p.address, p.city].filter(Boolean).join(' · ')}
          </Text>
          <Text style={{ color: c.textSecondary, fontSize: 13 }}>
            {p.open_now !== null ? (
              <Text style={{ color: p.open_now ? c.success : c.danger, fontWeight: '700' }}>
                {p.open_now ? '● Open now' : '○ Closed now'}
              </Text>
            ) : (
              'Hours unknown'
            )}
            {p.today_hours ? ` · Today ${p.today_hours}` : ''}
          </Text>
        </View>
      </View>

      {open ? (
        <Text
          accessibilityRole="link"
          onPress={() => open.source_url && Linking.openURL(open.source_url)}
          style={{ color: c.textSecondary, fontSize: 11 }}>
          Photo © {open.credit} · <Text style={{ color: c.primary }}>View source</Text>
        </Text>
      ) : null}

      {savedBy.length ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <SymbolView name={{ ios: 'heart.fill', android: 'favorite', web: 'favorite' }} tintColor={c.primary} size={14} />
          <Text style={{ flex: 1, color: c.textSecondary, fontSize: 13 }}>{names(savedBy)} saved this too.</Text>
        </View>
      ) : null}

      {showPhotos && photos.length ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0 }}
          contentContainerStyle={{ gap: Spacing.two, alignItems: 'flex-start' }}>
          {photos.map((shot) => (
            <View key={shot.id} style={{ width: SHOT.width, gap: 2 }}>
              <PlacePhoto category={p.category.key} url={shot.url} label={p.name} style={SHOT} />
              {shot.mine ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={confirming === shot.id ? 'Tap again to delete this photo' : 'Delete this photo'}
                  disabled={remove.isPending}
                  onPress={() => (confirming === shot.id ? remove.mutate(shot.id) : setConfirming(shot.id))}
                  style={{
                    position: 'absolute', top: 0, right: 0, minWidth: 44, height: 44, paddingHorizontal: 6,
                    alignItems: 'flex-end', justifyContent: 'flex-start', paddingTop: 6,
                  }}>
                  <View
                    style={{
                      minWidth: 30, height: 30, paddingHorizontal: 7, flexDirection: 'row', gap: 4, alignItems: 'center',
                      justifyContent: 'center', borderRadius: Radius.pill, backgroundColor: c.surfaceSolid,
                    }}>
                    {remove.isPending && remove.variables === shot.id ? (
                      <ActivityIndicator size="small" color={c.danger} />
                    ) : (
                      <SymbolView name={{ ios: 'trash', android: 'delete', web: 'delete' }} tintColor={c.danger} size={16} />
                    )}
                    {confirming === shot.id ? (
                      <Text style={{ color: c.danger, fontSize: 12, fontWeight: '700' }}>Delete?</Text>
                    ) : null}
                  </View>
                </Pressable>
              ) : (
                <Text numberOfLines={1} style={{ color: c.textSecondary, fontSize: 12 }}>
                  Added by {shot.by}
                </Text>
              )}
            </View>
          ))}
        </ScrollView>
      ) : null}

      <View style={{ flexDirection: 'row', gap: Spacing.two, marginTop: Spacing.one }}>
        <Action
          icon={{ ios: 'arrow.triangle.turn.up.right.diamond', android: 'directions', web: 'directions' }}
          label="Directions"
          onPress={() => directions && Linking.openURL(directions)}
        />
        <Action
          icon={{ ios: 'map', android: 'map', web: 'map' }}
          label="Google Maps"
          accessibilityLabel="See photos on Google Maps"
          onPress={() => Linking.openURL(googleMapsUrl(p))}
        />
        <Action
          icon={{ ios: 'camera', android: 'add_a_photo', web: 'add_a_photo' }}
          label="Add photo"
          accessibilityLabel="Add photo. Only you and the people you plan with can see it."
          loading={add.isPending}
          onPress={choose}
        />
      </View>
      <Text style={{ color: c.textSecondary, fontSize: 11, textAlign: 'center' }}>
        Only you and the people you plan with can see your photos.
      </Text>
      <ErrorText>{failure instanceof ApiError ? (failure.field('image') ?? failure.message) : failure?.message}</ErrorText>
    </Card>
  );
}

/** A short action with its icon over its name. The three share one row. */
function Action({
  icon,
  label,
  onPress,
  loading,
  accessibilityLabel,
}: {
  icon: SymbolViewProps['name'];
  label: string;
  onPress: () => void;
  loading?: boolean;
  accessibilityLabel?: string;
}) {
  const c = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ busy: loading }}
      disabled={loading}
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center', gap: 2, paddingVertical: 6,
        borderRadius: Radius.md, borderWidth: 1, borderColor: pressed ? c.primary : c.border,
        backgroundColor: pressed ? c.backgroundSelected : c.backgroundElement,
      })}>
      {loading ? (
        <ActivityIndicator size="small" color={c.primary} />
      ) : (
        <SymbolView name={icon} tintColor={c.primary} size={20} />
      )}
      <Text numberOfLines={1} style={{ color: c.text, fontSize: 12, fontWeight: '600' }}>
        {label}
      </Text>
    </Pressable>
  );
}

/** "Ben", "Ben and Cara", "Ben, Cara and Dan". */
function names(list: string[]) {
  return list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : (list[0] ?? '');
}
