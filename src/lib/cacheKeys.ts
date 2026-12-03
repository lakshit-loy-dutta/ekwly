import { swrCache } from './swrCache';

export const cacheKeys = {
  home: (userId?: string | null) => `home_v2_${userId || 'guest'}`,
  ledger: (userId?: string | null) => `ledger_${userId || 'guest'}`,
  friends: (userId?: string | null) => `friends_v2_${userId || 'guest'}`,
  profile: (userId?: string | null) => `profile_v2_${userId || 'guest'}`,
  insights: (userId: string | null | undefined, timeframe: string) =>
    `insights_v2_${userId || 'guest'}_${timeframe}`,
  entitlement: (userId: string) => `entitlement_${userId}`,
  squads: (userId?: string | null) => `squads_v1_${userId || 'guest'}`,
};

export const invalidateCache = {
  home: () => swrCache.invalidate('home_v2_'),
  ledger: () => swrCache.invalidate('ledger_'),
  friends: () => swrCache.invalidate('friends_v2_'),
  profile: () => swrCache.invalidate('profile_v2_'),
  insights: () => {
    swrCache.invalidate('insights_v2_');
    swrCache.invalidate('analytics_');
  },
  entitlement: (userId?: string | null) =>
    swrCache.invalidate(userId ? `entitlement_${userId}` : 'entitlement_'),
  squads: (userId?: string | null) =>
    swrCache.invalidate(userId ? `squads_v1_${userId}` : 'squads_v1_'),
  afterFinancialChange: () => {
    swrCache.invalidate('home_v2_');
    swrCache.invalidate('ledger_');
    swrCache.invalidate('insights_v2_');
    swrCache.invalidate('friends_v2_');
  },
};
