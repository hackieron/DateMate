import { router } from 'expo-router';

import { InterestsEditor } from '@/components/interests-editor';
import { BackHeader } from '@/components/ui';

export default function EditInterests() {
  return <InterestsEditor header={<BackHeader title="Your interests" onBack={router.back} />} saveLabel="Save" onSaved={router.back} />;
}
