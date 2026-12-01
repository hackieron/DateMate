import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Share, Text, View } from 'react-native';

import { QrCode } from '@/components/qr-code';
import { Body, Button, ErrorText } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ApiError } from '@/lib/api';
import type { Invite } from '@/lib/queries';

function hoursLeft(iso: string) {
  return Math.max(1, Math.round((new Date(iso).getTime() - Date.now()) / 3_600_000));
}

/**
 * An invite as a QR code and a 6-digit code, with share, copy and "new code". `message` is the text shared along with
 * the code and link. Without a code yet, shows one button to make it.
 */
export function InviteCode({
  invite,
  message,
  waiting,
  onNewCode,
  creating,
  error,
  primary = true,
}: {
  invite: Invite | null;
  message: string;
  /** e.g. "Waiting for your partner to join…" */
  waiting: string;
  onNewCode: () => void;
  creating: boolean;
  error: unknown;
  /** False when the screen already has its main button. */
  primary?: boolean;
}) {
  const c = useTheme();
  const [copied, setCopied] = useState(false);

  const copy = async (code: string) => {
    await Clipboard.setStringAsync(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <View style={{ gap: Spacing.two }}>
      {invite ? (
        <>
          <QrCode value={invite.link} label="Invite QR code" />
          <Text style={{ textAlign: 'center', color: c.textSecondary, fontSize: 13 }}>
            Scan it in DateMate, or type this code:
          </Text>
          <Text
            selectable
            accessibilityLabel={`Invite code ${invite.code.split('').join(' ')}`}
            style={{ fontSize: 40, fontWeight: '800', letterSpacing: 8, textAlign: 'center', color: c.primary }}>
            {invite.code}
          </Text>
          <Body muted>{`${waiting} The code expires in about ${hoursLeft(invite.expires_at)}h.`}</Body>
          <Button
            title="Share invite"
            variant={primary ? 'primary' : 'secondary'}
            onPress={() =>
              Share.share({ message: `${message}\nOpen DateMate, tap "Join with a code", and use: ${invite.code}\nOr open this link: ${invite.link}` })
            }
          />
          <Button title={copied ? 'Copied!' : 'Copy code'} variant={primary ? 'secondary' : 'link'} onPress={() => copy(invite.code)} />
          <Button title="Make a new code" variant="link" loading={creating} onPress={onNewCode} />
        </>
      ) : (
        <Button title="Create invite code" variant={primary ? 'primary' : 'secondary'} loading={creating} onPress={onNewCode} />
      )}
      <ErrorText>{error instanceof ApiError ? error.message : undefined}</ErrorText>
    </View>
  );
}
