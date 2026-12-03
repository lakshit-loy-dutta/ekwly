import type { SavedSquad, SquadMember } from './types';

const ID_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'; // Ambiguity-free lowercase alphanumeric

function randomChars(length: number): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += ID_ALPHABET[bytes[i] % ID_ALPHABET.length];
  }
  return out;
}

/** Cryptographically random non-timestamp room ID (8 chars, ~40 bits entropy) */
export function generateRoomId(): string {
  return randomChars(8);
}

/** Cryptographically random group (Hangout / Vacation) ID */
export function generateTripId(): string {
  return `tr-${randomChars(8)}`;
}

/** Cryptographically random Splitwise migration session ID */
export function generateMigrationId(): string {
  return `sw-${randomChars(8)}`;
}

/** Cryptographically random numeric PIN (defaults to 4 digits: 1000–9999) */
export function generatePin(digits = 4): string {
  const safeDigits = Math.max(4, Math.min(8, Math.floor(digits)));
  const min = Math.pow(10, safeDigits - 1);
  const span = 9 * min;
  const maxUnbiased = Math.floor(0xffffffff / span) * span;
  const buf = new Uint32Array(1);
  let val: number;
  do {
    crypto.getRandomValues(buf);
    val = buf[0];
  } while (val >= maxUnbiased);
  return String(min + (val % span));
}

function safeGet(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota / private mode failures
  }
}

function safeRemove(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore storage failures
  }
}

function safeGetJson<T>(key: string, fallback: T): T {
  const raw = safeGet(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export const storage = {
  // Session state
  getSessionPin: (id: string) => safeGet(`ekwly_pin_${id}`) || '',
  setSessionPin: (id: string, pin: string) => safeSet(`ekwly_pin_${id}`, pin),

  isSessionHostFlag: (id: string) => safeGet(`ekwly_host_${id}`) === 'true',
  setSessionHostFlag: (id: string) => safeSet(`ekwly_host_${id}`, 'true'),

  isSessionMultiplayer: (id: string) => safeGet(`ekwly_multiplayer_${id}`) === 'true',
  setSessionMultiplayer: (id: string) => safeSet(`ekwly_multiplayer_${id}`, 'true'),

  takePendingSquad: (sessionId: string): SquadMember[] | null => {
    const key = `ekwly_pending_squad_${sessionId}`;
    const parsed = safeGetJson<SquadMember[] | null>(key, null);
    if (parsed !== null) safeRemove(key);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
  },
  setPendingSquad: (sessionId: string, members: SquadMember[]) =>
    safeSet(`ekwly_pending_squad_${sessionId}`, JSON.stringify(members)),

  // Group (Hangout / Vacation) state
  getTripPin: (id: string) => safeGet(`ekwly_trip_pin_${id}`) || '',
  setTripPin: (id: string, pin: string) => safeSet(`ekwly_trip_pin_${id}`, pin),

  isTripHostFlag: (id: string) => safeGet(`ekwly_trip_host_${id}`) === 'true',
  setTripHostFlag: (id: string) => safeSet(`ekwly_trip_host_${id}`, 'true'),

  isTripMultiplayer: (id: string) => safeGet(`ekwly_trip_multiplayer_${id}`) === 'true',
  setTripMultiplayer: (id: string) => safeSet(`ekwly_trip_multiplayer_${id}`, 'true'),

  // Onboarding, tour & OTA
  isOnboarded: (userId: string) => safeGet(`ekwly_onboarded_${userId}`) === 'true',
  markOnboarded: (userId: string) => safeSet(`ekwly_onboarded_${userId}`, 'true'),

  isTourCompleted: () => safeGet('ekwly_tour_completed_v1') === 'true',
  markTourCompleted: () => safeSet('ekwly_tour_completed_v1', 'true'),

  getOtaSha: () => safeGet('ekwly_ota_installed_sha'),
  setOtaSha: (sha: string) => safeSet('ekwly_ota_installed_sha', sha),
  clearOtaSha: () => safeRemove('ekwly_ota_installed_sha'),

  getOtaNativeBuild: () => Number(safeGet('ekwly_ota_native_build') || '0'),
  setOtaNativeBuild: (build: number) => safeSet('ekwly_ota_native_build', String(build)),

  // Legacy local folders & local Saved Squads (used for guest mode & 1-time cloud migration)
  getLegacyTrips: <T>(userId?: string | null): T[] =>
    safeGetJson<T[]>(`ekwly_trips_${userId || 'guest'}`, []),
  setLegacyTrips: <T>(userId: string | null | undefined, folders: T[]) => {
    const key = `ekwly_trips_${userId || 'guest'}`;
    if (folders.length === 0) safeRemove(key);
    else safeSet(key, JSON.stringify(folders));
  },

  getLocalSquads: (userId?: string | null): SavedSquad[] =>
    safeGetJson<SavedSquad[]>(`ekwly_squads_${userId || 'guest'}`, []),
  setLocalSquads: (userId: string | null | undefined, squads: SavedSquad[]) => {
    const key = `ekwly_squads_${userId || 'guest'}`;
    if (squads.length === 0) safeRemove(key);
    else safeSet(key, JSON.stringify(squads));
  },
  clearLocalSquads: (userId?: string | null) => safeRemove(`ekwly_squads_${userId || 'guest'}`),

  clearAllEkwlyData: () => {
    if (typeof window === 'undefined') return;
    try {
      Object.keys(localStorage)
        .filter((k) => k.startsWith('ekwly_'))
        .forEach((k) => localStorage.removeItem(k));
    } catch {
      // Ignore storage failures
    }
  },
};
