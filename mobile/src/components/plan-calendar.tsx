import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { ActivityIndicator, Pressable, Text, useWindowDimensions, View } from 'react-native';

import { Radius, Spacing } from '@/constants/theme';
import { GlassFill } from '@/components/glass';
import { useTheme } from '@/hooks/use-theme';
import { localIsoDate, planKind, type PlanKind, type PlanListItem } from '@/lib/plans';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** When a day has more than one kind of plan, the first of these marks it. */
const PRIORITY: PlanKind[] = ['planned', 'done', 'past'];
const LABELS: Record<PlanKind, string> = { planned: 'Planned', done: 'Done', past: 'Past' };

/**
 * Every day shown for a month: whole weeks, so it starts and ends with a few days of the
 * neighbouring months. Never more than six weeks, which is all the screen needs to load.
 */
export function monthGrid(month: Date): Date[] {
  const year = month.getFullYear();
  const blanks = new Date(year, month.getMonth(), 1).getDay();
  const days = new Date(year, month.getMonth() + 1, 0).getDate();
  return Array.from({ length: Math.ceil((blanks + days) / 7) * 7 }, (_, i) => new Date(year, month.getMonth(), i - blanks + 1));
}

/** A different shape for each kind, so they don't rely on color. */
function Marker({ kind }: { kind: PlanKind }) {
  const c = useTheme();
  if (kind === 'done') {
    return <SymbolView name={{ ios: 'checkmark.circle.fill', android: 'check_circle', web: 'check_circle' }} tintColor={c.success} size={12} />;
  }
  // Planned is a solid dot, past is an empty ring.
  return (
    <View
      style={{
        width: 8, height: 8, borderRadius: Radius.pill, borderWidth: 1.5,
        borderColor: kind === 'planned' ? c.primary : c.textSecondary,
        backgroundColor: kind === 'planned' ? c.primary : 'transparent',
      }}
    />
  );
}

/** A month of date plans. Tapping a day picks it. */
export function PlanCalendar({
  month,
  plans,
  loading,
  selected,
  onSelect,
  onMonth,
}: {
  /** Any day in the month on screen. */
  month: Date;
  /** The plans dated within monthGrid(month). */
  plans: PlanListItem[];
  loading: boolean;
  selected: string | null;
  onSelect: (iso: string) => void;
  onMonth: (step: -1 | 1) => void;
}) {
  const c = useTheme();
  const today = localIsoDate(new Date());
  const days = monthGrid(month);
  // Very narrow phones need the space for the month.
  const roomForIcon = useWindowDimensions().width >= 360;
  const spinner = <ActivityIndicator color={c.primary} accessibilityLabel="Loading plans" />;

  const kinds = new Map<string, PlanKind[]>();
  for (const plan of plans) kinds.set(plan.date, [...(kinds.get(plan.date) ?? []), planKind(plan, today)]);

  const arrow = (label: string, icon: SymbolViewProps['name'], step: -1 | 1) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => onMonth(step)}
      style={({ pressed }) => ({
        width: 44, height: 44, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center',
        backgroundColor: c.backgroundSelected, opacity: pressed ? 0.7 : 1,
      })}>
      <SymbolView name={icon} tintColor={c.primary} size={24} />
    </Pressable>
  );

  return (
    <View
      style={{
        padding: 12, gap: Spacing.two, borderRadius: Radius.xl, borderWidth: 1, borderColor: c.glassEdge,
        overflow: 'hidden',
      }}>
      <GlassFill />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
        {roomForIcon ? (
          <View
            style={{
              width: 40, height: 40, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center',
              backgroundColor: c.backgroundSelected,
            }}>
            {/* The spinner takes the icon's place, so loading doesn't squeeze the month. */}
            {loading ? spinner : (
              <SymbolView name={{ ios: 'calendar', android: 'calendar_month', web: 'calendar_month' }} tintColor={c.primary} size={22} />
            )}
          </View>
        ) : null}
        <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={{ flex: 1, color: c.text, fontSize: 16, fontWeight: '800' }}>
          {month.toLocaleDateString('en-PH', { month: 'long', year: 'numeric' })}
        </Text>
        {!roomForIcon && loading ? spinner : null}
        {arrow('Previous month', { ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' }, -1)}
        {arrow('Next month', { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }, 1)}
      </View>

      <View style={{ flexDirection: 'row' }}>
        {WEEKDAYS.map((d) => (
          <Text key={d} style={{ flex: 1, textAlign: 'center', color: c.textSecondary, fontSize: 11, fontWeight: '700', textTransform: 'uppercase' }}>
            {d}
          </Text>
        ))}
      </View>

      <View>
        {Array.from({ length: days.length / 7 }, (_, week) => (
          <View key={week} style={{ flexDirection: 'row' }}>
            {days.slice(week * 7, week * 7 + 7).map((day) => {
              const iso = localIsoDate(day);
              const here = kinds.get(iso) ?? [];
              const mark = PRIORITY.find((k) => here.includes(k));
              const chosen = iso === selected;
              const outside = day.getMonth() !== month.getMonth();
              const summary = here.length ? `. ${here.map((k) => LABELS[k]).join(', ')} date` : '';
              return (
                <Pressable
                  key={iso}
                  accessibilityRole="button"
                  accessibilityLabel={`${day.toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric' })}${iso === today ? ', today' : ''}${summary}`}
                  accessibilityState={{ selected: chosen }}
                  onPress={() => onSelect(iso)}
                  style={({ pressed }) => ({ flex: 1, height: 50, alignItems: 'center', gap: 1, opacity: pressed ? 0.6 : 1 })}>
                  <View
                    style={{
                      width: 34, height: 34, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center',
                      borderWidth: 1.5, borderColor: iso === today ? c.primary : 'transparent',
                      backgroundColor: chosen ? c.primary : iso === today ? c.backgroundSelected : 'transparent',
                    }}>
                    <Text
                      style={{
                        color: chosen ? c.primaryText : outside ? c.textSecondary : c.text,
                        opacity: outside && !chosen ? 0.5 : 1,
                        fontSize: 15,
                        fontWeight: chosen || iso === today || mark ? '800' : '500',
                      }}>
                      {day.getDate()}
                    </Text>
                  </View>
                  <View style={{ height: 12, justifyContent: 'center' }}>{mark ? <Marker kind={mark} /> : null}</View>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>

      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: Spacing.four }}>
        {PRIORITY.map((kind) => (
          <View key={kind} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Marker kind={kind} />
            <Text style={{ color: c.textSecondary, fontSize: 13 }}>{LABELS[kind]}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}
