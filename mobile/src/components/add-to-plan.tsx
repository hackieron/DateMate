import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';

import { Body, Button, Card, Chip, ChipRow, ErrorText, SectionTitle } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { queryClient } from '@/lib/query-client';
import { formatDate, usePlans, type Plan } from '@/lib/plans';

/** "Add to a date plan" on a place's page. */
export function AddToPlan({ placeId }: { placeId: number }) {
  const plans = usePlans();
  const [added, setAdded] = useState<number | null>(null);
  const add = useMutation({
    mutationFn: (planId: number) =>
      api<{ plan: Plan }>(`/plans/${planId}/stops`, { body: { place_id: placeId } }).then((r) => r.plan),
    onSuccess: (plan) => {
      queryClient.setQueryData(['plan', plan.id], plan);
      queryClient.invalidateQueries({ queryKey: ['plans'] });
      setAdded(plan.id);
    },
  });

  const upcoming = plans.data?.upcoming ?? [];

  return (
    <Card>
      <SectionTitle hint={upcoming.length ? 'Adds it as the next stop, timed after the previous one.' : undefined}>
        Add to a date plan
      </SectionTitle>
      {added ? (
        <>
          <Body>Added ✓</Body>
          <Button title="Open the plan" variant="secondary" onPress={() => router.push({ pathname: '/plan/[id]', params: { id: String(added) } })} />
        </>
      ) : (
        <>
          {upcoming.length ? (
            <ChipRow>
              {upcoming.slice(0, 6).map((p) => (
                <Chip key={p.id} label={`${p.title} · ${formatDate(p.date)}`} onPress={() => add.mutate(p.id)} />
              ))}
            </ChipRow>
          ) : (
            <Body muted>No upcoming plans yet.</Body>
          )}
          <ErrorText>{add.error instanceof ApiError ? add.error.message : undefined}</ErrorText>
          <Button title="＋ Start a new plan" variant="link" onPress={() => router.push('/plan/new')} />
        </>
      )}
    </Card>
  );
}
