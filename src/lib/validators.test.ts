import { describe, it, expect } from 'vitest';
import {
  escapeIlikePattern,
  isValidHandle,
  isValidUpiId,
  normalizeHandle,
  parseEkwlyInviteQr,
  sanitizeHandleInput,
} from './validators';
import { generatePin, generateRoomId, generateTripId } from './storage';

describe('validators & CSPRNG generators', () => {
  it('validates Indian UPI VPAs accurately', () => {
    expect(isValidUpiId('rahul@okhdfcbank')).toBe(true);
    expect(isValidUpiId('  USER.Name-1@ybl  ')).toBe(true);
    expect(isValidUpiId('not-a-upi')).toBe(false);
    expect(isValidUpiId('@okaxis')).toBe(false);
    expect(isValidUpiId('rahul@')).toBe(false);
  });

  it('normalizes, sanitizes, and validates @username handles', () => {
    expect(normalizeHandle('@@Rahul.Sharma ')).toBe('rahul.sharma');
    expect(sanitizeHandleInput('@Rahul Sharma!#99')).toBe('rahulsharma99');
    expect(isValidHandle('ab')).toBe(false);
    expect(isValidHandle('rahul.k_98')).toBe(true);
    expect(isValidHandle('a'.repeat(25))).toBe(false);
  });

  it('escapes Postgres ILIKE wildcards', () => {
    expect(escapeIlikePattern('100%_off\\test')).toBe('100\\%\\_off\\\\test');
  });

  it('parses session, trip, and token-protected friend invite QRs', () => {
    expect(
      parseEkwlyInviteQr('https://lakshit-loy-dutta.github.io/ekwly/?s=ab12cd34&p=4821')
    ).toEqual({
      type: 'session',
      sessionId: 'ab12cd34',
      pin: '4821',
    });

    expect(
      parseEkwlyInviteQr('https://lakshit-loy-dutta.github.io/ekwly/?t=tr-99aa88bb&p=1122')
    ).toEqual({
      type: 'trip',
      tripId: 'tr-99aa88bb',
      pin: '1122',
    });

    expect(
      parseEkwlyInviteQr(
        'https://lakshit-loy-dutta.github.io/ekwly/?add_friend=11111111-2222-3333-4444-555555555555&k=abcdef123456789012'
      )
    ).toEqual({
      type: 'friend',
      friendId: '11111111-2222-3333-4444-555555555555',
      token: 'abcdef123456789012',
    });

    expect(parseEkwlyInviteQr('not a url')).toBeNull();
  });

  it('generates CSPRNG room IDs, trip IDs, and 4-digit PINs', () => {
    const r1 = generateRoomId();
    const r2 = generateRoomId();
    expect(r1).toHaveLength(8);
    expect(r1).not.toBe(r2);

    const t1 = generateTripId();
    expect(t1.startsWith('tr-')).toBe(true);
    expect(t1).toHaveLength(11);

    for (let i = 0; i < 20; i++) {
      const pin = generatePin(4);
      expect(pin).toMatch(/^\d{4}$/);
      expect(Number(pin)).toBeGreaterThanOrEqual(1000);
      expect(Number(pin)).toBeLessThanOrEqual(9999);
    }
  });
});
