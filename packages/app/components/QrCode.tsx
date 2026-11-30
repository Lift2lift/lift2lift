import qrcode from 'qrcode-generator';
import { useMemo } from 'react';
import { Modal, Platform, Text, useWindowDimensions, View } from 'react-native';
import { useTheme } from '../lib/theme';
import { Button } from './ui';

/** Blank modules around the code. Scanners need four. */
const QUIET = 4;
// Always dark on white, in light and dark mode: phone cameras read that most reliably.
const DARK = '#13213A';
const LIGHT = '#FFFFFF';

/** The code's modules, row by row: true is dark. Medium error correction, so a scuffed poster still scans. */
function matrix(value: string): boolean[][] {
  const qr = qrcode(0, 'M');
  qr.addData(value);
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => qr.isDark(r, c)));
}

/** Each row as runs of the same color, so a code is a few hundred views instead of a thousand. */
function runs(row: boolean[]): { dark: boolean; length: number }[] {
  const out: { dark: boolean; length: number }[] = [];
  for (const dark of row) {
    const last = out[out.length - 1];
    if (last && last.dark === dark) last.length += 1;
    else out.push({ dark, length: 1 });
  }
  return out;
}

/**
 * A QR code drawn with plain views (no image, no native module), so it is sharp at any size on the web and
 * on iPhone. `size` is the most room it may take; it draws at the largest whole-pixel module that fits.
 */
export function QrCode({ value, size, label }: { value: string; size: number; label: string }) {
  const rows = useMemo(() => matrix(value).map(runs), [value]);
  const cell = Math.max(1, Math.floor(size / (rows.length + QUIET * 2)));
  const pad = cell * QUIET;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={{ backgroundColor: LIGHT, padding: pad, borderRadius: Math.min(12, pad), alignSelf: 'center' }}
    >
      {rows.map((row, r) => (
        <View key={r} style={{ flexDirection: 'row', height: cell }}>
          {row.map((run, i) => (
            <View key={i} style={{ width: run.length * cell, height: cell, backgroundColor: run.dark ? DARK : LIGHT }} />
          ))}
        </View>
      ))}
    </View>
  );
}

/**
 * Web only: downloads the code as a PNG for a poster or a slide, with the title and a line under it.
 * Returns false where there's no page to download from (iPhone).
 */
export function saveQrImage(value: string, fileName: string, title: string, caption: string): boolean {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return false;
  const m = matrix(value);
  const cell = Math.max(8, Math.floor(1000 / (m.length + QUIET * 2)));
  const side = cell * (m.length + QUIET * 2);
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side + 170;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  ctx.fillStyle = LIGHT;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = DARK;
  m.forEach((row, r) =>
    row.forEach((dark, c) => {
      if (dark) ctx.fillRect((c + QUIET) * cell, (r + QUIET) * cell, cell, cell);
    }),
  );
  ctx.textAlign = 'center';
  ctx.font = '900 56px system-ui, -apple-system, "Segoe UI", sans-serif';
  ctx.fillText(title.toUpperCase(), side / 2, side + 50, side - 80);
  ctx.font = '500 34px system-ui, -apple-system, "Segoe UI", sans-serif';
  ctx.fillStyle = '#586A82';
  ctx.fillText(caption, side / 2, side + 110, side - 80);
  const a = document.createElement('a');
  a.href = canvas.toDataURL('image/png');
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  return true;
}

/** The code big enough to scan across a table: an admin holds this up at a meeting. */
export function QrModal({
  visible,
  onClose,
  value,
  title,
  caption,
  footnote,
  onSave,
}: {
  visible: boolean;
  onClose: () => void;
  value: string;
  title: string;
  /** Under the code, e.g. "Scan with your phone camera to join". */
  caption: string;
  /** Small print, e.g. the typed code. */
  footnote?: string;
  /** Shown as "Save image" when given (the web). */
  onSave?: () => void;
}) {
  const t = useTheme();
  const { width, height } = useWindowDimensions();
  // Leaves room for the title, the lines under the code and the buttons on a short phone.
  const size = Math.max(160, Math.min(320, width - 88, height - 380));
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: 'rgba(7,13,24,0.6)', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
        <View accessibilityViewIsModal style={{ width: '100%', maxWidth: 420, backgroundColor: t.surface, borderRadius: 18, padding: 22, gap: 14 }}>
          <Text accessibilityRole="header" style={{ color: t.ink, fontSize: 24, fontWeight: '900', textTransform: 'uppercase', textAlign: 'center' }}>
            {title}
          </Text>
          {visible ? <QrCode value={value} size={size} label={`QR code. ${caption}`} /> : null}
          <View style={{ gap: 4 }}>
            <Text style={{ color: t.ink, fontSize: 15, lineHeight: 21, fontWeight: '700', textAlign: 'center' }}>{caption}</Text>
            {footnote ? <Text style={{ color: t.muted, fontSize: 13, lineHeight: 19, textAlign: 'center' }}>{footnote}</Text> : null}
          </View>
          {onSave ? <Button title="Save image" variant="ghost" onPress={onSave} /> : null}
          <Button title="Done" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}
