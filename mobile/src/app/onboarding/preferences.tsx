import { PreferencesEditor } from '@/components/preferences-editor';
import { Title } from '@/components/ui';

// Saving marks the user as onboarded; the root layout then switches to the app automatically.
export default function OnboardingPreferences() {
  return (
    <PreferencesEditor
      header={<Title subtitle="Step 2 of 2. You can change these anytime.">How you like to go out</Title>}
      askParty
      saveLabel="Finish"
      onSaved={() => {}}
    />
  );
}
