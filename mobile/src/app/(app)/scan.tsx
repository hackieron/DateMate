import { CameraView, useCameraPermissions } from 'expo-camera';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, View } from 'react-native';

import { BackHeader, Body, Button, Card, ErrorText, Screen } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { readInvite } from '@/lib/invite';
import { toast } from '@/stores/toast';

const back = () => (router.canGoBack() ? router.back() : router.replace('/partner'));

/** Scans a partner's or a circle's invite QR code, then asks to confirm on the join screen. */
export default function Scan() {
  const c = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const [focused, setFocused] = useState(false);
  const [broken, setBroken] = useState(false);
  // The camera reports the same code many times a second.
  const done = useRef(false);

  // The camera only runs while this screen is in front.
  useFocusEffect(
    useCallback(() => {
      done.current = false;
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

  const onScanned = ({ data }: { data: string }) => {
    if (done.current) return;
    const invite = readInvite(data);
    if (!invite) {
      // A toast with the same message only shows once.
      toast("That QR code isn't a DateMate invite.");
      return;
    }
    done.current = true;
    router.replace({ pathname: '/join', params: { invite } });
  };

  return (
    <Screen top>
      <BackHeader title="Scan invite" onBack={back} />
      {!permission ? (
        <ActivityIndicator />
      ) : !permission.granted ? (
        <Card>
          {permission.canAskAgain ? (
            <>
              <Body>DateMate needs your camera to scan an invite QR code. Nothing is recorded or saved.</Body>
              <Button title="Allow camera" onPress={() => void requestPermission()} />
            </>
          ) : Platform.OS === 'web' ? (
            <Body>The camera is blocked. Allow it for this site in your browser&apos;s settings, then reload.</Body>
          ) : (
            <>
              <Body>The camera is turned off for DateMate. You can turn it on in your phone&apos;s settings.</Body>
              <Button title="Open settings" onPress={() => void Linking.openSettings()} />
            </>
          )}
        </Card>
      ) : broken ? (
        <Card>
          <ErrorText>Couldn&apos;t start the camera.</ErrorText>
          <Body>The camera didn&apos;t start. You can still join with the 6-digit code.</Body>
          <Button title="Try again" variant="secondary" onPress={() => setBroken(false)} />
        </Card>
      ) : (
        <View style={{ gap: Spacing.three }}>
          <View
            style={{
              width: '100%', maxWidth: 420, alignSelf: 'center', aspectRatio: 1, overflow: 'hidden',
              borderRadius: Radius.xl, borderWidth: 2, borderColor: c.primary, backgroundColor: c.backgroundElement,
            }}>
            {focused ? (
              <CameraView
                style={{ flex: 1 }}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={onScanned}
                onMountError={() => setBroken(true)}
              />
            ) : null}
          </View>
          <Body muted>Point the camera at the QR code on their invite. You&apos;ll see who it is before you join.</Body>
        </View>
      )}
      <Button title="Enter a code instead" variant="link" onPress={back} />
    </Screen>
  );
}
