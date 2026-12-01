import { router } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { CirclePlans } from '@/components/circle-plans';
import { EmojiPicker } from '@/components/emoji-picker';
import { FoldCard } from '@/components/fold-card';
import { GlassFill } from '@/components/glass';
import { InterestBubbles } from '@/components/interest-bubbles';
import { InviteCode } from '@/components/invite-code';
import { ArrowAction, Body, Button, Chip, ErrorText, Field, LoadFailed, SectionCard } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ApiError } from '@/lib/api';
import {
  useCircleInvite,
  useLeaveCircle,
  useRemoveFromCircle,
  useSetMode,
  useUpdateCircle,
  type Circle,
  type CirclePlan,
} from '@/lib/queries';
import type { User } from '@/stores/auth';

/**
 * Everything about one circle, shown on the People tab under its map: renaming, planning with it,
 * its plans, what its people have in common, the people, its invite, where new plans start and
 * leaving.
 */
export function CircleView({
  circle,
  plans,
  plansError,
  onRetryPlans,
  usual,
  newest,
  mode,
  onLeft,
}: {
  circle: Circle;
  /** Undefined while they load. */
  plans: CirclePlan[] | undefined;
  /** Why the plans couldn't load. */
  plansError?: string;
  onRetryPlans: () => void;
  /** New plans start with this circle. */
  usual: boolean;
  /** The circle joined last, the only one new plans can start with. */
  newest: Circle;
  mode: User['mode'];
  onLeft: () => void;
}) {
  const c = useTheme();

  return (
    <View style={{ gap: Spacing.three }}>
      <Header circle={circle} />
      <ArrowAction title="Plan with this circle" onPress={() => router.push({ pathname: '/plan/new', params: { group: String(circle.id) } })} />

      {plans ? (
        <CirclePlans plans={plans} />
      ) : plansError ? (
        <LoadFailed message={plansError} onRetry={onRetryPlans} />
      ) : (
        <ActivityIndicator />
      )}

      <SectionCard
        icon={{ ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' }}
        title="What you have in common"
        hint={circle.shared_interests.length ? 'The bigger the circle, the more of you picked it. The planner favors these.' : undefined}>
        {circle.shared_interests.length ? (
          <InterestBubbles interests={circle.shared_interests} people={circle.members.length} />
        ) : (
          <Body muted>No shared interests yet. They show up once two or more people pick the same one.</Body>
        )}
      </SectionCard>

      <Members circle={circle} />
      <Invite circle={circle} />

      <View style={{ overflow: 'hidden', borderRadius: Radius.xl, borderWidth: 1, borderColor: c.glassEdge, paddingHorizontal: Spacing.three }}>
        <GlassFill />
        <UsualRow usual={usual} isNewest={circle.id === newest.id} newest={newest.name ?? 'your newest circle'} mode={mode} />
      </View>

      <Leave circle={circle} onLeft={onLeft} />
    </View>
  );
}

/** Name and size, with renaming. The map above already shows the icon. */
function Header({ circle }: { circle: Circle }) {
  const c = useTheme();
  const update = useUpdateCircle(circle.id);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(circle.name ?? '');
  const [emoji, setEmoji] = useState(circle.emoji ?? '👥');
  const error = update.error instanceof ApiError ? update.error : null;

  if (editing) {
    return (
      <SectionCard icon={{ ios: 'pencil', android: 'edit', web: 'edit' }} title="Edit circle">
        <Field label="Circle name" value={name} onChangeText={setName} maxLength={40} error={error?.field('name')} />
        <EmojiPicker value={emoji} onChange={setEmoji} />
        <ErrorText>{error?.field('name') ?? error?.message}</ErrorText>
        <Button
          title="Save"
          variant="secondary"
          loading={update.isPending}
          onPress={() => update.mutate({ name: name.trim(), emoji }, { onSuccess: () => setEditing(false) })}
        />
        <Button title="Cancel" variant="link" onPress={() => setEditing(false)} />
      </SectionCard>
    );
  }

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text accessibilityRole="header" numberOfLines={2} style={{ color: c.text, fontSize: 22, fontWeight: '800' }}>{circle.name}</Text>
        <Text style={{ color: c.textSecondary, fontSize: 13 }}>
          {`${circle.members.length} of ${circle.max_members} people${circle.is_owner ? ' · you run this circle' : ''}`}
        </Text>
      </View>
      <Chip
        label="Edit"
        accessibilityLabel="Edit the circle's name and icon"
        onPress={() => {
          setName(circle.name ?? '');
          setEmoji(circle.emoji ?? '👥');
          setEditing(true);
        }}
      />
    </View>
  );
}

function Members({ circle }: { circle: Circle }) {
  const c = useTheme();
  const remove = useRemoveFromCircle(circle.id);
  const [confirming, setConfirming] = useState<number | null>(null);
  const count = circle.members.length;

  return (
    <FoldCard
      icon={{ ios: 'person.3.fill', android: 'groups', web: 'groups' }}
      title="People"
      summary={circle.is_owner ? 'See interests or remove someone' : `${count} ${count === 1 ? 'person' : 'people'} and what they like`}>
      {circle.members.map((m) => (
        <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 48 }}>
          <Avatar name={m.name} url={m.avatar_url} size={40} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text numberOfLines={1} style={{ color: c.text, fontWeight: '700', fontSize: 15 }}>
              {m.is_me ? `${m.name} (you)` : m.name}
            </Text>
            <Text numberOfLines={1} style={{ color: c.textSecondary, fontSize: 13 }}>
              {[m.id === circle.owner_id ? 'Runs this circle' : null, m.interests.slice(0, 3).map((i) => i.name).join(', ') || null]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </View>
          {circle.is_owner && !m.is_me ? (
            <Chip
              label={confirming === m.id ? 'Tap to remove' : 'Remove'}
              accessibilityLabel={`Remove ${m.name} from the circle`}
              loading={remove.isPending && remove.variables === m.id}
              onPress={() => (confirming === m.id ? remove.mutate(m.id, { onSuccess: () => setConfirming(null) }) : setConfirming(m.id))}
            />
          ) : null}
        </View>
      ))}
      <ErrorText>{remove.error instanceof ApiError ? remove.error.message : undefined}</ErrorText>
    </FoldCard>
  );
}

function Invite({ circle }: { circle: Circle }) {
  const invite = useCircleInvite(circle.id);
  return (
    <FoldCard
      icon={{ ios: 'person.badge.plus', android: 'person_add', web: 'person_add' }}
      title="Invite people"
      summary={circle.complete ? `The circle is full (${circle.max_members} people)` : 'QR code and 6-digit code'}
      // A circle with only you in it needs people first.
      startOpen={circle.members.length === 1}>
      {circle.complete ? (
        <Body muted>Someone has to leave before anyone else can join.</Body>
      ) : (
        <>
          <Body muted>The same code works for several people, until the circle is full.</Body>
          <InviteCode
            invite={circle.invite}
            message={`Join our circle "${circle.name}" on DateMate so we can plan outings together.`}
            waiting="Anyone with the code can join."
            onNewCode={() => invite.mutate()}
            creating={invite.isPending}
            error={invite.error}
            primary={false}
          />
        </>
      )}
    </FoldCard>
  );
}

/** One line of a setting: an icon, what it does, and a mark at the end. */
function ActionRow({
  icon,
  title,
  detail,
  onPress,
  loading,
  done,
}: {
  icon: SymbolViewProps['name'];
  title: string;
  detail: string;
  /** Leave out for a line that only says how things are. */
  onPress?: () => void;
  loading?: boolean;
  /** Already on: the icon is filled and a check shows. */
  done?: boolean;
}) {
  const c = useTheme();
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={`${title}. ${detail}`}
      accessibilityState={{ busy: loading }}
      disabled={!onPress || loading}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 72, paddingVertical: 12,
        opacity: pressed ? 0.7 : 1,
      })}>
      <View
        style={{
          width: 44, height: 44, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center',
          backgroundColor: done ? c.primary : c.backgroundSelected,
        }}>
        <SymbolView name={icon} tintColor={done ? c.primaryText : c.primary} size={22} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: c.text, fontSize: 16, fontWeight: '700' }}>{title}</Text>
        <Text style={{ color: c.textSecondary, fontSize: 13 }}>{detail}</Text>
      </View>
      {loading ? (
        <ActivityIndicator size="small" color={c.primary} />
      ) : done ? (
        <SymbolView name={{ ios: 'checkmark', android: 'check', web: 'check' }} tintColor={c.primary} size={20} />
      ) : onPress ? (
        <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} tintColor={c.textSecondary} size={18} />
      ) : null}
    </Pressable>
  );
}

/**
 * Whether new plans start with this circle. Only the circle joined last can be the one, so any
 * other says which that is.
 */
function UsualRow({ usual, isNewest, newest, mode }: { usual: boolean; isNewest: boolean; newest: string; mode: User['mode'] }) {
  const setMode = useSetMode();
  const star = { ios: 'star', android: 'star_border', web: 'star_border' } as const;
  const filled = { ios: 'star.fill', android: 'star', web: 'star' } as const;
  const other = `New circle plans start with ${newest}, the one you joined last. You can change it on each plan.`;

  return (
    <>
      {usual ? (
        <ActionRow icon={filled} title="New plans start here" detail="You can still change it on each plan." done />
      ) : mode === 'group' ? (
        // Plans already go to circles, so there's nothing to switch.
        <ActionRow icon={star} title="Not where new plans start" detail={other} />
      ) : (
        <ActionRow
          icon={star}
          title={isNewest ? 'Start new plans with this circle' : 'Start new plans with a circle'}
          detail={isNewest ? 'New plans will pick it for you.' : other}
          loading={setMode.isPending}
          onPress={() => setMode.mutate('group')}
        />
      )}
      <ErrorText>{setMode.error instanceof ApiError ? setMode.error.message : undefined}</ErrorText>
    </>
  );
}

function Leave({ circle, onLeft }: { circle: Circle; onLeft: () => void }) {
  const leave = useLeaveCircle(circle.id);
  const [confirming, setConfirming] = useState(false);
  const last = circle.members.length === 1;

  return (
    <View style={{ gap: Spacing.one }}>
      {confirming ? (
        <Body muted>
          {last
            ? 'You are the last one here, so the circle will be deleted. Plans you made stay with you.'
            : `You'll stop seeing this circle's plans. Plans you made stay with you.${circle.is_owner ? ' Someone else will run the circle.' : ''}`}
        </Body>
      ) : null}
      <ErrorText>{leave.error instanceof ApiError ? leave.error.message : undefined}</ErrorText>
      <Button
        title={confirming ? 'Yes, leave this circle' : 'Leave circle'}
        variant={confirming ? 'secondary' : 'link'}
        loading={leave.isPending}
        onPress={() => (confirming ? leave.mutate(undefined, { onSuccess: onLeft }) : setConfirming(true))}
      />
      {confirming ? <Button title="Cancel" variant="link" onPress={() => setConfirming(false)} /> : null}
    </View>
  );
}
