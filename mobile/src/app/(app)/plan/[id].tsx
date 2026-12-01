import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useCallback, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AiPlanner } from '@/components/ai-planner';
import { AudiencePicker } from '@/components/audience-picker';
import { GlassFill, GlassLiveBackdrop, GlassNest } from '@/components/glass';
import { PartnerViewing } from '@/components/partner-viewing';
import { DatePicker, DurationStepper, PeopleStepper, TimeStepper } from '@/components/pickers';
import { PlanMap } from '@/components/plan-map';
import { ActionRow, ActionTile, StopField } from '@/components/stop-tools';
import { BackHeader, Button, Card, Chip, ChipRow, ErrorText, Field, LoadFailed, Screen, SectionTitle, Segmented } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useActiveTheme, useTheme } from '@/hooks/use-theme';
import { plannerLabel, useTweakStop, type AiResult, type TweakAction } from '@/lib/ai';
import { ApiError } from '@/lib/api';
import { categoryIcon } from '@/lib/category-icons';
import { formatDistance, peso } from '@/lib/places';
import { editPlan, flushPlanEdits, usePlanWithEdits } from '@/lib/plan-edits';
import { boundsOf, type PlanMapProps } from '@/lib/plan-map';
import {
  formatDate,
  audienceLabel,
  formatTime,
  MAX_PARTY,
  partyLabel,
  useDeletePlan,
  usePlan,
  usePlanAction,
  type Plan,
  type PlanIssue,
  type PlanStop,
  type PlanRoute,
  type RouteLeg,
  type Transport,
} from '@/lib/plans';
import { useCouple } from '@/lib/queries';
import { usePlanViewers, type Viewer } from '@/lib/realtime';
import { useLiveGuide } from '@/lib/use-live-guide';
import { useAuth } from '@/stores/auth';
import { toast } from '@/stores/toast';

const TRANSPORT: Record<Transport, { label: string; icon: SymbolViewProps['name'] }> = {
  car: { label: 'Car', icon: { ios: 'car', android: 'directions_car', web: 'directions_car' } },
  commute: { label: 'Commute', icon: { ios: 'bus', android: 'directions_bus', web: 'directions_bus' } },
  walk: { label: 'Walk', icon: { ios: 'figure.walk', android: 'directions_walk', web: 'directions_walk' } },
};
const SPARKLES: SymbolViewProps['name'] = { ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' };

type Tab = 'schedule' | 'route' | 'checklist';
/** Which of the two top panels is open. Only one at a time, to leave the map clear. */
type TopPanel = 'details' | 'live' | null;

/** From this width the panels sit in a column at the side instead of above and below the map. */
const WIDE_FROM = 900;
const SIDE_WIDTH = 420;
type Act = (a: { path: string; method?: string; body?: unknown }) => void;
/** Whether the edit sent to this address is still on its way. */
type Pending = (path: string) => boolean;

export default function PlanScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const planId = Number(id);
  const plan = usePlan(planId);
  const act = usePlanAction(planId);
  const shownPlan = usePlanWithEdits(plan.data);
  // Leaving the page doesn't wait for the pause that follows a tap.
  useFocusEffect(useCallback(() => () => flushPlanEdits(planId), [planId]));
  const me = useAuth((s) => s.user?.id);
  const viewers = usePlanViewers(planId).filter((v) => v.id !== me);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  if (plan.isLoading) {
    return (
      <Screen>
        <ActivityIndicator />
      </Screen>
    );
  }
  if (!shownPlan) {
    return (
      <Screen top>
        <BackHeader title="Plan" onBack={back} />
        <LoadFailed
          message={plan.error instanceof ApiError ? plan.error.message : "Couldn't load this plan."}
          onRetry={() => plan.refetch()}
        />
      </Screen>
    );
  }

  const p = shownPlan;
  // Edits still waiting go first, so they can't arrive later and undo this one.
  const run: Act = (a) => {
    flushPlanEdits(planId);
    act.mutate(a);
  };
  const pending: Pending = (path) => act.isPending && act.variables?.path === path;

  return (
    <PlanView
      plan={p}
      onAct={run}
      pending={pending}
      error={act.error instanceof ApiError ? act.error.message : undefined}
      viewers={viewers}
      onBack={back}
    />
  );
}

/**
 * The whole screen is the map. Everything else floats over it and can be hidden: the plan's
 * details and your location at the top, and the schedule, route and checklist at the bottom.
 */
function PlanView({
  plan,
  onAct,
  pending,
  error,
  viewers,
  onBack,
}: {
  plan: Plan;
  onAct: Act;
  pending: Pending;
  error: string | undefined;
  viewers: Viewer[];
  onBack: () => void;
}) {
  const c = useTheme();
  const dark = useActiveTheme().dark;
  const still = useReducedMotion();
  const insets = useSafeAreaInsets();
  const wide = useWindowDimensions().width >= WIDE_FROM;
  const user = useAuth((s) => s.user);

  const [tab, setTab] = useState<Tab>('schedule');
  const [open, setOpen] = useState(true);
  const [top, setTop] = useState<TopPanel>(null);
  const [editing, setEditing] = useState(false);
  const [replanning, setReplanning] = useState(false);
  const [live, setLive] = useState(false);
  const [recentered, setRecentered] = useState(0);
  // Measured, so the map can frame the route in the part the panels leave uncovered.
  const [height, setHeight] = useState(0);
  const [topHeight, setTopHeight] = useState(0);
  const [bottomHeight, setBottomHeight] = useState(0);
  // Behind another screen everything measures as nothing: keep the last real size.
  const measure = (set: (size: number) => void, size: number) => {
    if (size > 0) set(Math.round(size));
  };
  const guide = useLiveGuide(plan, live, () => setLive(false));

  const located = plan.stops.filter((s) => s.place);
  const stops = located.map((s) => ({ id: s.id, n: s.position + 1, lat: s.place!.lat, lng: s.place!.lng, done: !!s.completed_at }));
  const hasMap = located.length > 0;
  const shown = tab === 'route' && !hasMap ? 'schedule' : tab;
  const ticked = plan.checklist.filter((i) => i.done).length;
  const planning = shown === 'schedule' && (replanning || plan.stops.length === 0);

  const { me, at, target, directions, ahead } = guide;
  const onMap: PlanMapProps['live'] = me
    ? {
        me: { lat: me.lat, lng: me.lng, name: user?.name ?? 'You', avatarUrl: user?.avatar_url ?? null },
        ahead: directions && ahead ? { coordinates: ahead, mode: directions.mode } : null,
      }
    : null;

  // Room the panels take, kept small enough that a short screen still has some map to frame.
  const cover = { top: topHeight + 24, bottom: bottomHeight + 24 };
  const fit = height ? Math.min(1, Math.max(0, height - 140) / (cover.top + cover.bottom)) : 1;
  const padding = wide
    ? { top: 40, right: 40, bottom: 40, left: SIDE_WIDTH + 40 }
    : { top: Math.round(cover.top * fit), right: 36, bottom: Math.round(cover.bottom * fit), left: 36 };
  // The bottom panel reports a smaller size before it knows the screen's, so wait for its real one.
  // Once is enough: hiding it later mustn't move the camera.
  const [measured, setMeasured] = useState(false);
  if (!measured && height && topHeight && bottomHeight > height * 0.3) setMeasured(true);
  // The camera moves only when what it frames changes, or when asked to, so you can pan freely.
  const framed = me
    ? {
        key: `live:${at?.id}:${target?.id}:${!!directions}`,
        bounds: boundsOf([
          me,
          ...(directions ? directions.coordinates.map(([lng, lat]) => ({ lat, lng })) : []),
          ...(target ? [target.place!] : []),
        ]),
      }
    : { key: `stops:${boundsOf(stops)?.join(',')}`, bounds: boundsOf(stops) };
  const mapView: PlanMapProps['view'] = { key: `${framed.key}:${measured}:${wide}:${recentered}`, bounds: framed.bounds };

  const showTab = (next: Tab) => {
    // Tapping the tab that's already showing hides the panel.
    if (open && !editing && next === shown) return setOpen(false);
    setTab(next);
    setEditing(false);
    setOpen(true);
  };
  const toggleTop = (panel: TopPanel) => setTop((now) => (now === panel ? null : panel));
  const edit = () => {
    setEditing(true);
    setOpen(true);
    setTop(null);
  };
  const onAi = (r: AiResult) => {
    setReplanning(false);
    toast(r.note ?? `Planned with ${plannerLabel(r.planner)}.`, 'success');
  };

  const controls = (
    <View
      pointerEvents="box-none"
      // The bottom margin leaves room for the map credits.
      style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: Spacing.two, marginBottom: wide ? 0 : 44 }}>
      <View pointerEvents="box-none" style={{ flexShrink: 1 }}>
        <PartnerViewing viewers={viewers} />
      </View>
      <View pointerEvents="box-none" style={{ flexDirection: 'row', gap: Spacing.two }}>
        {hasMap || me ? (
          <MapButton icon={FIT_ICON} label="Show the whole route" onPress={() => setRecentered((n) => n + 1)} />
        ) : null}
        {hasMap && !live ? (
          <MapButton
            icon={MY_LOCATION}
            label="Show my location"
            text="My location"
            onPress={() => setLive(true)}
          />
        ) : null}
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.background }} onLayout={(e) => measure(setHeight, e.nativeEvent.layout.height)}>
      <GlassLiveBackdrop
        content={
          <PlanMap
            stops={stops}
            route={plan.route}
            live={onMap}
            view={mapView}
            padding={padding}
            creditsBottom={wide ? 0 : bottomHeight}
            still={still}
            dark={dark}
            primary={c.primary}
            casing={c.surfaceSolid}
          />
        }>
        <ErrorText>{error}</ErrorText>
        <KeyboardAvoidingView
          pointerEvents="box-none"
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={[StyleSheet.absoluteFill, wide ? { right: undefined, width: SIDE_WIDTH } : null]}>
          {/* One column, so the panels can never cover each other. "box-none" lets the map through the gaps. */}
          <View
            pointerEvents="box-none"
            style={{ flex: 1, paddingTop: insets.top + Spacing.two, paddingBottom: insets.bottom + Spacing.two, paddingHorizontal: 12 }}>
            <View
              pointerEvents="box-none"
              onLayout={({ nativeEvent: { layout } }) => measure(setTopHeight, layout.height && layout.y + layout.height)}
              style={{ gap: Spacing.two, maxHeight: '60%' }}>
              <PlanHeader plan={plan} isOpen={top === 'details'} onToggle={() => toggleTop('details')} onEdit={edit} onBack={onBack} />
              {live ? (
                <LivePanel
                  plan={plan}
                  guide={guide}
                  isOpen={top === 'live'}
                  onToggle={() => toggleTop('live')}
                  onStop={() => setLive(false)}
                />
              ) : null}
            </View>

            <View pointerEvents="box-none" style={{ flexGrow: wide ? 0 : 1, justifyContent: 'flex-end', minHeight: wide ? Spacing.two : 96 }}>
              {wide ? null : controls}
            </View>

            <View
              onLayout={({ nativeEvent: { layout } }) => measure(setBottomHeight, layout.height && layout.height + insets.bottom + Spacing.two)}
              style={[
                { flexShrink: 1, borderRadius: Radius.xl, borderWidth: 1, borderColor: c.glassEdge, overflow: 'hidden' },
                // A share of the screen when open (more for the long forms); just the tabs when hidden.
                open && (wide ? { flexGrow: 1 } : { height: Math.round(height * (editing || planning ? 0.68 : 0.46)) }),
              ]}>
              <GlassFill live />
              <GlassNest>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.one, padding: Spacing.two }}>
                  <View style={{ flex: 1 }}>
                    <Segmented<Tab | 'none'>
                      role="tab"
                      value={open && !editing ? shown : 'none'}
                      onChange={(next) => next !== 'none' && showTab(next)}
                      options={[
                        { value: 'schedule', label: 'Schedule' },
                        ...(hasMap ? [{ value: 'route' as const, label: 'Route' }] : []),
                        { value: 'checklist', label: plan.checklist.length ? `List ${ticked}/${plan.checklist.length}` : 'Checklist' },
                      ]}
                    />
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={open ? 'Hide the panel' : 'Show the panel'}
                    accessibilityState={{ expanded: open }}
                    onPress={() => setOpen((v) => !v)}
                    style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                    <SymbolView name={open ? DOWN_ICON : UP_ICON} tintColor={c.primary} size={26} />
                  </Pressable>
                </View>

                {/* Hidden rather than removed, so what you were doing is still there when it's back. */}
                <ScrollView
                  // A new tab starts at its top.
                  key={editing ? 'edit' : shown}
                  style={{ flex: 1, display: open ? 'flex' : 'none' }}
                  contentContainerStyle={{ paddingHorizontal: Spacing.two, paddingBottom: Spacing.three, gap: Spacing.three }}
                  keyboardShouldPersistTaps="handled">
                  {editing ? (
                    <PlanSettings plan={plan} onAct={onAct} onClose={() => setEditing(false)} />
                  ) : shown === 'schedule' ? (
                    replanning ? (
                      <AiPlanner plan={plan} onDone={onAi} onCancel={() => setReplanning(false)} />
                    ) : (
                      <>
                        <Issues plan={plan} onAct={onAct} pending={pending} />
                        {plan.ai_summary && plan.stops.length ? <Summarized text={plan.ai_summary} /> : null}
                        {plan.stops.length === 0 ? <AiPlanner plan={plan} onDone={onAi} /> : null}
                        <Timeline plan={plan} onAct={onAct} pending={pending} onAi={onAi} />
                        <Actions plan={plan} onAct={onAct} pending={pending} onReplan={() => setReplanning(true)} />
                      </>
                    )
                  ) : shown === 'route' ? (
                    <RouteList plan={plan} />
                  ) : (
                    <Checklist plan={plan} onAct={onAct} pending={pending} />
                  )}
                </ScrollView>
              </GlassNest>
            </View>
          </View>
        </KeyboardAvoidingView>
        {wide ? (
          <View
            pointerEvents="box-none"
            style={{ position: 'absolute', left: SIDE_WIDTH + Spacing.two, right: Spacing.three, bottom: insets.bottom + 44 }}>
            {controls}
          </View>
        ) : null}
      </GlassLiveBackdrop>
    </View>
  );
}

/** A round glass button floating on the map. */
function MapButton({ icon, label, text, onPress }: { icon: SymbolViewProps['name']; label: string; text?: string; onPress: () => void }) {
  const c = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        minWidth: 48, height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.two,
        paddingHorizontal: text ? Spacing.three : 0, borderRadius: Radius.pill, borderWidth: 1, borderColor: c.glassEdge,
        overflow: 'hidden', opacity: pressed ? 0.75 : 1,
      })}>
      <GlassFill live />
      <SymbolView name={icon} tintColor={c.primary} size={22} />
      {text ? <Text style={{ color: c.text, fontWeight: '700' }}>{text}</Text> : null}
    </Pressable>
  );
}

/** A floating glass panel at the top of the map: a line that's always there, with more when opened. */
function TopCard({ header, children }: { header: ReactNode; children: ReactNode }) {
  const c = useTheme();
  return (
    <View style={{ flexShrink: 1, borderRadius: Radius.xl, borderWidth: 1, borderColor: c.glassEdge, overflow: 'hidden' }}>
      <GlassFill live />
      <GlassNest>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingHorizontal: 12, minHeight: 56 }}>{header}</View>
        {children ? (
          <ScrollView
            style={{ flexGrow: 0 }}
            contentContainerStyle={{ paddingHorizontal: Spacing.three, paddingBottom: 12, gap: Spacing.two }}>
            {children}
          </ScrollView>
        ) : null}
      </GlassNest>
    </View>
  );
}

function IconLine({ icon, text }: { icon: SymbolViewProps['name']; text: string }) {
  const c = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <SymbolView name={icon} tintColor={c.primary} size={16} />
      <Text style={{ color: c.text, fontSize: 14, flexShrink: 1 }}>{text}</Text>
    </View>
  );
}

/** The top bar: back, the plan's name and day. Opens to the whole plan at a glance. */
function PlanHeader({
  plan,
  isOpen,
  onToggle,
  onEdit,
  onBack,
}: {
  plan: Plan;
  isOpen: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onBack: () => void;
}) {
  const c = useTheme();
  const couple = useCouple();
  const partnerName = couple.data?.linked ? couple.data.members.find((m) => !m.is_me)?.name : null;
  const { estimated, spent, stops, stops_done, end_time } = plan.totals;
  const budget = plan.budget_total;
  const used = spent || estimated;
  const ratio = budget ? Math.min(1, used / budget) : 0;
  const over = budget !== null && used > budget;
  const glance = [formatDate(plan.date), formatTime(plan.start_time), stops ? `${stops_done}/${stops} done` : null]
    .filter(Boolean)
    .join(' · ');

  return (
    <TopCard
      header={
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            onPress={onBack}
            style={{ width: 32, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: c.primary, fontSize: 28, fontWeight: '700' }}>‹</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: isOpen }}
            accessibilityLabel={`${plan.title}, ${glance}. ${isOpen ? 'Hide' : 'Show'} plan details`}
            onPress={onToggle}
            style={{ flex: 1, minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
            <View style={{ flex: 1 }}>
              <Text accessibilityRole="header" numberOfLines={1} style={{ color: c.text, fontSize: 17, fontWeight: '800' }}>
                {plan.title}
              </Text>
              <Text numberOfLines={1} style={{ color: over ? c.danger : c.textSecondary, fontSize: 12 }}>
                {over ? `Over budget · ${glance}` : glance}
              </Text>
            </View>
            <SymbolView name={isOpen ? UP_ICON : DOWN_ICON} tintColor={c.textSecondary} size={22} />
          </Pressable>
        </>
      }>
      {isOpen ? (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two }}>
            <View style={{ flex: 1, gap: 6 }}>
              <IconLine icon={{ ios: 'calendar', android: 'calendar_month', web: 'calendar_month' }} text={formatDate(plan.date)} />
              <IconLine
                icon={{ ios: 'clock', android: 'schedule', web: 'schedule' }}
                text={`${formatTime(plan.start_time)}${end_time ? ` – ${formatTime(end_time)}` : ''}`}
              />
              <IconLine icon={TRANSPORT[plan.transport].icon} text={TRANSPORT[plan.transport].label} />
              <IconLine
                icon={{ ios: 'person.2', android: 'group', web: 'group' }}
                text={
                  plan.party.type === 'solo' && plan.party_size === 1
                    ? 'Just you'
                    : `${audienceLabel(plan.party, partnerName)} · ${plan.party_size} ${plan.party_size === 1 ? 'person' : 'people'}`
                }
              />
            </View>
            <Chip label="Edit" onPress={onEdit} />
          </View>

          {stops ? (
            <View style={{ gap: 6, borderTopWidth: 1, borderTopColor: c.border, paddingTop: Spacing.two }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: Spacing.one }}>
                <Text style={{ color: c.text, fontWeight: '800' }}>{spent ? `Spent ${peso(spent)}` : `About ${peso(estimated)} ${partyLabel(plan.party_size)}`}</Text>
                <Text style={{ color: over ? c.danger : c.textSecondary }}>
                  {budget ? `${over ? 'Over ' : ''}Budget ${peso(budget)}` : 'No budget limit'}
                </Text>
              </View>
              {budget ? (
                <View style={{ height: 8, borderRadius: Radius.pill, backgroundColor: c.backgroundSelected, overflow: 'hidden' }}>
                  <View style={{ width: `${ratio * 100}%`, height: '100%', backgroundColor: over ? c.danger : c.success }} />
                </View>
              ) : null}
              <Text style={{ color: c.textSecondary, fontSize: 13 }}>
                {stops_done}/{stops} stops done{spent && estimated ? ` · estimate was ${peso(estimated)}` : ''}
              </Text>
            </View>
          ) : null}
        </>
      ) : null}
    </TopCard>
  );
}

function Summarized({ text }: { text: string }) {
  const c = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: Spacing.two }}>
      <SymbolView name={SPARKLES} tintColor={c.primary} size={18} />
      <Text style={{ flex: 1, color: c.textSecondary, fontSize: 14, lineHeight: 20 }}>{text}</Text>
    </View>
  );
}

function Issues({ plan, onAct, pending }: { plan: Plan; onAct: Act; pending: Pending }) {
  const c = useTheme();
  if (!plan.issues.length) return null;

  const pathOf = (f: PlanIssue['fix']) =>
    f?.action === 'set_start' ? `/stops/${f.stop_id}` : f?.action === 'auto_schedule' ? `/plans/${plan.id}/auto-schedule` : '';
  const fix = (issue: PlanIssue) => {
    const f = issue.fix;
    if (!f) return;
    if (f.action === 'set_start') onAct({ path: pathOf(f), method: 'PATCH', body: { start_time: f.start_time } });
    if (f.action === 'auto_schedule') onAct({ path: pathOf(f) });
    if (f.action === 'add_food') router.push({ pathname: '/plan/add', params: { id: String(plan.id), type: 'food' } });
  };
  const fixLabel = { set_start: 'Fix time', auto_schedule: 'Auto-fit times', add_food: 'Add a food stop' } as const;

  // One card for all of them, so checks don't push the schedule off the screen.
  return (
    <Card>
      <SectionTitle>{plan.issues.length === 1 ? '1 thing to check' : `${plan.issues.length} things to check`}</SectionTitle>
      {plan.issues.map((issue, i) => (
        <View key={i} style={{ gap: Spacing.two, borderTopWidth: i ? 1 : 0, borderTopColor: c.border, paddingTop: i ? Spacing.two : 0 }}>
          <View style={{ flexDirection: 'row', gap: Spacing.two }}>
            <SymbolView
              name={
                issue.severity === 'warning'
                  ? { ios: 'exclamationmark.triangle', android: 'warning', web: 'warning' }
                  : { ios: 'lightbulb', android: 'lightbulb', web: 'lightbulb' }
              }
              tintColor={issue.severity === 'warning' ? c.danger : c.primary}
              size={18}
            />
            <Text style={{ flex: 1, color: c.text, fontSize: 14 }}>{issue.message}</Text>
          </View>
          {issue.fix ? (
            <View style={{ flexDirection: 'row', paddingLeft: 26 }}>
              <Chip label={fixLabel[issue.fix.action]} selected loading={pending(pathOf(issue.fix))} onPress={() => fix(issue)} />
            </View>
          ) : null}
        </View>
      ))}
    </Card>
  );
}

/** The route in words: the stops in order and how to get from each to the next. */
function RouteList({ plan }: { plan: Plan }) {
  const c = useTheme();
  const [open, setOpen] = useState<number | null>(null);
  const located = plan.stops.filter((s) => s.place);
  const legs = plan.route?.legs ?? [];
  const estimated = legs.length ? legs.some((l) => l.source === 'estimate') : plan.route?.source === 'estimate';

  return (
    <>
      {plan.route ? <RoutingStatus route={plan.route} estimated={estimated} /> : null}
      <Card>
        {located.map((s, i) => {
          const leg = legs.find((l) => l.from_stop === s.id);
          const next = leg ? located.find((x) => x.id === leg.to_stop) : undefined;
          return (
            <View key={s.id} style={{ gap: Spacing.two }}>
              <View style={{ flexDirection: 'row', gap: Spacing.two }}>
                <Text style={{ color: c.primary, fontWeight: '800', width: 20 }}>{s.position + 1}</Text>
                <Text numberOfLines={1} style={{ flex: 1, color: c.text }}>{s.name}</Text>
                <Text style={{ color: c.textSecondary, fontSize: 13 }}>{formatTime(s.start_time)}</Text>
              </View>
              {leg && next ? (
                <RouteLegRow
                  leg={leg}
                  transport={plan.transport}
                  from={s.place!}
                  to={{ ...next.place!, name: next.name }}
                  isOpen={open === i}
                  onToggle={() => setOpen(open === i ? null : i)}
                />
              ) : null}
            </View>
          );
        })}
      </Card>
    </>
  );
}

/**
 * Whether you've arrived, and if not, the way to the next stop from where you are. Closed, it's
 * one line under the top bar.
 */
function LivePanel({
  plan,
  guide,
  isOpen,
  onToggle,
  onStop,
}: {
  plan: Plan;
  guide: ReturnType<typeof useLiveGuide>;
  isOpen: boolean;
  onToggle: () => void;
  onStop: () => void;
}) {
  const c = useTheme();
  const [stepsOpen, setStepsOpen] = useState(false);
  const { me, at, next, target, directions, minutesLeft, metersLeft, error } = guide;
  const note = { color: c.textSecondary, fontSize: 13 } as const;

  const title = !me
    ? 'Finding where you are…'
    : at
      ? `You’re at ${at.name}`
      : target
        ? `Not there yet. Head to ${target.name}`
        : next
          ? 'Following your location'
          : 'Every stop on the map is done';
  const how = directions?.mode === 'walk' ? 'walk' : plan.transport === 'commute' ? 'commute' : 'drive';
  const trip = directions
    ? [`${directions.source === 'estimate' ? '~' : ''}${minutesLeft} min ${how}`, formatDistance(metersLeft!)].filter(Boolean).join(' · ')
    : null;
  const sub = me && target ? (at ? `Next: ${target.name}${trip ? ` · ${trip}` : ''}` : (trip ?? (error ? 'No directions yet' : 'Finding the way…'))) : null;

  return (
    <TopCard
      header={
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: isOpen }}
          accessibilityHint={isOpen ? 'Hides the details' : 'Shows directions and location options'}
          accessibilityLiveRegion="polite"
          onPress={onToggle}
          style={{ flex: 1, minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
          {me ? (
            <SymbolView name={at ? ROUTE_STREETS : NOT_THERE} tintColor={at ? c.success : c.primary} size={22} />
          ) : (
            <ActivityIndicator color={c.primary} />
          )}
          <View style={{ flex: 1 }}>
            <Text numberOfLines={isOpen ? undefined : 1} style={{ color: c.text, fontWeight: '800', fontSize: 14 }}>{title}</Text>
            {sub && !(isOpen && directions && !at) ? <Text numberOfLines={1} style={{ color: c.textSecondary, fontSize: 12 }}>{sub}</Text> : null}
          </View>
          <SymbolView name={isOpen ? UP_ICON : DOWN_ICON} tintColor={c.textSecondary} size={22} />
        </Pressable>
      }>
      <ErrorText>{error ? (error instanceof ApiError ? error.message : "Couldn't get directions.") : undefined}</ErrorText>
      {isOpen ? (
        <>
          {at && !at.completed_at ? (
            <Text style={note}>When you’re finished, mark it done on the Schedule tab to get the way to your next stop.</Text>
          ) : null}
          {target && directions ? (
            <RouteLegRow
              leg={{ ...directions, minutes: minutesLeft!, meters: metersLeft! }}
              transport={plan.transport}
              to={{ ...target.place!, name: target.name }}
              isOpen={stepsOpen}
              onToggle={() => setStepsOpen((v) => !v)}
            />
          ) : null}
          {directions?.source === 'estimate' ? (
            <Text style={note}>Straight line with an estimated time. {directions.problem_text}</Text>
          ) : null}
          {me && me.accuracy > 150 ? (
            <Text style={note}>Your location is rough, within about {formatDistance(Math.round(me.accuracy))}.</Text>
          ) : null}
          <ChipRow>
            {target && error && !directions ? <Chip label="Try again" onPress={guide.retry} /> : null}
            <Chip label="Stop sharing my location" onPress={onStop} />
          </ChipRow>
          <Text style={{ color: c.textSecondary, fontSize: 12 }}>
            Your location is only used to draw your way there. It isn’t saved or shown to anyone else.
          </Text>
        </>
      ) : null}
    </TopCard>
  );
}

/** Says where the route came from: real streets (and which service), or straight lines and why. */
function RoutingStatus({ route, estimated }: { route: PlanRoute; estimated: boolean }) {
  const c = useTheme();
  const legs = route.legs ?? [];
  const fromOsrm = legs.some((l) => l.source === 'osrm') || route.source === 'osrm';
  const text = estimated
    ? `Straight lines with estimated times${legs.length && legs.some((l) => l.source !== 'estimate') ? ' for some parts' : ''}. ${
        route.problem_text ?? 'Street routing wasn’t available.'
      }`
    : `Following real streets · ${fromOsrm ? 'own routing server' : 'OpenRouteService'}`;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two }} accessibilityRole="text">
      <SymbolView name={estimated ? ROUTE_ESTIMATE : ROUTE_STREETS} tintColor={estimated ? c.textSecondary : c.success} size={16} />
      <Text style={{ flex: 1, color: c.textSecondary, fontSize: 12 }}>{text}</Text>
    </View>
  );
}

const ROUTE_STREETS: SymbolViewProps['name'] = { ios: 'checkmark.circle.fill', android: 'check_circle', web: 'check_circle' };
const ROUTE_ESTIMATE: SymbolViewProps['name'] = { ios: 'exclamationmark.circle', android: 'info', web: 'info' };
const MY_LOCATION: SymbolViewProps['name'] = { ios: 'location.fill', android: 'my_location', web: 'my_location' };
const NOT_THERE: SymbolViewProps['name'] = { ios: 'location.north.circle', android: 'near_me', web: 'near_me' };
const FIT_ICON: SymbolViewProps['name'] = { ios: 'arrow.up.left.and.arrow.down.right', android: 'zoom_out_map', web: 'zoom_out_map' };
const UP_ICON: SymbolViewProps['name'] = { ios: 'chevron.up', android: 'keyboard_arrow_up', web: 'keyboard_arrow_up' };
const DOWN_ICON: SymbolViewProps['name'] = { ios: 'chevron.down', android: 'keyboard_arrow_down', web: 'keyboard_arrow_down' };
const REPLACE_ICON: SymbolViewProps['name'] = { ios: 'arrow.left.arrow.right', android: 'swap_horiz', web: 'swap_horiz' };
const CLOCK_ICON: SymbolViewProps['name'] = { ios: 'clock', android: 'schedule', web: 'schedule' };
const LENGTH_ICON: SymbolViewProps['name'] = { ios: 'hourglass', android: 'hourglass_empty', web: 'hourglass_empty' };
const COST_ICON: SymbolViewProps['name'] = { ios: 'banknote', android: 'payments', web: 'payments' };
const EARLIER_ICON: SymbolViewProps['name'] = { ios: 'arrow.up', android: 'arrow_upward', web: 'arrow_upward' };
const LATER_ICON: SymbolViewProps['name'] = { ios: 'arrow.down', android: 'arrow_downward', web: 'arrow_downward' };
const INFO_ICON: SymbolViewProps['name'] = { ios: 'info.circle', android: 'info', web: 'info' };
const REMOVE_ICON: SymbolViewProps['name'] = { ios: 'trash', android: 'delete', web: 'delete' };

/** The suggestions DateMate can look for, in place of a stop's current place. */
const TWEAKS: Record<TweakAction, { label: string; says: string; icon: SymbolViewProps['name'] }> = {
  swap: { label: 'Surprise me', says: 'Suggest another place', icon: { ios: 'shuffle', android: 'shuffle', web: 'shuffle' } },
  cheaper: { label: 'Cheaper', says: 'Suggest a cheaper place', icon: { ios: 'tag', android: 'savings', web: 'savings' } },
  closer: { label: 'Closer', says: 'Suggest a closer place', icon: { ios: 'location', android: 'near_me', web: 'near_me' } },
  romantic: { label: 'Romantic', says: 'Suggest a more romantic place', icon: { ios: 'heart', android: 'favorite', web: 'favorite' } },
  indoor: { label: 'Indoor', says: 'Suggest an indoor place', icon: { ios: 'house', android: 'home', web: 'home' } },
  outdoor: { label: 'Outdoor', says: 'Suggest an outdoor place', icon: { ios: 'tree', android: 'park', web: 'park' } },
};
const CHEVRON: SymbolViewProps['name'] = { ios: 'chevron.down', android: 'expand_more', web: 'expand_more' };
// The app's own icon set: Google's logo is a trademark, so it isn't copied into the app.
const MAP_ICON: SymbolViewProps['name'] = { ios: 'map.fill', android: 'map', web: 'map' };
const EXTERNAL_ICON: SymbolViewProps['name'] = { ios: 'arrow.up.right', android: 'open_in_new', web: 'open_in_new' };

/** One trip: time and distance, then turn-by-turn steps when opened. */
function RouteLegRow({
  leg,
  transport,
  from,
  to,
  isOpen,
  onToggle,
}: {
  leg: Pick<RouteLeg, 'mode' | 'minutes' | 'meters' | 'source' | 'steps'>;
  transport: Transport;
  /** Left out when the trip starts where you are: Google Maps then uses your own position. */
  from?: { lat: number; lng: number };
  to: { name: string; lat: number; lng: number };
  isOpen: boolean;
  onToggle: () => void;
}) {
  const c = useTheme();
  const walking = leg.mode === 'walk';
  const icon = walking ? TRANSPORT.walk.icon : TRANSPORT[transport].icon;
  const how = walking ? 'walk' : transport === 'commute' ? 'commute' : 'drive';
  const time = `${leg.source === 'estimate' ? '~' : ''}${leg.minutes} min ${how}`;
  const distance = formatDistance(leg.meters);

  const openMaps = () => {
    const mode = walking ? 'walking' : transport === 'commute' ? 'transit' : 'driving';
    const url =
      'https://www.google.com/maps/dir/?api=1' +
      `${from ? `&origin=${from.lat},${from.lng}` : ''}&destination=${to.lat},${to.lng}&travelmode=${mode}`;
    Linking.openURL(url).catch(() => toast("Couldn't open Google Maps.", 'error'));
  };

  return (
    <View style={{ marginLeft: 6, paddingLeft: 22, borderLeftWidth: 2, borderLeftColor: c.border, gap: Spacing.two }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: isOpen }}
        accessibilityLabel={`${time}${distance ? `, ${distance}` : ''} to ${to.name}. ${isOpen ? 'Hide' : 'Show'} directions`}
        onPress={onToggle}
        style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 44 }}>
        <SymbolView name={icon} tintColor={c.textSecondary} size={16} />
        <Text style={{ flex: 1, color: c.textSecondary, fontSize: 13 }}>
          {time}
          {distance ? ` · ${distance}` : ''}
        </Text>
        <View style={{ transform: [{ rotate: isOpen ? '180deg' : '0deg' }] }}>
          <SymbolView name={CHEVRON} tintColor={c.textSecondary} size={18} />
        </View>
      </Pressable>
      {isOpen ? (
        <View style={{ gap: Spacing.two, paddingBottom: Spacing.two }}>
          {leg.steps.length ? (
            leg.steps.map((step, k) => (
              <View key={k} style={{ flexDirection: 'row', gap: Spacing.two }}>
                <Text style={{ flex: 1, color: c.text, fontSize: 14 }}>{step.text}</Text>
                {step.meters > 0 ? (
                  <Text style={{ color: c.textSecondary, fontSize: 13 }}>{formatDistance(step.meters)}</Text>
                ) : null}
              </View>
            ))
          ) : (
            <Text style={{ color: c.textSecondary, fontSize: 13 }}>No step-by-step directions for this part.</Text>
          )}
          {transport === 'commute' && !walking ? (
            <Text style={{ color: c.textSecondary, fontSize: 12 }}>
              Steps follow the roads. For jeepney, bus or train routes, open Google Maps.
            </Text>
          ) : null}
          <Button
            title="Open in Google Maps"
            variant="secondary"
            small
            icon={MAP_ICON}
            trailingIcon={EXTERNAL_ICON}
            accessibilityHint="Opens directions for this part in Google Maps"
            onPress={openMaps}
          />
        </View>
      ) : null}
    </View>
  );
}

/** The stops in order along a line, with the travel between them. One is open at a time. */
function Timeline({ plan, onAct, pending, onAi }: { plan: Plan; onAct: Act; pending: Pending; onAi: (r: AiResult) => void }) {
  const c = useTheme();
  const [open, setOpen] = useState<number | null>(null);
  if (!plan.stops.length) return null;

  return (
    <View>
      <Text style={{ color: c.textSecondary, fontSize: 13, marginBottom: Spacing.two }}>Tap a stop to change it.</Text>
      {plan.stops.map((s, i) => (
        <View key={s.id}>
          {i > 0 ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 32 }}>
              {/* The line joining two stops, under the middle of their number circles. */}
              <View style={{ width: 2, alignSelf: 'stretch', marginLeft: 27, backgroundColor: c.primary, opacity: 0.4 }} />
              {s.travel_min !== null && s.place ? (
                <>
                  <SymbolView name={TRANSPORT[plan.transport].icon} tintColor={c.textSecondary} size={16} />
                  <Text style={{ color: c.textSecondary, fontSize: 12 }}>
                    {s.travel_min} min{s.travel_m ? ` · ${formatDistance(s.travel_m)}` : ''}
                  </Text>
                </>
              ) : null}
            </View>
          ) : null}
          <StopCard
            plan={plan}
            stop={s}
            isOpen={open === s.id}
            onToggle={() => setOpen(open === s.id ? null : s.id)}
            onAct={onAct}
            pending={pending}
            onAi={onAi}
            hasIssue={plan.issues.some((x) => x.stop_id === s.id && x.severity === 'warning')}
          />
        </View>
      ))}
    </View>
  );
}

function Actions({ plan, onAct, pending, onReplan }: { plan: Plan; onAct: Act; pending: Pending; onReplan: () => void }) {
  const autoFit = `/plans/${plan.id}/auto-schedule`;
  return (
    <View style={{ gap: Spacing.two }}>
      <Button title="Add a stop" onPress={() => router.push({ pathname: '/plan/add', params: { id: String(plan.id) } })} />
      {plan.stops.length ? (
        <View style={{ flexDirection: 'row', gap: Spacing.two }}>
          {plan.stops.length > 1 ? (
            <View style={{ flex: 1 }}>
              <Button title="Auto-fit times" variant="secondary" loading={pending(autoFit)} onPress={() => onAct({ path: autoFit })} />
            </View>
          ) : null}
          <View style={{ flex: 1 }}>
            <Button title="Re-plan with AI" variant="secondary" onPress={onReplan} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

function StopCard({
  plan,
  stop,
  isOpen,
  onToggle,
  onAct,
  pending,
  onAi,
  hasIssue,
}: {
  plan: Plan;
  stop: PlanStop;
  isOpen: boolean;
  onToggle: () => void;
  onAct: Act;
  pending: Pending;
  onAi: (r: AiResult) => void;
  hasIssue: boolean;
}) {
  const c = useTheme();
  const done = !!stop.completed_at;
  const tweak = useTweakStop(plan.id);
  const tweaks: TweakAction[] = [
    'swap',
    'cheaper',
    ...(stop.position > 0 ? (['closer'] as const) : []),
    'romantic',
    stop.place?.setting === 'indoor' ? 'outdoor' : 'indoor',
  ];
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [spent, setSpent] = useState('');
  const savedCost = stop.est_cost !== null ? String(stop.est_cost) : '';
  const [cost, setCost] = useState(savedCost);
  // A new place, or someone else's edit, brings a new cost. Without this, leaving the field would
  // save the old one over it.
  const [costFrom, setCostFrom] = useState(savedCost);
  if (costFrom !== savedCost) {
    setCostFrom(savedCost);
    setCost(savedCost);
  }
  const last = plan.stops.length - 1;

  const completePath = `/stops/${stop.id}/complete`;
  const saving = pending(completePath) || pending(`/stops/${stop.id}`);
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
        borderRadius: Radius.lg, borderWidth: 1, borderColor: hasIssue ? c.danger : c.glassEdge,
        overflow: 'hidden', padding: 12, gap: Spacing.three,
      }}>
      <GlassFill />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${stop.name}${hasIssue ? ', needs checking' : ''}. ${isOpen ? 'Close' : 'Change this stop'}`}
          accessibilityState={{ expanded: isOpen }}
          onPress={() => {
            setConfirmRemove(false);
            onToggle();
          }}
          style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View
            style={{
              width: 32, height: 32, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center',
              backgroundColor: done ? c.success : c.primary,
            }}>
            <Text style={{ color: c.primaryText, fontWeight: '800' }}>{stop.position + 1}</Text>
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: c.textSecondary, fontSize: 12, fontWeight: '600' }}>
              {formatTime(stop.start_time)} – {formatTime(stop.end_time)}
              {done ? ' · Done' : ''}
            </Text>
            <Text numberOfLines={isOpen ? undefined : 2} style={{ color: c.text, fontWeight: '800', fontSize: 15 }}>
              {stop.name}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              {stop.place ? <SymbolView name={categoryIcon(stop.place.category.key)} tintColor={c.primary} size={14} /> : null}
              <Text numberOfLines={1} style={{ flex: 1, color: c.textSecondary, fontSize: 12 }}>
                {[
                  stop.place?.category.label ?? 'Your own stop',
                  stop.spent_total !== null ? `spent ${peso(stop.spent_total)}` : stop.est_cost !== null ? `~${peso(stop.est_cost)} / person` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
          </View>
          <SymbolView
            name={
              isOpen
                ? { ios: 'chevron.up', android: 'keyboard_arrow_up', web: 'keyboard_arrow_up' }
                : { ios: 'chevron.down', android: 'keyboard_arrow_down', web: 'keyboard_arrow_down' }
            }
            tintColor={c.textSecondary}
            size={20}
          />
        </Pressable>
        {/* Marking a stop done is the thing you do during the date, so it's one tap from the list. */}
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: done, busy: saving }}
          aria-checked={done}
          accessibilityLabel={done ? `Mark ${stop.name} not done` : `Mark ${stop.name} done`}
          disabled={saving}
          onPress={() => (done ? onAct({ path: completePath, method: 'DELETE' }) : setFinishing((v) => !v))}
          style={({ pressed }) => ({
            width: 44, height: 44, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center',
            borderWidth: 2, borderColor: done ? c.success : c.border,
            backgroundColor: done ? c.success : 'transparent', opacity: pressed ? 0.6 : 1,
          })}>
          {saving ? (
            <ActivityIndicator size="small" color={done ? c.primaryText : c.primary} />
          ) : (
            <SymbolView name={{ ios: 'checkmark', android: 'check', web: 'check' }} tintColor={done ? c.primaryText : c.textSecondary} size={22} />
          )}
        </Pressable>
      </View>

      <ErrorText>{tweak.error instanceof ApiError ? tweak.error.message : undefined}</ErrorText>

      {finishing && !done ? (
        <View style={{ gap: Spacing.two }}>
          <Field
            label={`What did you spend here, ${partyLabel(plan.party_size)}? (optional)`}
            value={spent}
            onChangeText={(v) => setSpent(v.replace(/\D/g, '').slice(0, 6))}
            keyboardType="number-pad"
            placeholder="e.g. 900"
          />
          <ChipRow>
            <Chip
              label="Mark done"
              selected
              onPress={() => {
                onAct({ path: completePath, method: 'PUT', body: spent ? { spent_total: Number(spent) } : {} });
                setFinishing(false);
              }}
            />
            <Chip label="Cancel" onPress={() => setFinishing(false)} />
          </ChipRow>
        </View>
      ) : null}

      {isOpen ? (
        <View style={{ gap: Spacing.three, borderTopWidth: 1, borderTopColor: c.border, paddingTop: Spacing.three }}>
          {stop.ai_reason ? (
            <View style={{ flexDirection: 'row', gap: Spacing.two, padding: 12, borderRadius: Radius.md, backgroundColor: c.backgroundSelected }}>
              <SymbolView name={SPARKLES} tintColor={c.primary} size={16} />
              <Text style={{ flex: 1, color: c.text, fontSize: 13, lineHeight: 18 }}>{stop.ai_reason}</Text>
            </View>
          ) : null}

          {done ? null : (
            <View style={{ gap: Spacing.two }}>
              <ActionRow
                icon={REPLACE_ICON}
                title={stop.place ? 'Replace' : 'Pick a place'}
                hint="Search and choose the place yourself"
                onPress={() => {
                  flushPlanEdits(plan.id);
                  router.push({ pathname: '/plan/add', params: { id: String(plan.id), replace: String(stop.id) } });
                }}
              />
              {stop.place ? (
                <>
                  <Text style={{ color: c.textSecondary, fontSize: 13, marginTop: Spacing.one }}>Or let DateMate suggest one</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
                    {tweaks.map((action) => (
                      <ActionTile
                        key={action}
                        third={tweaks.length > 4}
                        icon={TWEAKS[action].icon}
                        label={TWEAKS[action].label}
                        accessibilityLabel={TWEAKS[action].says}
                        loading={tweak.isPending && tweak.variables?.action === action}
                        // One search at a time.
                        disabled={tweak.isPending && tweak.variables?.action !== action}
                        onPress={() => {
                          flushPlanEdits(plan.id);
                          tweak.mutate({ stopId: stop.id, action }, { onSuccess: onAi });
                        }}
                      />
                    ))}
                  </View>
                </>
              ) : null}
            </View>
          )}

          <View style={{ gap: Spacing.three, borderTopWidth: 1, borderTopColor: c.border, paddingTop: Spacing.three }}>
            <StopField icon={CLOCK_ICON} label="Starts at">
              <TimeStepper
                label={`${stop.name} start time`}
                value={stop.start_time}
                onChange={(start_time) => editPlan(plan.id, `/stops/${stop.id}`, { start_time })}
              />
            </StopField>
            <StopField icon={LENGTH_ICON} label="How long">
              <DurationStepper
                value={stop.duration_min}
                onChange={(duration_min) => editPlan(plan.id, `/stops/${stop.id}`, { duration_min })}
              />
            </StopField>
            <StopField icon={COST_ICON} label="Cost per person (₱)">
              <TextInput
                value={cost}
                onChangeText={(v) => setCost(v.replace(/\D/g, '').slice(0, 6))}
                onBlur={() => {
                  if (cost !== savedCost) patch({ est_cost: cost === '' ? null : Number(cost) });
                }}
                keyboardType="number-pad"
                placeholder="Unknown"
                placeholderTextColor={c.textSecondary}
                accessibilityLabel="Cost per person in pesos"
                style={{
                  minHeight: 44, color: c.text, fontSize: 16, fontWeight: '700', backgroundColor: c.backgroundElement,
                  borderRadius: Radius.md, borderWidth: 1, borderColor: c.border, paddingHorizontal: Spacing.three, paddingVertical: 10,
                }}
              />
            </StopField>
          </View>

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
            {stop.position > 0 ? <ActionTile icon={EARLIER_ICON} label="Earlier" accessibilityLabel="Move earlier" onPress={() => move(-1)} /> : null}
            {stop.position < last ? <ActionTile icon={LATER_ICON} label="Later" accessibilityLabel="Move later" onPress={() => move(1)} /> : null}
            {stop.place ? (
              <ActionTile
                icon={INFO_ICON}
                label="Place info"
                onPress={() => router.push({ pathname: '/place/[id]', params: { id: String(stop.place!.id) } })}
              />
            ) : null}
            {/* A second tap, so a stray one can't take the stop away. */}
            <ActionTile
              icon={REMOVE_ICON}
              label={confirmRemove ? 'Tap to remove' : 'Remove'}
              accessibilityLabel={confirmRemove ? `Yes, remove ${stop.name}` : `Remove ${stop.name}`}
              danger={confirmRemove}
              loading={saving && confirmRemove}
              onPress={() => (confirmRemove ? onAct({ path: `/stops/${stop.id}`, method: 'DELETE' }) : setConfirmRemove(true))}
            />
          </View>
        </View>
      ) : null}

      {tweak.isPending && !isOpen ? (
        <View style={{ flexDirection: 'row', gap: Spacing.two, alignItems: 'center' }}>
          <ActivityIndicator color={c.primary} />
          <Text style={{ color: c.textSecondary }}>Finding a better fit…</Text>
        </View>
      ) : null}
    </View>
  );
}

function Checklist({ plan, onAct, pending }: { plan: Plan; onAct: Act; pending: Pending }) {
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
              {pending(`/checklist/${item.id}`) ? (
                <ActivityIndicator size="small" color={item.done ? c.primaryText : c.primary} />
              ) : item.done ? (
                <Text style={{ color: c.primaryText, fontWeight: '900' }}>✓</Text>
              ) : null}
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
            flex: 1, minWidth: 0, minHeight: 44, color: c.text, backgroundColor: c.backgroundElement, borderRadius: Radius.md,
            borderWidth: 1, borderColor: c.border, paddingHorizontal: Spacing.three, paddingVertical: 10,
          }}
        />
        <Chip label="Add" selected loading={pending(`/plans/${plan.id}/checklist`)} onPress={() => add(label)} />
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

function PlanSettings({ plan, onAct, onClose }: { plan: Plan; onAct: Act; onClose: () => void }) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const del = useDeletePlan();
  const update = (body: object) => onAct({ path: `/plans/${plan.id}`, method: 'PATCH', body });
  const transports: Transport[] = ['commute', 'car', 'walk'];

  return (
    <Card>
      <SectionTitle>Plan details</SectionTitle>
      <DatePicker value={plan.date} onChange={(date) => update({ date })} />
      <TimeStepper value={plan.start_time} onChange={(start_time) => editPlan(plan.id, `/plans/${plan.id}`, { start_time })} />
      {plan.can_change_party ? (
        <AudiencePicker
          value={{ type: plan.party.type, groupId: plan.party.group?.id ?? null }}
          onChange={(next) => update({ party_type: next.type, group_id: next.groupId })}
        />
      ) : null}
      <PeopleStepper
        value={plan.party_size}
        max={MAX_PARTY}
        onChange={(party_size) => editPlan(plan.id, `/plans/${plan.id}`, { party_size })}
      />
      <ChipRow>
        {[1000, 2000, 3500, 5000, 8000].map((b) => (
          <Chip key={b} label={peso(b)} selected={plan.budget_total === b} onPress={() => update({ budget_total: b })} />
        ))}
        <Chip label="No limit" selected={plan.budget_total === null} onPress={() => update({ budget_total: null })} />
      </ChipRow>
      <ChipRow>
        {transports.map((t) => (
          <Chip key={t} label={TRANSPORT[t].label} selected={plan.transport === t} onPress={() => update({ transport: t })} />
        ))}
      </ChipRow>
      <Button
        title={confirmDelete ? (plan.party_size > 1 ? 'Yes, delete this plan for everyone' : 'Yes, delete this plan') : 'Delete plan'}
        variant="secondary"
        loading={del.isPending}
        onPress={() => {
          if (!confirmDelete) return setConfirmDelete(true);
          flushPlanEdits(plan.id);
          del.mutate(plan.id, { onSuccess: () => router.replace('/') });
        }}
      />
      <Button title="Done" variant="link" onPress={onClose} />
    </Card>
  );
}
