import { View } from 'react-native';

import { Chip, ChipRow, SectionTitle } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import type { Diet, Preferences } from '@/lib/queries';

export const DEFAULT_PREFERENCES: Preferences = {
  budget_per_date: 2000,
  vibe: 3,
  setting: 'any',
  transport: 'commute',
  max_travel_km: 10,
  diet: [],
};

const peso = (n: number) => `₱${n.toLocaleString('en-PH')}`;

const BUDGETS = [500, 1000, 2000, 3500, 5000, 10000];
const VIBES = [
  [1, 'Very chill'],
  [2, 'Chill'],
  [3, 'Balanced'],
  [4, 'Adventurous'],
  [5, 'Thrill-seeker'],
] as const;
const SETTINGS = [
  ['indoor', '🏠 Indoor'],
  ['outdoor', '🌳 Outdoor'],
  ['any', '✨ Both'],
] as const;
const TRANSPORT = [
  ['commute', '🚌 Commute'],
  ['car', '🚗 Car'],
  ['walk', '🚶 Walk'],
] as const;
const DISTANCES = [3, 5, 10, 20, 40];
const DIETS: [Diet, string][] = [
  ['vegetarian', 'Vegetarian'],
  ['vegan', 'Vegan'],
  ['halal', 'Halal'],
  ['no_pork', 'No pork'],
  ['no_seafood', 'No seafood'],
  ['no_alcohol', 'No alcohol'],
  ['no_spicy', 'Not spicy'],
];

export function PreferencesForm({ value, onChange }: { value: Preferences; onChange: (next: Preferences) => void }) {
  const set = <K extends keyof Preferences>(key: K, v: Preferences[K]) => onChange({ ...value, [key]: v });
  const toggleDiet = (d: Diet) =>
    set('diet', value.diet.includes(d) ? value.diet.filter((x) => x !== d) : [...value.diet, d]);

  return (
    <View style={{ gap: Spacing.four }}>
      <View style={{ gap: Spacing.two }}>
        <SectionTitle hint="For the two of you, food and activities included.">Usual budget per date</SectionTitle>
        <ChipRow>
          {BUDGETS.map((b) => (
            <Chip
              key={b}
              label={b === 10000 ? `${peso(b)}+` : peso(b)}
              selected={value.budget_per_date === b}
              onPress={() => set('budget_per_date', b)}
            />
          ))}
        </ChipRow>
      </View>

      <View style={{ gap: Spacing.two }}>
        <SectionTitle>Your date vibe</SectionTitle>
        <ChipRow>
          {VIBES.map(([v, label]) => (
            <Chip key={v} label={label} selected={value.vibe === v} onPress={() => set('vibe', v)} />
          ))}
        </ChipRow>
      </View>

      <View style={{ gap: Spacing.two }}>
        <SectionTitle>Indoor or outdoor?</SectionTitle>
        <ChipRow>
          {SETTINGS.map(([v, label]) => (
            <Chip key={v} label={label} selected={value.setting === v} onPress={() => set('setting', v)} />
          ))}
        </ChipRow>
      </View>

      <View style={{ gap: Spacing.two }}>
        <SectionTitle>How do you usually get around?</SectionTitle>
        <ChipRow>
          {TRANSPORT.map(([v, label]) => (
            <Chip key={v} label={label} selected={value.transport === v} onPress={() => set('transport', v)} />
          ))}
        </ChipRow>
      </View>

      <View style={{ gap: Spacing.two }}>
        <SectionTitle>How far are you willing to go?</SectionTitle>
        <ChipRow>
          {DISTANCES.map((d) => (
            <Chip key={d} label={`${d} km`} selected={value.max_travel_km === d} onPress={() => set('max_travel_km', d)} />
          ))}
        </ChipRow>
      </View>

      <View style={{ gap: Spacing.two }}>
        <SectionTitle hint="Optional. Pick any that apply.">Food needs</SectionTitle>
        <ChipRow>
          {DIETS.map(([d, label]) => (
            <Chip key={d} label={label} selected={value.diet.includes(d)} onPress={() => toggleDiet(d)} />
          ))}
        </ChipRow>
      </View>
    </View>
  );
}
