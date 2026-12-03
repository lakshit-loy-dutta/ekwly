import { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import QRCode from 'react-qr-code';
import {
  AtSign,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Compass,
  Copy,
  Loader2,
  QrCode,
  Receipt,
  ScanLine,
  Share,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { swrCache } from '../lib/swrCache';
import { showToast, utils } from '../lib/utils';
import type { CoDinerSuggestion, SavedSquad } from '../lib/types';
import BottomSheet from './ui/BottomSheet';
import ConfirmSheet from './ui/ConfirmSheet';
import BrandLoader from './ui/BrandLoader';
import QrScannerModal from './ui/QrScannerModal';
import UserAvatar from './ui/UserAvatar';
import { triggerSuccessPulse } from './ui/SuccessPulse';
import SavedSquadsSection from './friends/SavedSquadsSection';
import CreateSquadSheet, { type FriendProfileItem } from './friends/CreateSquadSheet';
import FriendDossierSheet from './friends/FriendDossierSheet';

interface PendingFriendRequest {
  id: string;
  name: string;
  username?: string | null;
  avatar_url: string | null;
  created_at: string;
}

export interface SocialActivityItem {
  id: string;
  kind: 'bill' | 'hangout' | 'vacation' | 'settled';
  title: string;
  subtitle: string;
  ref_id: string;
  created_at: string;
}

interface HandleLookupResult {
  id: string;
  name: string;
  username: string | null;
  avatar_url: string | null;
  relation_status: 'none' | 'accepted' | 'incoming' | 'outgoing';
}

interface CachedFriendsData {
  friends: FriendProfileItem[];
  incomingRequests: PendingFriendRequest[];
  outgoingRequests: PendingFriendRequest[];
  recentActivity: SocialActivityItem[];
  suggestions: CoDinerSuggestion[];
  myUpiId: string | null;
  myUsername: string | null;
}

interface Props {
  user: SupabaseUser | null;
  onBack: () => void;
  initialTab?: 'friends' | 'requests' | 'squads';
  onQuickSplitWithFriend?: (friend: FriendProfileItem) => void;
  onOpenSession?: (sessionId: string) => void;
  onOpenTrip?: (tripId: string) => void;
  onPendingCountChange?: (count: number) => void;
}

export default function Friends({
  user,
  initialTab = 'friends',
  onQuickSplitWithFriend,
  onOpenSession,
  onOpenTrip,
  onPendingCountChange,
}: Props) {
  const cacheKey = `friends_v2_${user?.id || 'guest'}`;
  const cached = swrCache.get<CachedFriendsData>(cacheKey);

  const [socialTab, setSocialTab] = useState<'friends' | 'requests' | 'squads'>(initialTab);
  const [friends, setFriends] = useState<FriendProfileItem[]>(cached?.friends || []);
  const [incomingRequests, setIncomingRequests] = useState<PendingFriendRequest[]>(
    cached?.incomingRequests || []
  );
  const [outgoingRequests, setOutgoingRequests] = useState<PendingFriendRequest[]>(
    cached?.outgoingRequests || []
  );
  const [recentActivity, setRecentActivity] = useState<SocialActivityItem[]>(
    cached?.recentActivity || []
  );
  const [suggestions, setSuggestions] = useState<CoDinerSuggestion[]>(cached?.suggestions || []);
  const [savedSquads, setSavedSquads] = useState<SavedSquad[]>(() =>
    utils.getSavedSquads(user?.id)
  );
  const [myUpiId, setMyUpiId] = useState<string | null>(cached?.myUpiId || null);
  const [myUsername, setMyUsername] = useState<string | null>(cached?.myUsername || null);
  const [isLoading, setIsLoading] = useState(!cached);

  const [showMyQR, setShowMyQR] = useState(false);
  const [isScanningFriend, setIsScanningFriend] = useState(false);
  const [friendToRemove, setFriendToRemove] = useState<FriendProfileItem | null>(null);
  const [showSquadModal, setShowSquadModal] = useState(false);
  const [squadToDelete, setSquadToDelete] = useState<SavedSquad | null>(null);
  const [selectedFriend, setSelectedFriend] = useState<FriendProfileItem | null>(null);

  const [handleInput, setHandleInput] = useState('');
  const [lookupResult, setLookupResult] = useState<HandleLookupResult | null>(null);
  const [hasSearchedHandle, setHasSearchedHandle] = useState(false);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  useEffect(() => {
    setSocialTab(initialTab);
  }, [initialTab]);

  const friendLink =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?add_friend=${user?.id}`
      : '';
  const myShortCode = user?.id ? user.id.split('-')[0] : '';

  const fetchSocialData = useCallback(async () => {
    if (!user || user.is_anonymous) {
      setSavedSquads(utils.getSavedSquads(null));
      setIsLoading(false);
      return;
    }
    setSavedSquads(utils.getSavedSquads(user.id));

    const [graphRes, myProfileRes, myMembershipsRes, hostedSessionsRes] = await Promise.all([
      supabase.rpc('get_social_graph'),
      supabase.from('profiles').select('upi_id, username').eq('id', user.id).maybeSingle(),
      supabase.from('members').select('session_id').eq('user_id', user.id).limit(40),
      supabase.from('sessions').select('id').eq('host_id', user.id).limit(40),
    ]);

    const resolvedMyUpi = myProfileRes.data?.upi_id || null;
    const resolvedMyUsername = myProfileRes.data?.username || null;
    setMyUpiId(resolvedMyUpi);
    setMyUsername(resolvedMyUsername);

    const graph = (graphRes.data || {}) as {
      friends?: FriendProfileItem[];
      incoming_requests?: PendingFriendRequest[];
      outgoing_requests?: PendingFriendRequest[];
      recent_activity?: SocialActivityItem[];
    };

    const loadedFriends = Array.isArray(graph.friends) ? graph.friends : [];
    const loadedIncoming = Array.isArray(graph.incoming_requests) ? graph.incoming_requests : [];
    const loadedOutgoing = Array.isArray(graph.outgoing_requests) ? graph.outgoing_requests : [];
    const loadedActivity = Array.isArray(graph.recent_activity) ? graph.recent_activity : [];

    setFriends(loadedFriends);
    setIncomingRequests(loadedIncoming);
    setOutgoingRequests(loadedOutgoing);
    setRecentActivity(loadedActivity);
    onPendingCountChange?.(loadedIncoming.length);

    const knownIds = new Set([
      user.id,
      ...loadedFriends.map((f) => f.id),
      ...loadedIncoming.map((r) => r.id),
      ...loadedOutgoing.map((r) => r.id),
    ]);
    const sessionIds = Array.from(
      new Set([
        ...(myMembershipsRes.data || []).map((m) => m.session_id),
        ...(hostedSessionsRes.data || []).map((s) => s.id),
      ])
    );

    let builtSuggestions: CoDinerSuggestion[] = [];
    if (sessionIds.length > 0) {
      const { data: coMembers } = await supabase
        .from('members')
        .select('user_id, session_id')
        .in('session_id', sessionIds)
        .not('user_id', 'is', null);
      const coDinerCounts = new Map<string, Set<string>>();
      for (const row of coMembers || []) {
        const uid = row.user_id as string | null;
        if (!uid || knownIds.has(uid)) continue;
        if (!coDinerCounts.has(uid)) coDinerCounts.set(uid, new Set());
        coDinerCounts.get(uid)!.add(row.session_id);
      }
      const candidateIds = Array.from(coDinerCounts.keys()).slice(0, 6);
      if (candidateIds.length > 0) {
        const { data: candidateProfiles } = await supabase.rpc('get_related_profiles', {
          p_user_ids: candidateIds,
        });
        builtSuggestions = ((candidateProfiles || []) as FriendProfileItem[])
          .filter((p) => p.name && !/^Guest\s+[0-9a-f]{5}$/i.test(p.name))
          .map((p) => ({
            id: p.id,
            name: p.name,
            avatar_url: p.avatar_url,
            upi_id: p.upi_id,
            sharedCount: coDinerCounts.get(p.id)?.size || 1,
          }))
          .sort((a, b) => b.sharedCount - a.sharedCount);
      }
    }

    setSuggestions(builtSuggestions);
    swrCache.set<CachedFriendsData>(cacheKey, {
      friends: loadedFriends,
      incomingRequests: loadedIncoming,
      outgoingRequests: loadedOutgoing,
      recentActivity: loadedActivity,
      suggestions: builtSuggestions,
      myUpiId: resolvedMyUpi,
      myUsername: resolvedMyUsername,
    });
    setIsLoading(false);
  }, [user, cacheKey, onPendingCountChange]);

  useEffect(() => {
    fetchSocialData();
  }, [fetchSocialData]);

  const handleLookupByHandle = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const cleaned = handleInput.trim().replace(/^@/, '').toLowerCase();
    if (cleaned.length < 3) {
      showToast('Enter an exact @username or 8-character friend code.', 'error');
      return;
    }
    setIsLookingUp(true);
    setHasSearchedHandle(false);
    try {
      const { data, error } = await supabase.rpc('lookup_user_by_handle', { p_handle: cleaned });
      if (error) throw error;
      const rows = (data || []) as HandleLookupResult[];
      setLookupResult(rows[0] || null);
      setHasSearchedHandle(true);
    } catch {
      showToast('Could not search handle right now.', 'error');
    } finally {
      setIsLookingUp(false);
    }
  };

  const handleSendRequest = async (targetUserId: string, targetName?: string) => {
    if (!user || user.is_anonymous) {
      showToast('Sign in to send friend requests.', 'error');
      return;
    }
    setBusyActionId(targetUserId);
    try {
      utils.haptic('medium');
      const { data, error } = await supabase.rpc('send_friend_request', {
        p_target_user_id: targetUserId,
      });
      if (error) throw error;
      if (data === 'accepted') {
        triggerSuccessPulse('Friend added');
        showToast(`You and ${targetName || 'your friend'} are now connected!`, 'success');
      } else if (data === 'already_friends') {
        showToast('You are already friends.', 'default');
      } else if (data === 'already_pending') {
        showToast('Request already sent.', 'default');
      } else {
        showToast(`Friend request sent to ${targetName || 'user'}.`, 'success');
      }
      setLookupResult(null);
      setHandleInput('');
      setHasSearchedHandle(false);
      swrCache.invalidate('home_');
      await fetchSocialData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not send request.', 'error');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleRespondRequest = async (req: PendingFriendRequest, accept: boolean) => {
    setBusyActionId(req.id);
    try {
      utils.haptic('medium');
      const { error } = await supabase.rpc('respond_friend_request', {
        p_requester_id: req.id,
        p_accept: accept,
      });
      if (error) throw error;
      if (accept) {
        triggerSuccessPulse('Friend added');
        showToast(`${req.name} added to your friends.`, 'success');
      } else {
        showToast('Request declined.', 'default');
      }
      swrCache.invalidate('home_');
      await fetchSocialData();
    } catch {
      showToast('Could not update request.', 'error');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleCancelRequest = async (req: PendingFriendRequest) => {
    setBusyActionId(req.id);
    try {
      utils.haptic('light');
      const { error } = await supabase.rpc('cancel_friend_request', {
        p_target_user_id: req.id,
      });
      if (error) throw error;
      showToast('Request cancelled.', 'default');
      await fetchSocialData();
    } catch {
      showToast('Could not cancel request.', 'error');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleScannedFriendUrl = async (scannedText: string) => {
    const parsed = utils.parseEkwlyQr(scannedText);
    if (parsed?.type !== 'friend') {
      showToast('Invalid friend QR code.', 'error');
      return;
    }
    try {
      const { data, error } = await supabase.rpc('connect_via_invite_qr', {
        p_friend_id: parsed.friendId,
      });
      if (error) throw error;
      if (data === 'already_friends') {
        showToast('Already connected with this friend.', 'default');
      } else {
        triggerSuccessPulse('Friend connected');
        showToast('Friend connected via QR!', 'success');
      }
      swrCache.invalidate('home_');
      await fetchSocialData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not connect via QR.', 'error');
    }
  };

  const confirmRemoveFriend = async () => {
    if (!friendToRemove || !user) return;
    const friendId = friendToRemove.id;
    await supabase
      .from('connections')
      .delete()
      .or(
        `and(user_id.eq.${user.id},friend_id.eq.${friendId}),and(user_id.eq.${friendId},friend_id.eq.${user.id})`
      );
    if (selectedFriend?.id === friendId) setSelectedFriend(null);
    swrCache.invalidate('home_');
    showToast('Friend removed.', 'success');
    await fetchSocialData();
  };

  const handleCreateSquad = (newSquad: SavedSquad) => {
    const nextSquads = [newSquad, ...savedSquads];
    setSavedSquads(nextSquads);
    utils.saveSquads(user?.id, nextSquads);
    showToast(`Saved "${newSquad.name}" squad.`, 'success');
  };

  const confirmDeleteSquad = () => {
    if (!squadToDelete) return;
    const nextSquads = savedSquads.filter((s) => s.id !== squadToDelete.id);
    setSavedSquads(nextSquads);
    utils.saveSquads(user?.id, nextSquads);
    setSquadToDelete(null);
    showToast('Squad deleted.', 'success');
  };

  const handleShareLink = async () => {
    const shareText = myUsername
      ? `Add me on Ekwly (@${myUsername}) so we can split bills & hangouts faster:`
      : 'Connect with me on Ekwly so we can split bills faster:';
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'Add me on Ekwly', text: shareText, url: friendLink });
      } catch (err) {
        console.error('Error sharing:', err);
      }
    } else {
      navigator.clipboard.writeText(friendLink);
      showToast('Invite link copied.', 'success');
    }
  };

  if (isLoading) {
    return <BrandLoader label="Loading circle..." fullScreen />;
  }

  const totalRequestsCount = incomingRequests.length + outgoingRequests.length;

  return (
    <div className="w-full flex flex-col flex-1 px-4 py-5 md:px-6 bg-transparent pb-28">
      <QrScannerModal
        isOpen={isScanningFriend}
        title="Scan friend QR"
        onClose={() => setIsScanningFriend(false)}
        onScanSuccess={handleScannedFriendUrl}
      />
      <ConfirmSheet
        isOpen={Boolean(friendToRemove)}
        onClose={() => setFriendToRemove(null)}
        onConfirm={confirmRemoveFriend}
        title="Remove friend?"
        description={`Remove ${friendToRemove?.name || 'this user'} from your friends list? You will need to send a request or scan QR to reconnect.`}
        confirmLabel="Remove"
        variant="danger"
      />
      <ConfirmSheet
        isOpen={Boolean(squadToDelete)}
        onClose={() => setSquadToDelete(null)}
        onConfirm={confirmDeleteSquad}
        title="Delete saved squad?"
        description={`Delete "${squadToDelete?.name || ''}"? This will not remove anyone from your friends list.`}
        confirmLabel="Delete squad"
        variant="danger"
      />

      {/* Compact Editorial Header */}
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-main tracking-tight">Friends</h1>
          <p className="text-muted text-xs mt-0.5 truncate">
            {myUsername ? (
              <span className="font-mono text-primary font-semibold">@{myUsername}</span>
            ) : (
              'Private circle · add by @username or QR'
            )}
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowMyQR(true)}
            aria-label="Show my friend QR"
            className="h-9 px-2.5 glass-panel hover:border-primary/40 text-main rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors"
          >
            <QrCode size={15} className="text-primary" /> My QR
          </button>
          <button
            type="button"
            onClick={() => setIsScanningFriend(true)}
            aria-label="Scan friend QR"
            className="h-9 w-9 glass-panel hover:border-primary/40 text-primary rounded-xl flex items-center justify-center transition-colors"
          >
            <ScanLine size={16} />
          </button>
        </div>
      </div>

      {/* Privacy-First Exact @handle Lookup + Share Invite */}
      <div className="flex flex-col gap-2.5 mb-5">
        <form onSubmit={handleLookupByHandle} className="flex gap-2">
          <div className="relative flex-1">
            <div className="absolute inset-y-0 left-0 flex items-center pl-3.5 pointer-events-none text-muted">
              {isLookingUp ? (
                <Loader2 size={15} className="animate-spin text-primary" />
              ) : (
                <AtSign size={15} />
              )}
            </div>
            <input
              type="text"
              value={handleInput}
              onChange={(e) => {
                setHandleInput(e.target.value);
                setHasSearchedHandle(false);
                if (!e.target.value.trim()) setLookupResult(null);
              }}
              placeholder="Find by exact @username or code"
              className="w-full h-11 bg-surface/85 border border-border rounded-xl pl-10 pr-3 text-sm font-medium text-main lowercase"
            />
          </div>
          <button
            type="submit"
            disabled={isLookingUp || handleInput.trim().length < 3}
            className="h-11 px-4 bg-primary hover:bg-primary-hover disabled:opacity-50 text-white rounded-xl font-semibold text-xs shrink-0 transition-colors"
          >
            Find
          </button>
          <button
            type="button"
            onClick={handleShareLink}
            aria-label="Share invite link"
            className="h-11 w-11 glass-panel hover:border-primary/40 text-primary rounded-xl flex items-center justify-center shrink-0 transition-colors"
          >
            {typeof navigator !== 'undefined' && typeof navigator.share === 'function' ? (
              <Share size={15} />
            ) : (
              <Copy size={15} />
            )}
          </button>
        </form>

        {lookupResult ? (
          <div className="glass-panel border-primary/35 rounded-2xl p-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <UserAvatar
                src={lookupResult.avatar_url}
                name={lookupResult.name}
                sizeClass="w-10 h-10"
                iconSize={18}
              />
              <div className="flex flex-col min-w-0">
                <span className="font-semibold text-sm text-main truncate">
                  {lookupResult.name}
                </span>
                {lookupResult.username && (
                  <span className="text-xs font-mono text-primary truncate">
                    @{lookupResult.username}
                  </span>
                )}
              </div>
            </div>
            {lookupResult.relation_status === 'accepted' ? (
              <span className="px-3 py-1.5 rounded-lg bg-emerald-500/12 text-emerald-500 text-xs font-semibold shrink-0">
                Friends
              </span>
            ) : lookupResult.relation_status === 'outgoing' ? (
              <span className="px-3 py-1.5 rounded-lg bg-page border border-border text-muted text-xs font-semibold shrink-0">
                Requested
              </span>
            ) : lookupResult.relation_status === 'incoming' ? (
              <button
                type="button"
                disabled={busyActionId === lookupResult.id}
                onClick={() =>
                  handleRespondRequest(
                    {
                      id: lookupResult.id,
                      name: lookupResult.name,
                      username: lookupResult.username,
                      avatar_url: lookupResult.avatar_url,
                      created_at: new Date().toISOString(),
                    },
                    true
                  )
                }
                className="h-9 px-3.5 rounded-xl bg-success text-white font-semibold text-xs shrink-0"
              >
                Accept
              </button>
            ) : (
              <button
                type="button"
                disabled={busyActionId === lookupResult.id}
                onClick={() => handleSendRequest(lookupResult.id, lookupResult.name)}
                className="h-9 px-3.5 rounded-xl bg-primary hover:bg-primary-hover text-white font-semibold text-xs shrink-0 flex items-center gap-1"
              >
                <UserPlus size={13} /> Request
              </button>
            )}
          </div>
        ) : (
          hasSearchedHandle && (
            <div className="surface-card rounded-xl px-3.5 py-2.5 text-xs text-muted">
              No exact match found. For privacy, enter your friend&apos;s exact{' '}
              <strong className="text-main">@username</strong>, 8-character code, or scan their QR.
            </div>
          )
        )}
      </div>

      {/* 3-Tab Spring Switcher: Friends | Requests | Squads */}
      <div className="glass-panel rounded-2xl p-1 grid grid-cols-3 gap-1 relative mb-5">
        {(
          [
            { id: 'friends', label: 'Friends', count: friends.length, highlight: false },
            {
              id: 'requests',
              label: 'Requests',
              count: incomingRequests.length || totalRequestsCount,
              highlight: incomingRequests.length > 0,
            },
            { id: 'squads', label: 'Squads', count: savedSquads.length, highlight: false },
          ] as const
        ).map((tab) => {
          const isActive = socialTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                utils.haptic('light');
                setSocialTab(tab.id);
              }}
              className={`relative z-10 py-2 px-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                isActive ? 'text-white' : 'text-muted hover:text-main'
              }`}
            >
              {isActive && (
                <motion.div
                  layoutId="ekwly-friends-tab"
                  transition={{ type: 'spring', stiffness: 500, damping: 34, mass: 0.8 }}
                  className="absolute inset-0 bg-primary rounded-xl -z-10"
                />
              )}
              <span>{tab.label}</span>
              {tab.count > 0 && (
                <span
                  className={`text-[0.65rem] tabular-nums px-1.5 py-0.5 rounded-full leading-none ${
                    tab.highlight && !isActive
                      ? 'bg-danger text-white font-bold'
                      : isActive
                        ? 'bg-white/20 text-white'
                        : 'text-muted'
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
        {socialTab === 'friends' && (
          <motion.div
            key="tab-friends"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14 }}
            className="flex flex-col gap-6"
          >
            <section>
              <div className="flex items-center justify-between mb-2.5 px-0.5">
                <h2 className="text-xs font-semibold text-muted">Your circle ({friends.length})</h2>
                {friends.length > 0 && (
                  <span className="text-xs text-muted">Tap for quick split &amp; stats</span>
                )}
              </div>
              <div className="surface-card rounded-2xl divide-y divide-border overflow-hidden flex flex-col">
                {friends.length === 0 ? (
                  <div className="p-8 flex flex-col items-center justify-center text-center">
                    <UserPlus size={26} className="text-muted/50 mb-2" />
                    <p className="text-main font-semibold text-sm mb-1">No friends yet</p>
                    <p className="text-muted text-xs max-w-xs leading-relaxed">
                      Add friends by their exact <strong>@username</strong>, scan their QR code, or
                      share your invite link.
                    </p>
                  </div>
                ) : (
                  friends.map((friend) => (
                    <div
                      key={friend.id}
                      className="flex items-center justify-between gap-2 p-3.5 hover:bg-subtle/40 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          utils.haptic('light');
                          setSelectedFriend(friend);
                        }}
                        className="flex items-center gap-3 flex-1 min-w-0 text-left"
                      >
                        <UserAvatar
                          src={friend.avatar_url}
                          name={friend.name}
                          sizeClass="w-10 h-10"
                          iconSize={18}
                        />
                        <div className="flex flex-col min-w-0 flex-1 pr-2">
                          <span className="font-semibold text-main text-sm truncate">
                            {friend.name || 'Ekwly User'}
                          </span>
                          <span className="text-xs text-muted truncate mt-0.5 font-mono">
                            {friend.username
                              ? `@${friend.username}`
                              : friend.upi_id || 'View shared history & balance'}
                          </span>
                        </div>
                        <ChevronRight size={16} className="text-muted/60 shrink-0" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setFriendToRemove(friend)}
                        className="p-2 text-muted hover:text-danger hover:bg-danger/10 rounded-xl transition-colors shrink-0"
                        aria-label={`Remove ${friend.name}`}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </section>

            {suggestions.length > 0 && (
              <section>
                <h2 className="text-xs font-semibold text-muted mb-2.5 px-0.5">
                  People you&apos;ve split bills with
                </h2>
                <div className="surface-card rounded-2xl divide-y divide-border overflow-hidden">
                  {suggestions.map((s) => (
                    <div key={s.id} className="flex items-center justify-between p-3.5">
                      <div className="flex items-center gap-3 min-w-0 pr-2">
                        <UserAvatar
                          src={s.avatar_url}
                          name={s.name}
                          sizeClass="w-9 h-9"
                          iconSize={16}
                          className="bg-amber-500/12 text-amber-500 border-amber-500/25"
                        />
                        <div className="flex flex-col min-w-0">
                          <span className="font-semibold text-sm text-main truncate">{s.name}</span>
                          <span className="text-xs text-muted tabular-nums">
                            {s.sharedCount} shared {s.sharedCount === 1 ? 'bill' : 'bills'}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busyActionId === s.id}
                        onClick={() => handleSendRequest(s.id, s.name)}
                        className="h-8 px-3 bg-page hover:bg-subtle text-primary border border-border rounded-lg font-semibold text-xs shrink-0"
                      >
                        + Request
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {recentActivity.length > 0 && (
              <section>
                <h2 className="text-xs font-semibold text-muted mb-2.5 px-0.5">
                  Recent shared activity
                </h2>
                <div className="surface-card rounded-2xl divide-y divide-border overflow-hidden">
                  {recentActivity.map((act) => {
                    const isClickable =
                      (act.kind === 'bill' && Boolean(onOpenSession)) ||
                      ((act.kind === 'hangout' || act.kind === 'vacation') && Boolean(onOpenTrip));
                    const Icon =
                      act.kind === 'settled'
                        ? CheckCircle2
                        : act.kind === 'hangout'
                          ? Compass
                          : act.kind === 'vacation'
                            ? Calendar
                            : Receipt;
                    return (
                      <button
                        key={act.id}
                        type="button"
                        disabled={!isClickable}
                        onClick={() => {
                          if (act.kind === 'bill' && onOpenSession) {
                            utils.haptic('light');
                            onOpenSession(act.ref_id);
                          } else if (
                            (act.kind === 'hangout' || act.kind === 'vacation') &&
                            onOpenTrip
                          ) {
                            utils.haptic('light');
                            onOpenTrip(act.ref_id);
                          }
                        }}
                        className="w-full p-3.5 flex items-center justify-between gap-3 text-left hover:bg-subtle/40 disabled:hover:bg-transparent disabled:cursor-default transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                              act.kind === 'settled'
                                ? 'bg-emerald-500/12 text-emerald-500'
                                : 'bg-primary/12 text-primary'
                            }`}
                          >
                            <Icon size={16} />
                          </div>
                          <div className="flex flex-col min-w-0">
                            <span className="text-sm font-semibold text-main truncate">
                              {act.title}
                            </span>
                            <span className="text-xs text-muted truncate">{act.subtitle}</span>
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
              </section>
            )}
          </motion.div>
        )}

        {socialTab === 'requests' && (
          <motion.div
            key="tab-requests"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14 }}
            className="flex flex-col gap-5"
          >
            <section>
              <h2 className="text-xs font-semibold text-muted mb-2.5 px-0.5">
                Incoming requests ({incomingRequests.length})
              </h2>
              <div className="surface-card rounded-2xl divide-y divide-border overflow-hidden">
                {incomingRequests.length === 0 ? (
                  <div className="p-7 text-center flex flex-col items-center gap-1.5">
                    <UserCheck size={22} className="text-muted/50" />
                    <span className="text-xs text-muted">No pending incoming friend requests.</span>
                  </div>
                ) : (
                  incomingRequests.map((req) => (
                    <div key={req.id} className="p-3.5 flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-3 min-w-0">
                        <UserAvatar
                          src={req.avatar_url}
                          name={req.name}
                          sizeClass="w-10 h-10"
                          iconSize={18}
                        />
                        <div className="flex flex-col min-w-0">
                          <span className="font-semibold text-sm text-main truncate">
                            {req.name}
                          </span>
                          <span className="text-xs font-mono text-muted truncate">
                            {req.username ? `@${req.username}` : 'Wants to connect'}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={busyActionId === req.id}
                          onClick={() => handleRespondRequest(req, true)}
                          className="h-9 px-3 bg-primary hover:bg-primary-hover text-white rounded-xl font-semibold text-xs flex items-center gap-1"
                        >
                          <Check size={14} /> Accept
                        </button>
                        <button
                          type="button"
                          disabled={busyActionId === req.id}
                          onClick={() => handleRespondRequest(req, false)}
                          aria-label={`Decline ${req.name}`}
                          className="h-9 w-9 bg-page hover:bg-danger/10 text-muted hover:text-danger border border-border rounded-xl flex items-center justify-center"
                        >
                          <X size={15} />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>

            <section>
              <h2 className="text-xs font-semibold text-muted mb-2.5 px-0.5">
                Sent requests ({outgoingRequests.length})
              </h2>
              <div className="surface-card rounded-2xl divide-y divide-border overflow-hidden">
                {outgoingRequests.length === 0 ? (
                  <div className="p-6 text-center flex flex-col items-center gap-1.5">
                    <Clock size={20} className="text-muted/50" />
                    <span className="text-xs text-muted">No outgoing requests waiting.</span>
                  </div>
                ) : (
                  outgoingRequests.map((req) => (
                    <div key={req.id} className="p-3.5 flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-3 min-w-0">
                        <UserAvatar
                          src={req.avatar_url}
                          name={req.name}
                          sizeClass="w-9 h-9"
                          iconSize={16}
                        />
                        <div className="flex flex-col min-w-0">
                          <span className="font-semibold text-sm text-main truncate">
                            {req.name}
                          </span>
                          <span className="text-xs font-mono text-muted truncate">
                            {req.username ? `@${req.username}` : 'Pending approval'}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busyActionId === req.id}
                        onClick={() => handleCancelRequest(req)}
                        className="h-8 px-3 bg-page hover:bg-subtle text-muted hover:text-danger border border-border rounded-lg text-xs font-semibold shrink-0"
                      >
                        Cancel
                      </button>
                    </div>
                  ))
                )}
              </div>
            </section>
          </motion.div>
        )}

        {socialTab === 'squads' && (
          <motion.div
            key="tab-squads"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14 }}
          >
            <SavedSquadsSection
              squads={savedSquads}
              onOpenCreate={() => {
                utils.haptic('light');
                setShowSquadModal(true);
              }}
              onRequestDelete={setSquadToDelete}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* My Friend QR Sheet */}
      <BottomSheet isOpen={showMyQR} onClose={() => setShowMyQR(false)} title="My friend QR">
        <div className="flex flex-col items-center pb-4 gap-4">
          <p className="text-xs text-muted text-center max-w-xs">
            Friends can scan this QR to connect instantly, or search your handle below.
          </p>
          <div className="bg-white p-5 rounded-3xl border border-border">
            <QRCode value={friendLink} size={210} />
          </div>
          <div className="w-full grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                if (!myUsername) return;
                navigator.clipboard?.writeText(`@${myUsername}`);
                showToast(`Copied @${myUsername}`, 'success');
              }}
              className="bg-page border border-border rounded-xl px-3.5 py-2.5 text-center hover:border-primary/40"
            >
              <p className="text-[0.68rem] font-medium text-muted mb-0.5">Username</p>
              <p className="text-sm font-mono font-bold text-primary truncate">
                {myUsername ? `@${myUsername}` : 'Set in Profile'}
              </p>
            </button>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(myShortCode);
                showToast('Friend code copied.', 'success');
              }}
              className="bg-page border border-border rounded-xl px-3.5 py-2.5 text-center hover:border-primary/40"
            >
              <p className="text-[0.68rem] font-medium text-muted mb-0.5">Friend code</p>
              <p className="text-sm font-mono font-bold text-main truncate tabular-nums">
                {myShortCode}
              </p>
            </button>
          </div>
        </div>
      </BottomSheet>

      <CreateSquadSheet
        isOpen={showSquadModal}
        onClose={() => setShowSquadModal(false)}
        friends={friends}
        onCreateSquad={handleCreateSquad}
      />
      <FriendDossierSheet
        friend={selectedFriend}
        onClose={() => setSelectedFriend(null)}
        user={user}
        myUpiId={myUpiId}
        onQuickSplitWithFriend={onQuickSplitWithFriend}
      />
    </div>
  );
}
