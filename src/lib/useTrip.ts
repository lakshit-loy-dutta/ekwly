import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { supabase } from './supabase';
import { invalidateCache } from './cacheKeys';
import { getGroupMeta } from './groupMeta';
import { generateRoomId, storage } from './storage';
import { showToast } from './utils';
import { triggerSuccessPulse } from '../components/ui/SuccessPulse';
import { computeTripAnalytics, type TripChildLedgerRow, type TripChildMemberRow } from './tripMath';
import type {
  DatabaseSession,
  DatabaseTrip,
  ExpenseCategory,
  QuickExpenseParty,
  TripGroupingMode,
  TripMember,
} from './types';

export function useTrip(tripId: string | null) {
  const [isLoading, setIsLoading] = useState(true);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [trip, setTrip] = useState<DatabaseTrip | null>(null);
  const [tripMembers, setTripMembers] = useState<TripMember[]>([]);
  const [sessions, setSessions] = useState<DatabaseSession[]>([]);
  const [childMembers, setChildMembers] = useState<TripChildMemberRow[]>([]);
  const [childLedger, setChildLedger] = useState<TripChildLedgerRow[]>([]);
  const [upiMap, setUpiMap] = useState<Record<string, string>>({});
  const [isRealtimeActive, setIsRealtimeActive] = useState(false);

  const fetchSeqRef = useRef(0);
  const tripRef = useRef<DatabaseTrip | null>(null);
  tripRef.current = trip;

  const enableRealtime = useCallback(() => {
    if (!tripId) return;
    storage.setTripMultiplayer(tripId);
    setIsRealtimeActive(true);
  }, [tripId]);

  useEffect(() => {
    if (!tripId || typeof window === 'undefined') return;
    const onEnable = (e: Event) => {
      const custom = e as CustomEvent<{ tripId?: string }>;
      if (!custom.detail?.tripId || custom.detail.tripId === tripId) {
        enableRealtime();
      }
    };
    window.addEventListener('ekwly:enable-trip-realtime', onEnable);
    return () => window.removeEventListener('ekwly:enable-trip-realtime', onEnable);
  }, [tripId, enableRealtime]);

  // Auto-escalate to live Realtime whenever any linked non-host friend is added to the crew
  useEffect(() => {
    if (!tripId || isRealtimeActive) return;
    const hostId = trip?.host_id || null;
    const hasOtherLinkedUser = tripMembers.some(
      (m) =>
        Boolean(m.user_id) &&
        ((hostId && m.user_id !== hostId) || (currentUserId && m.user_id !== currentUserId))
    );
    const isGuestView = Boolean(hostId && currentUserId && hostId !== currentUserId);
    if (hasOtherLinkedUser || isGuestView) {
      enableRealtime();
    }
  }, [tripId, isRealtimeActive, trip?.host_id, tripMembers, currentUserId, enableRealtime]);

  const fetchTripData = useCallback(
    async (isBackground = false) => {
      if (!tripId) {
        setIsLoading(false);
        return;
      }
      const reqId = ++fetchSeqRef.current;
      if (!isBackground) setIsLoading(true);

      const [authRes, tripRes, membersRes, sessionsRes] = await Promise.all([
        supabase.auth.getSession(),
        supabase.from('trips').select('*').eq('id', tripId).maybeSingle(),
        supabase
          .from('trip_members')
          .select('*')
          .eq('trip_id', tripId)
          .order('created_at', { ascending: true }),
        supabase
          .from('sessions')
          .select(
            'id, name, venue_name, host_id, status, created_at, trip_id, session_kind, expense_category, expense_at, round_off_override'
          )
          .eq('trip_id', tripId)
          .order('expense_at', { ascending: true }),
      ]);

      if (reqId !== fetchSeqRef.current) return;

      const activeUid = authRes.data.session?.user?.id || null;
      setCurrentUserId(activeUid);

      const loadedTrip = (tripRes.data as DatabaseTrip | null) || null;
      const loadedCrew = (membersRes.data || []) as TripMember[];
      const loadedSessions = (sessionsRes.data || []) as DatabaseSession[];

      setTrip(loadedTrip);
      setTripMembers(loadedCrew);
      setSessions(loadedSessions);

      if (loadedTrip && activeUid) {
        const isSharedLocally = storage.isTripMultiplayer(tripId);
        const isNotHost = loadedTrip.host_id !== activeUid;
        const hasMultipleUsers =
          loadedCrew.filter((m) => Boolean(m.user_id)).length > 1 ||
          loadedCrew.some((m) => m.user_id && m.user_id !== loadedTrip.host_id);
        if (isSharedLocally || isNotHost || hasMultipleUsers) {
          setIsRealtimeActive(true);
        }
      }

      const sessionIds = loadedSessions.map((s) => s.id);
      let loadedChildMembers: TripChildMemberRow[] = [];
      let loadedChildLedger: TripChildLedgerRow[] = [];

      if (sessionIds.length > 0) {
        const [cmRes, clRes] = await Promise.all([
          supabase
            .from('members')
            .select('id, session_id, name, user_id, paid_amount')
            .in('session_id', sessionIds),
          supabase
            .from('ledger')
            .select(
              'id, session_id, creditor_id, creditor_fallback_name, debtor_id, debtor_fallback_name, amount, settled'
            )
            .in('session_id', sessionIds),
        ]);

        if (reqId !== fetchSeqRef.current) return;

        loadedChildMembers = ((cmRes.data || []) as Array<Record<string, unknown>>).map((m) => ({
          id: String(m.id),
          session_id: String(m.session_id),
          name: String(m.name || 'Guest'),
          user_id: (m.user_id as string | null) || null,
          paid_amount: Number(m.paid_amount || 0),
        }));

        loadedChildLedger = ((clRes.data || []) as Array<Record<string, unknown>>).map((l) => ({
          id: String(l.id),
          session_id: String(l.session_id),
          creditor_id: (l.creditor_id as string | null) || null,
          creditor_fallback_name: (l.creditor_fallback_name as string | null) || null,
          debtor_id: (l.debtor_id as string | null) || null,
          debtor_fallback_name: (l.debtor_fallback_name as string | null) || null,
          amount: Number(l.amount || 0),
          settled: Boolean(l.settled),
        }));
      }

      setChildMembers(loadedChildMembers);
      setChildLedger(loadedChildLedger);

      const relatedUserIds = Array.from(
        new Set(
          [
            ...loadedCrew.map((m) => m.user_id),
            ...loadedChildLedger.map((l) => l.creditor_id),
            ...loadedChildLedger.map((l) => l.debtor_id),
          ].filter((id): id is string => Boolean(id))
        )
      );

      if (relatedUserIds.length > 0) {
        const { data: profiles } = await supabase.rpc('get_related_profiles', {
          p_user_ids: relatedUserIds,
        });
        if (reqId !== fetchSeqRef.current) return;
        const nextUpi: Record<string, string> = {};
        ((profiles || []) as { id: string; upi_id: string | null }[]).forEach((p) => {
          if (p.upi_id) nextUpi[`id:${p.id}`] = p.upi_id;
        });
        setUpiMap((prev) => ({ ...prev, ...nextUpi }));
      }

      if (!isBackground) setIsLoading(false);
    },
    [tripId]
  );

  useEffect(() => {
    void fetchTripData(false);
    return () => {
      fetchSeqRef.current += 1;
    };
  }, [fetchTripData]);

  // Lazy auto-escalating Realtime with DELETE detection & channel recovery
  useEffect(() => {
    if (!tripId || !isRealtimeActive) return;
    let isInitial = true;
    let recoveryTimer: number | null = null;

    const channel = supabase
      .channel(`trip-${tripId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'trips', filter: `id=eq.${tripId}` },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const noun = getGroupMeta(tripRef.current?.grouping_mode).singularLower;
            showToast(`This ${noun} was deleted by the host.`, 'default');
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('ekwly:trip-deleted', { detail: { tripId } }));
            }
            return;
          }
          void fetchTripData(true);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'trip_members', filter: `trip_id=eq.${tripId}` },
        () => {
          void fetchTripData(true);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'sessions', filter: `trip_id=eq.${tripId}` },
        () => {
          void fetchTripData(true);
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          if (isInitial) {
            isInitial = false;
          } else {
            void fetchTripData(true);
          }
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          if (recoveryTimer !== null) window.clearTimeout(recoveryTimer);
          recoveryTimer = window.setTimeout(() => {
            if (navigator.onLine) void fetchTripData(true);
          }, 2500);
        }
      });

    return () => {
      if (recoveryTimer !== null) window.clearTimeout(recoveryTimer);
      supabase.removeChannel(channel);
    };
  }, [tripId, isRealtimeActive, fetchTripData]);

  const isHost = Boolean(trip && currentUserId && trip.host_id === currentUserId);

  const analytics = useMemo(
    () =>
      computeTripAnalytics({
        groupingMode: trip?.grouping_mode || 'by_day',
        tripMembers,
        sessions,
        childMembers,
        childLedger,
      }),
    [trip?.grouping_mode, tripMembers, sessions, childMembers, childLedger]
  );

  const addCrewMember = useCallback(
    async (name: string, userId?: string | null) => {
      if (!tripId) return;
      const trimmed = name.trim();
      if (!trimmed) return;
      if (
        tripMembers.some(
          (m) => (userId && m.user_id === userId) || m.name.toLowerCase() === trimmed.toLowerCase()
        )
      ) {
        showToast(`${trimmed} is already in this crew.`, 'default');
        return;
      }
      const { error } = await supabase.from('trip_members').insert({
        trip_id: tripId,
        name: trimmed,
        user_id: userId || null,
      });
      if (error) {
        showToast(error.message || 'Could not add crew member.', 'error');
        return;
      }
      await fetchTripData(true);
    },
    [tripId, tripMembers, fetchTripData]
  );

  const removeCrewMember = useCallback(async (memberId: string) => {
    const { error } = await supabase.from('trip_members').delete().eq('id', memberId);
    if (error) {
      showToast(error.message || 'Could not remove crew member.', 'error');
      return;
    }
    setTripMembers((prev) => prev.filter((m) => m.id !== memberId));
  }, []);

  const addQuickExpense = useCallback(
    async (params: {
      title: string;
      category: ExpenseCategory;
      expenseAt: string;
      payers: QuickExpenseParty[];
      shares: QuickExpenseParty[];
    }) => {
      if (!tripId) return false;
      const newSessionId = `qe-${generateRoomId()}`;
      const { error } = await supabase.rpc('add_trip_quick_expense', {
        p_trip_id: tripId,
        p_session_id: newSessionId,
        p_title: params.title.trim(),
        p_category: params.category,
        p_expense_at: params.expenseAt,
        p_payers: params.payers,
        p_shares: params.shares,
      });
      if (error) {
        showToast(error.message || 'Could not save expense.', 'error');
        return false;
      }
      invalidateCache.afterFinancialChange();
      await fetchTripData(true);
      showToast(`Added "${params.title.trim()}".`, 'success');
      return true;
    },
    [tripId, fetchTripData]
  );

  const deleteStop = useCallback(
    async (sessionId: string) => {
      const { error } = await supabase.from('sessions').delete().eq('id', sessionId);
      if (error) {
        showToast(error.message || 'Could not delete expense.', 'error');
        return;
      }
      invalidateCache.afterFinancialChange();
      await fetchTripData(true);
      showToast('Expense deleted.', 'success');
    },
    [fetchTripData]
  );

  const unlinkBillFromTrip = useCallback(
    async (sessionId: string) => {
      const noun = getGroupMeta(tripRef.current?.grouping_mode).singularLower;
      const { error } = await supabase.rpc('link_session_to_trip', {
        p_session_id: sessionId,
        p_trip_id: null,
      });
      if (error) {
        showToast(error.message || `Could not remove bill from ${noun}.`, 'error');
        return;
      }
      invalidateCache.afterFinancialChange();
      await fetchTripData(true);
      showToast('Bill moved back to standalone bills.', 'default');
    },
    [fetchTripData]
  );

  const linkBillToTrip = useCallback(
    async (sessionId: string) => {
      if (!tripId) return;
      const noun = getGroupMeta(tripRef.current?.grouping_mode).singularLower;
      const { error } = await supabase.rpc('link_session_to_trip', {
        p_session_id: sessionId,
        p_trip_id: tripId,
      });
      if (error) {
        showToast(error.message || 'Could not link bill.', 'error');
        return;
      }
      invalidateCache.afterFinancialChange();
      await fetchTripData(true);
      showToast(`Bill added to ${noun}.`, 'success');
    },
    [tripId, fetchTripData]
  );

  const settlePair = useCallback(
    async (params: {
      partyAId: string | null;
      partyAName: string;
      partyBId: string | null;
      partyBName: string;
    }) => {
      if (!tripId) return;
      const { error } = await supabase.rpc('settle_trip_ledger', {
        p_trip_id: tripId,
        p_party_a_id: params.partyAId,
        p_party_a_name: params.partyAName,
        p_party_b_id: params.partyBId,
        p_party_b_name: params.partyBName,
      });
      if (error) {
        showToast(error.message || 'Could not settle transfer.', 'error');
        return;
      }
      invalidateCache.afterFinancialChange();
      await fetchTripData(true);
      triggerSuccessPulse('Transfer settled');
      showToast(`Settled ${params.partyBName} → ${params.partyAName}.`, 'success');
    },
    [tripId, fetchTripData]
  );

  const settleEntireTrip = useCallback(async () => {
    if (!tripId) return;
    const meta = getGroupMeta(tripRef.current?.grouping_mode);
    const { error } = await supabase.rpc('settle_trip_ledger', {
      p_trip_id: tripId,
    });
    if (error) {
      showToast(error.message || `Could not settle ${meta.singularLower}.`, 'error');
      return;
    }
    invalidateCache.afterFinancialChange();
    await fetchTripData(true);
    triggerSuccessPulse(`${meta.singular} settled`);
    showToast(`All transfers in this ${meta.singularLower} marked settled.`, 'success');
  }, [tripId, fetchTripData]);

  const updateTripSettings = useCallback(
    async (updates: { name?: string; grouping_mode?: TripGroupingMode }) => {
      if (!tripId) return;
      const { error } = await supabase.from('trips').update(updates).eq('id', tripId);
      if (error) {
        showToast(error.message || 'Could not update workspace settings.', 'error');
        return;
      }
      setTrip((prev) => (prev ? { ...prev, ...updates } : prev));
      invalidateCache.home();
    },
    [tripId]
  );

  const deleteTrip = useCallback(async () => {
    if (!tripId) return false;
    const meta = getGroupMeta(tripRef.current?.grouping_mode);
    const { error } = await supabase.from('trips').delete().eq('id', tripId);
    if (error) {
      showToast(error.message || `Could not delete ${meta.singularLower}.`, 'error');
      return false;
    }
    invalidateCache.afterFinancialChange();
    showToast(`${meta.singular} deleted (individual bills kept safely in history).`, 'success');
    return true;
  }, [tripId]);

  const setManualUpi = useCallback((partyKeyStr: string, upi: string) => {
    setUpiMap((prev) => ({ ...prev, [partyKeyStr]: upi }));
  }, []);

  return {
    isLoading,
    currentUserId,
    isHost,
    trip,
    tripMembers,
    sessions,
    upiMap,
    isRealtimeActive,
    enableRealtime,
    analytics,
    actions: {
      refresh: () => fetchTripData(true),
      addCrewMember,
      removeCrewMember,
      addQuickExpense,
      deleteStop,
      unlinkBillFromTrip,
      linkBillToTrip,
      settlePair,
      settleEntireTrip,
      updateTripSettings,
      deleteTrip,
      setManualUpi,
    },
  };
}
