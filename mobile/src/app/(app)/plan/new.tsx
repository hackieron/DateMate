import { router, useLocalSearchParams } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useState } from 'react';
import { Pressable, Text, TextInput, useWindowDimensions, View } from 'react-native';

import { CalendarPicture } from '@/components/calendar-picture';
import { DatePicker, PeopleStepper, TimeStepper } from '@/components/pickers';
import { ArrowAction, ChoiceTile, ErrorText, Screen, SectionCard } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ApiError } from '@/lib/api';
import { peso } from '@/lib/places';
import { localIsoDate, MAX_PARTY, partyLabel, useCreatePlan, type Transport } from '@/lib/plans';
import { useCouple, useProfile } from '@/lib/queries';
import { useAuth, type Party } from '@/stores/auth';

/** The name a plan gets when none is typed. */
const DEFAULT_TITLE: Record<Party, string> = { solo: 'Me time', couple: 'Date night', group: 'Group outing' };

const BUDGETS = [1000, 2000, 3500, 5000, 8000];
const TRANSPORT: { value: Transport; label: string; icon: SymbolViewProps['name'] }[] = [
  { value: 'commute', label: 'Commute', icon: { ios: 'bus.fill', android: 'directions_bus', web: 'directions_bus' } },
  { value: 'car', label: 'Car', icon: { ios: 'car.fill', android: 'directions_car', web: 'directions_car' } },
  { value: 'walk', label: 'Walk', icon: { ios: 'figure.walk', android: 'directions_walk', web: 'directions_walk' } },
];
/** Three budget choices per line. */
const BUDGET_CELL = { flexBasis: '30%', flexGrow: 1 } as const;
/** As wide as their words, sharing any spare room. */
const TRANSPORT_CELL = { flexGrow: 1 } as const;
const GROUP = { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two } as const;

/** Next Saturday, the classic date day. */
function nextSaturday(): string {
  const d = new Date();
  d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7 || 7));
  return localIsoDate(d);
}

export default function NewPlan() {
  const c = useTheme();
  const prefs = useProfile().data?.preferences;
  const create = useCreatePlan();
  const mode = useAuth((s) => s.user?.mode ?? 'couple');
  const members = useCouple().data?.members.length ?? 0;
  const [people, setPeople] = useState<number | undefined>(undefined);
  // Solo plans are for one, couples for two, groups for everyone in the group (3 at least).
  const peopleValue = people ?? (mode === 'solo' ? 1 : mode === 'group' ? Math.max(3, members) : 2);
  const [title, setTitle] = useState('');
  // The Plans calendar can pass the day that was tapped. Anything else falls back to Saturday.
  const asked = useLocalSearchParams<{ date?: string }>().date;
  const [date, setDate] = useState(() =>
    asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) && asked >= localIsoDate(new Date()) ? asked : nextSaturday(),
  );
  const [start, setStart] = useState('17:00');
  const [budget, setBudget] = useState<number | null | undefined>(undefined);
  const [transport, setTransport] = useState<Transport | undefined>(undefined);

  // Default to the user's date style until they pick something here.
  const budgetValue = budget === undefined ? (prefs?.budget_per_date ?? 2000) : budget;
  const transportValue = transport ?? prefs?.transport ?? 'commute';
  const budgets = [...new Set([...BUDGETS, budgetValue ?? 0])].filter(Boolean).sort((a, b) => a - b);
  const error = create.error instanceof ApiError ? create.error : null;
  const titleError = error?.field('title');

  const submit = () =>
    create.mutate(
      {
        title: title.trim() || DEFAULT_TITLE[mode],
        date,
        start_time: start,
        budget_total: budgetValue,
        transport: transportValue,
        party_size: peopleValue,
      },
      { onSuccess: (plan) => router.replace({ pathname: '/plan/[id]', params: { id: String(plan.id) } }) },
    );

  return (
    <Screen top>
      <Header mode={mode} />

      <SectionCard icon={{ ios: 'mappin', android: 'location_on', web: 'location_on' }} title="Event name">
        <View
          style={{
            flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 52, paddingHorizontal: Spacing.three,
            borderRadius: Radius.lg, borderWidth: 1, borderColor: titleError ? c.danger : c.border,
            backgroundColor: c.background,
          }}>
          <SymbolView name={{ ios: 'pencil', android: 'edit', web: 'edit' }} tintColor={c.textSecondary} size={20} />
          <TextInput
            value={title}
            onChangeText={setTitle}
            maxLength={100}
            // Left empty, the plan is saved with this name.
            placeholder={`e.g. ${DEFAULT_TITLE[mode]}`}
            placeholderTextColor={c.textSecondary}
            accessibilityLabel="Event name"
            style={{ flex: 1, minWidth: 0, color: c.text, fontSize: 16, paddingVertical: 12 }}
          />
        </View>
        <ErrorText>{titleError}</ErrorText>
      </SectionCard>

      <SectionCard icon={{ ios: 'calendar', android: 'calendar_month', web: 'calendar_month' }} title="When?">
        <DatePicker value={date} onChange={setDate} />
      </SectionCard>

      <SectionCard
        icon={{ ios: 'clock', android: 'schedule', web: 'schedule' }}
        title="Starting at"
        hint="You can adjust each stop's time later.">
        <View style={{ alignItems: 'center' }}>
          <TimeStepper value={start} onChange={setStart} />
        </View>
      </SectionCard>

      <SectionCard
        icon={{ ios: 'person.2.fill', android: 'group', web: 'group' }}
        title="How many people?"
        hint="Budgets and cost estimates cover everyone going.">
        <View style={{ alignItems: 'center' }}>
          <PeopleStepper value={peopleValue} max={MAX_PARTY} onChange={setPeople} />
        </View>
      </SectionCard>

      <SectionCard
        icon={{ ios: 'wallet.pass.fill', android: 'account_balance_wallet', web: 'account_balance_wallet' }}
        title="Budget"
        hint={`Total ${partyLabel(peopleValue)}.`}>
        <View accessibilityRole="radiogroup" accessibilityLabel="Budget" style={GROUP}>
          {budgets.map((b) => (
            <ChoiceTile key={b} label={peso(b)} selected={budgetValue === b} onPress={() => setBudget(b)} style={BUDGET_CELL} />
          ))}
          <ChoiceTile label="No limit" selected={budgetValue === null} onPress={() => setBudget(null)} style={BUDGET_CELL} />
        </View>
      </SectionCard>

      <SectionCard icon={{ ios: 'car.fill', android: 'directions_car', web: 'directions_car' }} title="Getting around">
        <View accessibilityRole="radiogroup" accessibilityLabel="Getting around" style={GROUP}>
          {TRANSPORT.map((t) => (
            <ChoiceTile
              key={t.value}
              label={t.label}
              icon={t.icon}
              selected={transportValue === t.value}
              onPress={() => setTransport(t.value)}
              style={TRANSPORT_CELL}
            />
          ))}
        </View>
      </SectionCard>

      <ErrorText>{error && !titleError ? error.message : undefined}</ErrorText>
      <ArrowAction title="Create plan" onPress={submit} loading={create.isPending} />
    </Screen>
  );
}

/** Back button and title, with a small picture of a shared calendar. */
function Header({ mode }: { mode: Party }) {
  const c = useTheme();
  // Very narrow phones need the whole line for the title.
  const roomForPicture = useWindowDimensions().width >= 360;

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
      <View style={{ flex: 1, gap: Spacing.two }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            onPress={() => router.back()}
            style={({ pressed }) => ({
              width: 44, height: 44, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center',
              backgroundColor: c.backgroundElement, borderWidth: 1, borderColor: c.border, opacity: pressed ? 0.7 : 1,
            })}>
            <SymbolView name={{ ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' }} tintColor={c.text} size={24} />
          </Pressable>
          <Text accessibilityRole="header" style={{ flex: 1, color: c.text, fontSize: 22, fontWeight: '800' }}>
            {mode === 'couple' ? 'New date plan' : 'New plan'}
          </Text>
        </View>
        <Text style={{ color: c.textSecondary, fontSize: 14 }}>
          {mode === 'solo' ? 'Plan a day out for yourself.' : mode === 'group' ? 'Plan an outing with your group.' : 'Plan something special together!'}
        </Text>
      </View>
      {roomForPicture ? <CalendarPicture /> : null}
    </View>
  );
}
