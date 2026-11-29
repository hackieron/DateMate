import { router } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, Text, useWindowDimensions, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { CalendarPicture } from '@/components/calendar-picture';
import { GlassFill, GlassNest } from '@/components/glass';
import { PlacePhoto } from '@/components/place-photo';
import { monthGrid, PlanCalendar } from '@/components/plan-calendar';
import { PlanCard } from '@/components/plan-card';
import { Body, Button, ErrorText, LoadFailed, Screen, SectionTitle } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { DEFAULT_CENTER } from '@/lib/map';
import { formatDistance, useFavorites, useNearbyPlaces, useToggleFavorite, type PlaceSummary } from '@/lib/places';
import { formatDate, localIsoDate, usePlans, usePlansInRange, type PlanListItem } from '@/lib/plans';
import { refreshMe, useCouple } from '@/lib/queries';
import { pendingInvite, useAuth } from '@/stores/auth';

/** How many of each to show here. "See all" has the rest. */
const SHOWN_UPCOMING = 3;
const SHOWN_PAST = 2;
const SHOWN_NEARBY = 2;

export default function Home() {
  const c = useTheme();
  const user = useAuth((s) => s.user);
  const couple = useCouple();
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [day, setDay] = useState<string | null>(null);

  // The calendar only ever loads the days it is showing.
  const grid = monthGrid(month);
  const calendar = usePlansInRange(localIsoDate(grid[0]), localIsoDate(grid[grid.length - 1]));
  const plans = usePlans();
  const nearby = useNearbyPlaces(DEFAULT_CENTER, 3, { match: user?.has_partner ? 'us' : 'me' });

  // An invite link opened before sign-up/onboarding: offer it now.
  useEffect(() => {
    pendingInvite.get().then((invite) => {
      if (invite) router.push({ pathname: '/join', params: { invite } });
    });
  }, []);

  // Someone joined (or the couple became a group) while we were polling.
  const linked = !!couple.data?.linked;
  const kind = couple.data?.kind;
  const loaded = couple.isSuccess;
  useEffect(() => {
    if (loaded && (linked !== user?.has_partner || (linked && kind !== user?.mode))) void refreshMe();
  }, [loaded, linked, kind, user?.has_partner, user?.mode]);

  if (!user) return null;

  const today = localIsoDate(new Date());
  const dayPlans = day ? (calendar.data?.plans.filter((p) => p.date === day) ?? []) : [];
  const spots = nearby.data?.places.slice(0, SHOWN_NEARBY) ?? [];

  const changeMonth = (step: -1 | 1) => {
    setDay(null);
    setMonth(new Date(month.getFullYear(), month.getMonth() + step, 1));
  };

  const selectDay = (iso: string) => {
    // Tapping the picked day again clears it.
    if (iso === day) return setDay(null);
    setDay(iso);
    // A day from the neighbouring month moves the calendar there.
    const [y, m] = iso.split('-').map(Number);
    if (m - 1 !== month.getMonth()) setMonth(new Date(y, m - 1, 1));
  };

  const seeAll = (kind: 'upcoming' | 'past') => router.push({ pathname: '/plan/all', params: { kind } });

  return (
    <Screen top>
      <Header />

      {/* Only until someone has joined. Solo planners aren't asked. */}
      {couple.isSuccess && !linked && user.mode !== 'solo' ? (
        <InvitePartner code={couple.data?.invite?.code} group={user.mode === 'group'} />
      ) : null}

      <PlanCalendar
        month={month}
        plans={calendar.data?.plans ?? []}
        loading={calendar.isFetching}
        selected={day}
        onSelect={selectDay}
        onMonth={changeMonth}
      />
      {calendar.isError ? (
        <>
          <ErrorText>Couldn&apos;t load this month&apos;s plans.</ErrorText>
          <Button title="Try again" variant="secondary" onPress={() => calendar.refetch()} />
        </>
      ) : null}

      {day ? (
        <View style={{ gap: Spacing.two }}>
          <SectionTitle>{formatDate(day)}</SectionTitle>
          {dayPlans.map((p) => (
            <PlanCard key={p.id} plan={p} />
          ))}
          {/* Says nothing is planned only once that's known. */}
          {calendar.data && !dayPlans.length ? <Body muted>Nothing planned on this day.</Body> : null}
          {day >= today ? (
            <Button
              title="Plan a date on this day"
              variant="secondary"
              onPress={() => router.push({ pathname: '/plan/new', params: { date: day } })}
            />
          ) : null}
        </View>
      ) : null}

      <PlanPanel
        title="Upcoming plans"
        icon={{ ios: 'calendar.badge.clock', android: 'event_upcoming', web: 'event_upcoming' }}
        onSeeAll={() => seeAll('upcoming')}
        loading={plans.isLoading}
        failed={plans.isError}
        onRetry={() => plans.refetch()}
        plans={plans.data?.upcoming.slice(0, SHOWN_UPCOMING)}
        empty={user.mode === 'couple' ? 'No dates coming up. Tap + below to start one.' : 'No plans coming up. Tap + below to start one.'}
      />

      <View style={{ flexDirection: 'row', gap: Spacing.two }}>
        <QuickAction
          label={'Explore\nplaces'}
          icon={{ ios: 'magnifyingglass', android: 'search', web: 'search' }}
          onPress={() => router.push('/explore')}
        />
        <QuickAction
          label={'Create\nnew plan'}
          icon={{ ios: 'plus', android: 'add', web: 'add' }}
          filled
          onPress={() => router.push('/plan/new')}
        />
        <QuickAction
          label={'View\nsaved'}
          icon={{ ios: 'heart', android: 'favorite', web: 'favorite' }}
          onPress={() => router.push('/saved')}
        />
      </View>

      <Panel
        title={user.mode === 'couple' ? 'Nearby for your next date' : 'Nearby for your next outing'}
        icon={{ ios: 'mappin.and.ellipse', android: 'location_on', web: 'location_on' }}
        onSeeAll={() => router.push('/explore')}>
        {/* Home doesn't ask for location, so say where these and their distances are from. */}
        <Text style={{ color: c.textSecondary, fontSize: 13 }}>
          Matches your interests. Distances are from BGC, Taguig.
        </Text>
        {nearby.isLoading ? <ActivityIndicator color={c.primary} /> : null}
        {nearby.isError ? <LoadFailed message={nearby.error.message} onRetry={() => nearby.refetch()} /> : null}
        {spots.length ? (
          <View style={{ flexDirection: 'row', gap: Spacing.two }}>
            {spots.map((p) => (
              <Spot key={p.id} place={p} />
            ))}
            {/* Keeps a lone spot at half width. */}
            {spots.length < SHOWN_NEARBY ? <View style={{ flex: 1 }} /> : null}
          </View>
        ) : null}
        {nearby.data && !spots.length ? <Body muted>No matches there yet. Try Explore.</Body> : null}
      </Panel>

      <PlanPanel
        title={user.mode === 'couple' ? 'Past dates' : 'Past plans'}
        icon={{ ios: 'checkmark.circle', android: 'check_circle', web: 'check_circle' }}
        onSeeAll={() => seeAll('past')}
        loading={plans.isLoading}
        failed={plans.isError}
        onRetry={() => plans.refetch()}
        plans={plans.data?.past.slice(0, SHOWN_PAST)}
        empty={
          user.mode === 'couple'
            ? "Dates you've finished, or whose day has gone by, show up here."
            : "Plans you've finished, or whose day has gone by, show up here."
        }
      />
    </Screen>
  );
}

function Header() {
  const c = useTheme();
  const user = useAuth((s) => s.user);
  // Very narrow phones need the whole line for the words.
  const roomForPicture = useWindowDimensions().width >= 360;
  if (!user) return null;

  const round = {
    minHeight: 48, minWidth: 48, borderRadius: Radius.pill, borderWidth: 1, borderColor: c.glassEdge,
    overflow: 'hidden', alignItems: 'center', justifyContent: 'center',
  } as const;

  return (
    <View style={{ gap: Spacing.two }}>
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.two }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="All your date plans"
          onPress={() => router.push({ pathname: '/plan/all', params: { kind: 'upcoming' } })}
          style={({ pressed }) => [round, { opacity: pressed ? 0.7 : 1 }]}>
          <GlassFill />
          <SymbolView name={{ ios: 'calendar', android: 'calendar_month', web: 'calendar_month' }} tintColor={c.primary} size={24} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open your settings"
          onPress={() => router.push('/profile')}
          style={({ pressed }) => [round, { flexDirection: 'row', gap: 2, paddingLeft: 3, paddingRight: 6, opacity: pressed ? 0.7 : 1 }]}>
          <GlassFill />
          <Avatar name={user.name} url={user.avatar_url} size={40} />
          <SymbolView name={{ ios: 'chevron.down', android: 'keyboard_arrow_down', web: 'keyboard_arrow_down' }} tintColor={c.primary} size={18} />
        </Pressable>
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three }}>
        <View style={{ flex: 1, gap: Spacing.two }}>
          <Text accessibilityRole="header" style={{ color: c.text, fontSize: 28, fontWeight: '800' }}>
            Hello, {user.name}!
          </Text>
          <Text style={{ color: c.textSecondary, fontSize: 15, lineHeight: 21 }}>
            {user.mode === 'solo' ? 'Plan your own day out.' : 'Plan together. Make it special.'}
          </Text>
        </View>
        {roomForPicture ? <CalendarPicture /> : null}
      </View>
    </View>
  );
}

function InvitePartner({ code, group }: { code?: string; group: boolean }) {
  const c = useTheme();
  return (
    <View
      style={{
        padding: Spacing.three, gap: Spacing.two, borderRadius: Radius.xl, borderWidth: 1, borderColor: c.glassEdge,
        overflow: 'hidden',
      }}>
      <GlassFill color={c.backgroundSelected} />
      <Text style={{ color: c.text, fontSize: 15, lineHeight: 21 }}>
        {group
          ? code
            ? `Waiting for people to join your group with code ${code}.`
            : 'Invite friends or family so you can plan outings together.'
          : code
            ? `Waiting for your partner to join with code ${code}.`
            : 'Invite your partner so you can plan dates together.'}
      </Text>
      <Button title={code ? 'Show invite' : group ? 'Invite people' : 'Invite partner'} variant="secondary" onPress={() => router.push('/partner')} />
    </View>
  );
}

/** A titled group with an icon and a "See all" link. */
function Panel({
  title,
  icon,
  onSeeAll,
  children,
}: {
  title: string;
  icon: SymbolViewProps['name'];
  onSeeAll: () => void;
  children: ReactNode;
}) {
  const c = useTheme();
  return (
    <View
      style={{
        padding: 12, gap: Spacing.two, borderRadius: Radius.xl, borderWidth: 1, borderColor: c.glassEdge,
        overflow: 'hidden',
      }}>
      <GlassFill />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
        <View
          style={{
            width: 40, height: 40, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center',
            backgroundColor: c.backgroundSelected,
          }}>
          <SymbolView name={icon} tintColor={c.primary} size={22} />
        </View>
        <Text accessibilityRole="header" style={{ flex: 1, color: c.text, fontSize: 17, fontWeight: '800' }}>
          {title}
        </Text>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`See all: ${title}`}
          onPress={onSeeAll}
          style={({ pressed }) => ({ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: Spacing.one, opacity: pressed ? 0.6 : 1 })}>
          <Text style={{ color: c.primary, fontWeight: '700', fontSize: 14 }}>See all</Text>
          <SymbolView name={{ ios: 'arrow.right', android: 'arrow_forward', web: 'arrow_forward' }} tintColor={c.primary} size={16} />
        </Pressable>
      </View>
      <GlassNest>{children}</GlassNest>
    </View>
  );
}

/** "See all" is always there: other years may have plans even when this list is empty. */
function PlanPanel({
  plans,
  loading,
  failed,
  onRetry,
  empty,
  ...panel
}: {
  title: string;
  icon: SymbolViewProps['name'];
  onSeeAll: () => void;
  plans: PlanListItem[] | undefined;
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
  empty: string;
}) {
  const c = useTheme();
  return (
    <Panel {...panel}>
      {loading ? <ActivityIndicator color={c.primary} /> : null}
      {failed ? <LoadFailed message="Couldn't load your plans." onRetry={onRetry} /> : null}
      {plans?.map((p) => <PlanCard key={p.id} plan={p} />)}
      {plans && !plans.length ? <Body muted>{empty}</Body> : null}
    </Panel>
  );
}

function QuickAction({
  label,
  icon,
  filled,
  onPress,
}: {
  label: string;
  icon: SymbolViewProps['name'];
  /** The main action gets a solid circle. */
  filled?: boolean;
  onPress: () => void;
}) {
  const c = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label.replace('\n', ' ')}
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1, alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.three, paddingHorizontal: Spacing.one,
        borderRadius: Radius.xl, borderWidth: 1, borderColor: c.glassEdge, overflow: 'hidden',
        opacity: pressed ? 0.7 : 1,
      })}>
      <GlassFill />
      <View
        style={{
          width: 44, height: 44, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center',
          backgroundColor: filled ? c.primary : c.backgroundSelected,
        }}>
        <SymbolView name={icon} tintColor={filled ? c.primaryText : c.primary} size={26} />
      </View>
      <Text style={{ color: c.text, fontSize: 13, lineHeight: 18, fontWeight: '700', textAlign: 'center' }}>{label}</Text>
    </Pressable>
  );
}

/** A small spot card: the photo (or the type's icon) above real details. Places have no ratings. */
function Spot({ place }: { place: PlaceSummary }) {
  const c = useTheme();
  const save = useToggleFavorite(place.id);
  // Only your own save: the list's "favorite" flag also counts others' saves, which this button can't remove.
  const mine = !!useFavorites().data?.find((f) => f.id === place.id)?.saved_by_me;
  const details = [place.cuisine ?? place.category.label, formatDistance(place.distance_m)].filter(Boolean).join(' · ');

  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push({ pathname: '/place/[id]', params: { id: String(place.id) } })}
        style={({ pressed }) => ({
          flex: 1, overflow: 'hidden', borderRadius: Radius.lg, borderWidth: 1, borderColor: c.glassEdge,
          opacity: pressed ? 0.8 : 1,
        })}>
        <GlassFill />
        <PlacePhoto
          category={place.category.key}
          url={place.photo?.url}
          credit={place.photo?.credit}
          label={place.name}
          iconSize={40}
          style={{ height: 100 }}
        />
        <View style={{ gap: 2, padding: Spacing.two }}>
          <Text numberOfLines={2} style={{ color: c.text, fontSize: 14, fontWeight: '800' }}>{place.name}</Text>
          <Text numberOfLines={2} style={{ color: c.textSecondary, fontSize: 12 }}>{details}</Text>
        </View>
      </Pressable>
      {/* Beside the card, not inside it: a button can't sit inside another button on web. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={mine ? `Remove ${place.name} from saved` : `Save ${place.name}`}
        disabled={save.isPending}
        onPress={() => save.mutate(!mine)}
        style={{
          position: 'absolute', top: 6, right: 6, width: 44, height: 44, borderRadius: Radius.pill,
          alignItems: 'center', justifyContent: 'center', backgroundColor: c.surfaceSolid, opacity: save.isPending ? 0.5 : 1,
        }}>
        <Text style={{ color: c.primary, fontSize: 22 }}>{mine ? '♥︎' : '♡'}</Text>
      </Pressable>
    </View>
  );
}
