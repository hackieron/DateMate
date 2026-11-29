import { ReactNode, useState } from 'react';
import { ActivityIndicator } from 'react-native';

import { DEFAULT_PREFERENCES, PreferencesForm } from '@/components/preferences-form';
import { Button, ErrorText, Screen } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { useProfile, useSavePreferences, type Preferences } from '@/lib/queries';

export function PreferencesEditor({
  header,
  saveLabel,
  onSaved,
  askParty = false,
}: {
  header: ReactNode;
  saveLabel: string;
  onSaved: () => void;
  askParty?: boolean;
}) {
  const profile = useProfile();

  return (
    <Screen top>
      {header}
      {profile.isLoading ? (
        <ActivityIndicator />
      ) : (
        <Form initial={profile.data?.preferences ?? DEFAULT_PREFERENCES} saveLabel={saveLabel} onSaved={onSaved} askParty={askParty} />
      )}
    </Screen>
  );
}

function Form({ initial, saveLabel, onSaved, askParty }: { initial: Preferences; saveLabel: string; onSaved: () => void; askParty: boolean }) {
  const [prefs, setPrefs] = useState<Preferences>(initial);
  const save = useSavePreferences();

  return (
    <>
      <PreferencesForm value={prefs} onChange={setPrefs} askParty={askParty} />
      <ErrorText>{save.error instanceof ApiError ? save.error.message : undefined}</ErrorText>
      <Button title={saveLabel} onPress={() => save.mutate(askParty ? prefs : { ...prefs, party: undefined }, { onSuccess: onSaved })} loading={save.isPending} />
    </>
  );
}
