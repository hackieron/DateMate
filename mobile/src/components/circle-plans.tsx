import { router } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { FoldCard } from '@/components/fold-card';
import { Body } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatDate, formatTime, localIsoDate } from '@/lib/plans';
import type { CirclePlan } from '@/lib/queries';

/** About three and a half plans, so the cut-off one shows there's more to scroll to. */
const LIST_HEIGHT = 340;

/** A circle's upcoming plans, in a card that folds up. A long list scrolls inside it. */
export function CirclePlans({ plans }: { plans: CirclePlan[] }) {
  const next = plans[0];
  const summary = next
    ? `${plans.length} ${plans.length === 1 ? 'plan' : 'plans'} · next ${formatDate(next.date)}`
    : 'No plans yet';

  return (
    <FoldCard icon={{ ios: 'calendar', android: 'calendar_month', web: 'calendar_month' }} title="Upcoming plans" summary={summary} startOpen>
      {plans.length ? (
        <ScrollView nestedScrollEnabled style={{ maxHeight: LIST_HEIGHT, flexGrow: 0 }} contentContainerStyle={{ gap: Spacing.two }}>
          {plans.map((p) => (
            <PlanRow key={p.id} plan={p} />
          ))}
        </ScrollView>
      ) : (
        <Body muted>No plans yet. Everyone here sees the plans made for this circle.</Body>
      )}
    </FoldCard>
  );
}

/** "Today", "Tomorrow" or null. */
function soon(date: string): string | null {
  const day = new Date();
  if (date === localIsoDate(day)) return 'Today';
  day.setDate(day.getDate() + 1);
  return date === localIsoDate(day) ? 'Tomorrow' : null;
}

/** One plan: a date block, then its name, when, how many are going and who made it. */
function PlanRow({ plan }: { plan: CirclePlan }) {
  const c = useTheme();
  const [y, m, d] = plan.date.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const label = soon(plan.date);
  const going = `${plan.party_size} ${plan.party_size === 1 ? 'person' : 'people'}`;

  const line = (icon: SymbolViewProps['name'], text: string) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <SymbolView name={icon} tintColor={c.primary} size={14} />
      <Text numberOfLines={1} style={{ flex: 1, color: c.textSecondary, fontSize: 13 }}>
        {text}
      </Text>
    </View>
  );

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${plan.title}, ${formatDate(plan.date)} at ${formatTime(plan.start_time)}, ${going}, by ${plan.created_by}`}
      onPress={() => router.push({ pathname: '/plan/[id]', params: { id: String(plan.id) } })}
      style={({ pressed }) => ({
        flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: Radius.lg,
        backgroundColor: c.backgroundElement, borderWidth: 1, borderColor: c.border, opacity: pressed ? 0.75 : 1,
      })}>
      <View
        style={{
          width: 58, alignSelf: 'stretch', minHeight: 68, alignItems: 'center', justifyContent: 'center',
          borderRadius: Radius.md, backgroundColor: c.backgroundSelected,
        }}>
        <Text style={{ color: c.primary, fontSize: 11, fontWeight: '700', textTransform: 'uppercase' }}>
          {date.toLocaleDateString('en-PH', { month: 'short' })}
        </Text>
        <Text style={{ color: c.text, fontSize: 22, fontWeight: '800', lineHeight: 26 }}>{d}</Text>
        <Text style={{ color: c.textSecondary, fontSize: 11 }}>{date.toLocaleDateString('en-PH', { weekday: 'short' })}</Text>
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <Text numberOfLines={2} style={{ color: c.text, fontSize: 15, fontWeight: '800' }}>{plan.title}</Text>
        {line(
          { ios: 'clock', android: 'schedule', web: 'schedule' },
          label ? `${label} · ${formatTime(plan.start_time)}` : formatTime(plan.start_time),
        )}
        {line({ ios: 'person.2', android: 'group', web: 'group' }, `${going} · by ${plan.created_by}`)}
      </View>
      <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} tintColor={c.textSecondary} size={18} />
    </Pressable>
  );
}
