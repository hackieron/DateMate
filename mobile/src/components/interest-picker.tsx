import { ActivityIndicator, View } from 'react-native';

import { Body, Chip, ChipRow, SectionTitle } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useInterestCatalog } from '@/lib/queries';

/** interest id -> weight (1 = like, 2 = love) */
export type InterestSelection = Record<number, number>;

/** Tapping cycles: not picked → like → love → not picked. */
export function nextWeight(current: number | undefined): number | undefined {
  if (!current) return 1;
  if (current === 1) return 2;
  return undefined;
}

export function InterestPicker({
  value,
  onChange,
}: {
  value: InterestSelection;
  onChange: (next: InterestSelection) => void;
}) {
  const { data, isLoading, error } = useInterestCatalog();

  if (isLoading) return <ActivityIndicator />;
  if (error || !data) return <Body muted>Couldn&apos;t load interests. Check your connection.</Body>;

  const toggle = (id: number) => {
    const next = { ...value };
    const w = nextWeight(value[id]);
    if (w) next[id] = w;
    else delete next[id];
    onChange(next);
  };

  return (
    <View style={{ gap: Spacing.four }}>
      {data.map((group) => (
        <View key={group.category} style={{ gap: Spacing.two }}>
          <SectionTitle>{group.category}</SectionTitle>
          <ChipRow>
            {group.interests.map((i) => {
              const w = value[i.id];
              return (
                <Chip
                  key={i.id}
                  label={`${i.emoji} ${i.name}${w === 2 ? ' ♥' : ''}`}
                  selected={!!w}
                  strong={w === 2}
                  onPress={() => toggle(i.id)}
                />
              );
            })}
          </ChipRow>
        </View>
      ))}
    </View>
  );
}
