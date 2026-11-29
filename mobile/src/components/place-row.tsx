import { Pressable, Text, View } from 'react-native';

import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatDistance, formatPrice, type PlaceSummary } from '@/lib/places';

const SETTING = { indoor: 'Indoor', outdoor: 'Outdoor', both: 'In & out' } as const;

export function PlaceRow({ place, selected, onPress }: { place: PlaceSummary; selected?: boolean; onPress: () => void }) {
  const c = useTheme();
  const meta = [
    place.cuisine ?? place.category.label,
    formatDistance(place.distance_m),
    SETTING[place.setting],
  ].filter(Boolean);

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        gap: Spacing.three,
        padding: Spacing.three,
        borderRadius: Radius.md,
        backgroundColor: selected ? c.backgroundSelected : c.backgroundElement,
        opacity: pressed ? 0.8 : 1,
      })}>
      <Text style={{ fontSize: 28 }}>{place.category.emoji}</Text>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: c.text, fontWeight: '700', fontSize: 16 }} numberOfLines={1}>
          {place.name}
          {place.favorite ? ' ♥' : ''}
        </Text>
        <Text style={{ color: c.textSecondary, fontSize: 13 }} numberOfLines={1}>
          {meta.join(' · ')}
        </Text>
        <View style={{ flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap' }}>
          {place.open_now !== null ? (
            <Text style={{ color: place.open_now ? '#2E9E5B' : c.danger, fontSize: 13, fontWeight: '600' }}>
              {place.open_now ? 'Open now' : 'Closed'}
            </Text>
          ) : null}
          {formatPrice(place.price) ? (
            <Text style={{ color: c.text, fontSize: 13 }}>{formatPrice(place.price)}</Text>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}
