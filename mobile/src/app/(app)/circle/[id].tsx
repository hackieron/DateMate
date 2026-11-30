import { router, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { EmojiPicker } from '@/components/emoji-picker';
import { InviteCode } from '@/components/invite-code';
import {
  ArrowAction,
  BackHeader,
  Body,
  Button,
  Chip,
  ChipRow,
  ErrorText,
  Field,
  LoadFailed,
  Screen,
  SectionCard,
} from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ApiError } from '@/lib/api';
import { formatDate, formatTime } from '@/lib/plans';
import {
  useCircle,
  useCircleInvite,
  useLeaveCircle,
  useRemoveFromCircle,
  useUpdateCircle,
  type Circle,
  type CirclePlan,
} from '@/lib/queries';

/** One circle: who's in it, its plans, its invite code, and leaving. */
export default function CircleScreen() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const query = useCircle(id);
  const circle = query.data?.circle;

  return (
    <Screen top>
      <BackHeader title={circle?.name ?? 'Circle'} onBack={() => (router.canGoBack() ? router.back() : router.replace('/partner'))} />
      {query.isLoading ? (
        <ActivityIndicator />
      ) : !circle ? (
        <LoadFailed
          message={query.error instanceof ApiError ? query.error.message : 'This circle could not be loaded.'}
          onRetry={() => query.refetch()}
        />
      ) : (
        <>
          <Header circle={circle} />
          <ArrowAction
            title="Plan with this circle"
            onPress={() => router.push({ pathname: '/plan/new', params: { group: String(circle.id) } })}
          />
          <Plans plans={query.data?.plans ?? []} />
          <Members circle={circle} />
          {circle.shared_interests.length ? (
            <SectionCard
              icon={{ ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' }}
              title="What you have in common"
              hint="Interests two or more of you picked. The planner favors these.">
              <ChipRow>
                {circle.shared_interests.map((i) => (
                  <Chip key={i.slug} label={`${i.emoji} ${i.name} · ${i.count}`} />
                ))}
              </ChipRow>
            </SectionCard>
          ) : null}
          <Invite circle={circle} />
          <Leave circle={circle} />
        </>
      )}
    </Screen>
  );
}

/** Icon, name and size, with renaming. */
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

  const count = circle.members.length;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three }}>
      <View
        style={{
          width: 72, height: 72, borderRadius: Radius.xl, alignItems: 'center', justifyContent: 'center',
          backgroundColor: c.backgroundSelected, borderWidth: 1, borderColor: c.glassEdge,
        }}>
        <Text style={{ fontSize: 36 }}>{circle.emoji ?? '👥'}</Text>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text accessibilityRole="header" numberOfLines={2} style={{ color: c.text, fontSize: 24, fontWeight: '800' }}>{circle.name}</Text>
        <Text style={{ color: c.textSecondary, fontSize: 14 }}>
          {`${count} of ${circle.max_members} people${circle.is_owner ? ' · you run this circle' : ''}`}
        </Text>
      </View>
      <Chip
        label="Edit"
        onPress={() => {
          setName(circle.name ?? '');
          setEmoji(circle.emoji ?? '👥');
          setEditing(true);
        }}
      />
    </View>
  );
}

function Plans({ plans }: { plans: CirclePlan[] }) {
  const c = useTheme();
  return (
    <SectionCard icon={{ ios: 'calendar', android: 'calendar_month', web: 'calendar_month' }} title="Upcoming plans">
      {plans.length ? (
        plans.map((p) => (
          <Pressable
            key={p.id}
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/plan/[id]', params: { id: String(p.id) } })}
            style={({ pressed }) => ({
              flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 56, paddingHorizontal: Spacing.three,
              borderRadius: Radius.md, backgroundColor: c.backgroundElement, borderWidth: 1, borderColor: c.border,
              opacity: pressed ? 0.75 : 1,
            })}>
            <View style={{ flex: 1, gap: 2, paddingVertical: Spacing.two }}>
              <Text numberOfLines={1} style={{ color: c.text, fontWeight: '700' }}>{p.title}</Text>
              <Text numberOfLines={1} style={{ color: c.textSecondary, fontSize: 13 }}>
                {`${formatDate(p.date)} · ${formatTime(p.start_time)} · ${p.party_size} people · by ${p.created_by}`}
              </Text>
            </View>
            <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} tintColor={c.textSecondary} size={18} />
          </Pressable>
        ))
      ) : (
        <Body muted>No plans yet. Everyone here sees the plans made for this circle.</Body>
      )}
    </SectionCard>
  );
}

function Members({ circle }: { circle: Circle }) {
  const c = useTheme();
  const remove = useRemoveFromCircle(circle.id);
  const [confirming, setConfirming] = useState<number | null>(null);

  return (
    <SectionCard icon={{ ios: 'person.3.fill', android: 'groups', web: 'groups' }} title="People">
      {circle.members.map((m) => {
        const owner = m.id === circle.owner_id;
        return (
          <View key={m.id} style={{ gap: Spacing.one }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 48 }}>
              <Avatar name={m.name} url={m.avatar_url} size={40} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text numberOfLines={1} style={{ color: c.text, fontWeight: '700', fontSize: 15 }}>
                  {m.is_me ? `${m.name} (you)` : m.name}
                </Text>
                <Text numberOfLines={1} style={{ color: c.textSecondary, fontSize: 13 }}>
                  {[owner ? 'Runs this circle' : null, m.interests.slice(0, 3).map((i) => i.name).join(', ') || null]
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
          </View>
        );
      })}
      <ErrorText>{remove.error instanceof ApiError ? remove.error.message : undefined}</ErrorText>
    </SectionCard>
  );
}

function Invite({ circle }: { circle: Circle }) {
  const invite = useCircleInvite(circle.id);
  return (
    <SectionCard
      icon={{ ios: 'person.badge.plus', android: 'person_add', web: 'person_add' }}
      title="Invite people"
      hint={circle.complete ? undefined : 'The same code works for several people, until the circle is full.'}>
      {circle.complete ? (
        <Body muted>{`The circle is full (${circle.max_members} people).`}</Body>
      ) : (
        <InviteCode
          invite={circle.invite}
          message={`Join our circle "${circle.name}" on DateMate so we can plan outings together.`}
          waiting="Anyone with the code can join."
          onNewCode={() => invite.mutate()}
          creating={invite.isPending}
          error={invite.error}
          primary={false}
        />
      )}
    </SectionCard>
  );
}

function Leave({ circle }: { circle: Circle }) {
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
        variant="secondary"
        loading={leave.isPending}
        onPress={() => (confirming ? leave.mutate(undefined, { onSuccess: () => router.replace('/partner') }) : setConfirming(true))}
      />
      {confirming ? <Button title="Cancel" variant="link" onPress={() => setConfirming(false)} /> : null}
    </View>
  );
}
