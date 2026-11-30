import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { AvatarStack } from '@/components/avatar-stack';
import { GlassFill } from '@/components/glass';
import { InviteCode } from '@/components/invite-code';
import { NodeAvatar, NodeEmoji, PeopleMap, type MapNode } from '@/components/people-map';
import { Body, Button, Card, Chip, ChipRow, ErrorText, Field, LoadFailed, Screen, SectionCard, Title } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ApiError } from '@/lib/api';
import { useCircles, useCouple, useCreateInvite, useLeaveCouple, useSetMode, type Circle, type Couple, type CoupleMember } from '@/lib/queries';
import { useAuth, type User } from '@/stores/auth';

/** What the map has picked, which decides what's shown under it. */
type Pick = { kind: 'all' } | { kind: 'partner' } | { kind: 'add' } | { kind: 'circle'; id: number };

/** Circles shown on the overview map. With more, the last spot becomes "+N", and the list has them all. */
const MAP_CIRCLES = 4;
/** People shown around a circle. */
const MAP_MEMBERS = 8;

const firstName = (name: string) => name.split(' ')[0];

/**
 * The People tab: a mind map of your partner and circles, with details under it. The route stays
 * /partner for older links. Each plan picks who it's for, so circles never stop solo or couple plans.
 */
export default function People() {
  const user = useAuth((s) => s.user);
  const couple = useCouple();
  const circles = useCircles();
  const [picked, setPicked] = useState<Pick>({ kind: 'all' });

  if (!user) return null;

  return (
    <Screen top>
      <Title subtitle="Tap someone on the map to see them and plan together.">People</Title>
      {couple.isLoading || circles.isLoading ? (
        <ActivityIndicator />
      ) : couple.isError || circles.isError ? (
        <LoadFailed
          message="Couldn't load your people."
          onRetry={() => {
            void couple.refetch();
            void circles.refetch();
          }}
        />
      ) : (
        <Hub
          user={user}
          couple={couple.data ?? null}
          circles={circles.data?.circles ?? []}
          maxCircles={circles.data?.max_circles ?? 20}
          picked={picked}
          onPick={setPicked}
        />
      )}
    </Screen>
  );
}

function Hub({
  user,
  couple,
  circles,
  maxCircles,
  picked,
  onPick,
}: {
  user: User;
  couple: Couple | null;
  circles: Circle[];
  maxCircles: number;
  picked: Pick;
  onPick: (next: Pick) => void;
}) {
  const c = useTheme();
  const partner = couple?.linked ? couple.members.find((m) => !m.is_me) : undefined;
  const circle = picked.kind === 'circle' ? circles.find((x) => x.id === picked.id) : undefined;
  // A circle that was left or deleted falls back to the overview.
  const view: Pick = picked.kind === 'circle' && !circle ? { kind: 'all' } : picked;
  // New plans for "a circle" start with the one joined most recently, which is listed first.
  const usualCircle = user.mode === 'group' ? circles[0] : undefined;
  const toggle = (next: Pick) => onPick(view.kind === next.kind ? { kind: 'all' } : next);
  const back = () => onPick({ kind: 'all' });

  const overview = (): MapNode[] => {
    const shown = circles.length > MAP_CIRCLES ? circles.slice(0, MAP_CIRCLES - 1) : circles;
    const hidden = circles.length - shown.length;
    return [
      {
        key: 'partner',
        label: partner ? firstName(partner.name) : couple?.invite ? 'Waiting…' : 'Partner',
        art: partner ? (
          <NodeAvatar name={partner.name} url={partner.avatar_url} />
        ) : (
          <SymbolView name={{ ios: 'heart', android: 'favorite_border', web: 'favorite_border' }} tintColor={c.primary} size={28} />
        ),
        accessibilityLabel: partner ? `Your partner, ${partner.name}` : 'Invite your partner',
        selected: view.kind === 'partner',
        usual: user.mode === 'couple',
        empty: !partner,
        onPress: () => toggle({ kind: 'partner' }),
      },
      ...shown.map((x): MapNode => ({
        key: `circle-${x.id}`,
        label: x.name ?? 'Circle',
        art: <NodeEmoji emoji={x.emoji ?? '👥'} />,
        accessibilityLabel: `Circle ${x.name}, ${x.members.length} ${x.members.length === 1 ? 'person' : 'people'}`,
        usual: usualCircle?.id === x.id,
        onPress: () => onPick({ kind: 'circle', id: x.id }),
      })),
      ...(hidden
        ? [{
            key: 'more',
            label: 'More circles',
            art: <Text style={{ color: c.primary, fontSize: 18, fontWeight: '800' }}>+{hidden}</Text>,
            accessibilityLabel: `${hidden} more circles, listed below the map`,
            onPress: back,
          }]
        : []),
      {
        key: 'add',
        label: 'Add',
        art: <SymbolView name={{ ios: 'plus', android: 'add', web: 'add' }} tintColor={c.primary} size={28} />,
        accessibilityLabel: 'Create a circle or join with a code',
        selected: view.kind === 'add',
        empty: true,
        onPress: () => toggle({ kind: 'add' }),
      },
    ];
  };

  const members = (of: Circle): MapNode[] => {
    // You're in the middle of every circle you look at, so you come first.
    const people = [...of.members].sort((a, b) => Number(b.is_me) - Number(a.is_me));
    const shown = people.length > MAP_MEMBERS ? people.slice(0, MAP_MEMBERS - 1) : people;
    const hidden = people.length - shown.length;
    return [
      ...shown.map((m): MapNode => ({
        key: `member-${m.id}`,
        label: m.is_me ? 'You' : firstName(m.name),
        art: <NodeAvatar name={m.name} url={m.avatar_url} />,
        accessibilityLabel: m.is_me ? 'You' : m.name,
      })),
      ...(hidden
        ? [{
            key: 'more',
            label: 'More',
            art: <Text style={{ color: c.primary, fontSize: 18, fontWeight: '800' }}>+{hidden}</Text>,
            accessibilityLabel: `${hidden} more people. Open the circle to see everyone.`,
            onPress: () => openCircle(of.id),
          }]
        : []),
    ];
  };

  return (
    <>
      {circle ? (
        <PeopleMap
          viewKey={`circle-${circle.id}`}
          center={{
            label: circle.name ?? 'Circle',
            art: <NodeEmoji emoji={circle.emoji ?? '👥'} main />,
            accessibilityLabel: `Open ${circle.name}`,
            onPress: () => openCircle(circle.id),
          }}
          nodes={members(circle)}
          onBack={back}
          caption={<Caption>{`${circle.members.length} of ${circle.max_members} people in this circle`}</Caption>}
        />
      ) : (
        <PeopleMap
          viewKey="all"
          center={{
            label: 'You',
            art: <NodeAvatar name={user.name} url={user.avatar_url} main />,
            accessibilityLabel: 'You. Show everyone in a list.',
            onPress: back,
          }}
          nodes={overview()}
          caption={
            user.mode === 'solo' ? (
              <Caption>Pick your partner or a circle to start new plans with them.</Caption>
            ) : (
              <Caption star>Where new plans start</Caption>
            )
          }
        />
      )}

      {circle ? (
        <CirclePanel circle={circle} usual={usualCircle?.id === circle.id} newest={circles[0]} mode={user.mode} />
      ) : view.kind === 'partner' ? (
        <PartnerPanel couple={couple} usual={user.mode === 'couple'} />
      ) : view.kind === 'add' ? (
        <AddPanel full={circles.length >= maxCircles} max={maxCircles} />
      ) : (
        <Everyone couple={couple} circles={circles} mode={user.mode} onPick={onPick} />
      )}
    </>
  );
}

const openCircle = (id: number) => router.push({ pathname: '/circle/[id]', params: { id: String(id) } });

function Caption({ children, star }: { children: string; star?: boolean }) {
  const c = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
      {star ? <SymbolView name={{ ios: 'star.fill', android: 'star', web: 'star' }} tintColor={c.primary} size={14} /> : null}
      <Text style={{ flexShrink: 1, textAlign: 'center', color: c.textSecondary, fontSize: 12 }}>{children}</Text>
    </View>
  );
}

/** Everyone as a list: the same people as the map, with room for details. */
function Everyone({
  couple,
  circles,
  mode,
  onPick,
}: {
  couple: Couple | null;
  circles: Circle[];
  mode: User['mode'];
  onPick: (next: Pick) => void;
}) {
  const c = useTheme();
  const partner = couple?.linked ? couple.members.find((m) => !m.is_me) : undefined;
  const shared = couple?.shared_interests.length ?? 0;

  return (
    <View style={{ gap: Spacing.two }}>
      <ListHeading>Partner</ListHeading>
      <Row
        art={partner ? <Avatar name={partner.name} url={partner.avatar_url} size={48} /> : (
          <SymbolView name={{ ios: 'heart', android: 'favorite_border', web: 'favorite_border' }} tintColor={c.primary} size={24} />
        )}
        title={partner?.name ?? 'Invite your partner'}
        detail={
          partner
            ? shared ? `${shared} shared ${shared === 1 ? 'interest' : 'interests'}` : 'No shared interests yet'
            : couple?.invite ? `Code ${couple.invite.code} is waiting` : 'Share dates, saved spots and photos'
        }
        usual={mode === 'couple'}
        onPress={() => onPick({ kind: 'partner' })}
      />

      <ListHeading>{circles.length ? `Circles · ${circles.length}` : 'Circles'}</ListHeading>
      {circles.map((x, i) => {
        const count = x.members.length;
        const plans = x.upcoming_plans ?? 0;
        return (
          <Row
            key={x.id}
            art={<Text style={{ fontSize: 24 }}>{x.emoji ?? '👥'}</Text>}
            title={x.name ?? 'Circle'}
            detail={`${count} ${count === 1 ? 'person' : 'people'} · ${plans ? `${plans} upcoming ${plans === 1 ? 'plan' : 'plans'}` : 'no plans yet'}`}
            people={x.members}
            usual={mode === 'group' && i === 0}
            onPress={() => onPick({ kind: 'circle', id: x.id })}
          />
        );
      })}
      {!circles.length ? <Body muted>No circles yet. Make one for your barkada, family or office friends.</Body> : null}
      <Button title="Create or join a circle" variant="secondary" onPress={() => onPick({ kind: 'add' })} />
    </View>
  );
}

function ListHeading({ children }: { children: string }) {
  const c = useTheme();
  return (
    <Text
      accessibilityRole="header"
      style={{ marginTop: Spacing.two, color: c.textSecondary, fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 }}>
      {children}
    </Text>
  );
}

function Row({
  art,
  title,
  detail,
  people,
  usual,
  onPress,
}: {
  art: ReactNode;
  title: string;
  detail: string;
  people?: CoupleMember[];
  usual: boolean;
  onPress: () => void;
}) {
  const c = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${detail}${usual ? ', new plans start here' : ''}`}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 76, padding: 12, overflow: 'hidden',
        borderRadius: Radius.lg, borderWidth: 1, borderColor: c.glassEdge, opacity: pressed ? 0.7 : 1,
      })}>
      <GlassFill />
      <View
        style={{
          width: 52, height: 52, borderRadius: Radius.pill, overflow: 'hidden', alignItems: 'center', justifyContent: 'center',
          backgroundColor: c.backgroundSelected,
        }}>
        {art}
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text numberOfLines={1} style={{ flexShrink: 1, color: c.text, fontSize: 16, fontWeight: '700' }}>{title}</Text>
          {usual ? <SymbolView name={{ ios: 'star.fill', android: 'star', web: 'star' }} tintColor={c.primary} size={16} /> : null}
        </View>
        <Text numberOfLines={2} style={{ color: c.textSecondary, fontSize: 13 }}>{detail}</Text>
        {people ? (
          <View style={{ alignSelf: 'flex-start' }}>
            <AvatarStack people={people} size={22} max={5} />
          </View>
        ) : null}
      </View>
      <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} tintColor={c.textSecondary} size={18} />
    </Pressable>
  );
}

/** Says new plans start here, or offers to make it so. */
function Usual({ mode, usual, hint }: { mode: 'couple' | 'group'; usual: boolean; hint?: string }) {
  const c = useTheme();
  const setMode = useSetMode();

  return (
    <View style={{ gap: Spacing.one }}>
      {usual ? (
        <View style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.two }}>
          <SymbolView name={{ ios: 'star.fill', android: 'star', web: 'star' }} tintColor={c.primary} size={18} />
          <Text style={{ color: c.text, fontWeight: '700', fontSize: 14 }}>New plans start here</Text>
        </View>
      ) : (
        <Button
          title={mode === 'couple' ? 'Start new plans here' : 'Start new plans with a circle'}
          variant="link"
          loading={setMode.isPending}
          onPress={() => setMode.mutate(mode)}
        />
      )}
      {hint ? <Text style={{ textAlign: 'center', color: c.textSecondary, fontSize: 12 }}>{hint}</Text> : null}
      <ErrorText>{setMode.error instanceof ApiError ? setMode.error.message : undefined}</ErrorText>
    </View>
  );
}

function CirclePanel({ circle, usual, newest, mode }: { circle: Circle; usual: boolean; newest: Circle; mode: User['mode'] }) {
  const c = useTheme();
  const plans = circle.upcoming_plans ?? 0;
  const isNewest = circle.id === newest.id;
  // Only the newest circle can be where plans start, so say which one that is.
  const hint = isNewest ? undefined : `New circle plans start with ${newest.name}, the one you joined last. You can change it on each plan.`;

  return (
    <Card>
      <View style={{ gap: Spacing.three }}>
        <View style={{ gap: 2 }}>
          <Text accessibilityRole="header" numberOfLines={2} style={{ color: c.text, fontSize: 20, fontWeight: '800' }}>{circle.name}</Text>
          <Text style={{ color: c.textSecondary, fontSize: 13 }}>
            {`${plans ? `${plans} upcoming ${plans === 1 ? 'plan' : 'plans'}` : 'No plans yet'}${circle.is_owner ? ' · you run this circle' : ''}`}
          </Text>
        </View>
        <SharedInterests couple={circle} />
        <Button title="Plan with this circle" onPress={() => router.push({ pathname: '/plan/new', params: { group: String(circle.id) } })} />
        <Button title="Open circle: plans, people, invite" variant="secondary" onPress={() => openCircle(circle.id)} />
        {/* On another circle while plans already go to circles, there's nothing to switch. */}
        {mode === 'group' && hint ? <Body muted>{hint}</Body> : <Usual mode="group" usual={usual} hint={hint} />}
      </View>
    </Card>
  );
}

function SharedInterests({ couple }: { couple: Couple }) {
  const c = useTheme();
  if (!couple.shared_interests.length) return <Body muted>No shared interests yet.</Body>;
  return (
    <View style={{ gap: Spacing.two }}>
      <Text style={{ color: c.text, fontWeight: '700', fontSize: 14 }}>In common</Text>
      <ChipRow>
        {couple.shared_interests.slice(0, 6).map((i) => (
          <Chip key={i.slug} label={`${i.emoji} ${i.name}`} />
        ))}
      </ChipRow>
    </View>
  );
}

function PartnerPanel({ couple, usual }: { couple: Couple | null; usual: boolean }) {
  const partner = couple?.linked ? couple.members.find((m) => !m.is_me) : undefined;
  const me = couple?.members.find((m) => m.is_me);

  if (couple && partner && me) return <CoupleCard couple={couple} me={me} partner={partner} usual={usual} />;

  return (
    <SectionCard
      icon={{ ios: 'heart.fill', android: 'favorite', web: 'favorite' }}
      title="Invite your partner"
      hint="One person you share dates, saved spots and photos with.">
      <InvitePartner invite={couple?.invite ?? null} />
      <Usual mode="couple" usual={usual} />
    </SectionCard>
  );
}

function InvitePartner({ invite }: { invite: Couple['invite'] }) {
  const create = useCreateInvite();
  return (
    <InviteCode
      invite={invite}
      message="Let's plan our dates together on DateMate 💞"
      waiting="Waiting for your partner to join… It works once."
      onNewCode={() => create.mutate()}
      creating={create.isPending}
      error={create.error}
    />
  );
}

/** The two of you, joined by a heart, with what you share. */
function CoupleCard({ couple, me, partner, usual }: { couple: Couple; me: CoupleMember; partner: CoupleMember; usual: boolean }) {
  const c = useTheme();
  const leave = useLeaveCouple();
  const [confirming, setConfirming] = useState(false);
  // The couple began when the second of you joined.
  const since = [me.joined_at, partner.joined_at].filter((d): d is string => !!d).sort().at(-1);

  return (
    <Card>
      <View style={{ gap: Spacing.three }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'center' }}>
          <Partner person={me} label="You" />
          <View style={{ flex: 1, maxWidth: 96, height: 76, flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: 1, height: 3, backgroundColor: c.primary }} />
            <View style={{ width: 40, height: 40, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: c.primary }}>
              <SymbolView name={{ ios: 'heart.fill', android: 'favorite', web: 'favorite' }} tintColor={c.primaryText} size={20} />
            </View>
            <View style={{ flex: 1, height: 3, backgroundColor: c.primary }} />
          </View>
          <Partner person={partner} label={firstName(partner.name)} />
        </View>

        <View style={{ alignItems: 'center', gap: 2 }}>
          <Text accessibilityRole="header" style={{ color: c.text, fontSize: 20, fontWeight: '800', textAlign: 'center' }}>
            You & {partner.name}
          </Text>
          {since ? (
            <Text style={{ color: c.textSecondary, fontSize: 13 }}>
              {`Linked since ${new Date(since).toLocaleDateString('en-PH', { month: 'long', year: 'numeric' })}`}
            </Text>
          ) : null}
        </View>

        <SharedInterests couple={couple} />
        <Button title={`Plan a date with ${firstName(partner.name)}`} onPress={() => router.push({ pathname: '/plan/new', params: { with: 'partner' } })} />
        <Usual mode="couple" usual={usual} />

        <ErrorText>{leave.error instanceof ApiError ? leave.error.message : undefined}</ErrorText>
        {confirming ? <Body muted>This removes the link for both of you. Your circles stay as they are.</Body> : null}
        <Button
          title={confirming ? `Yes, unlink from ${partner.name}` : 'Unlink partner'}
          variant={confirming ? 'secondary' : 'link'}
          loading={leave.isPending}
          onPress={() => (confirming ? leave.mutate() : setConfirming(true))}
        />
        {confirming ? <Button title="Cancel" variant="link" onPress={() => setConfirming(false)} /> : null}
      </View>
    </Card>
  );
}

function Partner({ person, label }: { person: CoupleMember; label: string }) {
  const c = useTheme();
  return (
    <View style={{ width: 92, alignItems: 'center', gap: Spacing.two }}>
      <View style={{ padding: 2, borderRadius: Radius.pill, borderWidth: 2, borderColor: c.primary, backgroundColor: c.surfaceSolid }}>
        <Avatar name={person.name} url={person.avatar_url} size={68} />
      </View>
      <Text numberOfLines={1} style={{ color: c.text, fontSize: 14, fontWeight: '700' }}>{label}</Text>
    </View>
  );
}

/** New circles and codes from a partner or a circle. */
function AddPanel({ full, max }: { full: boolean; max: number }) {
  const [code, setCode] = useState('');
  return (
    <>
      <SectionCard icon={{ ios: 'person.3.fill', android: 'groups', web: 'groups' }} title="New circle" hint="A group like your barkada, family or office friends.">
        {full ? (
          <Body muted>{`You're in ${max} circles, the most there can be. Leave one to make or join another.`}</Body>
        ) : (
          <Button title="Create a circle" onPress={() => router.push('/circle/new')} />
        )}
      </SectionCard>
      <SectionCard icon={{ ios: 'ticket.fill', android: 'confirmation_number', web: 'confirmation_number' }} title="Join with a code" hint="Enter the 6-digit code from a partner or a circle.">
        <Field
          label="Invite code"
          value={code}
          onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
          keyboardType="number-pad"
          maxLength={6}
          placeholder="123456"
        />
        <Button
          title="Continue"
          variant="secondary"
          disabled={code.length !== 6}
          onPress={() => router.push({ pathname: '/join', params: { invite: code } })}
        />
      </SectionCard>
    </>
  );
}
