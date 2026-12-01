import makeQr from 'qrcode-generator';
import { View } from 'react-native';

import { QrColors, Radius } from '@/constants/theme';

/** The blank border scanners need around a code, in cells. */
const QUIET = 4;

/** Each row as runs of dark cells, so there are far fewer views than cells. */
function darkRuns(value: string) {
  const qr = makeQr(0, 'M');
  qr.addData(value);
  qr.make();
  const count = qr.getModuleCount();
  const runs: { row: number; col: number; length: number }[] = [];
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (!qr.isDark(row, col)) continue;
      const start = col;
      while (col + 1 < count && qr.isDark(row, col + 1)) col++;
      runs.push({ row, col: start, length: col - start + 1 });
    }
  }
  return { count, runs };
}

/**
 * A QR code drawn with plain views (no native or SVG library). Always dark on white, whatever the
 * theme, so cameras can read it. `size` is the most it may take; cells are whole pixels.
 */
export function QrCode({ value, size = 232, label }: { value: string; size?: number; label: string }) {
  const { count, runs } = darkRuns(value);
  const cell = Math.max(2, Math.floor(size / (count + QUIET * 2)));
  const edge = cell * (count + QUIET * 2);

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={{ alignSelf: 'center', width: edge, height: edge, borderRadius: Radius.md, backgroundColor: QrColors.paper }}>
      {runs.map((r) => (
        <View
          key={`${r.row}-${r.col}`}
          style={{
            position: 'absolute', top: (r.row + QUIET) * cell, left: (r.col + QUIET) * cell,
            width: r.length * cell, height: cell, backgroundColor: QrColors.ink,
          }}
        />
      ))}
    </View>
  );
}
