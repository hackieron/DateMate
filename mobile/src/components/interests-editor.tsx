import { ReactNode, useState } from 'react';
import { ActivityIndicator } from 'react-native';

import { InterestPicker, type InterestSelection } from '@/components/interest-picker';
import { Body, Button, ErrorText, Screen } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { useProfile, useSaveInterests, type PickedInterest } from '@/lib/queries';

const MIN = 3;

const toSelection = (list: PickedInterest[]): InterestSelection =>
  Object.fromEntries(list.map((i) => [i.id, Math.min(i.weight, 2)]));

/** Loads the saved interests, then lets the user change them. */
export function InterestsEditor({ header, saveLabel, onSaved }: { header: ReactNode; saveLabel: string; onSaved: () => void }) {
  const profile = useProfile();

  return (
    <Screen top>
      {header}
      {profile.isLoading ? (
        <ActivityIndicator />
      ) : (
        <Form initial={toSelection(profile.data?.interests ?? [])} saveLabel={saveLabel} onSaved={onSaved} />
      )}
    </Screen>
  );
}

function Form({ initial, saveLabel, onSaved }: { initial: InterestSelection; saveLabel: string; onSaved: () => void }) {
  const [picked, setPicked] = useState<InterestSelection>(initial);
  const save = useSaveInterests();
  const count = Object.keys(picked).length;

  const submit = () =>
    save.mutate(
      Object.entries(picked).map(([id, weight]) => ({ id: Number(id), weight })),
      { onSuccess: onSaved },
    );

  return (
    <>
      <Body muted>Tap once if you like it, twice if you love it ♥. Pick at least {MIN}.</Body>
      <InterestPicker value={picked} onChange={setPicked} />
      <ErrorText>{save.error instanceof ApiError ? (save.error.field('interests') ?? save.error.message) : undefined}</ErrorText>
      <Button
        title={count < MIN ? `Pick ${MIN - count} more` : `${saveLabel} (${count})`}
        onPress={submit}
        loading={save.isPending}
        disabled={count < MIN}
      />
    </>
  );
}
