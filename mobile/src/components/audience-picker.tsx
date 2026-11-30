import { router } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { PartyType } from '@/lib/plans';
import { useCircles, useCouple } from '@/lib/queries';

export type Audience = { type: PartyType; groupId: number | null };

/** A starting audience for a new plan: the user's usual choice, or the circle passed in. */
export function defaultAudience(mode: PartyType, circleIds: number[], groupParam?: number): Audience {
  if (groupParam && circleIds.includes(groupParam)) return { type: 'group', groupId: groupParam };
  if (mode === 'group') return circleIds.length ? { type: 'group', groupId: circleIds[0] } : { type: 'solo', groupId: null };
  return { type: mode, groupId: null };
}

/**
 * "Who's going?": just me, me and my partner, or one of my circles. Being in circles never stops
 * someone planning alone or as a couple; each plan picks its own.
 */
export function AudiencePicker({
  value,
  onChange,
  disabled,
}: {
  value: Audience;
  onChange: (next: Audience, size: number) => void;
  /** Only a plan's creator can change who it's for. */
  disabled?: boolean;
}) {
  const c = useTheme();
  const couple = useCouple();
  const circles = useCircles();
  const partner = couple.data?.linked ? couple.data.members.find((m) => !m.is_me) : undefined;

  if (couple.isLoading || circles.isLoading) return <ActivityIndicator />;

  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Who's going" style={{ gap: Spacing.two }}>
      <Option
        icon={{ ios: 'person.fill', android: 'person', web: 'person' }}
        title="Just me"
        hint="Only you see this plan."
        selected={value.type === 'solo'}
        disabled={disabled}
        onPress={() => onChange({ type: 'solo', groupId: null }, 1)}
      />
      <Option
        icon={{ ios: 'heart.fill', android: 'favorite', web: 'favorite' }}
        title={partner ? `Me and ${partner.name}` : 'Me and my partner'}
        hint={partner ? `Shared with ${partner.name}.` : 'Your partner isn’t linked yet, so only you see it for now.'}
        selected={value.type === 'couple'}
        disabled={disabled}
        onPress={() => onChange({ type: 'couple', groupId: null }, 2)}
      />
      {(circles.data?.circles ?? []).map((circle) => (
        <Option
          key={circle.id}
          emoji={circle.emoji ?? '👥'}
          title={circle.name ?? 'Circle'}
          hint={`${circle.members.length} ${circle.members.length === 1 ? 'person' : 'people'} · shared with the circle`}
          selected={value.type === 'group' && value.groupId === circle.id}
          disabled={disabled}
          onPress={() => onChange({ type: 'group', groupId: circle.id }, Math.max(2, circle.members.length))}
        />
      ))}
      {!disabled ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/circle/new')}
          hitSlop={8}
          style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
          <Text style={{ color: c.primary, fontWeight: '700' }}>＋ New circle</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Option({
  icon,
  emoji,
  title,
  hint,
  selected,
  disabled,
  onPress,
}: {
  icon?: SymbolViewProps['name'];
  emoji?: string;
  title: string;
  hint: string;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const c = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      aria-checked={selected}
      accessibilityState={{ disabled: !!disabled && !selected }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 64,
        paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, borderRadius: Radius.lg, borderWidth: selected ? 2 : 1,
        borderColor: selected ? c.primary : c.border, backgroundColor: selected ? c.backgroundSelected : c.backgroundElement,
        opacity: disabled && !selected ? 0.5 : pressed ? 0.75 : 1,
      })}>
      <View
        style={{
          width: 40, height: 40, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center',
          backgroundColor: selected ? c.primary : c.backgroundSelected,
        }}>
        {emoji ? (
          <Text style={{ fontSize: 20 }}>{emoji}</Text>
        ) : icon ? (
          <SymbolView name={icon} tintColor={selected ? c.primaryText : c.primary} size={20} />
        ) : null}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text numberOfLines={1} style={{ color: c.text, fontWeight: '700', fontSize: 15 }}>{title}</Text>
        <Text numberOfLines={2} style={{ color: c.textSecondary, fontSize: 13 }}>{hint}</Text>
      </View>
      {selected ? (
        <SymbolView name={{ ios: 'checkmark.circle.fill', android: 'check_circle', web: 'check_circle' }} tintColor={c.primary} size={22} />
      ) : null}
    </Pressable>
  );
}
