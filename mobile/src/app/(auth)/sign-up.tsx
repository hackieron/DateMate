import { router } from 'expo-router';
import { useState } from 'react';

import { ArrowButton, AuthError, AuthField, AuthForm, AuthLink } from '@/components/auth-ui';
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

  const lock = { ios: 'lock', android: 'lock', web: 'lock' } as const;

  return (
    <AuthForm title="Create Your Account">
      <AuthField
        label="Your name"
        icon={{ ios: 'person', android: 'person', web: 'person' }}
        value={name}
        onChangeText={setName}
        autoComplete="name"
        error={error?.field('name')}
      />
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
        label="Password (8+ characters)"
        icon={lock}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="new-password"
        error={error?.field('password')}
      />
      <AuthField label="Confirm password" icon={lock} value={confirm} onChangeText={setConfirm} secureTextEntry autoComplete="new-password" />
      <AuthError>{error && Object.keys(error.errors).length === 0 ? error.message : undefined}</AuthError>
      <ArrowButton title="Create Account" onPress={submit} loading={loading} disabled={!name || !email || !password} />
      <AuthLink lead="Already have an account?" action="Sign In" onPress={() => router.replace('/sign-in')} />
    </AuthForm>
  );
}
