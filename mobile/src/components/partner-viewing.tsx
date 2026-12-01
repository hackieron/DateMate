import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { GlassFill } from '@/components/glass';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useCircles, useCouple } from '@/lib/queries';
import type { Viewer } from '@/lib/realtime';

/**
 * Shows while your partner or people from the plan's circle have the same plan open. Tap it to
 * shrink it to the picture, and again for the words.
 */
export function PartnerViewing({ viewers }: { viewers: Viewer[] }) {
  const c = useTheme();
  const [small, setSmall] = useState(false);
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
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: !small }}
      accessibilityLiveRegion="polite"
      accessibilityLabel={more ? `${viewer.name} and ${more} more are looking at this plan too` : `${viewer.name} is looking at this plan too`}
      onPress={() => setSmall((v) => !v)}
      style={{ alignSelf: 'flex-start', maxWidth: '100%' }}>
      <View
        style={{
          flexDirection: 'row', alignItems: 'center', gap: Spacing.two, padding: 6, paddingRight: small ? 6 : Spacing.three,
          borderRadius: Radius.pill, borderWidth: 1, borderColor: c.primary, overflow: 'hidden',
        }}>
        <GlassFill live />
        <View>
          <Avatar name={viewer.name} url={picture} size={36} />
          {/* "Here now". The words beside it say the same, so it doesn't rely on color. */}
          <View
            style={{
              position: 'absolute', right: -1, bottom: -1, width: 13, height: 13, borderRadius: Radius.pill,
              borderWidth: 2, borderColor: c.surfaceSolid, backgroundColor: c.success,
            }}
          />
        </View>
        {small ? null : (
          <View style={{ flexShrink: 1 }}>
            <Text numberOfLines={1} style={{ color: c.text, fontSize: 13, fontWeight: '800' }}>{who}</Text>
            <Text numberOfLines={1} style={{ color: c.textSecondary, fontSize: 12 }}>Checking this plan too</Text>
          </View>
        )}
      </View>
    </Pressable>
  );
}
