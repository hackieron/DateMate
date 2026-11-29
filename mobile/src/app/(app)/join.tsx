import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator } from 'react-native';

import { BackHeader, Body, Button, Card, ErrorText, LoadFailed, Screen, Title } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { useAcceptInvite, useInvitePreview } from '@/lib/queries';
import { pendingInvite } from '@/stores/auth';

/** Confirm joining a partner or a group, from a typed code or an invite link. */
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
      <BackHeader title={preview.data?.kind === 'group' ? 'Join a group' : 'Join your partner'} onBack={done} />
      {preview.isLoading ? (
        <ActivityIndicator />
      ) : preview.error || !preview.data ? (
        <Card>
          <LoadFailed
          message={preview.error instanceof ApiError ? preview.error.message : 'This invite is not valid.'}
          onRetry={() => preview.refetch()}
        />
          <Body muted>Ask them to send a new code from the “Who you plan with” screen.</Body>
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
              subtitle={`${preview.data.member_count} ${preview.data.member_count === 1 ? 'person is' : 'people are'} in it so far. You'll share plans, a checklist, saved spots and suggestions made for the group.`}>
              {preview.data.inviter.name} invited you to their group
            </Title>
          ) : (
            <Title subtitle="You'll share date plans, a checklist and recommendations made for both of you.">
              {preview.data.inviter.name} invited you to plan dates together 💞
            </Title>
          )}
          <ErrorText>{accept.error instanceof ApiError ? accept.error.message : undefined}</ErrorText>
          <Button
            title={`Join ${preview.data.inviter.name}`}
            loading={accept.isPending}
            onPress={() => invite && accept.mutate(invite, { onSuccess: done })}
          />
          <Button title="Not now" variant="link" onPress={done} />
        </>
      )}
    </Screen>
  );
}
