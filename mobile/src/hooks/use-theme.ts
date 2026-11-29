import type { ThemeColors } from '@/constants/theme';
import { THEMES, type Theme } from '@/constants/themes';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useThemeStore } from '@/stores/theme';

/** A theme's colors as screens get them, adjusted for the glass look. */
export type Palette = ThemeColors & {
  /** The opaque surface, for things that must stay readable over photos. */
  surfaceSolid: string;
  /** The light rim of a glass panel. */
  glassEdge: string;
  /** The strongest opacity of `primary` shapes behind the screen that keeps text readable on them. */
  wash: number;
};

/** "#RRGGBB" with an opacity. */
export function withAlpha(hex: string, alpha: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

function luminance(rgb: number[]) {
  const [r, g, b] = rgb.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** Some themes have little contrast to spare, so each gets its own strength, up to 0.18. */
function washFor(c: ThemeColors) {
  const primary = channels(c.primary);
  const texts = [c.text, c.textSecondary, c.primary].map((hex) => luminance(channels(hex)));
  for (let percent = 18; percent > 0; percent--) {
    const behind = luminance(channels(c.background).map((v, i) => primary[i] * (percent / 100) + v * (1 - percent / 100)));
    if (texts.every((t) => (Math.max(t, behind) + 0.05) / (Math.min(t, behind) + 0.05) >= 4.5)) return percent / 100;
  }
  return 0;
}

// Built once, so the same theme always gives the same objects.
const GLASS = new Map(
  THEMES.map((t) => {
    const colors: Palette = {
      ...t.colors,
      // See-through, so inputs, chips and secondary buttons look like glass too.
      backgroundElement: withAlpha(t.colors.backgroundElement, 0.7),
      surfaceSolid: t.colors.backgroundElement,
      glassEdge: t.dark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 255, 255, 0.9)',
      wash: washFor(t.colors),
    };
    return [t.id, { ...t, colors }];
  }),
);

/** The theme on screen now: the one being previewed, else the chosen one, else the device's light/dark. */
export function useActiveTheme(): Omit<Theme, 'colors'> & { colors: Palette } {
  const id = useThemeStore((s) => s.previewId ?? s.themeId);
  const scheme = useColorScheme();
  const fallback = scheme === 'dark' ? 'mulberry_dark' : 'mulberry_light';

  return GLASS.get(id) ?? GLASS.get(fallback)!;
}

export function useTheme() {
  return useActiveTheme().colors;
}
