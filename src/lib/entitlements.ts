import { useState, useEffect, useCallback } from 'react';
import { supabase } from './supabase';
import { swrCache } from './swrCache';

export const FREE_MONTHLY_AI_SCANS = 3;

export interface RawEntitlementProfile {
  ai_scans_used?: number | null;
  last_scan_reset?: string | null;
  pro_expires_at?: string | null;
  email?: string | null;
}

export interface UserEntitlement {
  isPro: boolean;
  proExpiresAt: string | null;
  scansUsed: number;
  scansRemaining: number;
  email: string;
}

const DEFAULT_ENTITLEMENT: UserEntitlement = {
  isPro: false,
  proExpiresAt: null,
  scansUsed: 0,
  scansRemaining: FREE_MONTHLY_AI_SCANS,
  email: '',
};

export function computeUserEntitlement(
  profile: RawEntitlementProfile | null | undefined,
  now: Date = new Date()
): UserEntitlement {
  if (!profile) return { ...DEFAULT_ENTITLEMENT };

  const exp = profile.pro_expires_at || null;
  const isPro = Boolean(exp && new Date(exp) > now);
  const lastReset = new Date(profile.last_scan_reset || 0);
  const monthRolledOver =
    now.getUTCFullYear() > lastReset.getUTCFullYear() ||
    now.getUTCMonth() > lastReset.getUTCMonth();

  const scansUsed = monthRolledOver ? 0 : Math.max(0, Number(profile.ai_scans_used || 0));
  const scansRemaining = Math.max(0, FREE_MONTHLY_AI_SCANS - scansUsed);

  return {
    isPro,
    proExpiresAt: exp,
    scansUsed,
    scansRemaining,
    email: profile.email || '',
  };
}

export async function fetchUserEntitlement(
  userId: string,
  forceRefresh = false
): Promise<UserEntitlement> {
  const cacheKey = `entitlement_${userId}`;
  if (!forceRefresh) {
    const cached = swrCache.get<UserEntitlement>(cacheKey);
    if (cached) return cached;
  }

  const { data } = await supabase
    .from('profiles')
    .select('ai_scans_used, last_scan_reset, pro_expires_at, email')
    .eq('id', userId)
    .maybeSingle();

  const entitlement = computeUserEntitlement(data);
  swrCache.set(cacheKey, entitlement);
  return entitlement;
}

export function invalidateUserEntitlement(userId?: string | null): void {
  if (userId) {
    swrCache.invalidate(`entitlement_${userId}`);
  } else {
    swrCache.invalidate('entitlement_');
  }
}

export function useUserEntitlement(userId: string | null | undefined) {
  const cacheKey = userId ? `entitlement_${userId}` : null;
  const [entitlement, setEntitlement] = useState<UserEntitlement>(() =>
    cacheKey ? swrCache.get<UserEntitlement>(cacheKey) || DEFAULT_ENTITLEMENT : DEFAULT_ENTITLEMENT
  );

  const refresh = useCallback(async () => {
    if (!userId) return;
    const next = await fetchUserEntitlement(userId, true);
    setEntitlement(next);
  }, [userId]);

  useEffect(() => {
    if (!userId) {
      setEntitlement(DEFAULT_ENTITLEMENT);
      return;
    }
    let active = true;
    fetchUserEntitlement(userId).then((next) => {
      if (active) setEntitlement(next);
    });
    return () => {
      active = false;
    };
  }, [userId]);

  return { ...entitlement, refresh };
}
