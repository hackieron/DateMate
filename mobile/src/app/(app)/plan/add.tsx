import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, TextInput, View } from 'react-native';

import { PlaceLayoutSwitch, PlaceList, PlaceRow } from '@/components/place-row';
import { BackHeader, Body, Button, Chip, ChipRow, ErrorText, Field, Screen } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ApiError } from '@/lib/api';
import { DEFAULT_CENTER } from '@/lib/map';
import { useFavorites, useNearbyPlaces, type PlaceSummary } from '@/lib/places';
import { flushPlanEdits } from '@/lib/plan-edits';
import { usePlan, usePlanAction } from '@/lib/plans';
import { useAuth } from '@/stores/auth';
import { toast } from '@/stores/toast';

const FOOD = ['restaurant', 'fast_food', 'cafe', 'dessert', 'milk_tea'];

/**
 * Pick the next stop: saved spots, places near the last stop, or a custom item. With `replace`,
 * pick the place that takes over that stop instead.
 */
export default function AddStop() {
  const { id, type, replace } = useLocalSearchParams<{ id: string; type?: string; replace?: string }>();
  const planId = Number(id);
  const c = useTheme();
  const plan = usePlan(planId);
  const add = usePlanAction(planId);
  const hasPartner = useAuth((s) => !!s.user?.has_partner);

  const replaceId = replace ? Number(replace) : null;
  const [tab, setTab] = useState<'saved' | 'nearby' | 'custom'>(type === 'food' || replace ? 'nearby' : 'saved');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [forUs, setForUs] = useState(type !== 'food' && !replace);
  const [sameType, setSameType] = useState(false);
  const [food, setFood] = useState(type === 'food');
  const [custom, setCustom] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setQ(search), 400);
    return () => clearTimeout(t);
  }, [search]);

  const replacing = plan.data?.stops.find((s) => s.id === replaceId);

  // Search around the stop being replaced, or the last one on the map, to stay close to the plan.
  const around =
    replacing?.place ??
    [...(plan.data?.stops ?? [])].reverse().find((s) => s.place && s.id !== replaceId)?.place;
  const center = around ? { lat: around.lat, lng: around.lng } : DEFAULT_CENTER;
  const category = sameType && replacing?.place ? [replacing.place.category.key] : food ? FOOD : undefined;
  // A search by name looks much further, since you already know what you're after.
  const nearby = useNearbyPlaces(tab === 'nearby' && plan.data ? center : null, q.trim() ? 30 : 3, {
    q,
    match: forUs ? (hasPartner ? 'us' : 'me') : undefined,
    category,
  });
  const favorites = useFavorites();
  const inPlan = new Set(plan.data?.stops.map((s) => s.place?.id).filter(Boolean));

  const pick = (body: object) => add.mutate({ path: `/plans/${planId}/stops`, body }, { onSuccess: () => router.back() });
  const choose = (place: PlaceSummary) => {
    if (add.isPending) return;
    if (!replaceId) return pick({ place_id: place.id });
    if (inPlan.has(place.id)) return toast(`${place.name} is already in this plan.`, 'info');
    flushPlanEdits(planId);
    add.mutate(
      { path: `/stops/${replaceId}`, method: 'PATCH', body: { place_id: place.id } },
      {
        onSuccess: () => {
          toast(`Replaced with ${place.name}.`, 'success');
          router.back();
        },
      },
    );
  };

  const list = (places: PlaceSummary[] | undefined, empty: string) =>
    !places ? (
      <ActivityIndicator />
    ) : places.length ? (
      <View style={{ gap: Spacing.two }}>
        <View style={{ alignSelf: 'flex-end' }}>
          <PlaceLayoutSwitch />
        </View>
        <PlaceList
          places={places}
          render={(p) => (
            <PlaceRow
              place={{ ...p, name: inPlan.has(p.id) ? `${p.name} (already in plan)` : p.name }}
              onPress={() => choose(p)}
            />
          )}
        />
      </View>
    ) : (
      <Body muted>{empty}</Body>
    );

  return (
    <Screen top>
      <BackHeader title={replaceId ? 'Replace a stop' : 'Add a stop'} onBack={router.back} />
      {replacing ? <Body muted>Pick what takes the place of {replacing.name}. It keeps its spot in the schedule.</Body> : null}
      <ChipRow>
        <Chip label="♥ Saved" selected={tab === 'saved'} onPress={() => setTab('saved')} />
        <Chip label={around ? `📍 Near ${around.name}` : '📍 Nearby'} selected={tab === 'nearby'} onPress={() => setTab('nearby')} />
        {replaceId ? null : <Chip label="📝 Custom" selected={tab === 'custom'} onPress={() => setTab('custom')} />}
      </ChipRow>
      <ErrorText>{add.error instanceof ApiError ? add.error.message : undefined}</ErrorText>
      {add.isPending ? <ActivityIndicator /> : null}

      {tab === 'saved' ? list(favorites.data, 'No saved spots yet. Save places from Explore with ♡.') : null}

      {tab === 'nearby' ? (
        <View style={{ gap: Spacing.two }}>
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search by name"
            placeholderTextColor={c.textSecondary}
            accessibilityLabel="Search places by name"
            style={{
              backgroundColor: c.backgroundElement, color: c.text, borderRadius: Radius.pill,
              paddingHorizontal: Spacing.three, paddingVertical: 10, fontSize: 16,
            }}
          />
          <ChipRow>
            <Chip label={hasPartner ? '💞 For us' : '✨ For me'} selected={forUs} onPress={() => setForUs((v) => !v)} />
            <Chip label="🍽️ Food" selected={food} onPress={() => { setFood((v) => !v); setSameType(false); }} />
            {replacing?.place ? (
              <Chip
                label={`Same type: ${replacing.place.category.label}`}
                selected={sameType}
                onPress={() => { setSameType((v) => !v); setFood(false); }}
              />
            ) : null}
          </ChipRow>
          {list(nearby.data?.places, 'Nothing matches nearby. Try turning off a filter.')}
        </View>
      ) : null}

      {tab === 'custom' ? (
        <View style={{ gap: Spacing.two }}>
          <Field label="What's the stop?" value={custom} onChangeText={setCustom} placeholder="e.g. Pick up flowers" maxLength={100} />
          <Button title="Add to plan" disabled={!custom.trim()} loading={add.isPending} onPress={() => pick({ custom_name: custom.trim() })} />
        </View>
      ) : null}
    </Screen>
  );
}
