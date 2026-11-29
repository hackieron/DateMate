import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Share, Text, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { PARTIES } from '@/components/preferences-form';
import { BackHeader, Body, Button, Card, Chip, ChipRow, ErrorText, Field, Screen, SectionTitle, Segmented } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ApiError } from '@/lib/api';
import { useCouple, useCreateInvite, useLeaveCouple, useSetMode, type Couple, type Invite } from '@/lib/queries';
import { useAuth, type Party } from '@/stores/auth';

/** Who you plan with: just you, a partner, or a group. Route stays /partner for older links. */
export default function People() {
  const couple = useCouple();
  const mode = useAuth((s) => s.user?.mode ?? 'couple');

  return (
    <Screen top>
      <BackHeader title="Who you plan with" onBack={router.back} />
      {couple.isLoading ? (
        <ActivityIndicator />
      ) : (
        <>
          <ModePicker mode={mode} couple={couple.data ?? null} />
          {mode === 'solo' ? (
            <>
              <Body muted>You&apos;re planning on your own. Plans and saved spots are just yours.</Body>
              <JoinSection />
            </>
          ) : mode === 'group' ? (
            <Group couple={couple.data ?? null} />
          ) : couple.data?.linked ? (
            <Linked couple={couple.data} />
          ) : (
            <>
              <InviteSection invite={couple.data?.invite ?? null} kind="couple" />
              <JoinSection />
            </>
          )}
        </>
      )}
    </Screen>
  );
}

function ModePicker({ mode, couple }: { mode: Party; couple: Couple | null }) {
  const setMode = useSetMode();
  const linked = !!couple?.linked;
  const hint = linked
    ? couple?.kind === 'group'
      ? couple.members.length > 2
        ? 'To plan solo, leave the group first.'
        : 'A group of two can become a couple. To plan solo, leave first.'
      : 'Switch to group to invite more people. To plan solo, unlink first.'
    : 'Switching drops any invite code you haven’t used yet.';

  return (
    <View style={{ gap: Spacing.two }}>
      <SectionTitle hint={hint}>Planning for</SectionTitle>
      <Segmented
        options={[...PARTIES]}
        value={setMode.isPending && setMode.variables ? setMode.variables : mode}
        onChange={(v) => v !== mode && !setMode.isPending && setMode.mutate(v)}
      />
      <ErrorText>{setMode.error instanceof ApiError ? setMode.error.message : undefined}</ErrorText>
    </View>
  );
}

function hoursLeft(iso: string) {
  return Math.max(1, Math.round((new Date(iso).getTime() - Date.now()) / 3_600_000));
}

function InviteSection({ invite, kind, title }: { invite: Invite | null; kind: 'couple' | 'group'; title?: string }) {
  const c = useTheme();
  const create = useCreateInvite();
  const [copied, setCopied] = useState(false);
  const group = kind === 'group';

  const share = (i: Invite) =>
    Share.share({
      message: `${group ? 'Join our group on DateMate so we can plan outings together.' : "Let's plan our dates together on DateMate 💞"}\nOpen the app, tap "Enter a code", and use: ${i.code}\nOr open this link: ${i.link}`,
    });

  const copy = async (code: string) => {
    await Clipboard.setStringAsync(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Card>
      <SectionTitle
        hint={
          group
            ? 'Send this code to friends or family. Several people can use it, until the group is full or 48 hours pass.'
            : 'Send this code to your partner. It works once and lasts 48 hours.'
        }>
        {title ?? (group ? 'Invite people' : 'Invite your partner')}
      </SectionTitle>
      {invite ? (
        <>
          <Text
            selectable
            accessibilityLabel={`Invite code ${invite.code.split('').join(' ')}`}
            style={{ fontSize: 40, fontWeight: '900', letterSpacing: 8, textAlign: 'center', color: c.primary }}>
            {invite.code}
          </Text>
          <Body muted>
            {group
              ? `Others can join with it. It expires in about ${hoursLeft(invite.expires_at)}h.`
              : `Waiting for your partner to join… expires in about ${hoursLeft(invite.expires_at)}h.`}
          </Body>
          <Button title="Share invite" onPress={() => share(invite)} />
          <Button title={copied ? 'Copied!' : 'Copy code'} variant="secondary" onPress={() => copy(invite.code)} />
          <Button title="Make a new code" variant="link" loading={create.isPending} onPress={() => create.mutate()} />
        </>
      ) : (
        <Button title="Create invite code" loading={create.isPending} onPress={() => create.mutate()} />
      )}
      <ErrorText>{create.error instanceof ApiError ? create.error.message : undefined}</ErrorText>
    </Card>
  );
}

function JoinSection() {
  const [code, setCode] = useState('');
  return (
    <Card>
      <SectionTitle hint="If a partner or group already invited you, enter their 6-digit code.">Got a code?</SectionTitle>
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
    </Card>
  );
}

function LeaveCard({ label, hint, confirmLabel }: { label: string; hint: string; confirmLabel: string }) {
  const leave = useLeaveCouple();
  const [confirming, setConfirming] = useState(false);

  return (
    <Card>
      <SectionTitle hint={hint}>{label}</SectionTitle>
      <ErrorText>{leave.error instanceof ApiError ? leave.error.message : undefined}</ErrorText>
      <Button
        title={confirming ? confirmLabel : label}
        variant="secondary"
        loading={leave.isPending}
        onPress={() => (confirming ? leave.mutate(undefined, { onSuccess: () => router.back() }) : setConfirming(true))}
      />
      {confirming ? <Button title="Cancel" variant="link" onPress={() => setConfirming(false)} /> : null}
    </Card>
  );
}

function Linked({ couple }: { couple: Couple }) {
  const partner = couple.members.find((m) => !m.is_me);

  return (
    <View style={{ gap: Spacing.three }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three }}>
        <Avatar name={partner?.name ?? '?'} url={partner?.avatar_url} size={72} />
        <View style={{ flex: 1, gap: Spacing.half }}>
          <SectionTitle>{partner?.name}</SectionTitle>
          <Body muted>You see each other&apos;s interests and plan dates together.</Body>
        </View>
      </View>
      {partner?.interests.length ? (
        <>
          <SectionTitle>Their interests</SectionTitle>
          <ChipRow>
            {partner.interests.map((i) => (
              <Chip key={i.slug} label={`${i.emoji} ${i.name}`} strong={i.weight >= 2} />
            ))}
          </ChipRow>
        </>
      ) : null}
      <LeaveCard
        label="Unlink partner"
        hint="This removes the link for both of you. You can invite someone again later."
        confirmLabel={`Yes, unlink from ${partner?.name}`}
      />
    </View>
  );
}

function Group({ couple }: { couple: Couple | null }) {
  const c = useTheme();
  const members = couple?.members ?? [];
  const linked = !!couple?.linked;

  return (
    <View style={{ gap: Spacing.three }}>
      {linked ? (
        <View style={{ gap: Spacing.two }}>
          <SectionTitle hint="Everyone here shares plans, saved spots, photos and the daily AI plans.">
            {`${members.length} of ${couple?.max_members} people`}
          </SectionTitle>
          {members.map((m) => (
            <View key={m.id} accessible style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 44 }}>
              <Avatar name={m.name} url={m.avatar_url} size={40} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.text, fontWeight: '700', fontSize: 15 }}>{m.is_me ? `${m.name} (you)` : m.name}</Text>
                {m.interests.length ? (
                  <Text numberOfLines={1} style={{ color: c.textSecondary, fontSize: 13 }}>
                    {m.interests.slice(0, 4).map((i) => i.name).join(', ')}
                  </Text>
                ) : null}
              </View>
            </View>
          ))}
          {couple?.shared_interests.length ? (
            <>
              <SectionTitle hint="Liked by two or more of you.">Shared interests</SectionTitle>
              <ChipRow>
                {couple.shared_interests.map((i) => (
                  <Chip key={i.slug} label={`${i.emoji} ${i.name} · ${i.count}`} />
                ))}
              </ChipRow>
            </>
          ) : null}
        </View>
      ) : null}

      {couple?.complete ? (
        <Body muted>The group is full.</Body>
      ) : (
        <InviteSection invite={couple?.invite ?? null} kind="group" title={linked ? 'Invite more people' : undefined} />
      )}

      {linked ? (
        <LeaveCard
          label="Leave group"
          hint="You stop seeing the group's plans and saved spots. Everyone else stays in it."
          confirmLabel="Yes, leave the group"
        />
      ) : (
        <JoinSection />
      )}
    </View>
  );
}
