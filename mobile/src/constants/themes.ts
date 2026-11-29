import { Colors, type ThemeColors } from '@/constants/theme';

export type Theme = { id: string; name: string; dark: boolean; colors: ThemeColors };

type Values = [
  text: string, textSecondary: string, background: string, backgroundElement: string, backgroundSelected: string,
  border: string, primary: string, primaryText: string, success: string, danger: string,
];

const theme = (id: string, name: string, dark: boolean, v: Values): Theme => ({
  id,
  name,
  dark,
  colors: {
    text: v[0], textSecondary: v[1], background: v[2], backgroundElement: v[3], backgroundSelected: v[4],
    border: v[5], primary: v[6], primaryText: v[7], success: v[8], danger: v[9],
  },
});

/** Selectable themes. Text colors must stay at 4.5:1 or better on all three surfaces. */
export const THEMES: Theme[] = [
  theme('blush', 'blush', false, ['#4A0F26', '#6E4F5C', '#FFF2F6', '#FFFFFF', '#FFE0EA', '#F7D3DF', '#A8244C', '#FFFFFF', '#1F6B45', '#A61B1B']),
  { id: 'mulberry_light', name: 'mulberry light', dark: false, colors: Colors.light },
  { id: 'mulberry_dark', name: 'mulberry dark', dark: true, colors: Colors.dark },
  theme('serika_dark', 'serika dark', true, ['#D1D0C5', '#AAACA6', '#323437', '#2C2E31', '#3A3D41', '#46494E', '#E2B714', '#232427', '#8FCB9B', '#FF9A9A']),
  theme('serika_light', 'serika light', false, ['#323437', '#55575C', '#E1E1E3', '#EDEDEF', '#D5D5D9', '#C4C5CA', '#6B5500', '#FFFFFF', '#1D5E3A', '#9E1C1C']),
  theme('nord', 'nord', true, ['#ECEFF4', '#C3CCDB', '#2E3440', '#353C4A', '#3B4252', '#4C566A', '#88C0D0', '#1F2630', '#A3D09A', '#FFABB0']),
  theme('dracula', 'dracula', true, ['#F8F8F2', '#B9BDD4', '#282A36', '#303341', '#3A3D4E', '#4A4E63', '#C29BFA', '#1E1F29', '#50FA7B', '#FF9C9C']),
  theme('rose_pine', 'rose pine', true, ['#E0DEF4', '#A7A3C2', '#191724', '#1F1D2E', '#26233A', '#393552', '#EBBCBA', '#191724', '#9CCFD8', '#F28FAD']),
  theme('botanical', 'botanical', true, ['#EAF1F3', '#C2D3D2', '#2F4A47', '#34524F', '#3B5C58', '#4D716C', '#F6D9A8', '#22332F', '#B8E6B0', '#FFC4BA']),
  theme('carbon', 'carbon', true, ['#F5E6C8', '#AEAEAE', '#313131', '#2A2A2A', '#3B3B3B', '#4A4A4A', '#FF8A5C', '#241610', '#8FD19E', '#FF9D9D']),
  theme('paper', 'paper', false, ['#2B2B2B', '#555555', '#EEEEEE', '#FAFAFA', '#E2E2E2', '#D0D0D0', '#333333', '#FFFFFF', '#1E6340', '#A11F1F']),
  theme('matcha', 'matcha', false, ['#1F2A1E', '#4A5746', '#EEF1E6', '#F8FAF2', '#E0E6D3', '#CDD5BD', '#3F6B2A', '#FFFFFF', '#1F6B4A', '#A32A20']),
];
