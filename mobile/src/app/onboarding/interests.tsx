import { router } from 'expo-router';

import { InterestsEditor } from '@/components/interests-editor';
import { Title } from '@/components/ui';

export default function OnboardingInterests() {
  return (
    <InterestsEditor
      header={<Title subtitle="Step 1 of 2. We use this to suggest dates you'll both enjoy.">What do you love doing?</Title>}
      saveLabel="Next"
      onSaved={() => router.push('/onboarding/preferences')}
    />
  );
}
