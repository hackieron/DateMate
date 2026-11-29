import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Share, Text, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { BackHeader, Body, Button, Card, Chip, ChipRow, ErrorText, Field, Screen, SectionTitle } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ApiError } from '@/lib/api';
import { useCouple, useCreateInvite, useLeaveCouple, type Couple, type Invite } from '@/lib/queries';

export default function Partner() {
  const couple = useCouple();

  return (
    <Screen top>
      <BackHeader title="Your partner" onBack={router.back} />
      {couple.isLoading ? (
        <ActivityIndicator />
      ) : couple.data?.complete ? (
        <Linked couple={couple.data} />
      ) : (
        <>
          <InviteSection invite={couple.data?.invite ?? null} />
          <JoinSection />
        </>
      )}
    </Screen>
  );
}

function hoursLeft(iso: string) {
  return Math.max(1, Math.round((new Date(iso).getTime() - Date.now()) / 3_600_000));
}

function InviteSection({ invite }: { invite: Invite | null }) {
  const c = useTheme();
  const create = useCreateInvite();
  const [copied, setCopied] = useState(false);

  const share = (i: Invite) =>
    Share.share({
      message: `Let's plan our dates together on DateMate 💞\nOpen the app, tap "Enter a code", and use: ${i.code}\nOr open this link: ${i.link}`,
    });

  const copy = async (code: string) => {
    await Clipboard.setStringAsync(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Card>
      <SectionTitle hint="Send this code to your partner. It works once and lasts 48 hours.">Invite your partner</SectionTitle>
      {invite ? (
        <>
          <Text
            selectable
            accessibilityLabel={`Invite code ${invite.code.split('').join(' ')}`}
            style={{ fontSize: 40, fontWeight: '900', letterSpacing: 8, textAlign: 'center', color: c.primary }}>
            {invite.code}
          </Text>
          <Body muted>Waiting for your partner to join… expires in about {hoursLeft(invite.expires_at)}h.</Body>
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
      <SectionTitle hint="If your partner already invited you, enter their 6-digit code.">Got a code?</SectionTitle>
      <Field
        label="Partner's code"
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

function Linked({ couple }: { couple: Couple }) {
  const partner = couple.members.find((m) => !m.is_me);
  const leave = useLeaveCouple();
  const [confirming, setConfirming] = useState(false);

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
      <Card>
        <SectionTitle hint="This removes the link for both of you. You can invite someone again later.">Unlink</SectionTitle>
        <ErrorText>{leave.error instanceof ApiError ? leave.error.message : undefined}</ErrorText>
        <Button
          title={confirming ? `Yes, unlink from ${partner?.name}` : 'Unlink partner'}
          variant="secondary"
          loading={leave.isPending}
          onPress={() => (confirming ? leave.mutate(undefined, { onSuccess: () => router.back() }) : setConfirming(true))}
        />
        {confirming ? <Button title="Cancel" variant="link" onPress={() => setConfirming(false)} /> : null}
      </Card>
    </View>
  );
}
