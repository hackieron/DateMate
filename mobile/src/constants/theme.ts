import '@/global.css';

import { Platform } from 'react-native';

// Neutral surfaces with one accent (mulberry). Use the accent for actions and selection only.
export const Colors = {
  light: {
    text: '#1A1A18',
    textSecondary: '#62605B',
    background: '#F7F6F3',
    backgroundElement: '#FFFFFF',
    backgroundSelected: '#F4E8EB',
    border: '#E2E0DA',
    primary: '#8F2D4A',
    primaryText: '#FFFFFF',
    success: '#23704A',
    danger: '#B3261E',
  },
  dark: {
    text: '#EDECE8',
    textSecondary: '#A5A29B',
    background: '#111110',
    backgroundElement: '#1B1B19',
    backgroundSelected: '#302428',
    border: '#33322F',
    primary: '#E58BA0',
    primaryText: '#2A0A13',
    success: '#6FC495',
    danger: '#F2958C',
  },
} as const;

export type ThemeColors = Record<keyof (typeof Colors)['light'], string>;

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

export const Radius = { sm: 6, md: 10, lg: 14, pill: 999 } as const;
