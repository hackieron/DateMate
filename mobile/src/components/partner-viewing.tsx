import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { GlassFill } from '@/components/glass';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useCircles, useCouple } from '@/lib/queries';
import type { Viewer } from '@/lib/realtime';

/** How much room a screen should leave at its bottom for the badge. */
export const PARTNER_VIEWING_SPACE = 64;

/** Floats in the corner while your partner or people from the plan's circle have the same plan open. */
export function PartnerViewing({ viewers }: { viewers: Viewer[] }) {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const partnerSide = useCouple().data?.members ?? [];
  const circles = useCircles().data?.circles ?? [];
  const members = [...partnerSide, ...circles.flatMap((c) => c.members)];
  const viewer = viewers[0];
  if (!viewer) return null;
  const more = viewers.length - 1;
  const who = more ? `${viewer.name} +${more}` : viewer.name;

  // The live channel only sends a name, so the picture comes from the couple or a circle.
  const picture = members.find((m) => m.id === viewer.id)?.avatar_url;

  return (
    <View
      pointerEvents="none"
      accessible
      accessibilityLiveRegion="polite"
      accessibilityLabel={more ? `${viewer.name} and ${more} more are looking at this plan too` : `${viewer.name} is looking at this plan too`}
      style={{ position: 'absolute', right: Spacing.three, left: Spacing.three, bottom: insets.bottom + 12, alignItems: 'flex-end' }}>
      <View
        style={{
          flexDirection: 'row', alignItems: 'center', gap: Spacing.two, maxWidth: '100%', padding: 6, paddingRight: Spacing.three,
          borderRadius: Radius.pill, borderWidth: 1, borderColor: c.primary, overflow: 'hidden',
        }}>
        <GlassFill live />
        <View>
          <Avatar name={viewer.name} url={picture} size={40} />
          {/* "Here now". The words beside it say the same, so it doesn't rely on color. */}
          <View
            style={{
              position: 'absolute', right: -1, bottom: -1, width: 13, height: 13, borderRadius: Radius.pill,
              borderWidth: 2, borderColor: c.surfaceSolid, backgroundColor: c.success,
            }}
          />
        </View>
        <View style={{ flexShrink: 1 }}>
          <Text numberOfLines={1} style={{ color: c.text, fontSize: 13, fontWeight: '800' }}>{who}</Text>
          <Text numberOfLines={1} style={{ color: c.textSecondary, fontSize: 12 }}>Checking this plan too</Text>
        </View>
      </View>
    </View>
  );
}
