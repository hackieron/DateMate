import { THEMES, type Theme } from '@/constants/themes';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useThemeStore } from '@/stores/theme';

/** The theme on screen now: the one being previewed, else the chosen one, else the device's light/dark. */
export function useActiveTheme(): Theme {
  const id = useThemeStore((s) => s.previewId ?? s.themeId);
  const scheme = useColorScheme();
  const fallback = scheme === 'dark' ? 'mulberry_dark' : 'mulberry_light';

  return THEMES.find((t) => t.id === id) ?? THEMES.find((t) => t.id === fallback)!;
}

export function useTheme() {
  return useActiveTheme().colors;
}
