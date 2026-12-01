import { router } from 'expo-router';
import { useState } from 'react';

import { CIRCLE_EMOJIS, EmojiPicker } from '@/components/emoji-picker';
import { ArrowAction, BackHeader, Body, ErrorText, Field, Screen, SectionCard } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { useCreateCircle } from '@/lib/queries';

/** Start a circle: a name and an icon. You get its invite code right after. */
export default function NewCircle() {
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState<string>(CIRCLE_EMOJIS[0]);
  const create = useCreateCircle();
  const error = create.error instanceof ApiError ? create.error : null;

  const submit = () =>
    create.mutate(
      { name: name.trim(), emoji },
      { onSuccess: ({ circle }) => router.dismissTo({ pathname: '/partner', params: { circle: String(circle.id) } }) },
    );

  return (
    <Screen top>
      <BackHeader title="New circle" onBack={router.back} />
      <Body muted>A circle is a group you plan with, like your barkada, family or office friends. Its plans are shared with everyone in it.</Body>

      <SectionCard icon={{ ios: 'pencil', android: 'edit', web: 'edit' }} title="Name">
        <Field
          label="Circle name"
          value={name}
          onChangeText={setName}
          maxLength={40}
          placeholder="e.g. Barkada"
          error={error?.field('name')}
        />
      </SectionCard>

      <SectionCard icon={{ ios: 'face.smiling', android: 'mood', web: 'mood' }} title="Icon">
        <EmojiPicker value={emoji} onChange={setEmoji} />
      </SectionCard>

      <ErrorText>{error && !error.field('name') ? error.message : error?.field('name')}</ErrorText>
      <ArrowAction title="Create circle" onPress={submit} loading={create.isPending} />
    </Screen>
  );
}
