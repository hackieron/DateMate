import { router } from 'expo-router';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import { Body, Button, Screen, SectionTitle, Title } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { peso } from '@/lib/places';
import { formatDate, formatTime, usePlans, type PlanListItem } from '@/lib/plans';

const STATUS = { planned: 'Planned', in_progress: 'On a date now 💞', done: 'Done ✓' } as const;

export default function Plans() {
  const plans = usePlans();

  return (
    <Screen top>
      <Title subtitle="Plan together. Your partner sees every change.">Date plans</Title>
      <Button title="＋ New date plan" onPress={() => router.push('/plan/new')} />

      {plans.isLoading ? <ActivityIndicator /> : null}

      <SectionTitle>Upcoming</SectionTitle>
      {plans.data?.upcoming.length ? (
        plans.data.upcoming.map((p) => <PlanCard key={p.id} plan={p} />)
      ) : (
        <Body muted>No dates planned yet. Start one and add spots from Explore or your saved places.</Body>
      )}

      {plans.data?.past.length ? (
        <>
          <SectionTitle>Past dates</SectionTitle>
          {plans.data.past.map((p) => (
            <PlanCard key={p.id} plan={p} />
          ))}
        </>
      ) : null}
    </Screen>
  );
}

function PlanCard({ plan }: { plan: PlanListItem }) {
  const c = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/plan/[id]', params: { id: String(plan.id) } })}
      style={({ pressed }) => ({
        padding: Spacing.three,
        borderRadius: Radius.lg,
        backgroundColor: c.backgroundElement,
        borderWidth: 1,
        borderColor: c.border,
        gap: 4,
        opacity: pressed ? 0.8 : 1,
      })}>
      <Text style={{ color: c.text, fontWeight: '800', fontSize: 17 }}>{plan.title}</Text>
      <Text style={{ color: c.textSecondary }}>
        {formatDate(plan.date)} · {formatTime(plan.start_time)}
        {plan.budget_total ? ` · ${peso(plan.budget_total)} budget` : ''}
      </Text>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={{ color: c.textSecondary, fontSize: 13 }}>
          {plan.stops} {plan.stops === 1 ? 'stop' : 'stops'}
          {plan.status === 'in_progress' ? ` · ${plan.stops_done}/${plan.stops} done` : ''} · by {plan.created_by}
        </Text>
        <Text style={{ color: plan.status === 'done' ? '#2E9E5B' : c.primary, fontSize: 13, fontWeight: '700' }}>
          {STATUS[plan.status]}
        </Text>
      </View>
    </Pressable>
  );
}
