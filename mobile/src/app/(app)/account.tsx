import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { BackHeader, Body, Button, ErrorText, Field, Screen, SectionTitle } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useChangePassword, useSaveName } from '@/lib/account';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/stores/auth';

export default function Account() {
  return (
    <Screen top>
      <BackHeader title="Name and password" onBack={router.back} />
      <NameForm />
      <PasswordForm />
    </Screen>
  );
}

/** The message for errors that don't belong to one of the inputs. */
function otherError(error: Error | null, fields: string[]) {
  if (!error) return undefined;
  return error instanceof ApiError && fields.some((f) => error.field(f)) ? undefined : error.message;
}

function NameForm() {
  const user = useAuth((s) => s.user);
  const [name, setName] = useState(user?.name ?? '');
  const save = useSaveName();
  const error = save.error instanceof ApiError ? save.error : null;

  return (
    <View style={{ gap: Spacing.two }}>
      <Field
        label="Name"
        value={name}
        onChangeText={(v) => {
          setName(v);
          save.reset();
        }}
        maxLength={100}
        autoComplete="name"
        error={error?.field('name')}
      />
      <Button
        title="Save name"
        variant="secondary"
        loading={save.isPending}
        disabled={!name.trim() || name.trim() === user?.name}
        onPress={() => save.mutate(name.trim())}
      />
      <ErrorText>{otherError(save.error, ['name'])}</ErrorText>
      {save.isSuccess ? <Body muted>Name saved.</Body> : null}
    </View>
  );
}

const EMPTY = { current: '', next: '', confirm: '' };

function PasswordForm() {
  const hasPassword = useAuth((s) => !!s.user?.has_password);
  const [form, setForm] = useState(EMPTY);
  const change = useChangePassword();
  const error = change.error instanceof ApiError ? change.error : null;

  const edit = (key: keyof typeof EMPTY) => (value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    change.reset();
  };

  return (
    <View style={{ gap: Spacing.two, marginTop: Spacing.four }}>
      <SectionTitle hint="This signs you out on your other devices.">
        {hasPassword ? 'Change password' : 'Set a password'}
      </SectionTitle>
      {hasPassword ? (
        <Field
          label="Current password"
          value={form.current}
          onChangeText={edit('current')}
          secureTextEntry
          autoComplete="current-password"
          error={error?.field('current_password')}
        />
      ) : null}
      <Field
        label="New password (at least 8 characters)"
        value={form.next}
        onChangeText={edit('next')}
        secureTextEntry
        autoComplete="new-password"
        error={error?.field('password')}
      />
      <Field label="Repeat new password" value={form.confirm} onChangeText={edit('confirm')} secureTextEntry autoComplete="new-password" />
      <Button
        title={hasPassword ? 'Change password' : 'Set password'}
        loading={change.isPending}
        disabled={(hasPassword && !form.current) || form.next.length < 8 || !form.confirm}
        onPress={() =>
          change.mutate(
            { current_password: form.current || undefined, password: form.next, password_confirmation: form.confirm },
            // Clearing through setForm (not edit) keeps the success message.
            { onSuccess: () => setForm(EMPTY) },
          )
        }
      />
      <ErrorText>{otherError(change.error, ['current_password', 'password'])}</ErrorText>
      {change.isSuccess ? <Body muted>Password saved.</Body> : null}
    </View>
  );
}
