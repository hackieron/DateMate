import * as Location from 'expo-location';
import { router } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTabBarSpace } from '@/components/floating-tab-bar';
import { GlassFill, GlassLiveBackdrop, GlassNest } from '@/components/glass';
import { PlacePreview } from '@/components/place-preview';
import { CARD_CELL, PlaceLayoutSwitch, PlaceRow } from '@/components/place-row';
import { PlacesMap } from '@/components/places-map';
import { Chip, ErrorText } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useActiveTheme, useTheme } from '@/hooks/use-theme';
import { usePlaceLayout } from '@/stores/place-layout';
import { categoryIcon } from '@/lib/category-icons';
import { boundsRadiusKm, DEFAULT_CENTER, type Bounds, type LatLng } from '@/lib/map';
import {
  peso,
  useCategories,
  useMapPlaces,
  useNearbyPlaces,
  usePlace,
  type PlaceFilters,
} from '@/lib/places';
import { useAuth } from '@/stores/auth';

const BUDGETS = [undefined, 300, 600, 1000, 2000] as const;
const SETTINGS = [undefined, 'indoor', 'outdoor'] as const;
const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

const next = <T,>(list: readonly T[], current: T) => list[(list.indexOf(current) + 1) % list.length];

export default function Explore() {
  const c = useTheme();
  const dark = useActiveTheme().dark;
  const layout = usePlaceLayout((s) => s.layout);
  const hasPartner = useAuth((s) => !!s.user?.has_partner);
  const insets = useSafeAreaInsets();
  const screen = useWindowDimensions();
  // The bottom panel sits above the floating tab bar.
  const barTop = useTabBarSpace() + insets.bottom;

  const [focus, setFocus] = useState({ ...DEFAULT_CENTER, zoom: 14, key: 0 });
  const [region, setRegion] = useState<{ bounds: Bounds; center: LatLng } | null>(null);
  const [me, setMe] = useState<LatLng | null>(null);
  const [locError, setLocError] = useState<string>();
  const [selected, setSelected] = useState<number | null>(null);
  const [showCategories, setShowCategories] = useState(false);
  const [listOpen, setListOpen] = useState(true);
  const [bottomHeight, setBottomHeight] = useState(0);

  const [forUs, setForUs] = useState(false);
  const [openNow, setOpenNow] = useState(false);
  const [setting, setSetting] = useState<(typeof SETTINGS)[number]>(undefined);
  const [budget, setBudget] = useState<(typeof BUDGETS)[number]>(undefined);
  const [categories, setCategories] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');

  // Wait for typing to pause before searching.
  useEffect(() => {
    const t = setTimeout(() => setQ(search), 400);
    return () => clearTimeout(t);
  }, [search]);

  const filters: PlaceFilters = useMemo(
    () => ({
      match: forUs ? (hasPartner ? 'us' : 'me') : undefined,
      open_now: openNow,
      setting,
      max_price: budget,
      category: categories,
      q,
    }),
    [forUs, hasPartner, openNow, setting, budget, categories, q],
  );

  const allCategories = useCategories();
  const mapPlaces = useMapPlaces(region?.bounds ?? null, filters);
  const nearby = useNearbyPlaces(region?.center ?? null, region ? boundsRadiusKm(region.bounds) : 2, filters);
  const preview = usePlace(selected ?? 0);

  const locate = async () => {
    setLocError(undefined);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') return setLocError('Location permission was not given.');
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const here = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      setMe(here);
      setFocus((f) => ({ ...here, zoom: 15, key: f.key + 1 }));
    } catch {
      setLocError("Couldn't get your location.");
    }
  };

  // The list makes way for the preview, so both don't cover the map at once.
  const selectPlace = (id: number) => {
    setSelected(id);
    setListOpen(false);
  };

  const toggleCategory = (key: string) =>
    setCategories((cur) => (cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key]));

  const places = nearby.data?.places ?? [];
  const extraFilters = categories.length + (setting ? 1 : 0);

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      {/* The map goes in as the content the glass panels blur. */}
      <GlassLiveBackdrop
        content={
          <PlacesMap
            focus={focus}
            data={mapPlaces.data ?? EMPTY}
            selectedId={selected}
            dark={dark}
            primary={c.primary}
            userLocation={me}
            bottomInset={bottomHeight + barTop}
            onRegionChange={(bounds, center) => setRegion({ bounds, center })}
            onSelect={selectPlace}
          />
        }>

      {/* The panels float over the map. "box-none" lets touches in their gaps reach it. */}
      <View
        pointerEvents="box-none"
        onLayout={(e) => setBottomHeight(Math.round(e.nativeEvent.layout.height))}
        style={{ position: 'absolute', left: 0, right: 0, bottom: barTop }}>
        {selected && preview.data ? (
          <PlacePreview key={selected} details={preview.data} onClose={() => setSelected(null)} />
        ) : !listOpen ? (
          <View
            pointerEvents="none"
            style={{
              // The bottom margin leaves room for the map credits.
              alignSelf: 'center', maxWidth: '92%', marginBottom: 40, overflow: 'hidden',
              borderRadius: Radius.pill, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two,
            }}>
            <GlassFill live />
            <Text style={{ color: c.textSecondary, fontSize: 12, textAlign: 'center' }}>Tap a pin to see its details</Text>
          </View>
        ) : null}

        <View
          style={{
            // A fixed share of the screen when open; only the header when minimized.
            height: listOpen ? Math.round(screen.height * 0.36) : undefined,
            marginHorizontal: 12, borderRadius: Radius.xl,
            borderWidth: 1, borderColor: c.glassEdge, overflow: 'hidden',
          }}>
          <GlassFill live />
          <GlassNest>
          <View
            style={{
              flexDirection: 'row', alignItems: 'center', gap: Spacing.three,
              paddingHorizontal: Spacing.three, paddingVertical: Spacing.two,
            }}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: listOpen }}
              accessibilityHint={listOpen ? 'Minimizes the list' : 'Shows the list'}
              onPress={() => setListOpen((v) => !v)}
              style={{ flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
              <SymbolView
                name={
                  listOpen
                    ? { ios: 'chevron.down', android: 'keyboard_arrow_down', web: 'keyboard_arrow_down' }
                    : { ios: 'chevron.up', android: 'keyboard_arrow_up', web: 'keyboard_arrow_up' }
                }
                tintColor={c.primary}
                size={24}
              />
              <Text style={{ flex: 1, color: c.text, fontWeight: '800', fontSize: 17 }}>
                {nearby.isLoading ? 'Finding spots…' : `${places.length}${nearby.data?.has_more ? '+' : ''} spots in view`}
              </Text>
            </Pressable>
            {listOpen ? <PlaceLayoutSwitch /> : null}
          </View>
          <ErrorText>{locError}</ErrorText>

          {listOpen ? (
            <FlatList
              // FlatList can't change its column count in place, so a new key remounts it.
              key={layout}
              numColumns={layout === 'card' ? 2 : 1}
              columnWrapperStyle={layout === 'card' ? { justifyContent: 'space-between' } : undefined}
              style={{ flex: 1 }}
              contentContainerStyle={{ paddingHorizontal: Spacing.three, paddingBottom: Spacing.three, gap: Spacing.two }}
              data={places}
              keyExtractor={(p) => String(p.id)}
              ListEmptyComponent={
                nearby.isLoading ? undefined : (
                  <Text style={{ color: c.textSecondary }}>No places match here. Try zooming out or loosening the filters.</Text>
                )
              }
              renderItem={({ item }) => (
                <View style={layout === 'card' ? CARD_CELL : undefined}>
                  <PlaceRow
                    place={item}
                    selected={item.id === selected}
                    onPress={() => router.push({ pathname: '/place/[id]', params: { id: String(item.id) } })}
                  />
                </View>
              )}
            />
          ) : null}
          </GlassNest>
        </View>
      </View>

      {/* Drawn last, so the filters stay on top if a short screen makes the panels meet. */}
      <View
        pointerEvents="box-none"
        style={{
          position: 'absolute', left: 0, right: 0, top: 0, gap: Spacing.two,
          paddingTop: insets.top + Spacing.two, paddingHorizontal: Spacing.three,
        }}>
        <View
          style={{
            flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 52, paddingHorizontal: Spacing.three,
            borderRadius: Radius.pill, borderWidth: 1, borderColor: c.glassEdge, overflow: 'hidden',
          }}>
          <GlassFill live />
          <SymbolView name={{ ios: 'magnifyingglass', android: 'search', web: 'search' }} tintColor={c.textSecondary} size={22} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search places by name"
            placeholderTextColor={c.textSecondary}
            accessibilityLabel="Search places by name"
            style={{ flex: 1, minWidth: 0, color: c.text, fontSize: 16, paddingVertical: 12 }}
          />
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0 }}
          contentContainerStyle={{ gap: Spacing.two, alignItems: 'center' }}>
          <FilterPill
            icon={{ ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' }}
            label={hasPartner ? 'For Us' : 'For You'}
            selected={forUs}
            onPress={() => setForUs((v) => !v)}
          />
          <FilterPill
            icon={{ ios: 'clock', android: 'schedule', web: 'schedule' }}
            label="Open Now"
            selected={openNow}
            onPress={() => setOpenNow((v) => !v)}
          />
          <FilterPill
            icon={{ ios: 'creditcard', android: 'payments', web: 'payments' }}
            label={budget ? `≤ ${peso(budget)} / person` : 'Any Budget'}
            selected={!!budget}
            onPress={() => setBudget((b) => next(BUDGETS, b))}
          />
          <FilterPill
            icon={{ ios: 'slider.horizontal.3', android: 'tune', web: 'tune' }}
            label={extraFilters ? `Filters (${extraFilters})` : 'Filters'}
            selected={extraFilters > 0 || showCategories}
            onPress={() => setShowCategories((v) => !v)}
          />
        </ScrollView>
        {showCategories ? (
          // Scrolls on its own, and has a solid background to stay readable over the map.
          <View style={{ borderRadius: Radius.lg, borderWidth: 1, borderColor: c.glassEdge, overflow: 'hidden' }}>
          <GlassFill live />
          <GlassNest>
          <ScrollView style={{ maxHeight: 190, flexGrow: 0 }} contentContainerStyle={{ padding: Spacing.two }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
              <Chip
                label={setting === 'indoor' ? 'Indoor only' : setting === 'outdoor' ? 'Outdoor only' : 'Indoor or outdoor'}
                selected={!!setting}
                onPress={() => setSetting((s) => next(SETTINGS, s))}
              />
              {allCategories.data?.map((cat) => (
                <FilterPill
                  key={cat.key}
                  icon={categoryIcon(cat.key)}
                  label={cat.label}
                  selected={categories.includes(cat.key)}
                  onPress={() => toggleCategory(cat.key)}
                />
              ))}
              {categories.length ? <Chip label="Clear types" onPress={() => setCategories([])} /> : null}
            </View>
          </ScrollView>
          </GlassNest>
          </View>
        ) : (
          <View
            pointerEvents="box-none"
            style={{ flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: Spacing.three }}>
            {mapPlaces.isFetching ? <ActivityIndicator color={c.primary} /> : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Show places near me"
              onPress={locate}
              style={{
                minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: Spacing.two,
                borderRadius: Radius.pill, paddingHorizontal: Spacing.three,
                borderWidth: 1, borderColor: c.glassEdge, overflow: 'hidden',
              }}>
              <GlassFill live />
              <SymbolView name={{ ios: 'location.fill', android: 'near_me', web: 'near_me' }} tintColor={c.primary} size={20} />
              <Text style={{ color: c.text, fontWeight: '700' }}>Near me</Text>
            </Pressable>
          </View>
        )}
      </View>
      </GlassLiveBackdrop>
    </View>
  );
}

/** A rounded filter button with an icon. */
function FilterPill({
  icon,
  label,
  selected,
  onPress,
}: {
  icon: SymbolViewProps['name'];
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const c = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingHorizontal: Spacing.three,
        borderRadius: Radius.pill, borderWidth: 1, borderColor: selected ? c.primary : c.glassEdge,
        overflow: 'hidden', opacity: pressed ? 0.75 : 1,
      })}>
      <GlassFill live color={selected ? c.backgroundSelected : undefined} />
      <SymbolView name={icon} tintColor={c.primary} size={18} />
      <Text style={{ color: c.text, fontSize: 14, fontWeight: selected ? '700' : '500' }}>{label}</Text>
    </Pressable>
  );
}
