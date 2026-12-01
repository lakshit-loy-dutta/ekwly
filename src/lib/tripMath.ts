import { mathEngine } from './mathEngine';
import { utils } from './utils';
import type { BalanceParticipant, DatabaseSession, TripGroupingMode, TripMember } from './types';

export interface TripChildMemberRow {
  id: string;
  session_id: string;
  name: string;
  user_id: string | null;
  paid_amount: number;
}

export interface TripChildLedgerRow {
  id: string;
  session_id: string;
  creditor_id: string | null;
  creditor_fallback_name: string | null;
  debtor_id: string | null;
  debtor_fallback_name: string | null;
  amount: number;
  settled: boolean;
}

export interface TripStopSummary {
  session: DatabaseSession;
  stopNumber: number;
  timestamp: string;
  title: string;
  kind: 'bill' | 'quick';
  category: string;
  status: 'draft' | 'locked' | 'archived';
  totalAmount: number;
  payers: { name: string; amount: number }[];
  unsettledAmount: number;
  isFullySettled: boolean;
}

export interface TripTimelineGroup {
  key: string;
  label: string;
  sublabel?: string;
  totalAmount: number;
  stops: TripStopSummary[];
}

export interface TripMemberSummary {
  key: string;
  name: string;
  userId: string | null;
  totalPaid: number;
  fairShare: number;
  netBalance: number;
}

export interface TripConsolidatedTransfer {
  id: string;
  fromKey: string;
  fromName: string;
  fromUserId: string | null;
  toKey: string;
  toName: string;
  toUserId: string | null;
  amount: number;
}

export interface TripAnalyticsSummary {
  totalSpend: number;
  lockedCount: number;
  draftCount: number;
  totalUnsettled: number;
  totalSettled: number;
  memberCount: number;
  averagePerPerson: number;
  stops: TripStopSummary[];
  timelineGroups: TripTimelineGroup[];
  memberSummaries: TripMemberSummary[];
  consolidatedTransfers: TripConsolidatedTransfer[];
}

function partyKey(userId: string | null | undefined, name: string | null | undefined): string {
  if (userId) return `id:${userId}`;
  return `name:${(name || 'guest').trim().toLowerCase()}`;
}

function cleanDisplayName(name: string | null | undefined, fallback: string): string {
  const trimmed = (name || '').trim();
  return trimmed || fallback;
}

function formatDayKey(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return 'unknown';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatDayDisplay(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return 'Undated';
  return d.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function computeTripAnalytics(params: {
  groupingMode: TripGroupingMode;
  tripMembers: TripMember[];
  sessions: DatabaseSession[];
  childMembers: TripChildMemberRow[];
  childLedger: TripChildLedgerRow[];
}): TripAnalyticsSummary {
  const { groupingMode, tripMembers, sessions, childMembers, childLedger } = params;

  const membersBySession = new Map<string, TripChildMemberRow[]>();
  for (const m of childMembers) {
    const arr = membersBySession.get(m.session_id) || [];
    arr.push(m);
    membersBySession.set(m.session_id, arr);
  }

  const ledgerBySession = new Map<string, TripChildLedgerRow[]>();
  for (const l of childLedger) {
    const arr = ledgerBySession.get(l.session_id) || [];
    arr.push(l);
    ledgerBySession.set(l.session_id, arr);
  }

  // Chronological order (oldest -> newest) so Stop 1, Day 1 make natural timeline sense
  const orderedSessions = [...sessions].sort((a, b) => {
    const ta = new Date(a.expense_at || a.created_at).getTime();
    const tb = new Date(b.expense_at || b.created_at).getTime();
    return ta - tb;
  });

  // Seed member accounting map with persistent trip crew roster
  const memberStats = new Map<
    string,
    { name: string; userId: string | null; paid: number; ledgerDeltaAll: number }
  >();

  const ensureMemberStat = (userId: string | null, rawName: string | null, fallback: string) => {
    const key = partyKey(userId, rawName);
    const name = cleanDisplayName(rawName, fallback);
    const existing = memberStats.get(key);
    if (existing) {
      if (!existing.userId && userId) existing.userId = userId;
      return existing;
    }
    const created = { name, userId: userId || null, paid: 0, ledgerDeltaAll: 0 };
    memberStats.set(key, created);
    return created;
  };

  for (const tm of tripMembers) {
    ensureMemberStat(tm.user_id, tm.name, 'Guest');
  }

  // Unsettled balance accumulator for consolidated minimum transfers
  const unsettledByKey = new Map<
    string,
    { name: string; userId: string | null; balance: number }
  >();
  const addUnsettled = (userId: string | null, rawName: string | null, delta: number) => {
    const key = partyKey(userId, rawName);
    const name = cleanDisplayName(rawName, 'Guest');
    const existing = unsettledByKey.get(key);
    if (existing) {
      existing.balance = utils.round2(existing.balance + delta);
    } else {
      unsettledByKey.set(key, { name, userId: userId || null, balance: utils.round2(delta) });
    }
  };

  let totalSpend = 0;
  let lockedCount = 0;
  let draftCount = 0;
  let totalUnsettledRaw = 0;
  let totalSettledRaw = 0;

  const stops: TripStopSummary[] = orderedSessions.map((session, idx) => {
    const sMembers = membersBySession.get(session.id) || [];
    const sLedger = ledgerBySession.get(session.id) || [];
    const payers = sMembers
      .filter((m) => Number(m.paid_amount || 0) > 0.01)
      .map((m) => ({ name: m.name, amount: utils.round2(Number(m.paid_amount || 0)) }));

    const sessionTotal = utils.round2(payers.reduce((sum, p) => sum + p.amount, 0));
    const unsettledAmt = utils.round2(
      sLedger.filter((l) => !l.settled).reduce((sum, l) => sum + Number(l.amount || 0), 0)
    );
    const settledAmt = utils.round2(
      sLedger.filter((l) => l.settled).reduce((sum, l) => sum + Number(l.amount || 0), 0)
    );

    if (session.status === 'locked') {
      lockedCount += 1;
      totalSpend = utils.round2(totalSpend + sessionTotal);
      totalUnsettledRaw = utils.round2(totalUnsettledRaw + unsettledAmt);
      totalSettledRaw = utils.round2(totalSettledRaw + settledAmt);

      for (const m of sMembers) {
        const stat = ensureMemberStat(m.user_id, m.name, 'Guest');
        stat.paid = utils.round2(stat.paid + Number(m.paid_amount || 0));
      }

      for (const l of sLedger) {
        const amt = Number(l.amount || 0);
        if (amt <= 0) continue;
        const cred = ensureMemberStat(l.creditor_id, l.creditor_fallback_name, 'Host');
        const debt = ensureMemberStat(l.debtor_id, l.debtor_fallback_name, 'Guest');
        cred.ledgerDeltaAll = utils.round2(cred.ledgerDeltaAll + amt);
        debt.ledgerDeltaAll = utils.round2(debt.ledgerDeltaAll - amt);

        if (!l.settled) {
          addUnsettled(l.creditor_id, l.creditor_fallback_name, amt);
          addUnsettled(l.debtor_id, l.debtor_fallback_name, -amt);
        }
      }
    } else if (session.status === 'draft') {
      draftCount += 1;
    }

    const timestamp = session.expense_at || session.created_at;
    const kind = session.session_kind === 'quick' ? 'quick' : 'bill';
    const title =
      (session.name || session.venue_name || '').trim() ||
      (kind === 'quick' ? 'Quick expense' : `Venue bill #${idx + 1}`);

    return {
      session,
      stopNumber: idx + 1,
      timestamp,
      title,
      kind,
      category: session.expense_category || (kind === 'bill' ? 'food' : 'other'),
      status: session.status,
      totalAmount: sessionTotal,
      payers,
      unsettledAmount: unsettledAmt,
      isFullySettled: session.status === 'locked' && unsettledAmt <= 0.01,
    };
  });

  // Member contribution breakdown: fairShare = paid - (creditorSum - debtorSum)
  const memberSummaries: TripMemberSummary[] = Array.from(memberStats.entries())
    .map(([key, stat]) => {
      const fairShare = Math.max(0, utils.round2(stat.paid - stat.ledgerDeltaAll));
      const netBalance = utils.round2(stat.paid - fairShare);
      return {
        key,
        name: stat.name,
        userId: stat.userId,
        totalPaid: utils.round2(stat.paid),
        fairShare,
        netBalance,
      };
    })
    .sort((a, b) => b.totalPaid - a.totalPaid || b.fairShare - a.fairShare);

  // Greedy minimum transfers across unsettled balances in this trip
  const balanceEntries: BalanceParticipant[] = Array.from(unsettledByKey.entries()).map(
    ([key, val]) => ({
      key,
      name: val.name,
      userId: val.userId,
      balance: val.balance,
    })
  );
  const minimized = mathEngine.minimizeBalances(balanceEntries, 0.05);
  const consolidatedTransfers: TripConsolidatedTransfer[] = minimized.map((t) => ({
    id: `${t.fromKey}__${t.toKey}`,
    fromKey: t.fromKey,
    fromName: t.fromName,
    fromUserId: t.fromUserId,
    toKey: t.toKey,
    toName: t.toName,
    toUserId: t.toUserId,
    amount: t.amount,
  }));

  // Group stops: Day-grouped for Multi-Day Trips vs Continuous midnight-safe stop list for Outings
  let timelineGroups: TripTimelineGroup[] = [];
  if (groupingMode === 'continuous') {
    if (stops.length > 0) {
      timelineGroups = [
        {
          key: 'continuous',
          label: `All stops (${stops.length})`,
          sublabel: 'Continuous timeline · no midnight split',
          totalAmount: totalSpend,
          stops,
        },
      ];
    }
  } else {
    const byDayMap = new Map<string, TripStopSummary[]>();
    for (const stop of stops) {
      const dk = formatDayKey(stop.timestamp);
      const arr = byDayMap.get(dk) || [];
      arr.push(stop);
      byDayMap.set(dk, arr);
    }
    const dayKeys = Array.from(byDayMap.keys()).sort();
    timelineGroups = dayKeys.map((dk, dayIdx) => {
      const dayStops = byDayMap.get(dk) || [];
      const dayTotal = utils.round2(
        dayStops.filter((s) => s.status === 'locked').reduce((sum, s) => sum + s.totalAmount, 0)
      );
      return {
        key: dk,
        label: `Day ${dayIdx + 1} · ${formatDayDisplay(dayStops[0].timestamp)}`,
        totalAmount: dayTotal,
        stops: dayStops,
      };
    });
  }

  const activeCount = Math.max(1, memberSummaries.length);

  return {
    totalSpend,
    lockedCount,
    draftCount,
    totalUnsettled: utils.round2(consolidatedTransfers.reduce((sum, t) => sum + t.amount, 0)),
    totalSettled: totalSettledRaw,
    memberCount: memberSummaries.length,
    averagePerPerson: totalSpend > 0 ? utils.round2(totalSpend / activeCount) : 0,
    stops,
    timelineGroups,
    memberSummaries,
    consolidatedTransfers,
  };
}

/**
 * Splits a total amount evenly across N participants while conserving the exact paisa
 * (any 1-paisa remainder is absorbed by the last participant).
 */
export function splitAmountEqually(totalAmount: number, count: number): number[] {
  if (count <= 0 || !Number.isFinite(totalAmount) || totalAmount <= 0) return [];
  const base = Math.floor((totalAmount / count) * 100) / 100;
  let allocated = 0;
  const result: number[] = [];
  for (let i = 0; i < count; i++) {
    if (i === count - 1) {
      result.push(utils.round2(totalAmount - allocated));
    } else {
      allocated = utils.round2(allocated + base);
      result.push(base);
    }
  }
  return result;
}
