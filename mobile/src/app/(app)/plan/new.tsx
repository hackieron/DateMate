import { router } from 'expo-router';
import { useState } from 'react';

import { DateStrip, TimeStepper } from '@/components/pickers';
import { BackHeader, Button, Chip, ChipRow, ErrorText, Field, Screen, SectionTitle } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { peso } from '@/lib/places';
import { localIsoDate, useCreatePlan, type Transport } from '@/lib/plans';
import { useProfile } from '@/lib/queries';

const BUDGETS = [1000, 2000, 3500, 5000, 8000];
const TRANSPORT: [Transport, string][] = [
  ['commute', '🚌 Commute'],
  ['car', '🚗 Car'],
  ['walk', '🚶 Walk'],
];

/** Next Saturday, the classic date day. */
function nextSaturday(): string {
  const d = new Date();
  d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7 || 7));
  return localIsoDate(d);
}

export default function NewPlan() {
  const prefs = useProfile().data?.preferences;
  const create = useCreatePlan();
  const [title, setTitle] = useState('Date night');
  const [date, setDate] = useState(nextSaturday());
  const [start, setStart] = useState('17:00');
  const [budget, setBudget] = useState<number | null | undefined>(undefined);
  const [transport, setTransport] = useState<Transport | undefined>(undefined);

  // Default to the user's date style until they pick something here.
  const budgetValue = budget === undefined ? (prefs?.budget_per_date ?? 2000) : budget;
  const transportValue = transport ?? prefs?.transport ?? 'commute';
  const error = create.error instanceof ApiError ? create.error : null;

  const submit = () =>
    create.mutate(
      { title: title.trim() || 'Date night', date, start_time: start, budget_total: budgetValue, transport: transportValue },
      { onSuccess: (plan) => router.replace({ pathname: '/plan/[id]', params: { id: String(plan.id) } }) },
    );

  return (
    <Screen top>
      <BackHeader title="New date plan" onBack={router.back} />
      <Field label="Name" value={title} onChangeText={setTitle} maxLength={100} error={error?.field('title')} />

      <SectionTitle>When?</SectionTitle>
      <DateStrip value={date} onChange={setDate} />
      <SectionTitle hint="You can adjust each stop's time later.">Starting at</SectionTitle>
      <TimeStepper value={start} onChange={setStart} />

      <SectionTitle hint="For the two of you.">Budget</SectionTitle>
      <ChipRow>
        {[...new Set([...BUDGETS, budgetValue ?? 0])].filter(Boolean).sort((a, b) => a - b).map((b) => (
          <Chip key={b} label={peso(b)} selected={budgetValue === b} onPress={() => setBudget(b)} />
        ))}
        <Chip label="No limit" selected={budgetValue === null} onPress={() => setBudget(null)} />
      </ChipRow>

      <SectionTitle>Getting around</SectionTitle>
      <ChipRow>
        {TRANSPORT.map(([t, label]) => (
          <Chip key={t} label={label} selected={transportValue === t} onPress={() => setTransport(t)} />
        ))}
      </ChipRow>

      <ErrorText>{error && !error.field('title') ? error.message : undefined}</ErrorText>
      <Button title="Create plan" onPress={submit} loading={create.isPending} />
    </Screen>
  );
}
