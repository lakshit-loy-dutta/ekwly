import { describe, it, expect, vi } from 'vitest';

vi.mock('./supabase', () => ({
  supabase: {
    from: vi.fn(),
  },
}));

import { computeUserEntitlement, FREE_MONTHLY_AI_SCANS } from './entitlements';

describe('computeUserEntitlement', () => {
  const now = new Date('2026-12-03T12:00:00Z');

  it('returns default free entitlement for null/missing profile', () => {
    const res = computeUserEntitlement(null, now);
    expect(res.isPro).toBe(false);
    expect(res.scansUsed).toBe(0);
    expect(res.scansRemaining).toBe(FREE_MONTHLY_AI_SCANS);
  });

  it('recognizes active Pro expiry and tracks same-month usage', () => {
    const res = computeUserEntitlement(
      {
        pro_expires_at: '2026-12-10T00:00:00Z',
        ai_scans_used: 2,
        last_scan_reset: '2026-12-01T00:00:00Z',
        email: 'pro@ekwly.app',
      },
      now
    );
    expect(res.isPro).toBe(true);
    expect(res.scansUsed).toBe(2);
    expect(res.scansRemaining).toBe(1);
    expect(res.email).toBe('pro@ekwly.app');
  });

  it('treats expired Pro as Free and clamps remaining scans at 0', () => {
    const res = computeUserEntitlement(
      {
        pro_expires_at: '2026-11-30T23:59:59Z',
        ai_scans_used: 5,
        last_scan_reset: '2026-12-02T00:00:00Z',
      },
      now
    );
    expect(res.isPro).toBe(false);
    expect(res.scansUsed).toBe(5);
    expect(res.scansRemaining).toBe(0);
  });

  it('resets monthly free scan quota on UTC calendar month rollover', () => {
    const res = computeUserEntitlement(
      {
        pro_expires_at: null,
        ai_scans_used: 3,
        last_scan_reset: '2026-11-29T23:00:00Z',
      },
      now
    );
    expect(res.scansUsed).toBe(0);
    expect(res.scansRemaining).toBe(FREE_MONTHLY_AI_SCANS);
  });
});
