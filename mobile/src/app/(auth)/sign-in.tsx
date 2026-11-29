import { router } from 'expo-router';
import { useState } from 'react';

import { Button, ErrorText, Field, Screen, Title } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/stores/auth';

export default function SignIn() {
  const login = useAuth((s) => s.login);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    setLoading(true);
    setError(null);
    try {
      await login({ email, password });
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError('Something went wrong.', 0));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen>
      <Title subtitle="Good to see you again.">Sign in</Title>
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
        autoComplete="current-password"
        error={error?.field('password')}
        onSubmitEditing={submit}
      />
      <ErrorText>{error && Object.keys(error.errors).length === 0 ? error.message : undefined}</ErrorText>
      <Button title="Sign in" onPress={submit} loading={loading} disabled={!email || !password} />
      <Button title="New here? Create an account" variant="link" onPress={() => router.replace('/sign-up')} />
    </Screen>
  );
}
