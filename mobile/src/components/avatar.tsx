import { Image } from 'expo-image';
import { Text, View } from 'react-native';

import { Radius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { getApiUrl } from '@/lib/api';

/** A profile picture, or the person's initial when there isn't one. */
export function Avatar({ name, url, size = 48 }: { name: string; url: string | null | undefined; size?: number }) {
  const c = useTheme();
  const frame = { width: size, height: size, borderRadius: Radius.pill };

  if (url) {
    // Uploaded pictures are server-relative; social sign-in pictures are full URLs.
    const uri = url.startsWith('/') ? `${getApiUrl()}${url}` : url;
    return <Image source={{ uri }} style={[frame, { backgroundColor: c.backgroundSelected }]} contentFit="cover" accessibilityLabel={`${name}'s picture`} />;
  }

  return (
    <View style={[frame, { backgroundColor: c.backgroundSelected, alignItems: 'center', justifyContent: 'center' }]}>
      <Text style={{ color: c.text, fontSize: size * 0.4, fontWeight: '700' }}>{name.trim().charAt(0).toUpperCase()}</Text>
    </View>
  );
}
