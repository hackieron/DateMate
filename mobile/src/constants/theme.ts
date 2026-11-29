import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#1F1A24',
    textSecondary: '#6B6470',
    background: '#FFF9F7',
    backgroundElement: '#F5ECEA',
    backgroundSelected: '#EBDDDA',
    border: '#E4D6D3',
    primary: '#E0456B',
    primaryText: '#FFFFFF',
    danger: '#C62828',
  },
  dark: {
    text: '#F7F1F3',
    textSecondary: '#B5ABB2',
    background: '#141016',
    backgroundElement: '#221C25',
    backgroundSelected: '#2E2631',
    border: '#3A3140',
    primary: '#FF6B8E',
    primaryText: '#1B0F14',
    danger: '#FF8A80',
  },
} as const;

export type ThemeColors = (typeof Colors)['light' | 'dark'];

export const Fonts = Platform.select({
  ios: { sans: 'system-ui', rounded: 'ui-rounded' },
  default: { sans: 'normal', rounded: 'normal' },
  web: { sans: 'var(--font-display)', rounded: 'var(--font-rounded)' },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const Radius = { sm: 8, md: 14, lg: 22, pill: 999 } as const;
