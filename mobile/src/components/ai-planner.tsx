import * as Location from 'expo-location';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';

import { AudiencePicker, type Audience } from '@/components/audience-picker';
import { PeopleStepper } from '@/components/pickers';
import { ArrowAction, Body, Button, Card, Chip, ErrorText, Segmented } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { AREAS, plannerLabel, useAiUsage, useGeneratePlan, type AiResult } from '@/lib/ai';
import { ApiError } from '@/lib/api';
import { flushPlanEdits } from '@/lib/plan-edits';
import { MAX_PARTY, type Plan } from '@/lib/plans';
import { useProfile } from '@/lib/queries';

const VIBES = [
  { value: 2, label: 'Chill' },
  { value: 3, label: 'Balanced' },
  { value: 4, label: 'Adventurous' },
];
type Setting = 'any' | 'indoor' | 'outdoor';
const SETTINGS: { value: Setting; label: string }[] = [
  { value: 'any', label: 'Either' },
  { value: 'indoor', label: 'Indoor' },
  { value: 'outdoor', label: 'Outdoor' },
];
const STOPS = [2, 3, 4, 5].map((n) => ({ value: n, label: String(n) }));

/**
 * "Plan it for us": pick who's going (just me, my partner or one of my circles), an area, vibe and
 * number of stops; the server proposes a full plan for those people. On a plan that already has
 * stops it replaces them.
 */
export function AiPlanner({
  plan,
  onDone,
  onCancel,
}: {
  plan: Plan;
  onDone: (result: AiResult) => void;
  /** Leave out when there's nothing to go back to. */
  onCancel?: () => void;
}) {
  const c = useTheme();
  const prefs = useProfile().data?.preferences;
  // Who's going: starts as the plan's own audience.
  const [audience, setAudience] = useState<Audience>({ type: plan.party.type, groupId: plan.party.group?.id ?? null });
  const [people, setPeople] = useState(plan.party_size);
  const solo = audience.type === 'solo';
  const group = audience.type === 'group';
  const audienceChanged = audience.type !== plan.party.type || audience.groupId !== (plan.party.group?.id ?? null);
  const usage = useAiUsage();
  const generate = useGeneratePlan(plan.id);
  const hasStops = plan.stops.length > 0;

  const [area, setArea] = useState<{ key: string; label: string; lat: number; lng: number }>(AREAS[0]);
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState<string>();
  const [vibe, setVibe] = useState<number | null>(null);
  const [setting, setSetting] = useState<Setting>('any');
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

  const submit = () => {
    flushPlanEdits(plan.id);
    generate.mutate(
      {
        lat: area.lat,
        lng: area.lng,
        stops,
        vibe: vibeValue,
        setting: setting === 'any' ? undefined : setting,
        ...(audienceChanged ? { party_type: audience.type, group_id: audience.groupId } : {}),
        ...(people !== plan.party_size || audienceChanged ? { party_size: people } : {}),
      },
      { onSuccess: onDone },
    );
  };

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
        <View
          style={{
            width: 44, height: 44, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center',
            backgroundColor: c.backgroundSelected,
          }}>
          <SymbolView name={{ ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' }} tintColor={c.primary} size={22} />
        </View>
        <View style={{ flex: 1 }}>
          <Text accessibilityRole="header" style={{ color: c.text, fontSize: 18, fontWeight: '800' }}>{solo ? 'Plan it for me' : 'Plan it for us'}</Text>
          <Text style={{ color: c.textSecondary, fontSize: 13 }}>{solo
              ? 'Picks spots you’ll enjoy that are in budget, open and close together.'
              : group
                ? 'Picks spots your circle will enjoy that are in budget, open and close together.'
                : 'Picks spots you’ll both enjoy that are in budget, open and close together.'}</Text>
        </View>
      </View>

      <Group title="Who's going" icon={{ ios: 'person.2', android: 'group', web: 'group' }}>
        <AudiencePicker
          value={audience}
          disabled={!plan.can_change_party}
          onChange={(next, size) => {
            setAudience(next);
            setPeople(size);
          }}
        />
        {plan.can_change_party ? null : <Body muted>Only the person who made this plan can change who it&apos;s for.</Body>}
        <View style={{ alignItems: 'center' }}>
          <PeopleStepper value={people} max={MAX_PARTY} onChange={setPeople} />
        </View>
      </Group>

      <Group title="Where" icon={{ ios: 'mappin', android: 'location_on', web: 'location_on' }}>
        {/* One line that scrolls, so eight areas don't take half the screen. */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: Spacing.two, alignItems: 'center' }}>
          <Chip label="Near me" loading={locating} selected={area.key === 'me'} onPress={locateMe} />
          {AREAS.map((a) => (
            <Chip key={a.key} label={a.label} selected={area.key === a.key} onPress={() => setArea(a)} />
          ))}
        </ScrollView>
        <ErrorText>{locError}</ErrorText>
      </Group>

      <Group title="Vibe" icon={{ ios: 'heart', android: 'favorite', web: 'favorite' }}>
        <Segmented options={VIBES} value={vibeValue} onChange={setVibe} />
      </Group>

      <Group title="Setting" icon={{ ios: 'sun.max', android: 'wb_sunny', web: 'wb_sunny' }}>
        <Segmented options={SETTINGS} value={setting} onChange={setSetting} />
      </Group>

      <Group title="Number of stops" icon={{ ios: 'list.number', android: 'format_list_numbered', web: 'format_list_numbered' }}>
        <Segmented options={STOPS} value={stops} onChange={setStops} />
      </Group>

      {hasStops ? <Body muted>This replaces the current stops. Your checklist stays.</Body> : null}
      <ErrorText>{generate.error instanceof ApiError ? generate.error.message : undefined}</ErrorText>

      {generate.isPending ? (
        <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', gap: Spacing.two, alignItems: 'center', justifyContent: 'center', minHeight: 60 }}>
          <ActivityIndicator color={c.primary} />
          <Text style={{ color: c.text, flexShrink: 1 }}>{solo || group ? 'Planning your outing.' : 'Planning your date.'} This can take a little while.</Text>
        </View>
      ) : (
        <ArrowAction title={hasStops ? 'Re-plan with AI' : solo ? 'Plan it for me' : 'Plan it for us'} onPress={submit} />
      )}
      {onCancel && !generate.isPending ? <Button title="Cancel" variant="link" onPress={onCancel} /> : null}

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

function Group({ title, icon, children }: { title: string; icon: SymbolViewProps['name']; children: ReactNode }) {
  const c = useTheme();
  return (
    <View style={{ gap: Spacing.two }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <SymbolView name={icon} tintColor={c.primary} size={16} />
        <Text style={{ color: c.text, fontWeight: '700', fontSize: 14 }}>{title}</Text>
      </View>
      {children}
    </View>
  );
}
