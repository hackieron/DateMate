import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PlaceRow } from '@/components/place-row';
import { PlacesMap } from '@/components/places-map';
import { Chip, ErrorText } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useActiveTheme, useTheme } from '@/hooks/use-theme';
import { boundsRadiusKm, DEFAULT_CENTER, type Bounds, type LatLng } from '@/lib/map';
import {
  formatPrice,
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
  const hasPartner = useAuth((s) => !!s.user?.has_partner);

  const [focus, setFocus] = useState({ ...DEFAULT_CENTER, zoom: 14, key: 0 });
  const [region, setRegion] = useState<{ bounds: Bounds; center: LatLng } | null>(null);
  const [me, setMe] = useState<LatLng | null>(null);
  const [locError, setLocError] = useState<string>();
  const [selected, setSelected] = useState<number | null>(null);
  const [showCategories, setShowCategories] = useState(false);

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
      match: forUs ? (hasPartner ? 'couple' : 'me') : undefined,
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

  const toggleCategory = (key: string) =>
    setCategories((cur) => (cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key]));

  const places = nearby.data?.places ?? [];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.background }} edges={['top']}>
      <View style={{ paddingHorizontal: Spacing.three, paddingTop: Spacing.two, gap: Spacing.two }}>
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search places by name"
          placeholderTextColor={c.textSecondary}
          accessibilityLabel="Search places by name"
          style={{
            backgroundColor: c.backgroundElement,
            color: c.text,
            borderRadius: Radius.pill,
            paddingHorizontal: Spacing.three,
            paddingVertical: 10,
            fontSize: 16,
          }}
        />
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0 }}
          contentContainerStyle={{ gap: Spacing.two, alignItems: 'center' }}>
          <Chip label={hasPartner ? '💞 For us' : '✨ For me'} selected={forUs} onPress={() => setForUs((v) => !v)} />
          <Chip label="🕒 Open now" selected={openNow} onPress={() => setOpenNow((v) => !v)} />
          <Chip
            label={budget ? `≤ ${peso(budget)} / person` : '₱ Any budget'}
            selected={!!budget}
            onPress={() => setBudget((b) => next(BUDGETS, b))}
          />
          <Chip
            label={setting === 'indoor' ? '🏠 Indoor' : setting === 'outdoor' ? '🌳 Outdoor' : '🏠🌳 In or out'}
            selected={!!setting}
            onPress={() => setSetting((s) => next(SETTINGS, s))}
          />
          <Chip
            label={categories.length ? `Types (${categories.length})` : 'All types ▾'}
            selected={categories.length > 0 || showCategories}
            onPress={() => setShowCategories((v) => !v)}
          />
        </ScrollView>
        {showCategories ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, paddingBottom: Spacing.one }}>
            {allCategories.data?.map((cat) => (
              <Chip
                key={cat.key}
                label={`${cat.emoji} ${cat.label}`}
                selected={categories.includes(cat.key)}
                onPress={() => toggleCategory(cat.key)}
              />
            ))}
            {categories.length ? <Chip label="Clear" onPress={() => setCategories([])} /> : null}
          </View>
        ) : null}
      </View>

      <View style={{ flex: 1, marginTop: Spacing.two }}>
        <PlacesMap
          focus={focus}
          data={mapPlaces.data ?? EMPTY}
          selectedId={selected}
          dark={dark}
          primary={c.primary}
          userLocation={me}
          onRegionChange={(bounds, center) => setRegion({ bounds, center })}
          onSelect={setSelected}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Show places near me"
          onPress={locate}
          style={{
            position: 'absolute', right: Spacing.three, top: Spacing.three,
            backgroundColor: c.background, borderRadius: Radius.pill,
            paddingHorizontal: Spacing.three, paddingVertical: Spacing.two,
            borderWidth: 1, borderColor: c.border,
          }}>
          <Text style={{ color: c.text, fontWeight: '700' }}>📍 Near me</Text>
        </Pressable>
        {mapPlaces.isFetching ? (
          <ActivityIndicator style={{ position: 'absolute', left: Spacing.three, top: Spacing.three }} />
        ) : null}

        {selected && preview.data ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/place/[id]', params: { id: String(selected) } })}
            style={{
              position: 'absolute', left: Spacing.three, right: Spacing.three, bottom: Spacing.three,
              backgroundColor: c.background, borderRadius: Radius.lg, padding: Spacing.three,
              borderWidth: 1, borderColor: c.border, flexDirection: 'row', gap: Spacing.three, alignItems: 'center',
            }}>
            <Text style={{ fontSize: 28 }}>{preview.data.place.category.emoji}</Text>
            <View style={{ flex: 1 }}>
              <Text style={{ color: c.text, fontWeight: '800', fontSize: 16 }} numberOfLines={1}>
                {preview.data.place.name}
              </Text>
              <Text style={{ color: c.textSecondary }} numberOfLines={1}>
                {[preview.data.place.category.label, formatPrice(preview.data.place.price)].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <Text style={{ color: c.primary, fontWeight: '700' }}>View ›</Text>
            <Pressable accessibilityLabel="Close preview" hitSlop={12} onPress={() => setSelected(null)}>
              <Text style={{ color: c.textSecondary, fontSize: 18 }}>✕</Text>
            </Pressable>
          </Pressable>
        ) : null}
      </View>

      <FlatList
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: Spacing.three, gap: Spacing.two }}
        data={places}
        keyExtractor={(p) => String(p.id)}
        ListHeaderComponent={
          <View style={{ gap: Spacing.one }}>
            <Text style={{ color: c.text, fontWeight: '800', fontSize: 17 }}>
              {nearby.isLoading ? 'Finding spots…' : `${places.length}${nearby.data?.has_more ? '+' : ''} spots in view`}
            </Text>
            <ErrorText>{locError}</ErrorText>
          </View>
        }
        ListEmptyComponent={
          nearby.isLoading ? undefined : (
            <Text style={{ color: c.textSecondary }}>No places match here. Try zooming out or loosening the filters.</Text>
          )
        }
        renderItem={({ item }) => (
          <PlaceRow place={item} selected={item.id === selected} onPress={() => router.push({ pathname: '/place/[id]', params: { id: String(item.id) } })} />
        )}
      />
    </SafeAreaView>
  );
}
