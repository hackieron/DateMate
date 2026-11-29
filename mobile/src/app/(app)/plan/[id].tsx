import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';

import { AiPlanner } from '@/components/ai-planner';
import { DateStrip, DurationStepper, TimeStepper } from '@/components/pickers';
import { PlanMap } from '@/components/plan-map';
import { BackHeader, Body, Button, Card, Chip, ChipRow, ErrorText, Field, Screen, SectionTitle } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useActiveTheme, useTheme } from '@/hooks/use-theme';
import { plannerLabel, useTweakStop, type AiResult, type TweakAction } from '@/lib/ai';
import { ApiError } from '@/lib/api';
import { formatDistance, peso } from '@/lib/places';
import {
  formatDate,
  formatTime,
  useDeletePlan,
  usePlan,
  usePlanAction,
  type Plan,
  type PlanIssue,
  type PlanStop,
  type Transport,
} from '@/lib/plans';
import { usePlanViewers } from '@/lib/realtime';
import { useAuth } from '@/stores/auth';

const TRANSPORT_ICON = { car: '🚗', commute: '🚌', walk: '🚶' } as const;

export default function PlanScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const planId = Number(id);
  const plan = usePlan(planId);
  const act = usePlanAction(planId);
  const me = useAuth((s) => s.user?.id);
  const viewers = usePlanViewers(planId).filter((v) => v.id !== me);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const onAi = (r: AiResult) => setAiNote(r.note ?? `Planned with ${plannerLabel(r.planner)}.`);

  if (plan.isLoading) {
    return (
      <Screen>
        <ActivityIndicator />
      </Screen>
    );
  }
  if (!plan.data) {
    return (
      <Screen top>
        <BackHeader title="Plan" onBack={() => router.replace('/plans')} />
        <Body>{plan.error instanceof ApiError ? plan.error.message : "Couldn't load this plan."}</Body>
      </Screen>
    );
  }

  const p = plan.data;
  return (
    <Screen top>
      <BackHeader title={p.title} onBack={() => (router.canGoBack() ? router.back() : router.replace('/plans'))} />
      <Body muted>
        {formatDate(p.date)} · {formatTime(p.start_time)}
        {p.totals.end_time ? ` – ${formatTime(p.totals.end_time)}` : ''} · {TRANSPORT_ICON[p.transport]}
      </Body>
      {viewers.length ? <Body>💞 {viewers.map((v) => v.name).join(', ')} is looking at this plan too</Body> : null}
      {p.ai_summary && p.stops.length ? <Body>✨ {p.ai_summary}</Body> : null}
      {aiNote ? <Body muted>{aiNote}</Body> : null}

      {p.stops.length ? <BudgetMeter plan={p} /> : null}
      <ErrorText>{act.error instanceof ApiError ? act.error.message : undefined}</ErrorText>
      <Issues plan={p} onAct={act.mutate} />

      {p.stops.length === 0 ? <AiPlanner plan={p} onDone={onAi} /> : null}

      {p.stops.some((s) => s.place) ? <RouteMap plan={p} /> : null}

      <Timeline plan={p} onAct={act.mutate} busy={act.isPending} onAi={onAi} />

      {p.stops.length > 0 ? <AiPlanner plan={p} onDone={onAi} /> : null}

      <Checklist plan={p} onAct={act.mutate} />
      <PlanSettings plan={p} onAct={act.mutate} />
    </Screen>
  );
}

type Act = (a: { path: string; method?: string; body?: unknown }) => void;

function BudgetMeter({ plan }: { plan: Plan }) {
  const c = useTheme();
  const { estimated, spent } = plan.totals;
  const budget = plan.budget_total;
  const used = spent || estimated;
  const ratio = budget ? Math.min(1, used / budget) : 0;
  const over = budget !== null && used > budget;

  return (
    <Card>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={{ color: c.text, fontWeight: '700' }}>{spent ? `Spent ${peso(spent)}` : `About ${peso(estimated)} for two`}</Text>
        <Text style={{ color: c.textSecondary }}>{budget ? `Budget ${peso(budget)}` : 'No budget limit'}</Text>
      </View>
      {budget ? (
        <View style={{ height: 10, borderRadius: Radius.pill, backgroundColor: c.backgroundSelected, overflow: 'hidden' }}>
          <View style={{ width: `${ratio * 100}%`, height: '100%', backgroundColor: over ? c.danger : c.success }} />
        </View>
      ) : null}
      <Text style={{ color: c.textSecondary, fontSize: 13 }}>
        {plan.totals.stops_done}/{plan.totals.stops} stops done
        {spent && estimated ? ` · estimate was ${peso(estimated)}` : ''}
      </Text>
    </Card>
  );
}

function Issues({ plan, onAct }: { plan: Plan; onAct: Act }) {
  const c = useTheme();
  if (!plan.issues.length) return null;

  const fix = (issue: PlanIssue) => {
    const f = issue.fix;
    if (!f) return;
    if (f.action === 'set_start') onAct({ path: `/stops/${f.stop_id}`, method: 'PATCH', body: { start_time: f.start_time } });
    if (f.action === 'auto_schedule') onAct({ path: `/plans/${plan.id}/auto-schedule` });
    if (f.action === 'add_food') router.push({ pathname: '/plan/add', params: { id: String(plan.id), type: 'food' } });
  };
  const fixLabel = { set_start: 'Fix time', auto_schedule: 'Auto-fit times', add_food: 'Add a food stop' } as const;

  return (
    <View style={{ gap: Spacing.two }}>
      {plan.issues.map((issue, i) => (
        <View
          key={i}
          style={{
            borderRadius: Radius.md,
            padding: Spacing.three,
            gap: Spacing.two,
            borderWidth: 1,
            borderColor: issue.severity === 'warning' ? c.danger : c.border,
            backgroundColor: c.backgroundElement,
          }}>
          <Text style={{ color: c.text }}>
            {issue.severity === 'warning' ? '⚠️ ' : '💡 '}
            {issue.message}
          </Text>
          {issue.fix ? (
            <View style={{ flexDirection: 'row' }}>
              <Chip label={fixLabel[issue.fix.action]} selected onPress={() => fix(issue)} />
            </View>
          ) : null}
        </View>
      ))}
    </View>
  );
}

function RouteMap({ plan }: { plan: Plan }) {
  const c = useTheme();
  const dark = useActiveTheme().dark;
  const stops = plan.stops
    .filter((s) => s.place)
    .map((s) => ({ id: s.id, n: s.position + 1, lat: s.place!.lat, lng: s.place!.lng, done: !!s.completed_at }));

  return (
    <View style={{ gap: Spacing.one }}>
      <View style={{ height: 220, borderRadius: Radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: c.border }}>
        <PlanMap stops={stops} route={plan.route} dark={dark} primary={c.primary} />
      </View>
      {plan.route?.source === 'estimate' && plan.transport !== 'walk' ? (
        <Text style={{ color: c.textSecondary, fontSize: 12 }}>Travel times are estimates (routing server offline).</Text>
      ) : null}
    </View>
  );
}

function Timeline({ plan, onAct, busy, onAi }: { plan: Plan; onAct: Act; busy: boolean; onAi: (r: AiResult) => void }) {
  const c = useTheme();
  const [open, setOpen] = useState<number | null>(null);

  return (
    <View style={{ gap: Spacing.two }}>
      <SectionTitle hint={plan.stops.length ? 'Tap a stop to change its time, length or cost.' : undefined}>Schedule</SectionTitle>
      {plan.stops.length === 0 ? <Body muted>No stops yet. Add places you saved or find new ones.</Body> : null}

      {plan.stops.map((s, i) => (
        <View key={s.id} style={{ gap: Spacing.two }}>
          {i > 0 && s.travel_min !== null && s.place ? (
            <Text style={{ color: c.textSecondary, fontSize: 13, paddingLeft: Spacing.four }}>
              ↓ {TRANSPORT_ICON[plan.transport]} {s.travel_min} min{s.travel_m ? ` · ${formatDistance(s.travel_m)}` : ''}
            </Text>
          ) : null}
          <StopCard
            plan={plan}
            stop={s}
            isOpen={open === s.id}
            onToggle={() => setOpen(open === s.id ? null : s.id)}
            onAct={onAct}
            onAi={onAi}
            hasIssue={plan.issues.some((x) => x.stop_id === s.id && x.severity === 'warning')}
          />
        </View>
      ))}

      <View style={{ flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap' }}>
        <View style={{ flex: 1, minWidth: 150 }}>
          <Button
            title="＋ Add a stop"
            onPress={() => router.push({ pathname: '/plan/add', params: { id: String(plan.id) } })}
          />
        </View>
        {plan.stops.length > 1 ? (
          <View style={{ flex: 1, minWidth: 150 }}>
            <Button title="Auto-fit times" variant="secondary" loading={busy} onPress={() => onAct({ path: `/plans/${plan.id}/auto-schedule` })} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

function StopCard({
  plan,
  stop,
  isOpen,
  onToggle,
  onAct,
  onAi,
  hasIssue,
}: {
  plan: Plan;
  stop: PlanStop;
  isOpen: boolean;
  onToggle: () => void;
  onAct: Act;
  onAi: (r: AiResult) => void;
  hasIssue: boolean;
}) {
  const c = useTheme();
  const done = !!stop.completed_at;
  const tweak = useTweakStop();
  const tweaks: [TweakAction, string][] = [
    ['swap', '🔄 Swap'],
    ['cheaper', '💸 Cheaper'],
    ...(stop.position > 0 ? [['closer', '📍 Closer'] as [TweakAction, string]] : []),
    ['romantic', '💞 More romantic'],
    stop.place?.setting === 'indoor' ? ['outdoor', '🌳 Outdoor'] : ['indoor', '🏠 Indoor'],
  ];
  const [finishing, setFinishing] = useState(false);
  const [spent, setSpent] = useState('');
  const [cost, setCost] = useState(stop.est_cost !== null ? String(stop.est_cost) : '');
  const last = plan.stops.length - 1;

  const patch = (body: object) => onAct({ path: `/stops/${stop.id}`, method: 'PATCH', body });
  const move = (delta: number) => {
    const ids = plan.stops.map((s) => s.id);
    const i = ids.indexOf(stop.id);
    [ids[i], ids[i + delta]] = [ids[i + delta], ids[i]];
    onAct({ path: `/plans/${plan.id}/stops/order`, method: 'PUT', body: { stop_ids: ids } });
  };

  return (
    <View
      style={{
        borderRadius: Radius.lg,
        borderWidth: 1,
        borderColor: hasIssue ? c.danger : c.border,
        backgroundColor: c.backgroundElement,
        padding: Spacing.three,
        gap: Spacing.two,
        opacity: done && !isOpen ? 0.75 : 1,
      }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${stop.name}`} onPress={onToggle} style={{ flexDirection: 'row', gap: Spacing.three }}>
        <View
          style={{
            width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center',
            backgroundColor: done ? c.success : c.primary,
          }}>
          <Text style={{ color: c.primaryText, fontWeight: '800' }}>{done ? '✓' : stop.position + 1}</Text>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: c.textSecondary, fontSize: 13, fontWeight: '600' }}>
            {formatTime(stop.start_time)} – {formatTime(stop.end_time)}
          </Text>
          <Text style={{ color: c.text, fontWeight: '800', fontSize: 16, textDecorationLine: done ? 'line-through' : 'none' }}>
            {stop.place?.category.emoji ?? '📝'} {stop.name}
          </Text>
          <Text style={{ color: c.textSecondary, fontSize: 13 }}>
            {[
              stop.place?.category.label,
              stop.est_cost !== null ? `~${peso(stop.est_cost)} / person` : null,
              stop.spent_total !== null ? `spent ${peso(stop.spent_total)}` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </View>
      </Pressable>

      {stop.ai_reason ? (
        <Text style={{ color: c.textSecondary, fontStyle: 'italic', fontSize: 14 }}>💡 {stop.ai_reason}</Text>
      ) : null}

      {!isOpen && !done && !finishing ? (
        <View style={{ gap: Spacing.two }}>
          {tweak.isPending ? (
            <View style={{ flexDirection: 'row', gap: Spacing.two, alignItems: 'center' }}>
              <ActivityIndicator />
              <Text style={{ color: c.textSecondary }}>Finding a better fit…</Text>
            </View>
          ) : stop.place ? (
            <ChipRow>
              {tweaks.map(([action, label]) => (
                <Chip
                  key={action}
                  label={label}
                  onPress={() => tweak.mutate({ stopId: stop.id, action }, { onSuccess: onAi })}
                />
              ))}
            </ChipRow>
          ) : null}
          <ErrorText>{tweak.error instanceof ApiError ? tweak.error.message : undefined}</ErrorText>
          <View style={{ flexDirection: 'row' }}>
            <Chip label="✓ Mark done" onPress={() => setFinishing(true)} />
          </View>
        </View>
      ) : null}
      {!isOpen && done ? (
        <View style={{ flexDirection: 'row' }}>
          <Chip label="Undo" onPress={() => onAct({ path: `/stops/${stop.id}/complete`, method: 'DELETE' })} />
        </View>
      ) : null}

      {finishing ? (
        <View style={{ gap: Spacing.two }}>
          <Field
            label="What did you spend here, for two? (optional)"
            value={spent}
            onChangeText={(v) => setSpent(v.replace(/\D/g, '').slice(0, 6))}
            keyboardType="number-pad"
            placeholder="e.g. 900"
          />
          <ChipRow>
            <Chip
              label="✓ Done"
              selected
              onPress={() => {
                onAct({ path: `/stops/${stop.id}/complete`, method: 'PUT', body: spent ? { spent_total: Number(spent) } : {} });
                setFinishing(false);
              }}
            />
            <Chip label="Cancel" onPress={() => setFinishing(false)} />
          </ChipRow>
        </View>
      ) : null}

      {isOpen ? (
        <View style={{ gap: Spacing.three, paddingTop: Spacing.two }}>
          <View style={{ gap: Spacing.one }}>
            <Text style={{ color: c.text, fontWeight: '600' }}>Starts at</Text>
            <TimeStepper value={stop.start_time} onChange={(t) => patch({ start_time: t })} />
          </View>
          <View style={{ gap: Spacing.one }}>
            <Text style={{ color: c.text, fontWeight: '600' }}>How long</Text>
            <DurationStepper value={stop.duration_min} onChange={(m) => patch({ duration_min: m })} />
          </View>
          <Field
            label="Cost per person (₱)"
            value={cost}
            onChangeText={(v) => setCost(v.replace(/\D/g, '').slice(0, 6))}
            onBlur={() => patch({ est_cost: cost === '' ? null : Number(cost) })}
            keyboardType="number-pad"
            placeholder="Unknown"
          />
          <ChipRow>
            {stop.position > 0 ? <Chip label="↑ Earlier" onPress={() => move(-1)} /> : null}
            {stop.position < last ? <Chip label="↓ Later" onPress={() => move(1)} /> : null}
            {stop.place ? (
              <Chip
                label="Place info"
                onPress={() => router.push({ pathname: '/place/[id]', params: { id: String(stop.place!.id) } })}
              />
            ) : null}
            <Chip label="Remove" onPress={() => onAct({ path: `/stops/${stop.id}`, method: 'DELETE' })} />
          </ChipRow>
        </View>
      ) : null}
    </View>
  );
}

function Checklist({ plan, onAct }: { plan: Plan; onAct: Act }) {
  const c = useTheme();
  const [label, setLabel] = useState('');
  const suggestions = ['Book a table', 'Bring an umbrella', 'Charge phones', 'Bring cash for jeep/tricycle', 'Gift 🎁'].filter(
    (s) => !plan.checklist.some((i) => i.label === s),
  );
  const add = (text: string) => {
    if (!text.trim()) return;
    onAct({ path: `/plans/${plan.id}/checklist`, body: { label: text.trim() } });
    setLabel('');
  };

  return (
    <Card>
      <SectionTitle hint="Shared to-dos before and during the date.">Checklist</SectionTitle>
      {plan.checklist.map((item) => (
        <View key={item.id} style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: item.done }}
            accessibilityLabel={item.label}
            onPress={() => onAct({ path: `/checklist/${item.id}`, method: 'PATCH', body: { done: !item.done } })}
            style={{ flex: 1, flexDirection: 'row', gap: Spacing.two, alignItems: 'center', paddingVertical: 6 }}>
            <View
              style={{
                width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: c.primary,
                backgroundColor: item.done ? c.primary : 'transparent', alignItems: 'center', justifyContent: 'center',
              }}>
              {item.done ? <Text style={{ color: c.primaryText, fontWeight: '900' }}>✓</Text> : null}
            </View>
            <Text style={{ color: item.done ? c.textSecondary : c.text, textDecorationLine: item.done ? 'line-through' : 'none', flex: 1 }}>
              {item.label}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Remove ${item.label}`}
            hitSlop={10}
            onPress={() => onAct({ path: `/checklist/${item.id}`, method: 'DELETE' })}>
            <Text style={{ color: c.textSecondary }}>✕</Text>
          </Pressable>
        </View>
      ))}
      <View style={{ flexDirection: 'row', gap: Spacing.two, alignItems: 'center' }}>
        <TextInput
          value={label}
          onChangeText={setLabel}
          onSubmitEditing={() => add(label)}
          placeholder="Add a to-do"
          placeholderTextColor={c.textSecondary}
          accessibilityLabel="Add a to-do"
          maxLength={200}
          style={{
            flex: 1, color: c.text, backgroundColor: c.background, borderRadius: Radius.md,
            borderWidth: 1, borderColor: c.border, paddingHorizontal: Spacing.three, paddingVertical: 10,
          }}
        />
        <Chip label="Add" selected onPress={() => add(label)} />
      </View>
      {suggestions.length ? (
        <ChipRow>
          {suggestions.slice(0, 3).map((s) => (
            <Chip key={s} label={`＋ ${s}`} onPress={() => add(s)} />
          ))}
        </ChipRow>
      ) : null}
    </Card>
  );
}

function PlanSettings({ plan, onAct }: { plan: Plan; onAct: Act }) {
  const [open, setOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const del = useDeletePlan();
  const update = (body: object) => onAct({ path: `/plans/${plan.id}`, method: 'PATCH', body });
  const transports: [Transport, string][] = [
    ['commute', '🚌 Commute'],
    ['car', '🚗 Car'],
    ['walk', '🚶 Walk'],
  ];

  if (!open) return <Button title="Edit date, time & budget" variant="link" onPress={() => setOpen(true)} />;

  return (
    <Card>
      <SectionTitle>Plan details</SectionTitle>
      <DateStrip value={plan.date} onChange={(date) => update({ date })} />
      <TimeStepper value={plan.start_time} onChange={(start_time) => update({ start_time })} />
      <ChipRow>
        {[1000, 2000, 3500, 5000, 8000].map((b) => (
          <Chip key={b} label={peso(b)} selected={plan.budget_total === b} onPress={() => update({ budget_total: b })} />
        ))}
        <Chip label="No limit" selected={plan.budget_total === null} onPress={() => update({ budget_total: null })} />
      </ChipRow>
      <ChipRow>
        {transports.map(([t, label]) => (
          <Chip key={t} label={label} selected={plan.transport === t} onPress={() => update({ transport: t })} />
        ))}
      </ChipRow>
      <Button
        title={confirmDelete ? 'Yes, delete this plan for both of us' : 'Delete plan'}
        variant="secondary"
        loading={del.isPending}
        onPress={() =>
          confirmDelete ? del.mutate(plan.id, { onSuccess: () => router.replace('/plans') }) : setConfirmDelete(true)
        }
      />
      <Button title="Done" variant="link" onPress={() => setOpen(false)} />
    </Card>
  );
}
