import { router } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { Pressable, Text, View } from 'react-native';

import { PlacePhoto } from '@/components/place-photo';
import { GlassFill } from '@/components/glass';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { peso } from '@/lib/places';
import { formatDate, formatTime, localIsoDate, planKind, type PlanListItem } from '@/lib/plans';

/** One date plan in a list: a picture from one of its spots, when it is, the budget and its status. */
export function PlanCard({ plan }: { plan: PlanListItem }) {
  const c = useTheme();
  const kind = planKind(plan, localIsoDate(new Date()));
  const onNow = kind === 'planned' && plan.status === 'in_progress';
  const status = onNow ? `On now ${plan.stops_done}/${plan.stops}` : { planned: 'Planned', done: 'Done', past: 'Past' }[kind];
  const statusColor = kind === 'done' ? c.success : kind === 'past' ? c.textSecondary : c.primary;

  const line = (icon: SymbolViewProps['name'], text: string) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.one }}>
      <SymbolView name={icon} tintColor={c.primary} size={15} />
      <Text numberOfLines={1} style={{ flex: 1, color: c.textSecondary, fontSize: 13 }}>
        {text}
      </Text>
    </View>
  );
  const picture = { width: 76, height: 76, borderRadius: Radius.lg } as const;

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/plan/[id]', params: { id: String(plan.id) } })}
      style={({ pressed }) => ({
        padding: 12, gap: Spacing.two, borderRadius: Radius.xl, borderWidth: 1, borderColor: c.glassEdge,
        overflow: 'hidden', opacity: pressed ? 0.8 : 1,
      })}>
      <GlassFill />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        {plan.cover ? (
          <PlacePhoto category={plan.cover.category} url={plan.cover.url} label={plan.title} iconSize={30} style={picture} />
        ) : (
          // No spots yet.
          <View style={[picture, { alignItems: 'center', justifyContent: 'center', backgroundColor: c.backgroundSelected }]}>
            <SymbolView name={{ ios: 'calendar', android: 'calendar_month', web: 'calendar_month' }} tintColor={c.primary} size={30} />
          </View>
        )}
        <View style={{ flex: 1, gap: Spacing.one }}>
          <Text numberOfLines={2} style={{ color: c.text, fontWeight: '800', fontSize: 16 }}>
            {plan.title}
          </Text>
          {line({ ios: 'calendar', android: 'calendar_month', web: 'calendar_month' }, `${formatDate(plan.date)} · ${formatTime(plan.start_time)}`)}
          {line(
            { ios: 'wallet.pass', android: 'account_balance_wallet', web: 'account_balance_wallet' },
            plan.budget_total ? `${peso(plan.budget_total)} budget` : 'No budget limit',
          )}
          {/* Under the details, so a long status can't squeeze them on a narrow phone. */}
          <View
            style={{
              alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: Spacing.one,
              paddingHorizontal: 10, paddingVertical: 3, borderRadius: Radius.pill, borderWidth: 1,
              borderColor: c.border, backgroundColor: kind === 'planned' ? c.backgroundSelected : c.backgroundElement,
            }}>
            {kind === 'done' ? (
              <SymbolView name={{ ios: 'checkmark', android: 'check', web: 'check' }} tintColor={statusColor} size={13} />
            ) : null}
            <Text style={{ color: statusColor, fontSize: 12, fontWeight: '700' }}>{status}</Text>
          </View>
        </View>
      </View>
      {plan.cover?.credit ? (
        // Too long to lay over the small picture, but it has to stay visible.
        <Text numberOfLines={2} style={{ color: c.textSecondary, fontSize: 10 }}>
          © {plan.cover.credit}
        </Text>
      ) : null}
    </Pressable>
  );
}
