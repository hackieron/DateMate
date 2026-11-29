import { router } from 'expo-router';

import { PreferencesEditor } from '@/components/preferences-editor';
import { BackHeader } from '@/components/ui';

export default function EditPreferences() {
  return <PreferencesEditor header={<BackHeader title="Date style" onBack={router.back} />} saveLabel="Save" onSaved={router.back} />;
}
