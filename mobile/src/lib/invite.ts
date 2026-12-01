/**
 * The invite in a scanned QR code: the 40-character token from an invite link, or a 6-digit code.
 * Null for any other QR code.
 */
export function readInvite(scanned: string): string | null {
  const text = scanned.trim();
  if (/^\d{6}$/.test(text)) return text;
  return text.match(/^[a-z][a-z0-9+.-]*:\/\/(?:[^?#]*\/)?invite\/([A-Za-z0-9]{40})\/?(?:[?#].*)?$/i)?.[1] ?? null;
}
