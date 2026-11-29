import * as Location from 'expo-location';
import { useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';

import { Body, Button, Card, Chip, ChipRow, ErrorText, SectionTitle } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { AREAS, plannerLabel, useAiUsage, useGeneratePlan, type AiResult } from '@/lib/ai';
import { ApiError } from '@/lib/api';
import type { Plan } from '@/lib/plans';
import { useProfile } from '@/lib/queries';

const VIBES = [
  [2, '😌 Chill'],
  [3, '✨ Balanced'],
  [4, '🔥 Adventurous'],
] as const;

/**
 * "Plan it for us": pick an area, vibe and number of stops; the server proposes a full date.
 * On a plan that already has stops it replaces them, so it starts collapsed there.
 */
export function AiPlanner({ plan, onDone }: { plan: Plan; onDone: (result: AiResult) => void }) {
  const c = useTheme();
  const prefs = useProfile().data?.preferences;
  const usage = useAiUsage();
  const generate = useGeneratePlan(plan.id);
  const hasStops = plan.stops.length > 0;

  const [open, setOpen] = useState(!hasStops);
  const [area, setArea] = useState<{ key: string; label: string; lat: number; lng: number }>(AREAS[0]);
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState<string>();
  const [vibe, setVibe] = useState<number | null>(null);
  const [setting, setSetting] = useState<'indoor' | 'outdoor' | undefined>(undefined);
  const [stops, setStops] = useState(3);

  const vibeValue = vibe ?? (prefs?.vibe && prefs.vibe <= 2 ? 2 : prefs?.vibe && prefs.vibe >= 4 ? 4 : 3);

  const locateMe = async () => {
    setLocating(true);
    setLocError(undefined);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') throw new Error('permission');
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setArea({ key: 'me', label: 'Near me', lat: pos.coords.latitude, lng: pos.coords.longitude });
    } catch {
      setLocError("Couldn't get your location. Pick an area instead.");
    } finally {
      setLocating(false);
    }
  };

  if (!open) {
    return <Button title="✨ Re-plan this date with AI" variant="secondary" onPress={() => setOpen(true)} />;
  }

  return (
    <Card>
      <SectionTitle hint="Picks spots you'll both enjoy, in budget, open at the right time, and close together.">
        ✨ Plan it for us
      </SectionTitle>

      <Text style={{ color: c.text, fontWeight: '600' }}>Where?</Text>
      <ChipRow>
        <Chip label={locating ? 'Locating…' : '📍 Near me'} selected={area.key === 'me'} onPress={locateMe} />
        {AREAS.map((a) => (
          <Chip key={a.key} label={a.label} selected={area.key === a.key} onPress={() => setArea(a)} />
        ))}
      </ChipRow>
      <ErrorText>{locError}</ErrorText>

      <Text style={{ color: c.text, fontWeight: '600' }}>Vibe</Text>
      <ChipRow>
        {VIBES.map(([v, label]) => (
          <Chip key={v} label={label} selected={vibeValue === v} onPress={() => setVibe(v)} />
        ))}
      </ChipRow>

      <Text style={{ color: c.text, fontWeight: '600' }}>Setting & stops</Text>
      <ChipRow>
        <Chip label="In or out" selected={!setting} onPress={() => setSetting(undefined)} />
        <Chip label="🏠 Indoor (rainy day)" selected={setting === 'indoor'} onPress={() => setSetting('indoor')} />
        <Chip label="🌳 Outdoor" selected={setting === 'outdoor'} onPress={() => setSetting('outdoor')} />
      </ChipRow>
      <ChipRow>
        {[2, 3, 4, 5].map((n) => (
          <Chip key={n} label={`${n} stops`} selected={stops === n} onPress={() => setStops(n)} />
        ))}
      </ChipRow>

      {hasStops ? <Body muted>This replaces the current stops. Your checklist stays.</Body> : null}
      <ErrorText>{generate.error instanceof ApiError ? generate.error.message : undefined}</ErrorText>

      {generate.isPending ? (
        <View style={{ flexDirection: 'row', gap: Spacing.two, alignItems: 'center', justifyContent: 'center', paddingVertical: Spacing.two }}>
          <ActivityIndicator />
          <Body muted>Planning your date…</Body>
        </View>
      ) : (
        <Button
          title={hasStops ? 'Re-plan with AI' : 'Plan it for us ✨'}
          onPress={() =>
            generate.mutate(
              { lat: area.lat, lng: area.lng, stops, vibe: vibeValue, setting },
              {
                onSuccess: (result) => {
                  setOpen(false);
                  onDone(result);
                },
              },
            )
          }
        />
      )}
      {hasStops ? <Button title="Cancel" variant="link" onPress={() => setOpen(false)} /> : null}

      {usage.data ? (
        <Text style={{ color: c.textSecondary, fontSize: 12, textAlign: 'center' }}>
          {usage.data.ai_enabled
            ? `${usage.data.plans_left} AI plans left today. After that, ${plannerLabel('rules')} still works.`
            : `Using ${plannerLabel('rules')} (no AI key set up).`}
        </Text>
      ) : null}
    </Card>
  );
}
