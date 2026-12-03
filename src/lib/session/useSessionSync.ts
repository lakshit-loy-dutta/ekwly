import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '../supabase';
import { processOfflineQueue } from './offlineQueue';
import { storage } from '../storage';
import { showToast, utils } from '../utils';
import type { BillItem, SessionLedgerRow, TaxPreset } from '../types';
import type { DBMember, DBClaim, SessionRules } from '../useSession';

function mapDbItemToBillItem(dbItem: Record<string, unknown>): BillItem {
  const qty = Number(dbItem.qty);
  const price = Number(dbItem.price);
  const rawDiscType = dbItem.discount_type;
  return {
    id: String(dbItem.id || ''),
    name: String(dbItem.name || ''),
    qty,
    unitPrice: price,
    applySC: dbItem.apply_sc !== false,
    applyDiscount: dbItem.apply_discount !== false,
    discountType: rawDiscType === 'percentage' || rawDiscType === 'flat' ? rawDiscType : 'none',
    discountValue: Number(dbItem.discount_value || 0),
    taxPresetId: typeof dbItem.tax_preset_id === 'string' ? dbItem.tax_preset_id : '',
    taxRate: 0,
    totalBase: qty * price,
  };
}

function mapDbSessionRules(sessionRow: Record<string, unknown>): SessionRules {
  const rawMode = sessionRow.discount_mode === 'pre-tax' ? 'pre-tax' : 'post-tax';
  const rawType =
    sessionRow.discount_type === 'percentage' || sessionRow.discount_type === 'flat'
      ? sessionRow.discount_type
      : 'none';
  const rawVal = sessionRow.discount_value?.toString() || '';
  const rawPostType =
    sessionRow.post_tax_discount_type === 'percentage' ||
    sessionRow.post_tax_discount_type === 'flat'
      ? sessionRow.post_tax_discount_type
      : 'none';
  const rawPostVal =
    sessionRow.post_tax_discount_value && Number(sessionRow.post_tax_discount_value) > 0
      ? sessionRow.post_tax_discount_value.toString()
      : '';
  return {
    venueName: typeof sessionRow.venue_name === 'string' ? sessionRow.venue_name : '',
    isScApplicable: Boolean(sessionRow.is_sc_applicable),
    serviceChargeRate: utils.normalizeScRate(
      sessionRow.service_charge_rate as number | string | null | undefined
    ),
    scTaxPresetId:
      typeof sessionRow.sc_tax_preset_id === 'string' ? sessionRow.sc_tax_preset_id : 'inherit',
    discountType: rawType,
    discountValue: rawVal,
    discountMode: rawMode,
    postTaxDiscountType: rawPostType,
    postTaxDiscountValue: rawPostVal,
    roundOffOverride:
      sessionRow.round_off_override !== null && sessionRow.round_off_override !== undefined
        ? Number(sessionRow.round_off_override)
        : null,
  };
}

function mapDbLedgerRow(row: Record<string, unknown>): SessionLedgerRow {
  const creditorName = String(row.creditor_fallback_name ?? row.creditor_name ?? 'Host');
  const debtorName = String(row.debtor_fallback_name ?? row.debtor_name ?? 'Guest');
  return {
    id: String(row.id || ''),
    session_id: typeof row.session_id === 'string' ? row.session_id : undefined,
    creditor_id: (row.creditor_id as string | null) ?? null,
    creditor_fallback_name: creditorName,
    creditor_name: creditorName,
    debtor_id: (row.debtor_id as string | null) ?? null,
    debtor_fallback_name: debtorName,
    debtor_name: debtorName,
    amount: Number(row.amount || 0),
    settled: Boolean(row.settled),
    created_at: typeof row.created_at === 'string' ? row.created_at : undefined,
  };
}

export function useSessionSync(sessionId: string | null) {
  const [isLoading, setIsLoading] = useState(true);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [sessionStatus, setSessionStatus] = useState<'draft' | 'locked' | 'archived'>('draft');
  const [isRealtimeActive, setIsRealtimeActive] = useState(false);
  const [sessionRules, setSessionRules] = useState<SessionRules>({
    venueName: '',
    isScApplicable: false,
    serviceChargeRate: 0,
    scTaxPresetId: 'inherit',
    discountType: 'none',
    discountValue: '',
    discountMode: 'pre-tax',
    postTaxDiscountType: 'none',
    postTaxDiscountValue: '',
    roundOffOverride: null,
  });
  const [taxPresets, setTaxPresets] = useState<TaxPreset[]>([]);
  const [items, setItems] = useState<BillItem[]>([]);
  const [members, setMembers] = useState<DBMember[]>([]);
  const [hostId, setHostId] = useState<string | null>(null);
  const [claims, setClaims] = useState<DBClaim[]>([]);
  const [ledger, setLedger] = useState<SessionLedgerRow[]>([]);

  const fetchSeqRef = useRef(0);
  const lastWakeFetchRef = useRef<number>(0);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (active) setCurrentUserId(data.session?.user?.id || null);
    });
    return () => {
      active = false;
    };
  }, []);

  const enableRealtime = useCallback(() => {
    if (!sessionId) return;
    storage.setSessionMultiplayer(sessionId);
    setIsRealtimeActive(true);
  }, [sessionId]);

  useEffect(() => {
    if (!sessionId || typeof window === 'undefined') return;
    const onEnableEvent = (e: Event) => {
      const custom = e as CustomEvent<{ sessionId?: string }>;
      if (!custom.detail?.sessionId || custom.detail.sessionId === sessionId) {
        enableRealtime();
      }
    };
    window.addEventListener('ekwly:enable-realtime', onEnableEvent);
    return () => window.removeEventListener('ekwly:enable-realtime', onEnableEvent);
  }, [sessionId, enableRealtime]);

  // Auto-escalate to live Realtime whenever any linked non-host friend is seated at the table
  useEffect(() => {
    if (!sessionId || isRealtimeActive) return;
    const hasOtherLinkedUser = members.some(
      (m) =>
        Boolean(m.user_id) &&
        ((hostId && m.user_id !== hostId) || (currentUserId && m.user_id !== currentUserId))
    );
    const isGuestView = Boolean(hostId && currentUserId && hostId !== currentUserId);
    if (hasOtherLinkedUser || isGuestView) {
      enableRealtime();
    }
  }, [sessionId, isRealtimeActive, members, hostId, currentUserId, enableRealtime]);

  const fetchSessionData = useCallback(
    async (isBackground = false) => {
      if (!sessionId) return;
      const reqId = ++fetchSeqRef.current;
      if (!isBackground) setIsLoading(true);

      const [itemsRes, membersRes, claimsRes, sessionRes, ledgerRes, taxRes, authRes] =
        await Promise.all([
          supabase.from('items').select('*').eq('session_id', sessionId),
          supabase.from('members').select('*').eq('session_id', sessionId),
          supabase.from('claims').select('*').eq('session_id', sessionId),
          supabase.from('sessions').select('*').eq('id', sessionId).maybeSingle(),
          supabase.from('ledger').select('*').eq('session_id', sessionId),
          supabase.from('tax_presets').select('*').eq('session_id', sessionId),
          supabase.auth.getSession(),
        ]);

      // Discard stale out-of-order responses
      if (reqId !== fetchSeqRef.current) return;

      const activeUid = authRes.data.session?.user?.id || null;
      if (activeUid) setCurrentUserId(activeUid);

      if (sessionRes.data) {
        setSessionStatus(sessionRes.data.status);
        setHostId(sessionRes.data.host_id);
        setSessionRules(mapDbSessionRules(sessionRes.data));
      }
      if (taxRes.data) {
        setTaxPresets(
          (taxRes.data as Record<string, unknown>[]).map((t) => ({
            id: String(t.id || ''),
            name: String(t.name || ''),
            rate: Number(t.rate),
            split: Boolean(t.split),
          }))
        );
      }
      if (itemsRes.data) {
        setItems(itemsRes.data.map(mapDbItemToBillItem));
      }
      if (membersRes.data) {
        const mappedMembers = membersRes.data.map((m) => ({
          ...m,
          paid_amount: Number(m.paid_amount || 0),
        }));
        setMembers(mappedMembers);

        const isShared = storage.isSessionMultiplayer(sessionId);
        const isGuestJoining =
          Boolean(sessionRes.data?.host_id && activeUid && sessionRes.data.host_id !== activeUid) ||
          (!sessionRes.data?.host_id && !storage.isSessionHostFlag(sessionId));
        const hasMultipleLinkedUsers =
          mappedMembers.filter((m) => Boolean(m.user_id)).length > 1 ||
          mappedMembers.some((m) => m.user_id && m.user_id !== sessionRes.data?.host_id);
        if (isShared || isGuestJoining || hasMultipleLinkedUsers) {
          setIsRealtimeActive(true);
        }
      }
      if (claimsRes.data) setClaims(claimsRes.data);
      if (ledgerRes.data) {
        setLedger((ledgerRes.data as Record<string, unknown>[]).map(mapDbLedgerRow));
      }
      if (!isBackground) setIsLoading(false);
    },
    [sessionId]
  );

  useEffect(() => {
    if (!sessionId) {
      setIsLoading(false);
      return;
    }
    void fetchSessionData(false);

    const handleWakeUp = async (force = false) => {
      const now = Date.now();
      if (!force && now - lastWakeFetchRef.current < 10_000) return;
      lastWakeFetchRef.current = now;
      if (navigator.onLine) {
        await processOfflineQueue();
      }
      await fetchSessionData(true);
    };
    const onFocus = () => {
      void handleWakeUp(false);
    };
    const onOnline = () => {
      void handleWakeUp(true);
    };
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onOnline);
    };
  }, [sessionId, fetchSessionData]);

  useEffect(() => {
    if (!sessionId || !isRealtimeActive) return;
    let isInitialSubscription = true;
    let recoveryTimer: number | null = null;

    const channel = supabase
      .channel(`session-${sessionId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'sessions', filter: `id=eq.${sessionId}` },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            showToast('This bill was deleted by the host.', 'default');
            if (typeof window !== 'undefined') {
              window.dispatchEvent(
                new CustomEvent('ekwly:session-deleted', { detail: { sessionId } })
              );
            }
            return;
          }
          if (payload.eventType === 'UPDATE' && payload.new) {
            setSessionStatus(payload.new.status);
            setHostId(payload.new.host_id);
            setSessionRules(mapDbSessionRules(payload.new));
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'tax_presets',
          filter: `session_id=eq.${sessionId}`,
        },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            setTaxPresets((prev) =>
              prev.some((t) => t.id === payload.new.id)
                ? prev
                : [
                    ...prev,
                    {
                      id: payload.new.id,
                      name: payload.new.name,
                      rate: Number(payload.new.rate),
                      split: payload.new.split,
                    },
                  ]
            );
          }
          if (payload.eventType === 'DELETE') {
            setTaxPresets((prev) => prev.filter((t) => t.id !== payload.old.id));
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'ledger', filter: `session_id=eq.${sessionId}` },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const mapped = mapDbLedgerRow(payload.new as Record<string, unknown>);
            setLedger((prev) => (prev.some((l) => l.id === mapped.id) ? prev : [...prev, mapped]));
          }
          if (payload.eventType === 'UPDATE') {
            const mapped = mapDbLedgerRow(payload.new as Record<string, unknown>);
            setLedger((prev) => prev.map((l) => (l.id === mapped.id ? mapped : l)));
          }
          if (payload.eventType === 'DELETE') {
            setLedger((prev) => prev.filter((l) => l.id !== payload.old.id));
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'items', filter: `session_id=eq.${sessionId}` },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const newItem = mapDbItemToBillItem(payload.new);
            setItems((prev) => (prev.some((i) => i.id === newItem.id) ? prev : [...prev, newItem]));
          }
          if (payload.eventType === 'DELETE') {
            setItems((prev) => prev.filter((i) => i.id !== payload.old.id));
          }
          if (payload.eventType === 'UPDATE') {
            const upItem = mapDbItemToBillItem(payload.new);
            setItems((prev) => prev.map((i) => (i.id === upItem.id ? upItem : i)));
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'members', filter: `session_id=eq.${sessionId}` },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            setMembers((prev) =>
              prev.some((m) => m.id === payload.new.id)
                ? prev
                : [
                    ...prev,
                    {
                      ...(payload.new as DBMember),
                      paid_amount: Number(payload.new.paid_amount || 0),
                    },
                  ]
            );
          }
          if (payload.eventType === 'UPDATE') {
            setMembers((prev) =>
              prev.map((m) =>
                m.id === payload.new.id
                  ? {
                      ...m,
                      name: payload.new.name ?? m.name,
                      user_id: payload.new.user_id ?? m.user_id,
                      paid_amount: Number(payload.new.paid_amount || 0),
                    }
                  : m
              )
            );
          }
          if (payload.eventType === 'DELETE') {
            setMembers((prev) => prev.filter((m) => m.id !== payload.old.id));
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'claims', filter: `session_id=eq.${sessionId}` },
        (payload) => {
          if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            const newClaim = payload.new as DBClaim;
            setClaims((prev) => {
              const exists = prev.some(
                (c) => c.item_id === newClaim.item_id && c.member_id === newClaim.member_id
              );
              if (exists) {
                return prev.map((c) =>
                  c.item_id === newClaim.item_id && c.member_id === newClaim.member_id
                    ? newClaim
                    : c
                );
              }
              return [...prev, newClaim];
            });
          }
          if (payload.eventType === 'DELETE') {
            setClaims((prev) =>
              prev.filter(
                (c) => !(c.item_id === payload.old.item_id && c.member_id === payload.old.member_id)
              )
            );
          }
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          if (isInitialSubscription) {
            isInitialSubscription = false;
          } else {
            void fetchSessionData(true);
          }
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          if (recoveryTimer !== null) window.clearTimeout(recoveryTimer);
          recoveryTimer = window.setTimeout(() => {
            if (navigator.onLine) void fetchSessionData(true);
          }, 2500);
        }
      });

    return () => {
      if (recoveryTimer !== null) window.clearTimeout(recoveryTimer);
      supabase.removeChannel(channel);
    };
  }, [sessionId, isRealtimeActive, fetchSessionData]);

  return {
    isLoading,
    isRealtimeActive,
    enableRealtime,
    currentUserId,
    sessionStatus,
    setSessionStatus,
    sessionRules,
    setSessionRules,
    taxPresets,
    setTaxPresets,
    items,
    setItems,
    members,
    setMembers,
    hostId,
    claims,
    setClaims,
    ledger,
    setLedger,
  };
}
