import { Capacitor } from '@capacitor/core';
import type { GlobalLedgerRow, NettedBalanceRow, SavedSquad, FriendDossierStats } from './types';
const LIVE_WEB_BASE = 'https://lakshit-loy-dutta.github.io/ekwly';
const SQUADS_STORAGE_PREFIX = 'ekwly_squads_';
export type ParsedEkwlyQr =
  | { type: 'session'; sessionId: string; pin: string | null }
  | { type: 'trip'; tripId: string; pin: string | null }
  | { type: 'friend'; friendId: string };

export const utils = {
  round2: (num: number) => Math.round((num + Number.EPSILON) * 100) / 100,

  formatMoney: (num: number) => `₹${num.toFixed(2)}`,

  generateId: () => crypto.randomUUID(),

  parseQty: (val: string | number | undefined): number => {
    if (!val) return 0;
    if (typeof val === 'number') {
      return Number.isFinite(val) && val > 0 ? val : 0;
    }
    const str = String(val).trim();
    if (!str) return 0;

    // Handle simple fractions ("1/2", "1/3") and mixed fractions ("1 1/2", "2 3/4")
    if (str.includes('/')) {
      const spaceParts = str.split(' ').filter((part) => part.length > 0);
      if (spaceParts.length === 2 && spaceParts[1].includes('/')) {
        const whole = parseFloat(spaceParts[0]);
        const [numStr, denStr] = spaceParts[1].split('/');
        const num = parseFloat(numStr);
        const den = parseFloat(denStr);
        if (!isNaN(whole) && !isNaN(num) && !isNaN(den) && den !== 0) {
          const total = whole + num / den;
          return Number.isFinite(total) && total > 0 ? total : 0;
        }
      } else if (spaceParts.length === 1) {
        const [numStr, denStr] = spaceParts[0].split('/');
        const num = parseFloat(numStr);
        const den = parseFloat(denStr);
        if (!isNaN(num) && !isNaN(den) && den !== 0) {
          const total = num / den;
          return Number.isFinite(total) && total > 0 ? total : 0;
        }
      }
    }

    const parsed = parseFloat(str);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  },

  getFractionString: (qty: number, dividers: number): string => {
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(dividers) || dividers <= 0) {
      return '';
    }
    let n = Math.round(qty * 10000);
    let d = Math.round(dividers * 10000);
    const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
    const divisor = gcd(n, d);
    n /= divisor;
    d /= divisor;
    if (d === 1) return `${n}`;
    if (n > d) {
      const whole = Math.floor(n / d);
      const rem = n % d;
      return `${whole} ${rem}/${d}`;
    }
    return `${n}/${d}`;
  },

  resolvePath: (subpath: string) => {
    const rawBase = import.meta.env.BASE_URL || '/';
    const base = rawBase.endsWith('/') ? rawBase.slice(0, -1) : rawBase;
    const clean = subpath.startsWith('/') ? subpath.slice(1) : subpath;
    return `${base}/${clean}`;
  },

  openLegalPage: async (
    slug: 'privacy' | 'terms' | 'refunds' | 'delete-account'
  ): Promise<void> => {
    if (Capacitor.isNativePlatform()) {
      const liveUrl = `${LIVE_WEB_BASE}/${slug}`;
      try {
        const { Browser } = await import('@capacitor/browser');
        await Browser.open({ url: liveUrl, presentationStyle: 'popover' });
        return;
      } catch {
        window.open(liveUrl, '_blank', 'noopener,noreferrer');
        return;
      }
    }
    window.location.href = utils.resolvePath(slug);
  },

  normalizeScRate: (raw: number | string | null | undefined): number => {
    const num = Number(raw || 0);
    if (!Number.isFinite(num) || num <= 0) return 0;
    return num >= 0.5 ? num / 100 : num;
  },

  parseEkwlyQr: (rawText: string): ParsedEkwlyQr | null => {
    const trimmed = String(rawText || '').trim();
    if (!trimmed) return null;
    let params: URLSearchParams;
    try {
      params = new URL(trimmed).searchParams;
    } catch {
      const query = trimmed.includes('?') ? trimmed.split('?')[1] : trimmed;
      params = new URLSearchParams(query);
    }
    const friendId = params.get('add_friend')?.trim();
    if (friendId) return { type: 'friend', friendId };
    const tripId = params.get('t')?.trim();
    if (tripId) return { type: 'trip', tripId, pin: params.get('p')?.trim() || null };
    const sessionId = params.get('s')?.trim();
    if (sessionId) return { type: 'session', sessionId, pin: params.get('p')?.trim() || null };
    return null;
  },

  getSplitNames: (name: string) => {
    const base = name.trim();
    if (/GST/i.test(base)) {
      return {
        cgst: base.replace(/GST/i, 'CGST'),
        sgst: base.replace(/GST/i, 'SGST'),
      };
    }
    return { cgst: `${base} (CGST)`, sgst: `${base} (SGST)` };
  },

  haptic: (style: 'light' | 'medium' | 'heavy' = 'light') => {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(style === 'heavy' ? 25 : style === 'medium' ? 14 : 7);
      } catch {
        // Ignore on unsupported browsers
      }
    }
  },

  buildUpiUrl: (params: {
    upiId: string;
    payeeName: string;
    amount: number;
    note?: string;
  }): string => {
    const cleanUpi = params.upiId.trim();
    const cleanAmt = utils.round2(params.amount).toFixed(2);
    const encodedName = encodeURIComponent(params.payeeName.trim() || 'Ekwly User');
    let url = `upi://pay?pa=${encodeURIComponent(cleanUpi)}&pn=${encodedName}&am=${cleanAmt}&cu=INR`;
    if (params.note && params.note.trim()) {
      url += `&tn=${encodeURIComponent(params.note.trim())}`;
    }
    return url;
  },

  buildWhatsAppReminderUrl: (params: {
    debtorName: string;
    creditorName: string;
    amount: number;
    venueName?: string;
    upiId?: string | null;
    isReminder?: boolean;
  }) => {
    const formattedAmt = `₹${params.amount.toFixed(2)}`;
    const contextStr = params.venueName ? ` at *${params.venueName}*` : '';

    let message: string;
    if (params.isReminder) {
      message = `Hi ${params.debtorName}, friendly reminder regarding your pending balance of *${formattedAmt}*${contextStr} owed to ${params.creditorName} on Ekwly.`;
    } else {
      message = `Hi ${params.debtorName}, here is the bill split${contextStr} on Ekwly. Your exact share is *${formattedAmt}* (payable to ${params.creditorName}).`;
    }

    if (params.upiId) {
      const upiLink = utils.buildUpiUrl({
        upiId: params.upiId,
        payeeName: params.creditorName,
        amount: params.amount,
        note: params.venueName ? `Ekwly: ${params.venueName}` : 'Ekwly Split',
      });
      message += `\n\nSettle instantly via UPI (${params.upiId}):\n${upiLink}`;
    }
    return `https://wa.me/?text=${encodeURIComponent(message)}`;
  },

  netBilateralBalances: (
    owedToMeRows: GlobalLedgerRow[],
    iOweRows: GlobalLedgerRow[]
  ): {
    netOwedToMe: NettedBalanceRow[];
    netIOwe: NettedBalanceRow[];
    zeroedCounterparties: NettedBalanceRow[];
    totalOwedToMe: number;
    totalIOwe: number;
  } => {
    const map = new Map<
      string,
      {
        counterpartyKey: string;
        counterpartyId: string | null;
        counterpartyName: string;
        selfName: string;
        grossOwedToMe: number;
        grossIOwe: number;
      }
    >();

    const getKey = (id: string | null, name: string) =>
      id ? `id:${id}` : `name:${(name || 'guest').trim().toLowerCase()}`;

    for (const row of owedToMeRows) {
      const amt = Number(row.total_owed || 0);
      if (amt <= 0) continue;
      const key = getKey(row.debtor_id, row.debtor_name);
      const existing = map.get(key);
      if (existing) {
        existing.grossOwedToMe = utils.round2(existing.grossOwedToMe + amt);
        if (!existing.counterpartyId && row.debtor_id) existing.counterpartyId = row.debtor_id;
      } else {
        map.set(key, {
          counterpartyKey: key,
          counterpartyId: row.debtor_id || null,
          counterpartyName: (row.debtor_name || 'Guest').trim(),
          selfName: (row.creditor_name || 'Me').trim(),
          grossOwedToMe: utils.round2(amt),
          grossIOwe: 0,
        });
      }
    }

    for (const row of iOweRows) {
      const amt = Number(row.total_owed || 0);
      if (amt <= 0) continue;
      const key = getKey(row.creditor_id, row.creditor_name);
      const existing = map.get(key);
      if (existing) {
        existing.grossIOwe = utils.round2(existing.grossIOwe + amt);
        if (!existing.counterpartyId && row.creditor_id) existing.counterpartyId = row.creditor_id;
      } else {
        map.set(key, {
          counterpartyKey: key,
          counterpartyId: row.creditor_id || null,
          counterpartyName: (row.creditor_name || 'Guest').trim(),
          selfName: (row.debtor_name || 'Me').trim(),
          grossOwedToMe: 0,
          grossIOwe: utils.round2(amt),
        });
      }
    }

    const netOwedToMe: NettedBalanceRow[] = [];
    const netIOwe: NettedBalanceRow[] = [];
    const zeroedCounterparties: NettedBalanceRow[] = [];

    for (const entry of map.values()) {
      const diff = utils.round2(entry.grossOwedToMe - entry.grossIOwe);
      const hasOpposing = entry.grossOwedToMe > 0 && entry.grossIOwe > 0;

      if (diff > 0.01) {
        netOwedToMe.push({
          ...entry,
          direction: 'owed_to_me',
          netAmount: diff,
          hasOpposing,
        });
      } else if (diff < -0.01) {
        netIOwe.push({
          ...entry,
          direction: 'i_owe',
          netAmount: Math.abs(diff),
          hasOpposing,
        });
      } else if (hasOpposing) {
        zeroedCounterparties.push({
          ...entry,
          direction: 'owed_to_me',
          netAmount: 0,
          hasOpposing: true,
        });
      }
    }

    netOwedToMe.sort((a, b) => b.netAmount - a.netAmount);
    netIOwe.sort((a, b) => b.netAmount - a.netAmount);

    const totalOwedToMe = utils.round2(netOwedToMe.reduce((sum, item) => sum + item.netAmount, 0));
    const totalIOwe = utils.round2(netIOwe.reduce((sum, item) => sum + item.netAmount, 0));

    return {
      netOwedToMe,
      netIOwe,
      zeroedCounterparties,
      totalOwedToMe,
      totalIOwe,
    };
  },

  getSavedSquads: (userId?: string | null): SavedSquad[] => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(`${SQUADS_STORAGE_PREFIX}${userId || 'guest'}`);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },

  saveSquads: (userId: string | null | undefined, squads: SavedSquad[]): void => {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(`${SQUADS_STORAGE_PREFIX}${userId || 'guest'}`, JSON.stringify(squads));
    } catch {
      // Ignore storage quota errors
    }
  },

  computeFriendDossierStats: (
    sessions: {
      id: string;
      name: string | null;
      venue_name: string | null;
      created_at: string;
    }[]
  ): FriendDossierStats => {
    const uniqueMap = new Map<
      string,
      { id: string; name: string | null; venue_name: string | null; created_at: string }
    >();
    for (const s of sessions) {
      if (s && s.id && !uniqueMap.has(s.id)) {
        uniqueMap.set(s.id, s);
      }
    }

    const deduped = Array.from(uniqueMap.values()).sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );

    const venueCounts = new Map<string, { display: string; count: number }>();
    for (const s of deduped) {
      const rawVenue = (s.venue_name || s.name || '').trim();
      if (!rawVenue || /^splitwise/i.test(rawVenue)) continue;
      const key = rawVenue.toLowerCase();
      const existing = venueCounts.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        venueCounts.set(key, { display: rawVenue, count: 1 });
      }
    }

    let favoriteVenue: string | null = null;
    let maxVisits = 0;
    for (const v of venueCounts.values()) {
      if (v.count > maxVisits) {
        maxVisits = v.count;
        favoriteVenue = v.display;
      }
    }

    const recentSessions = deduped.slice(0, 3).map((s) => ({
      id: s.id,
      title: (s.venue_name || s.name || 'Dining Session').trim(),
      created_at: s.created_at,
    }));

    return {
      sharedSessionCount: deduped.length,
      favoriteVenue,
      recentSessions,
    };
  },
};

export const showToast = (message: string, type: 'default' | 'error' | 'success' = 'default') => {
  if (typeof document === 'undefined') return;
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.setAttribute('role', 'status');
    container.setAttribute('aria-live', 'polite');
    container.style.cssText =
      'position: fixed; bottom: calc(96px + env(safe-area-inset-bottom, 0px)); left: 50%; transform: translateX(-50%); z-index: 99999; display: flex; flex-direction: column; gap: 8px; width: 90%; max-width: 400px; pointer-events: none;';
    document.body.appendChild(container);
  }

  const toast = document.createElement('div');
  const bg = type === 'error' ? '#DF1B41' : type === 'success' ? '#10B981' : 'var(--bg-surface)';
  const fg = type === 'default' ? 'var(--text-main)' : '#FFFFFF';
  const border = type === 'default' ? '1px solid var(--border)' : 'none';

  toast.style.cssText = `background: ${bg}; color: ${fg}; border: ${border}; padding: 13px 18px; border-radius: 14px; font-weight: 700; font-size: 0.85rem; box-shadow: 0 12px 28px rgba(0,0,0,0.28); text-align: center; opacity: 0; transform: translateY(16px); transition: opacity 0.22s ease, transform 0.22s cubic-bezier(0.22, 1, 0.36, 1); pointer-events: auto;`;
  toast.textContent = message;

  container.appendChild(toast);

  requestAnimationFrame(() => {
    toast.style.opacity = '1';
    toast.style.transform = 'translateY(0)';
  });

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(10px)';
    setTimeout(() => toast.remove(), 260);
  }, 3000);
};
