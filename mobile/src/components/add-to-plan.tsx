import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Body, Button, Card, ErrorText } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, ApiError } from '@/lib/api';
import { queryClient } from '@/lib/query-client';
import { formatDate, usePlans, type Plan } from '@/lib/plans';

/** "Add to a plan" on a place's page: one button that opens the upcoming plans. */
export function AddToPlan({ placeId }: { placeId: number }) {
  const c = useTheme();
  const plans = usePlans();
  const [open, setOpen] = useState(false);
  const [added, setAdded] = useState<Plan | null>(null);
  const add = useMutation({
    mutationFn: (planId: number) =>
      api<{ plan: Plan }>(`/plans/${planId}/stops`, { body: { place_id: placeId } }).then((r) => r.plan),
    onSuccess: (plan) => {
      queryClient.setQueryData(['plan', plan.id], plan);
      queryClient.invalidateQueries({ queryKey: ['plans'] });
      setAdded(plan);
    },
  });

  const upcoming = plans.data?.upcoming ?? [];

  if (added) {
    return (
      <Card>
        <Body>
          Added to {added.title} · {formatDate(added.date)}
        </Body>
        <Button
          small
          title="Open the plan"
          variant="secondary"
          onPress={() => router.push({ pathname: '/plan/[id]', params: { id: String(added.id) } })}
        />
      </Card>
    );
  }

  return (
    <View style={{ gap: Spacing.two }}>
      <Button
        small
        icon={open
          ? { ios: 'chevron.up', android: 'keyboard_arrow_up', web: 'keyboard_arrow_up' }
          : { ios: 'plus', android: 'add', web: 'add' }}
        title="Add to a plan"
        accessibilityHint={open ? 'Hides your plans' : 'Shows your upcoming plans'}
        onPress={() => setOpen(!open)}
      />
      {open ? (
        <Card>
          <Text style={{ color: c.textSecondary, fontSize: 13 }}>
            {plans.isLoading
              ? 'Loading your plans…'
              : upcoming.length
                ? 'Pick a plan. This becomes its next stop, timed after the one before.'
                : 'No upcoming plans yet.'}
          </Text>
          {upcoming.slice(0, 6).map((plan) => (
            <Pressable
              key={plan.id}
              accessibilityRole="button"
              accessibilityState={{ busy: add.isPending && add.variables === plan.id }}
              disabled={add.isPending}
              onPress={() => add.mutate(plan.id)}
              style={({ pressed }) => ({
                minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: Spacing.three,
                borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border, opacity: pressed ? 0.6 : 1,
              })}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text numberOfLines={1} style={{ color: c.text, fontSize: 15, fontWeight: '700' }}>
                  {plan.title}
                </Text>
                <Text style={{ color: c.textSecondary, fontSize: 13 }}>{formatDate(plan.date)}</Text>
              </View>
              {add.isPending && add.variables === plan.id ? (
                <ActivityIndicator size="small" color={c.primary} />
              ) : (
                <SymbolView name={{ ios: 'plus.circle', android: 'add_circle', web: 'add_circle' }} tintColor={c.primary} size={22} />
              )}
            </Pressable>
          ))}
          <ErrorText>{add.error instanceof ApiError ? add.error.message : undefined}</ErrorText>
          <Button small title="Start a new plan" variant="link" onPress={() => router.push('/plan/new')} />
        </Card>
      ) : null}
    </View>
  );
}
