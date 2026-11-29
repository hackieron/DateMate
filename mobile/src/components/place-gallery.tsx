import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Linking, ScrollView, Text, View } from 'react-native';

import { PlacePhoto } from '@/components/place-photo';
import { Body, Button, ErrorText } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ApiError } from '@/lib/api';
import { useAddPlacePhoto, useDeletePlacePhoto, type PlaceDetails } from '@/lib/places';

const FRAME = { width: 260, height: 180, borderRadius: Radius.lg } as const;

/** Photos on the place screen: yours and those of the people you plan with, else a Wikimedia one, plus adding more. */
export function PlaceGallery({ details }: { details: PlaceDetails }) {
  const c = useTheme();
  const { place, photos } = details;
  const add = useAddPlacePhoto(place.id);
  const remove = useDeletePlacePhoto(place.id);
  const [confirming, setConfirming] = useState<number>();
  // With no uploads of your own, the cover (if any) is the Wikimedia photo.
  const open = photos.length ? null : place.photo;
  const failure = add.error ?? remove.error;

  const choose = async () => {
    remove.reset();
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7, base64: true });
    const image = result.canceled ? null : result.assets[0].base64;
    if (image) add.mutate(image);
  };

  return (
    <View style={{ gap: Spacing.two }}>
      {photos.length ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0 }}
          contentContainerStyle={{ gap: Spacing.two, alignItems: 'flex-start' }}>
          {photos.map((p) => (
            <View key={p.id}>
              <PlacePhoto category={place.category.key} url={p.url} label={place.name} style={FRAME} />
              {p.mine ? (
                <Button
                  title={confirming === p.id ? 'Tap again to delete' : 'Delete'}
                  variant="link"
                  loading={remove.isPending && remove.variables === p.id}
                  onPress={() => (confirming === p.id ? remove.mutate(p.id) : setConfirming(p.id))}
                />
              ) : (
                <Text style={{ color: c.textSecondary, fontSize: 13, textAlign: 'center', paddingVertical: Spacing.two }}>
                  Added by {p.by}
                </Text>
              )}
            </View>
          ))}
        </ScrollView>
      ) : open ? (
        <View style={{ gap: Spacing.one }}>
          <PlacePhoto category={place.category.key} url={open.url} label={place.name} style={[FRAME, { width: '100%', height: 200 }]} />
          <Text
            accessibilityRole="link"
            onPress={() => open.source_url && Linking.openURL(open.source_url)}
            style={{ color: c.textSecondary, fontSize: 12 }}>
            © {open.credit} · <Text style={{ color: c.primary }}>View source</Text>
          </Text>
        </View>
      ) : null}

      <Button title="Add photo" variant="secondary" loading={add.isPending} onPress={choose} />
      <Body muted>Only you and the people you plan with can see your photos.</Body>
      <ErrorText>{failure instanceof ApiError ? (failure.field('image') ?? failure.message) : failure?.message}</ErrorText>
    </View>
  );
}
