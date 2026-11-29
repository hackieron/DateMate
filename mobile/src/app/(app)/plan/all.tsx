import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';

import { PlanCard } from '@/components/plan-card';
import { BackHeader, Body, Button, Chip, ErrorText, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { localIsoDate, planKind, usePlansInRange } from '@/lib/plans';
import { useAuth } from '@/stores/auth';

/** "See all" from Home: upcoming or past dates, loaded one year at a time. */
export default function AllPlans() {
  const c = useTheme();
  const dates = useAuth((s) => s.user?.mode === 'couple');
  const past = useLocalSearchParams<{ kind?: string }>().kind === 'past';
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const inYear = usePlansInRange(`${year}-01-01`, `${year}-12-31`);

  const today = localIsoDate(new Date());
  const matching = (inYear.data?.plans ?? []).filter((p) => (planKind(p, today) !== 'planned') === past);
  // The server sends oldest first. Past dates read better newest first.
  const plans = past ? [...matching].reverse() : matching;
  // Upcoming dates can't be in an earlier year, and a finished one is rarely in a later year.
  const canGoBack = past || year > thisYear;
  const canGoForward = !past || year < thisYear;

  return (
    <Screen top>
      <BackHeader title={dates ? (past ? 'Past dates' : 'Upcoming dates') : past ? 'Past plans' : 'Upcoming plans'} onBack={() => router.back()} />

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two }}>
        {/* Equal sides keep the year in the middle when one arrow is hidden. */}
        <View style={{ width: 90, alignItems: 'flex-start' }}>
          {canGoBack ? <Chip label={`‹ ${year - 1}`} onPress={() => setYear(year - 1)} /> : null}
        </View>
        <Text accessibilityLiveRegion="polite" style={{ color: c.text, fontSize: 20, fontWeight: '800' }}>
          {year}
        </Text>
        <View style={{ width: 90, alignItems: 'flex-end' }}>
          {canGoForward ? <Chip label={`${year + 1} ›`} onPress={() => setYear(year + 1)} /> : null}
        </View>
      </View>

      {inYear.isLoading ? <ActivityIndicator /> : null}
      {inYear.isError ? (
        <>
          <ErrorText>{`Couldn't load ${year}.`}</ErrorText>
          <Button title="Try again" variant="secondary" onPress={() => inYear.refetch()} />
        </>
      ) : null}
      {inYear.data?.truncated ? <Body muted>This year has too many plans to show them all.</Body> : null}
      {plans.map((p) => (
        <PlanCard key={p.id} plan={p} />
      ))}
      {inYear.data && !plans.length ? (
        <Body muted>
          No {past ? 'past' : 'upcoming'} dates in {year}.
        </Body>
      ) : null}
    </Screen>
  );
}
