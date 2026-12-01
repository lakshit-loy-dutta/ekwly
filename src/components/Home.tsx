import { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import { Clock, FolderKanban, KeyRound, Plus, QrCode, Search, Users, Zap } from 'lucide-react';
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
} from '../lib/types';
import QrScannerModal from './ui/QrScannerModal';
import ConfirmSheet from './ui/ConfirmSheet';
import BrandLoader from './ui/BrandLoader';
import BalanceSummaryCard from './home/BalanceSummaryCard';
import SessionListRow from './home/SessionListRow';
import TripsSection from './home/TripsSection';
import CreateTripSheet, { type LocalTripFolder } from './home/CreateTripSheet';

interface CachedHomeData {
  recentSessions: DatabaseSession[];
  trips: DatabaseTrip[];
  owedToMe: number;
  iOwe: number;
  topPendingCreditors: NettedBalanceRow[];
}

interface Props {
  onOpenLobby: (mode: 'create' | 'join', customTitle?: string) => void;
  onJoinSession: (sessionId: string, pin: string) => void;
  onOpenTrip: (tripId: string, pin?: string | null) => void;
  onLaunchSquadSession?: (squad: SavedSquad) => void;
  onViewLedger: () => void;
  onOpenProPlans?: () => void;
  onRequireSignIn?: () => void;
  user: SupabaseUser | null;
}

export default function Home({
  onOpenLobby,
  onJoinSession,
  onOpenTrip,
  onLaunchSquadSession,
  onViewLedger,
  onOpenProPlans,
  onRequireSignIn,
  user,
}: Props) {
  const cacheKey = `home_${user?.id || 'guest'}`;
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

  const [showCreateTripModal, setShowCreateTripModal] = useState(false);
  const [workspaceTab, setWorkspaceTab] = useState<'all' | 'draft' | 'locked' | 'trips'>('all');
  const [sessionSearch, setSessionSearch] = useState('');
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editSessionName, setEditSessionName] = useState('');
  const [isScanningRoom, setIsScanningRoom] = useState(false);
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
      const [sessionRes, tripsRes, creditorRes, debtorRes] = await Promise.all([
        supabase
          .from('sessions')
          .select('id, name, venue_name, host_id, status, created_at, trip_id, session_kind')
          .order('created_at', { ascending: false })
          .limit(20),
        supabase.from('trips').select('*').order('created_at', { ascending: false }).limit(20),
        supabase.from('global_ledger').select('*').eq('creditor_id', user.id),
        supabase.from('global_ledger').select('*').eq('debtor_id', user.id),
      ]);
      const nextSessions = (sessionRes.data || []) as DatabaseSession[];
      const nextTrips = (tripsRes.data || []) as DatabaseTrip[];
      const netted = utils.netBilateralBalances(
        (creditorRes.data || []) as GlobalLedgerRow[],
        (debtorRes.data || []) as GlobalLedgerRow[]
      );
      setRecentSessions(nextSessions);
      setTrips(nextTrips);
      setOwedToMe(netted.totalOwedToMe);
      setIOwe(netted.totalIOwe);
      setTopPending(netted.netOwedToMe.slice(0, 3));
      swrCache.set<CachedHomeData>(cacheKey, {
        recentSessions: nextSessions,
        trips: nextTrips,
        owedToMe: netted.totalOwedToMe,
        iOwe: netted.totalIOwe,
        topPendingCreditors: netted.netOwedToMe.slice(0, 3),
      });
      setIsLoading(false);
    };
    fetchDashboardData();
  }, [user, cacheKey]);

  const removeLegacyFolder = (legacyId: string) => {
    const next = legacyTripFolders.filter((f) => f.id !== legacyId);
    setLegacyTripFolders(next);
    if (typeof window !== 'undefined') {
      if (next.length === 0) localStorage.removeItem(tripStorageKey);
      else localStorage.setItem(tripStorageKey, JSON.stringify(next));
    }
  };

  const processScannedUrl = (scannedUrl: string) => {
    const parsed = utils.parseEkwlyQr(scannedUrl);
    if (parsed?.type === 'session' && parsed.pin) {
      onJoinSession(parsed.sessionId, parsed.pin);
    } else if (parsed?.type === 'trip' && parsed.pin) {
      onOpenTrip(parsed.tripId, parsed.pin);
    } else {
      showToast('Invalid room or trip QR code.', 'error');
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
    });
    await supabase.from('sessions').delete().eq('id', delId);
    swrCache.invalidate('ledger_');
    swrCache.invalidate('analytics_');
    showToast('Session deleted.', 'success');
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
    if (error) showToast('Failed to rename session.', 'error');
  };

  const getSessionTitle = (session: DatabaseSession) =>
    session.name ||
    `${new Date(session.created_at).toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    })} bill`;

  const filteredSessions = useMemo(() => {
    return recentSessions.filter((s) => {
      if (workspaceTab === 'draft' && s.status === 'locked') return false;
      if (workspaceTab === 'locked' && s.status !== 'locked') return false;
      if (sessionSearch.trim()) {
        const q = sessionSearch.trim().toLowerCase();
        const title = getSessionTitle(s).toLowerCase();
        const venue = (s.venue_name || '').toLowerCase();
        return title.includes(q) || venue.includes(q) || s.id.toLowerCase().includes(q);
      }
      return true;
    });
  }, [recentSessions, workspaceTab, sessionSearch]);

  const firstName = user?.user_metadata?.full_name
    ? user.user_metadata.full_name.split(' ')[0]
    : '';

  return (
    <div className="w-full flex flex-col flex-1 bg-page pb-32">
      <QrScannerModal
        isOpen={isScanningRoom}
        title="Scan room QR"
        onClose={() => setIsScanningRoom(false)}
        onScanSuccess={processScannedUrl}
      />

      <ConfirmSheet
        isOpen={Boolean(sessionToDelete)}
        onClose={() => setSessionToDelete(null)}
        onConfirm={confirmDeleteSession}
        title="Delete session?"
        description={`Permanently delete "${sessionToDelete ? getSessionTitle(sessionToDelete) : ''}" and all of its split records?`}
        confirmLabel="Delete room"
        variant="danger"
      />

      <CreateTripSheet
        isOpen={showCreateTripModal}
        onClose={() => setShowCreateTripModal(false)}
        userId={user?.id || null}
        savedSquads={savedSquads}
        recentSessions={recentSessions}
        getSessionTitle={getSessionTitle}
        onTripCreated={(tripId, pin) => {
          swrCache.invalidate('home_');
          onOpenTrip(tripId, pin);
        }}
      />

      <div className="w-full flex flex-col gap-4 px-4 py-5 md:px-6">
        {/* Left-Aligned Header + Quota Pill */}
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-main tracking-tight truncate">
              {firstName ? `Hi, ${firstName}` : 'Dashboard'}
            </h1>
            <p className="text-muted text-xs mt-0.5 truncate">
              Split restaurant bills and track balances
            </p>
          </div>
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
                  : 'surface-card text-main hover:border-primary/40'
              }`}
            >
              <Zap size={13} className={entitlement.isPro ? 'text-amber-500' : 'text-primary'} />
              <span className="tabular-nums">
                {entitlement.isPro ? 'Pro' : `${entitlement.scansRemaining}/3 scans`}
              </span>
            </button>
          )}
        </div>

        {/* Hero Ledger Summary or Guest Banner */}
        <BalanceSummaryCard
          isAnonymous={Boolean(user?.is_anonymous)}
          owedToMe={owedToMe}
          iOwe={iOwe}
          topPending={topPending}
          onViewLedger={onViewLedger}
          onRequireSignIn={onRequireSignIn}
        />

        {/* Primary Actions */}
        <div className="grid grid-cols-2 gap-3">
          <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            onClick={() => {
              utils.haptic('medium');
              onOpenLobby('create');
            }}
            className="surface-card hover:border-primary/45 text-main rounded-2xl p-3.5 flex items-center gap-3 transition-colors text-left"
          >
            <div className="w-10 h-10 rounded-xl bg-primary/12 text-primary flex items-center justify-center shrink-0">
              <Plus size={20} strokeWidth={2.4} />
            </div>
            <div className="flex flex-col min-w-0">
              <span className="font-semibold text-sm text-main truncate">New split</span>
              <span className="text-xs text-muted truncate">Scan or add bill</span>
            </div>
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            onClick={() => {
              utils.haptic('light');
              setIsScanningRoom(true);
            }}
            className="surface-card hover:border-primary/45 text-main rounded-2xl p-3.5 flex items-center gap-3 transition-colors text-left"
          >
            <div className="w-10 h-10 rounded-xl bg-primary/12 text-primary flex items-center justify-center shrink-0">
              <QrCode size={19} strokeWidth={2.2} />
            </div>
            <div className="flex flex-col min-w-0">
              <span className="font-semibold text-sm text-main truncate">Scan QR</span>
              <span className="text-xs text-muted truncate">Join live table</span>
            </div>
          </motion.button>
        </div>

        <button
          type="button"
          onClick={() => {
            utils.haptic('light');
            onOpenLobby('join');
          }}
          className="w-full h-10 px-4 surface-card hover:border-primary/40 text-muted hover:text-main rounded-xl flex items-center justify-center gap-2 text-xs font-semibold transition-colors"
        >
          <KeyRound size={14} className="text-primary shrink-0" /> Join with room ID &amp; PIN
        </button>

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
                  if (onLaunchSquadSession) {
                    onLaunchSquadSession(squad);
                  } else {
                    onOpenLobby('create', `${squad.name} split`);
                  }
                }}
                className="shrink-0 h-8 px-3 rounded-xl bg-page hover:bg-subtle text-main border border-border text-xs font-semibold flex items-center gap-1 active:scale-95 transition-transform"
              >
                <span>{squad.name}</span>
                <span className="text-primary tabular-nums">({squad.members.length})</span>
              </button>
            ))}
          </div>
        )}

        {/* Workspace Filter Tabs */}
        <div className="flex flex-col flex-1 gap-3 pt-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 bg-surface border border-border rounded-xl p-1 overflow-x-auto no-scrollbar">
              {[
                { id: 'all' as const, label: `All (${recentSessions.length})` },
                { id: 'draft' as const, label: 'Drafts' },
                { id: 'locked' as const, label: 'Locked' },
                { id: 'trips' as const, label: `Trips (${trips.length})` },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    utils.haptic('light');
                    setWorkspaceTab(tab.id);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                    workspaceTab === tab.id ? 'bg-primary text-white' : 'text-muted hover:text-main'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                utils.haptic('light');
                setShowCreateTripModal(true);
              }}
              className="shrink-0 h-9 px-3 rounded-xl bg-surface hover:bg-subtle text-primary border border-border text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              <FolderKanban size={13} /> + Trip
            </button>
          </div>

          {workspaceTab === 'trips' ? (
            <TripsSection
              trips={trips}
              legacyFolders={legacyTripFolders}
              currentUserId={user?.id || null}
              onOpenTrip={(tripId) => onOpenTrip(tripId)}
              onOpenCreateTrip={() => setShowCreateTripModal(true)}
              onLegacyMigrated={(legacyId, newTripId) => {
                removeLegacyFolder(legacyId);
                swrCache.invalidate('home_');
                onOpenTrip(newTripId);
              }}
            />
          ) : (
            <>
              {recentSessions.length > 3 && (
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 flex items-center pl-3.5 pointer-events-none text-muted">
                    <Search size={15} />
                  </div>
                  <input
                    type="text"
                    value={sessionSearch}
                    onChange={(e) => setSessionSearch(e.target.value)}
                    placeholder="Search bills by name or restaurant..."
                    className="w-full h-10 bg-surface border border-border rounded-xl pl-10 pr-4 text-sm font-medium text-main"
                  />
                </div>
              )}

              {isLoading ? (
                <BrandLoader label="Loading sessions..." />
              ) : filteredSessions.length > 0 ? (
                <div className="flex flex-col gap-2.5">
                  <AnimatePresence initial={false}>
                    {filteredSessions.map((session) => {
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
                    })}
                  </AnimatePresence>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-10 px-6 surface-card border-dashed rounded-2xl text-center">
                  <Clock size={24} className="text-muted/50 mb-2" />
                  <h3 className="font-semibold text-main text-sm mb-1">No bills yet</h3>
                  <p className="text-xs text-muted max-w-xs">
                    Tap <strong>New split</strong> above or the <strong>+</strong> button below to
                    start splitting a bill.
                  </p>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
