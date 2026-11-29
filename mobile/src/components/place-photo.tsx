import { Image } from 'expo-image';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { Brand } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { serverUrl } from '@/lib/api';
import { categoryIcon } from '@/lib/category-icons';

/**
 * A spot's picture, filling the box given by `style`. Shows the place type's icon when there's
 * no photo or it can't be loaded. `credit` must stay visible for Wikimedia photos.
 */
export function PlacePhoto({
  category,
  url,
  credit,
  label,
  iconSize = 44,
  style,
}: {
  category: string;
  url: string | null | undefined;
  credit?: string | null;
  label: string;
  iconSize?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useTheme();
  // Remembers which link failed, so a fresh link is tried again.
  const [failed, setFailed] = useState<string>();
  const show = !!url && failed !== url;

  return (
    <View style={[{ alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: c.backgroundSelected }, style]}>
      {show ? (
        <>
          <Image
            source={{ uri: serverUrl(url) }}
            style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
            contentFit="cover"
            onError={() => setFailed(url)}
            accessibilityLabel={`Photo of ${label}`}
          />
          {credit ? (
            // A dark strip keeps the credit readable over any photo.
            <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: Brand.scrim, paddingHorizontal: 4, paddingVertical: 2 }}>
              <Text numberOfLines={2} style={{ color: Brand.buttonText, fontSize: 9 }}>
                © {credit}
              </Text>
            </View>
          ) : null}
        </>
      ) : (
        <SymbolView name={categoryIcon(category)} tintColor={c.primary} size={iconSize} />
      )}
    </View>
  );
}
