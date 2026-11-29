import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useEffect, type ReactNode } from 'react';
import { Pressable, Text, View, type DimensionValue } from 'react-native';

import { PlacePhoto } from '@/components/place-photo';
import { GlassFill } from '@/components/glass';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { categoryIcon } from '@/lib/category-icons';
import { formatDistance, formatPrice, useFavorites, useToggleFavorite, type PlaceSummary } from '@/lib/places';
import { usePlaceLayout, type PlaceLayout } from '@/stores/place-layout';

/** Two cards per line. A lone last card keeps the same width as the others. */
export const CARD_CELL: { width: DimensionValue } = { width: '48.5%' };

/** One spot, drawn as a full-width row or as a card, following the chosen layout. */
export function PlaceRow({ place, selected, onPress }: { place: PlaceSummary; selected?: boolean; onPress: () => void }) {
  const c = useTheme();
  const card = usePlaceLayout((s) => s.layout) === 'card';
  const type = place.cuisine ?? place.category.label;
  const meta = [type, formatDistance(place.distance_m)].filter(Boolean).join(' · ');
  const price = formatPrice(place.price);
  const status =
    place.open_now === null
      ? null
      : [place.open_now ? 'Open' : 'Closed', place.open_now ? place.today_hours : null].filter(Boolean).join(' · ');
  const icon = categoryIcon(place.category.key);

  const line = (name: SymbolViewProps['name'], text: string, color: string) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.one }}>
      <SymbolView name={name} tintColor={color} size={15} />
      <Text numberOfLines={1} style={{ flex: 1, color, fontSize: 12 }}>
        {text}
      </Text>
    </View>
  );

  return (
    // In a grid line, cards stretch to the tallest one.
    <View style={{ flexGrow: card ? 1 : 0 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected }}
        onPress={onPress}
        style={({ pressed }) => ({
          flexGrow: card ? 1 : 0,
          flexDirection: card ? 'column' : 'row',
          overflow: 'hidden',
          borderRadius: 18,
          borderWidth: 1,
          borderColor: selected ? c.primary : c.glassEdge,
          opacity: pressed ? 0.8 : 1,
        })}>
        <GlassFill color={selected ? c.backgroundSelected : undefined} />
        <PlacePhoto
          category={place.category.key}
          url={place.photo?.url}
          credit={place.photo?.credit}
          label={place.name}
          iconSize={card ? 44 : 32}
          style={{ height: card ? 110 : undefined, width: card ? undefined : 92 }}
        />
        {/* Longhands only: adding and removing the `flex` shorthand beside them breaks on web. */}
        <View
          style={{
            flexGrow: 1, flexShrink: 1, flexBasis: card ? 'auto' : 0, gap: Spacing.one, padding: 12,
            // Leaves room for the save button.
            paddingRight: card ? 12 : 52,
          }}>
          <Text style={{ color: c.text, fontWeight: '800', fontSize: 15 }} numberOfLines={card ? 2 : 1}>
            {place.name}
          </Text>
          {line(icon, meta, c.textSecondary)}
          {status
            ? line({ ios: 'clock', android: 'schedule', web: 'schedule' }, status, place.open_now ? c.textSecondary : c.danger)
            : null}
          {price ? (
            <View
              style={{
                alignSelf: 'flex-start', maxWidth: '100%', borderRadius: Radius.pill, paddingHorizontal: Spacing.two,
                paddingVertical: 3, backgroundColor: c.backgroundSelected,
                // Keeps price lined up along the bottom of neighbouring cards.
                marginTop: card ? 'auto' : 0,
              }}>
              <Text style={{ color: c.text, fontSize: 11, fontWeight: '700' }}>{price}</Text>
            </View>
          ) : null}
        </View>
      </Pressable>
      <SaveButton place={place} />
    </View>
  );
}

/** Sits over the card, not inside it: a button can't contain another button on web. */
function SaveButton({ place }: { place: PlaceSummary }) {
  const c = useTheme();
  const favorites = useFavorites();
  const save = useToggleFavorite(place.id);
  // Only your own save: the list's "favorite" flag also counts others' saves, which this can't remove.
  const mine = !!favorites.data?.find((f) => f.id === place.id)?.saved_by_me;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={mine ? `Remove ${place.name} from saved` : `Save ${place.name}`}
      disabled={save.isPending || !favorites.data}
      onPress={() => save.mutate(!mine)}
      style={{ position: 'absolute', top: 4, right: 4, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
      <View
        style={{
          width: 34, height: 34, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center',
          backgroundColor: c.surfaceSolid, opacity: save.isPending ? 0.5 : 1,
        }}>
        <Text style={{ color: c.primary, fontSize: 19, lineHeight: 22 }}>{mine ? '♥' : '♡'}</Text>
      </View>
    </Pressable>
  );
}

/** A short list of spots inside a scrolling screen. (Long lists use FlatList with CARD_CELL.) */
export function PlaceList({ places, render }: { places: PlaceSummary[]; render: (place: PlaceSummary) => ReactNode }) {
  const card = usePlaceLayout((s) => s.layout) === 'card';
  return (
    <View style={{ flexDirection: card ? 'row' : 'column', flexWrap: card ? 'wrap' : 'nowrap', justifyContent: 'space-between', rowGap: Spacing.two }}>
      {places.map((p) => (
        <View key={p.id} style={card ? CARD_CELL : undefined}>
          {render(p)}
        </View>
      ))}
    </View>
  );
}

const OPTIONS: { value: PlaceLayout; label: string; icon: SymbolViewProps['name'] }[] = [
  { value: 'row', label: 'List view', icon: { ios: 'list.bullet', android: 'view_list', web: 'view_list' } },
  { value: 'card', label: 'Card view', icon: { ios: 'square.grid.2x2', android: 'grid_view', web: 'grid_view' } },
];

/** Switches every spot list between rows and cards. */
export function PlaceLayoutSwitch() {
  const c = useTheme();
  const { layout, setLayout, load } = usePlaceLayout();

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', borderWidth: 1, borderColor: c.border, borderRadius: Radius.md }}>
      {OPTIONS.map((o) => {
        const chosen = layout === o.value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityLabel={o.label}
            accessibilityState={{ checked: chosen }}
            onPress={() => setLayout(o.value)}
            style={{
              width: 44, height: 44, alignItems: 'center', justifyContent: 'center',
              borderRadius: Radius.sm, backgroundColor: chosen ? c.backgroundSelected : 'transparent',
            }}>
            <SymbolView name={o.icon} tintColor={chosen ? c.primary : c.textSecondary} size={22} />
          </Pressable>
        );
      })}
    </View>
  );
}
