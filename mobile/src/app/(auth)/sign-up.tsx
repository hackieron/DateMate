import { router } from 'expo-router';
import { useState } from 'react';

import { Button, ErrorText, Field, Screen, Title } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/stores/auth';

export default function SignUp() {
  const register = useAuth((s) => s.register);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    setLoading(true);
    setError(null);
    try {
      await register({ name, email, password, password_confirmation: confirm });
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError('Something went wrong.', 0));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen>
      <Title subtitle="Your partner will join you with an invite later.">Create your account</Title>
      <Field label="Your name" value={name} onChangeText={setName} autoComplete="name" error={error?.field('name')} />
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        error={error?.field('email')}
      />
      <Field
        label="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="new-password"
        placeholder="At least 8 characters"
        error={error?.field('password')}
      />
      <Field label="Confirm password" value={confirm} onChangeText={setConfirm} secureTextEntry autoComplete="new-password" />
      <ErrorText>{error && Object.keys(error.errors).length === 0 ? error.message : undefined}</ErrorText>
      <Button title="Create account" onPress={submit} loading={loading} disabled={!name || !email || !password} />
      <Button title="Already have an account? Sign in" variant="link" onPress={() => router.replace('/sign-in')} />
    </Screen>
  );
}
