import { useState } from 'react';

import { Body, Button, ErrorText, Field, Screen, Title } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/stores/auth';

export default function VerifyEmail() {
  const { user, verifyEmail, resendCode, logout } = useAuth();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    setLoading(true);
    setError(undefined);
    try {
      await verifyEmail(code);
    } catch (e) {
      setError(e instanceof ApiError ? (e.field('code') ?? e.message) : 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  };

  const resend = async () => {
    setError(undefined);
    try {
      await resendCode();
      setNotice('New code sent. Check your inbox.');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not send a new code.');
    }
  };

  return (
    <Screen>
      <Title subtitle={`We sent a 6-digit code to ${user?.email}.`}>Check your email</Title>
      <Field
        label="Verification code"
        value={code}
        onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={6}
        placeholder="123456"
        onSubmitEditing={submit}
      />
      <ErrorText>{error}</ErrorText>
      {notice ? <Body muted>{notice}</Body> : null}
      <Button title="Verify" onPress={submit} loading={loading} disabled={code.length !== 6} />
      <Button title="Send a new code" variant="secondary" onPress={resend} />
      <Button title="Use a different account" variant="link" onPress={logout} />
    </Screen>
  );
}
