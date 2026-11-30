import { Text, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { Radius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type Person = { id: number; name: string; avatar_url: string | null };

/** A few overlapping pictures and "+N" for the rest, like a circle's members. */
export function AvatarStack({ people, size = 32, max = 4 }: { people: Person[]; size?: number; max?: number }) {
  const c = useTheme();
  const shown = people.slice(0, max);
  const more = people.length - shown.length;
  // A solid ring keeps overlapping pictures apart without stacking see-through layers.
  const ring = { borderRadius: Radius.pill, borderWidth: 2, borderColor: c.surfaceSolid, backgroundColor: c.surfaceSolid };

  return (
    <View
      accessible
      accessibilityLabel={people.map((p) => p.name).join(', ')}
      style={{ flexDirection: 'row', alignItems: 'center' }}>
      {shown.map((p, i) => (
        <View key={p.id} style={[ring, { marginLeft: i ? -size / 3 : 0 }]}>
          <Avatar name={p.name} url={p.avatar_url} size={size} />
        </View>
      ))}
      {more > 0 ? (
        <View
          style={[
            ring,
            { marginLeft: -size / 3, width: size + 4, height: size + 4, alignItems: 'center', justifyContent: 'center', backgroundColor: c.backgroundSelected },
          ]}>
          <Text style={{ color: c.text, fontSize: size * 0.36, fontWeight: '700' }}>+{more}</Text>
        </View>
      ) : null}
    </View>
  );
}
