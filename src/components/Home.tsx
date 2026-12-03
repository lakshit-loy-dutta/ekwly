import { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Compass,
  Receipt,
  Search,
  UserPlus,
  Users,
  Zap,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { swrCache } from '../lib/swrCache';
import { useUserEntitlement } from '../lib/entitlements';
import { showToast, utils } from '../lib/utils';
import type {
  DatabaseSession,
  DatabaseTrip,
  GlobalLedgerRow,
  NettedBalanceRow,
  SavedSquad,
  TripGroupingMode,
} from '../lib/types';
import ConfirmSheet from './ui/ConfirmSheet';
import BrandLoader from './ui/BrandLoader';
import BalanceSummaryCard from './home/BalanceSummaryCard';
import SessionListRow from './home/SessionListRow';
import TripsSection from './home/TripsSection';
import type { LocalTripFolder } from './home/CreateTripSheet';
import type { SocialActivityItem } from './Friends';

interface CachedHomeData {
  recentSessions: DatabaseSession[];
  trips: DatabaseTrip[];
  owedToMe: number;
  iOwe: number;
  topPendingCreditors: NettedBalanceRow[];
  incomingRequestCount: number;
  recentActivity: SocialActivityItem[];
}

interface Props {
  onJoinSession: (sessionId: string, pin: string) => void;
  onOpenTrip: (tripId: string, pin?: string | null) => void;
  onOpenCreateTrip: (mode?: TripGroupingMode) => void;
  onLaunchSquadSession?: (squad: SavedSquad) => void;
  onViewLedger: () => void;
  onOpenFriends: (tab?: 'friends' | 'requests' | 'squads') => void;
  onPendingCountChange?: (count: number) => void;
  onOpenProPlans?: () => void;
  onRequireSignIn?: () => void;
  user: SupabaseUser | null;
}

export default function Home({
  onJoinSession,
  onOpenTrip,
  onOpenCreateTrip,
  onLaunchSquadSession,
  onViewLedger,
  onOpenFriends,
  onPendingCountChange,
  onOpenProPlans,
  onRequireSignIn,
  user,
}: Props) {
  const cacheKey = `home_v2_${user?.id || 'guest'}`;
  const cached = swrCache.get<CachedHomeData>(cacheKey);
  const entitlement = useUserEntitlement(user && !user.is_anonymous ? user.id : null);

  const [recentSessions, setRecentSessions] = useState<DatabaseSession[]>(
    cached?.recentSessions || []
  );
  const [trips, setTrips] = useState<DatabaseTrip[]>(cached?.trips || []);
  const [owedToMe, setOwedToMe] = useState(cached?.owedToMe || 0);
  const [iOwe, setIOwe] = useState(cached?.iOwe || 0);
  const [topPending, setTopPending] = useState<NettedBalanceRow[]>(
    cached?.topPendingCreditors || []
  );
  const [incomingRequestCount, setIncomingRequestCount] = useState(
    cached?.incomingRequestCount || 0
  );
  const [recentActivity, setRecentActivity] = useState<SocialActivityItem[]>(
    cached?.recentActivity || []
  );
  const [isLoading, setIsLoading] = useState(!cached);
  const [savedSquads, setSavedSquads] = useState<SavedSquad[]>(() =>
    utils.getSavedSquads(user?.id)
  );

  const tripStorageKey = `ekwly_trips_${user?.id || 'guest'}`;
  const [legacyTripFolders, setLegacyTripFolders] = useState<LocalTripFolder[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      return JSON.parse(localStorage.getItem(tripStorageKey) || '[]');
    } catch {
      return [];
    }
  });

  const [workspaceMode, setWorkspaceMode] = useState<'bills' | 'hangouts' | 'vacations'>('bills');
  const [sessionSearch, setSessionSearch] = useState('');
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editSessionName, setEditSessionName] = useState('');
  const [sessionToDelete, setSessionToDelete] = useState<DatabaseSession | null>(null);

  useEffect(() => {
    setSavedSquads(utils.getSavedSquads(user?.id));
    if (typeof window === 'undefined') return;
    try {
      setLegacyTripFolders(JSON.parse(localStorage.getItem(tripStorageKey) || '[]'));
    } catch {
      setLegacyTripFolders([]);
    }
  }, [user?.id, tripStorageKey]);

  useEffect(() => {
    const fetchDashboardData = async () => {
      if (!user || user.is_anonymous) {
        setIsLoading(false);
        return;
      }
      const [sessionRes, tripsRes, creditorRes, debtorRes, socialRes] = await Promise.all([
        supabase
          .from('sessions')
          .select('id, name, venue_name, host_id, status, created_at, trip_id, session_kind')
          .order('created_at', { ascending: false })
          .limit(30),
        supabase.from('trips').select('*').order('created_at', { ascending: false }).limit(25),
        supabase.from('global_ledger').select('*').eq('creditor_id', user.id),
        supabase.from('global_ledger').select('*').eq('debtor_id', user.id),
        supabase.rpc('get_social_graph'),
      ]);

      const nextSessions = (sessionRes.data || []) as DatabaseSession[];
      const nextTrips = (tripsRes.data || []) as DatabaseTrip[];
      const netted = utils.netBilateralBalances(
        (creditorRes.data || []) as GlobalLedgerRow[],
        (debtorRes.data || []) as GlobalLedgerRow[]
      );

      const socialPayload = (socialRes.data || {}) as {
        incoming_requests?: unknown[];
        recent_activity?: SocialActivityItem[];
      };
      const nextIncomingCount = Array.isArray(socialPayload.incoming_requests)
        ? socialPayload.incoming_requests.length
        : 0;
      const nextActivity = Array.isArray(socialPayload.recent_activity)
        ? socialPayload.recent_activity.slice(0, 2)
        : [];

      setRecentSessions(nextSessions);
      setTrips(nextTrips);
      setOwedToMe(netted.totalOwedToMe);
      setIOwe(netted.totalIOwe);
      setTopPending(netted.netOwedToMe.slice(0, 3));
      setIncomingRequestCount(nextIncomingCount);
      setRecentActivity(nextActivity);
      onPendingCountChange?.(nextIncomingCount);

      swrCache.set<CachedHomeData>(cacheKey, {
        recentSessions: nextSessions,
        trips: nextTrips,
        owedToMe: netted.totalOwedToMe,
        iOwe: netted.totalIOwe,
        topPendingCreditors: netted.netOwedToMe.slice(0, 3),
        incomingRequestCount: nextIncomingCount,
        recentActivity: nextActivity,
      });
      setIsLoading(false);
    };
    fetchDashboardData();
  }, [user, cacheKey, onPendingCountChange]);

  const removeLegacyFolder = (legacyId: string) => {
    const next = legacyTripFolders.filter((f) => f.id !== legacyId);
    setLegacyTripFolders(next);
    if (typeof window !== 'undefined') {
      if (next.length === 0) localStorage.removeItem(tripStorageKey);
      else localStorage.setItem(tripStorageKey, JSON.stringify(next));
    }
  };

  const confirmDeleteSession = async () => {
    if (!sessionToDelete) return;
    const delId = sessionToDelete.id;
    const updated = recentSessions.filter((s) => s.id !== delId);
    setRecentSessions(updated);
    swrCache.set<CachedHomeData>(cacheKey, {
      recentSessions: updated,
      trips,
      owedToMe,
      iOwe,
      topPendingCreditors: topPending,
      incomingRequestCount,
      recentActivity,
    });
    await supabase.from('sessions').delete().eq('id', delId);
    swrCache.invalidate('ledger_');
    swrCache.invalidate('analytics_');
    showToast('Bill deleted.', 'success');
  };

  const handleRenameSession = async (
    e: React.MouseEvent | React.KeyboardEvent,
    sessionId: string
  ) => {
    e.stopPropagation();
    const trimmed = editSessionName.trim();
    if (!trimmed) return setEditingSessionId(null);
    const updated = recentSessions.map((s) => (s.id === sessionId ? { ...s, name: trimmed } : s));
    setRecentSessions(updated);
    setEditingSessionId(null);
    const { error } = await supabase.from('sessions').update({ name: trimmed }).eq('id', sessionId);
    if (error) showToast('Failed to rename bill.', 'error');
  };

  const getSessionTitle = (session: DatabaseSession) => {
    const venue = (session.venue_name || '').trim();
    const custom = (session.name || '').trim();
    if (venue && venue.toLowerCase() !== 'splitwise csv migration') return venue;
    if (custom) return custom;
    return `${new Date(session.created_at).toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    })} bill`;
  };

  const standaloneBills = useMemo(
    () => recentSessions.filter((s) => !s.trip_id && s.session_kind !== 'quick'),
    [recentSessions]
  );

  const filteredBills = useMemo(() => {
    if (!sessionSearch.trim()) return standaloneBills;
    const q = sessionSearch.trim().toLowerCase();
    return standaloneBills.filter((s) => {
      const title = getSessionTitle(s).toLowerCase();
      const custom = (s.name || '').toLowerCase();
      const venue = (s.venue_name || '').toLowerCase();
      return title.includes(q) || custom.includes(q) || venue.includes(q);
    });
  }, [standaloneBills, sessionSearch]);

  const draftBills = useMemo(
    () => filteredBills.filter((s) => s.status !== 'locked'),
    [filteredBills]
  );
  const lockedBills = useMemo(
    () => filteredBills.filter((s) => s.status === 'locked'),
    [filteredBills]
  );

  const hangouts = useMemo(() => trips.filter((t) => t.grouping_mode === 'continuous'), [trips]);
  const vacations = useMemo(() => trips.filter((t) => t.grouping_mode !== 'continuous'), [trips]);

  const firstName = user?.user_metadata?.full_name
    ? user.user_metadata.full_name.split(' ')[0]
    : '';

  const showCirclePreview =
    !user?.is_anonymous && (incomingRequestCount > 0 || recentActivity.length > 0);

  const renderBillRow = (session: DatabaseSession) => {
    const title = getSessionTitle(session);
    return (
      <SessionListRow
        key={session.id}
        session={session}
        title={title}
        isRoomHost={session.host_id === user?.id}
        isEditing={editingSessionId === session.id}
        editValue={editSessionName}
        onEditValueChange={setEditSessionName}
        onStartEdit={() => {
          setEditingSessionId(session.id);
          setEditSessionName(title);
        }}
        onSaveEdit={(e) => handleRenameSession(e, session.id)}
        onCancelEdit={() => setEditingSessionId(null)}
        onDelete={() => setSessionToDelete(session)}
        onOpen={() =>
          onJoinSession(
            session.id,
            session.pin || localStorage.getItem('ekwly_pin_' + session.id) || ''
          )
        }
      />
    );
  };

  return (
    <div className="w-full flex flex-col flex-1 bg-transparent pb-32">
      <ConfirmSheet
        isOpen={Boolean(sessionToDelete)}
        onClose={() => setSessionToDelete(null)}
        onConfirm={confirmDeleteSession}
        title="Delete bill?"
        description={`Permanently delete "${sessionToDelete ? getSessionTitle(sessionToDelete) : ''}" and all of its split records?`}
        confirmLabel="Delete bill"
        variant="danger"
      />

      <div className="w-full flex flex-col gap-4 px-4 py-5 md:px-6">
        {/* Clean Single-Line Greeting + Entitlement Pill */}
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-2xl font-bold text-main tracking-tight truncate">
            {firstName ? `Hi, ${firstName}` : 'Dashboard'}
          </h1>
          {!user?.is_anonymous && (
            <button
              type="button"
              onClick={() => {
                utils.haptic('light');
                if (onOpenProPlans) onOpenProPlans();
              }}
              className={`shrink-0 px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                entitlement.isPro
                  ? 'bg-amber-500/12 border-amber-500/35 text-amber-500'
                  : 'glass-panel text-main hover:border-primary/40'
              }`}
            >
              <Zap size={13} className={entitlement.isPro ? 'text-amber-500' : 'text-primary'} />
              <span className="tabular-nums">
                {entitlement.isPro ? 'Pro' : `${entitlement.scansRemaining}/3 scans`}
              </span>
            </button>
          )}
        </div>

        {/* Frosted Azure Balance Hero */}
        <BalanceSummaryCard
          isAnonymous={Boolean(user?.is_anonymous)}
          owedToMe={owedToMe}
          iOwe={iOwe}
          topPending={topPending}
          onViewLedger={onViewLedger}
          onRequireSignIn={onRequireSignIn}
        />

        {/* Circle Activity Social Preview (Replaces Redundant Action Tiles) */}
        {showCirclePreview && (
          <div className="glass-panel rounded-2xl p-3.5 flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <span className="text-xs font-semibold text-muted flex items-center gap-1.5">
                <Users size={13} className="text-primary" /> Circle activity
              </span>
              <button
                type="button"
                onClick={() => {
                  utils.haptic('light');
                  onOpenFriends(incomingRequestCount > 0 ? 'requests' : 'friends');
                }}
                className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-0.5"
              >
                View all <ArrowRight size={12} />
              </button>
            </div>

            {incomingRequestCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  utils.haptic('light');
                  onOpenFriends('requests');
                }}
                className="w-full px-3 py-2.5 rounded-xl bg-primary/12 hover:bg-primary/18 border border-primary/30 flex items-center justify-between gap-2 text-left transition-colors"
              >
                <span className="text-xs font-semibold text-primary flex items-center gap-2">
                  <UserPlus size={14} />
                  {incomingRequestCount} friend{' '}
                  {incomingRequestCount === 1 ? 'request' : 'requests'} waiting
                </span>
                <span className="text-xs font-bold text-primary shrink-0">Review →</span>
              </button>
            )}

            {recentActivity.length > 0 && (
              <div className="flex flex-col divide-y divide-border/60">
                {recentActivity.map((act) => {
                  const Icon =
                    act.kind === 'settled'
                      ? CheckCircle2
                      : act.kind === 'hangout'
                        ? Compass
                        : act.kind === 'vacation'
                          ? Calendar
                          : Receipt;
                  const canOpen =
                    act.kind === 'bill' || act.kind === 'hangout' || act.kind === 'vacation';
                  return (
                    <button
                      key={act.id}
                      type="button"
                      disabled={!canOpen}
                      onClick={() => {
                        utils.haptic('light');
                        if (act.kind === 'bill') {
                          onJoinSession(
                            act.ref_id,
                            localStorage.getItem('ekwly_pin_' + act.ref_id) || ''
                          );
                        } else if (act.kind === 'hangout' || act.kind === 'vacation') {
                          onOpenTrip(act.ref_id);
                        }
                      }}
                      className="py-2 first:pt-0.5 last:pb-0.5 flex items-center justify-between gap-2.5 text-left hover:opacity-90 disabled:cursor-default"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                            act.kind === 'settled'
                              ? 'bg-emerald-500/12 text-emerald-500'
                              : 'bg-primary/12 text-primary'
                          }`}
                        >
                          <Icon size={14} />
                        </div>
                        <div className="flex flex-col min-w-0">
                          <span className="text-xs font-semibold text-main truncate">
                            {act.title}
                          </span>
                          <span className="text-[0.7rem] text-muted truncate">{act.subtitle}</span>
                        </div>
                      </div>
                      <span className="text-[0.68rem] text-muted tabular-nums shrink-0">
                        {new Date(act.created_at).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                        })}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 1-Tap Saved Squad Strip */}
        {savedSquads.length > 0 && (
          <div className="surface-card rounded-2xl p-3 flex items-center gap-2 overflow-x-auto no-scrollbar">
            <span className="text-xs font-semibold text-muted flex items-center gap-1.5 shrink-0 pl-1">
              <Users size={13} className="text-primary" /> Squads:
            </span>
            {savedSquads.map((squad) => (
              <button
                key={squad.id}
                type="button"
                onClick={() => {
                  utils.haptic('medium');
                  if (onLaunchSquadSession) onLaunchSquadSession(squad);
                }}
                className="shrink-0 h-8 px-3 rounded-xl bg-page hover:bg-subtle text-main border border-border text-xs font-semibold flex items-center gap-1 active:scale-95 transition-transform"
              >
                <span>{squad.name}</span>
                <span className="text-primary tabular-nums">({squad.members.length})</span>
              </button>
            ))}
          </div>
        )}

        {/* 3-Mode Spring Workspace Switcher: Bills | Hangouts | Vacations */}
        <div className="flex flex-col flex-1 gap-3 pt-0.5">
          <div className="glass-panel rounded-2xl p-1 grid grid-cols-3 gap-1 relative">
            {(
              [
                { id: 'bills', label: 'Bills', count: standaloneBills.length },
                { id: 'hangouts', label: 'Hangouts', count: hangouts.length },
                { id: 'vacations', label: 'Vacations', count: vacations.length },
              ] as const
            ).map((tab) => {
              const isActive = workspaceMode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    utils.haptic('light');
                    setWorkspaceMode(tab.id);
                  }}
                  className={`relative py-2 px-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors z-10 ${
                    isActive ? 'text-white' : 'text-muted hover:text-main'
                  }`}
                >
                  {isActive && (
                    <motion.div
                      layoutId="ekwly-home-mode"
                      transition={{ type: 'spring', stiffness: 500, damping: 34, mass: 0.8 }}
                      className="absolute inset-0 bg-primary rounded-xl -z-10"
                    />
                  )}
                  <span className="truncate">{tab.label}</span>
                  {tab.count > 0 && (
                    <span
                      className={`text-[0.65rem] tabular-nums ${
                        isActive ? 'text-white/85' : 'text-muted/80'
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <AnimatePresence mode="wait" initial={false}>
            {workspaceMode === 'bills' ? (
              <motion.div
                key="mode-bills"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.14 }}
                className="flex flex-col gap-3"
              >
                {standaloneBills.length > 3 && (
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 flex items-center pl-3.5 pointer-events-none text-muted">
                      <Search size={15} />
                    </div>
                    <input
                      type="text"
                      value={sessionSearch}
                      onChange={(e) => setSessionSearch(e.target.value)}
                      placeholder="Search restaurants or bills..."
                      className="w-full h-10 bg-surface/85 border border-border rounded-xl pl-10 pr-4 text-sm font-medium text-main"
                    />
                  </div>
                )}

                {isLoading ? (
                  <BrandLoader label="Loading bills..." />
                ) : filteredBills.length > 0 ? (
                  <div className="flex flex-col gap-4">
                    {draftBills.length > 0 && (
                      <div className="flex flex-col gap-2">
                        <span className="text-xs font-semibold text-muted px-0.5">
                          In progress ({draftBills.length})
                        </span>
                        <div className="flex flex-col gap-2">
                          <AnimatePresence initial={false}>
                            {draftBills.map(renderBillRow)}
                          </AnimatePresence>
                        </div>
                      </div>
                    )}

                    {lockedBills.length > 0 && (
                      <div className="flex flex-col gap-2">
                        {draftBills.length > 0 && (
                          <span className="text-xs font-semibold text-muted px-0.5">
                            Completed ({lockedBills.length})
                          </span>
                        )}
                        <div className="flex flex-col gap-2">
                          <AnimatePresence initial={false}>
                            {lockedBills.map(renderBillRow)}
                          </AnimatePresence>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center py-10 px-6 surface-card border-dashed rounded-2xl text-center">
                    <Receipt size={24} className="text-muted/50 mb-2" />
                    <h3 className="font-semibold text-main text-sm mb-1">No bills yet</h3>
                    <p className="text-xs text-muted max-w-xs">
                      Tap the <strong>+</strong> button below to scan a receipt or split a new bill.
                    </p>
                  </div>
                )}
              </motion.div>
            ) : workspaceMode === 'hangouts' ? (
              <motion.div
                key="mode-hangouts"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.14 }}
              >
                <TripsSection
                  mode="continuous"
                  trips={hangouts}
                  legacyFolders={[]}
                  currentUserId={user?.id || null}
                  onOpenTrip={(tripId) => onOpenTrip(tripId)}
                  onOpenCreateTrip={(m) => onOpenCreateTrip(m)}
                  onLegacyMigrated={(legacyId, newTripId) => {
                    removeLegacyFolder(legacyId);
                    swrCache.invalidate('home_');
                    onOpenTrip(newTripId);
                  }}
                />
              </motion.div>
            ) : (
              <motion.div
                key="mode-vacations"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.14 }}
              >
                <TripsSection
                  mode="by_day"
                  trips={vacations}
                  legacyFolders={legacyTripFolders}
                  currentUserId={user?.id || null}
                  onOpenTrip={(tripId) => onOpenTrip(tripId)}
                  onOpenCreateTrip={(m) => onOpenCreateTrip(m)}
                  onLegacyMigrated={(legacyId, newTripId) => {
                    removeLegacyFolder(legacyId);
                    swrCache.invalidate('home_');
                    onOpenTrip(newTripId);
                  }}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
