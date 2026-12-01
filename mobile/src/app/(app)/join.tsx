import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator } from 'react-native';

import { BackHeader, Body, Button, Card, ErrorText, LoadFailed, Screen, Title } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { useAcceptInvite, useInvitePreview } from '@/lib/queries';
import { pendingInvite } from '@/stores/auth';

/** Confirm joining a partner or a circle, from a typed code or an invite link. */
export default function Join() {
  const { invite } = useLocalSearchParams<{ invite: string }>();
  const preview = useInvitePreview(invite);
  const accept = useAcceptInvite();

  // Whatever happens here, the saved link has been dealt with.
  useEffect(() => {
    pendingInvite.clear();
  }, []);

  const done = () => router.replace('/');

  return (
    <Screen top>
      <BackHeader title={preview.data?.kind === 'group' ? 'Join a circle' : 'Join your partner'} onBack={done} />
      {preview.isLoading ? (
        <ActivityIndicator />
      ) : preview.error || !preview.data ? (
        <Card>
          <LoadFailed
          message={preview.error instanceof ApiError ? preview.error.message : 'This invite is not valid.'}
          onRetry={() => preview.refetch()}
        />
          <Body muted>Ask them to send a new code from their People tab.</Body>
          <Button title="Back" variant="secondary" onPress={done} />
        </Card>
      ) : preview.data.already_member && preview.data.kind === 'group' ? (
        <Card>
          <Body>{`You're already in ${preview.data.name ?? 'this circle'}.`}</Body>
          <Button title="Back" variant="secondary" onPress={done} />
        </Card>
      ) : preview.data.is_own ? (
        <Card>
          <Body>That&apos;s your own invite. Send the code to the people you plan with so they can join you.</Body>
          <Button title="Back" variant="secondary" onPress={done} />
        </Card>
      ) : (
        <>
          {preview.data.kind === 'group' ? (
            <Title
              subtitle={`${preview.data.member_count} ${preview.data.member_count === 1 ? 'person is' : 'people are'} in it so far. You'll see the plans made for this circle. Your other circles, your partner and your solo plans stay as they are.`}>
              {`${preview.data.inviter.name} invited you to ${preview.data.emoji ?? '👥'} ${preview.data.name ?? 'their circle'}`}
            </Title>
          ) : (
            <Title subtitle="You'll share date plans, a checklist and recommendations made for both of you.">
              {preview.data.inviter.name} invited you to plan dates together 💞
            </Title>
          )}
          <ErrorText>{accept.error instanceof ApiError ? accept.error.message : undefined}</ErrorText>
          <Button
            title={preview.data.kind === 'group' ? `Join ${preview.data.name ?? 'the circle'}` : `Join ${preview.data.inviter.name}`}
            loading={accept.isPending}
            onPress={() =>
              invite &&
              accept.mutate(invite, {
                // A new circle opens on the People tab; a partner goes back Home.
                onSuccess: (r) =>
                  r.kind === 'group' ? router.dismissTo({ pathname: '/partner', params: { circle: String(r.circle.id) } }) : done(),
              })
            }
          />
          <Button title="Not now" variant="link" onPress={done} />
        </>
      )}
    </Screen>
  );
}
