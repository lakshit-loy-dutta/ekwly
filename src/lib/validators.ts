export const UPI_ID_REGEX = /^[\w.-]+@[\w.-]+$/i;
export const HANDLE_REGEX = /^[a-z0-9_.]{3,24}$/;

export function normalizeUpiId(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidUpiId(raw: string): boolean {
  return UPI_ID_REGEX.test(normalizeUpiId(raw));
}

export function normalizeHandle(raw: string): string {
  return raw.trim().replace(/^@+/, '').toLowerCase();
}

export function sanitizeHandleInput(raw: string): string {
  return raw
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9_.]/g, '')
    .slice(0, 24);
}

export function isValidHandle(raw: string): boolean {
  return HANDLE_REGEX.test(normalizeHandle(raw));
}

export function escapeIlikePattern(raw: string): string {
  return raw.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export type ParsedEkwlyQr =
  | { type: 'session'; sessionId: string; pin: string | null }
  | { type: 'trip'; tripId: string; pin: string | null }
  | { type: 'friend'; friendId: string; token: string | null };

export function parseEkwlyInviteQr(scannedText: string): ParsedEkwlyQr | null {
  const trimmed = (scannedText || '').trim();
  if (!trimmed) return null;
  try {
    const parsedUrl = new URL(trimmed);
    const sId = parsedUrl.searchParams.get('s')?.trim();
    const tId = parsedUrl.searchParams.get('t')?.trim();
    const pin = parsedUrl.searchParams.get('p')?.trim() || null;
    const friendId = parsedUrl.searchParams.get('add_friend')?.trim();
    const token = parsedUrl.searchParams.get('k')?.trim() || null;

    if (sId) return { type: 'session', sessionId: sId, pin };
    if (tId) return { type: 'trip', tripId: tId, pin };
    if (friendId) return { type: 'friend', friendId, token };
    return null;
  } catch {
    return null;
  }
}
