import { router } from 'expo-router';
import { useState } from 'react';

import { ArrowButton, AuthError, AuthField, AuthForm, AuthLink } from '@/components/auth-ui';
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
    <AuthForm title="Welcome, Let's Sign In">
      <AuthField
        label="Email address"
        icon={{ ios: 'envelope', android: 'mail', web: 'mail' }}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        error={error?.field('email')}
      />
      <AuthField
        label="Password"
        icon={{ ios: 'lock', android: 'lock', web: 'lock' }}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="current-password"
        error={error?.field('password')}
        onSubmitEditing={submit}
      />
      <AuthError>{error && Object.keys(error.errors).length === 0 ? error.message : undefined}</AuthError>
      <ArrowButton title="Continue" onPress={submit} loading={loading} disabled={!email || !password} />
      <AuthLink lead="Don't have an account?" action="Sign Up" onPress={() => router.replace('/sign-up')} />
    </AuthForm>
  );
}
