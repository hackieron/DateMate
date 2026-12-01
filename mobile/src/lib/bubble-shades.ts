import type { ThemeColors } from '@/constants/theme';
import { seeded } from '@/lib/bubble-pack';

/** A ball's three gradient colors, from where the light hits to the rim. */
export type Shade = { light: string; base: string; rim: string };

type Rgb = [number, number, number];

const toRgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const toHex = (rgb: Rgb) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const mix = (a: Rgb, b: Rgb, amount: number) => a.map((v, i) => v + (b[i] - v) * amount) as Rgb;

function luminance(rgb: Rgb) {
  const [r, g, b] = rgb.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string) {
  const [high, low] = [luminance(toRgb(a)), luminance(toRgb(b))].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];

/**
 * `named` balls carry text, `top` is a named one for the most common interest (filled with the
 * theme color), and `blank` ones only fill gaps.
 */
export type BallKind = 'named' | 'top' | 'blank';

type Colors = Pick<ThemeColors, 'backgroundSelected' | 'primary' | 'primaryText' | 'text' | 'textSecondary'>;

/** The colors text on this kind of ball uses. */
export const inksOn = (c: Colors, kind: BallKind) =>
  kind === 'top' ? [c.primaryText] : kind === 'named' ? [c.text, c.textSecondary] : [];

/** What can be behind a ball's text: the lit part, the body, and partway out to the rim. */
export const behindText = (s: Shade) => [s.light, s.base, toHex(mix(toRgb(s.base), toRgb(s.rim), 0.5))];

/**
 * A ball's own brightness and saturation, picked by its key (the same every time) and mixed from
 * the theme's colors. Where text sits on it, the variation and shading are toned down until the
 * text keeps 4.5:1.
 */
export function shadeFor(c: Colors, dark: boolean, key: string, kind: BallKind): Shade {
  // Each from -1 to 1.
  const saturation = seeded(`${key}:saturation`) * 2 - 1;
  const brightness = seeded(`${key}:brightness`) * 2 - 1;
  const start = toRgb(kind === 'top' ? c.primary : c.backgroundSelected);
  const primary = toRgb(c.primary);
  const inks = inksOn(c, kind);

  // The way that moves a ball's color away from its text, so it only gets easier to read.
  const ink = inks.length ? luminance(toRgb(inks[0])) : 0;
  const safe = ink < luminance(start) ? WHITE : BLACK;

  /** With `careful`, brightness and light only go the safe way, and colors only turn grayer. */
  const build = (strength: number, careful: boolean): Shade => {
    const gray = 255 * luminance(start) ** (1 / 2.2);
    let color =
      kind === 'top'
        ? start
        : saturation > 0 && !careful
          ? mix(start, primary, saturation * 0.42 * strength)
          : mix(start, [gray, gray, gray], Math.abs(saturation) * 0.75 * strength);
    const toward = careful ? safe : brightness > 0 ? WHITE : BLACK;
    const reach = kind === 'top' ? 0.14 : dark ? 0.28 : toward === WHITE ? 0.75 : 0.16;
    color = mix(color, toward, Math.abs(brightness) * reach * strength);
    const lit = kind === 'top' ? 0.22 : dark ? 0.12 : 0.7;
    // Dark themes and the filled ball round off into shadow; pale ones into the theme color.
    const edge = kind === 'top' || dark ? BLACK : primary;
    return {
      light: toHex(mix(color, careful ? safe : WHITE, lit * strength)),
      base: toHex(color),
      rim: toHex(mix(color, edge, 0.4 * Math.max(strength, 0.4))),
    };
  };

  const readable = (shade: Shade) => behindText(shade).every((behind) => inks.every((i) => contrast(i, behind) >= 4.5));
  for (const careful of [false, true]) {
    for (const strength of [1, 0.75, 0.5, 0.3]) {
      const shade = build(strength, careful);
      if (readable(shade)) return shade;
    }
  }
  // Almost flat, nudged the safe way until the text reads.
  let color = start;
  let shade: Shade;
  let steps = 0;
  do {
    shade = { light: toHex(color), base: toHex(color), rim: toHex(mix(color, dark || kind === 'top' ? BLACK : primary, 0.12)) };
    color = mix(color, safe, 0.08);
  } while (!readable(shade) && ++steps < 12);
  return shade;
}
