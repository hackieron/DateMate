import { useState } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';

import { Body, Button, ErrorText, Field } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { DEFAULT_API_URL, getApiUrl, isLocalHost, normalizeServerUrl, saveServerUrl, testServer } from '@/lib/server';

/** Enter / test / save the server address. Used by the server screen and the "can't reach" screen. */
export function ServerForm({ onSaved }: { onSaved: () => void }) {
  const [value, setValue] = useState(getApiUrl());
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string>();

  const save = async (raw: string | null) => {
    setError(undefined);
    const url = raw === null ? DEFAULT_API_URL : normalizeServerUrl(raw);
    if (!url) return setError('That doesn\'t look like a web address.');

    setChecking(true);
    const ok = await testServer(url);
    setChecking(false);
    if (!ok) {
      const host = new URL(url).hostname;
      // On a phone, "localhost" is the phone itself, not the PC running the server.
      const phoneLocal = Platform.OS !== 'web' && (host === 'localhost' || host.startsWith('127.'));
      return setError(
        phoneLocal
          ? `On a phone, "${host}" means the phone itself. Use your PC's Wi-Fi address instead, like http://192.168.1.20:8000.`
          : `No DateMate server answered at ${url}. Is it running and is the address right?${isLocalHost(host) ? ' For your own PC, the API runs on port 8000.' : ''}`,
      );
    }

    await saveServerUrl(url);
    onSaved();
  };

  return (
    <View style={{ gap: Spacing.three }}>
      <Field
        label="Server address"
        value={value}
        onChangeText={setValue}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        placeholder="localhost:8000 or https://something.trycloudflare.com"
      />
      <ErrorText>{error}</ErrorText>
      {checking ? <ActivityIndicator /> : <Button title="Check & save" onPress={() => save(value)} />}
      {getApiUrl() !== DEFAULT_API_URL || value.trim() !== DEFAULT_API_URL ? (
        <Button title={`Use the built-in address (${DEFAULT_API_URL})`} variant="link" onPress={() => save(null)} />
      ) : null}
      <Body muted>Ask whoever runs the server for its current address. Your account and plans stay the same.</Body>
    </View>
  );
}
