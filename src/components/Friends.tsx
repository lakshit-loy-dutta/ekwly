import { useState, useEffect, useCallback } from 'react';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import QRCode from 'react-qr-code';
import {
  ChevronRight,
  Copy,
  Loader2,
  QrCode,
  ScanLine,
  Search,
  Share,
  Trash2,
  User,
  UserPlus,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { swrCache } from '../lib/swrCache';
import { showToast, utils } from '../lib/utils';
import type { CoDinerSuggestion, SavedSquad } from '../lib/types';
import BottomSheet from './ui/BottomSheet';
import ConfirmSheet from './ui/ConfirmSheet';
import BrandLoader from './ui/BrandLoader';
import QrScannerModal from './ui/QrScannerModal';
import SavedSquadsSection from './friends/SavedSquadsSection';
import CreateSquadSheet, { type FriendProfileItem } from './friends/CreateSquadSheet';
import FriendDossierSheet from './friends/FriendDossierSheet';

interface CachedFriendsData {
  friends: FriendProfileItem[];
  suggestions: CoDinerSuggestion[];
  myUpiId: string | null;
}

interface Props {
  user: SupabaseUser | null;
  onBack: () => void;
}

export default function Friends({ user }: Props) {
  const cacheKey = `friends_${user?.id || 'guest'}`;
  const cached = swrCache.get<CachedFriendsData>(cacheKey);

  const [friends, setFriends] = useState<FriendProfileItem[]>(cached?.friends || []);
  const [suggestions, setSuggestions] = useState<CoDinerSuggestion[]>(cached?.suggestions || []);
  const [savedSquads, setSavedSquads] = useState<SavedSquad[]>(() =>
    utils.getSavedSquads(user?.id)
  );
  const [myUpiId, setMyUpiId] = useState<string | null>(cached?.myUpiId || null);
  const [isLoading, setIsLoading] = useState(!cached);

  const [showMyQR, setShowMyQR] = useState(false);
  const [isScanningFriend, setIsScanningFriend] = useState(false);
  const [friendToRemove, setFriendToRemove] = useState<FriendProfileItem | null>(null);
  const [showSquadModal, setShowSquadModal] = useState(false);
  const [squadToDelete, setSquadToDelete] = useState<SavedSquad | null>(null);
  const [selectedFriend, setSelectedFriend] = useState<FriendProfileItem | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<FriendProfileItem[]>([]);
  const [isSearchingUsers, setIsSearchingUsers] = useState(false);

  const friendLink =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?add_friend=${user?.id}`
      : '';

  const fetchNetworkAndSuggestions = useCallback(async () => {
    if (!user || user.is_anonymous) {
      setSavedSquads(utils.getSavedSquads(null));
      setIsLoading(false);
      return;
    }
    setSavedSquads(utils.getSavedSquads(user.id));

    const [connectionsRes, myProfileRes, myMembershipsRes, hostedSessionsRes] = await Promise.all([
      supabase
        .from('connections')
        .select('user_id, friend_id')
        .or(`user_id.eq.${user.id},friend_id.eq.${user.id}`),
      supabase.from('profiles').select('upi_id').eq('id', user.id).maybeSingle(),
      supabase.from('members').select('session_id').eq('user_id', user.id).limit(50),
      supabase.from('sessions').select('id').eq('host_id', user.id).limit(50),
    ]);

    const resolvedMyUpi = myProfileRes.data?.upi_id || null;
    setMyUpiId(resolvedMyUpi);

    const connections = connectionsRes.data || [];
    const friendIds = Array.from(
      new Set(connections.map((c) => (c.user_id === user.id ? c.friend_id : c.user_id)))
    );

    let loadedFriends: FriendProfileItem[] = [];
    if (friendIds.length > 0) {
      const { data: profiles } = await supabase.rpc('get_related_profiles', {
        p_user_ids: friendIds,
      });
      if (profiles) loadedFriends = profiles as FriendProfileItem[];
    }
    setFriends(loadedFriends);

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

      const friendIdSet = new Set(friendIds);
      const coDinerCounts = new Map<string, Set<string>>();
      for (const row of coMembers || []) {
        const uid = row.user_id as string | null;
        if (!uid || uid === user.id || friendIdSet.has(uid)) continue;
        if (!coDinerCounts.has(uid)) coDinerCounts.set(uid, new Set());
        coDinerCounts.get(uid)!.add(row.session_id);
      }

      const candidateIds = Array.from(coDinerCounts.keys()).slice(0, 8);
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
      suggestions: builtSuggestions,
      myUpiId: resolvedMyUpi,
    });
    setIsLoading(false);
  }, [user, cacheKey]);

  useEffect(() => {
    fetchNetworkAndSuggestions();
  }, [fetchNetworkAndSuggestions]);

  useEffect(() => {
    if (searchQuery.trim().length < 2) {
      setSearchResults([]);
      setIsSearchingUsers(false);
      return;
    }
    const timer = setTimeout(async () => {
      setIsSearchingUsers(true);
      const { data } = await supabase.rpc('search_public_profiles', {
        p_query: searchQuery.trim(),
      });
      const filtered: FriendProfileItem[] = (
        (data || []) as { id: string; name: string; avatar_url: string | null }[]
      ).map((p) => ({ ...p, upi_id: null }));
      setSearchResults(filtered);
      setIsSearchingUsers(false);
    }, 280);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const handleConnectUser = async (targetUserId: string, targetName?: string) => {
    if (!user || user.is_anonymous) {
      showToast('Sign in to add friends.', 'error');
      return;
    }
    if (targetUserId === user.id) {
      showToast("You can't add yourself as a friend.", 'default');
      return;
    }
    if (friends.some((f) => f.id === targetUserId)) {
      showToast('Already connected.', 'default');
      return;
    }
    utils.haptic('medium');
    const { error } = await supabase
      .from('connections')
      .insert({ user_id: user.id, friend_id: targetUserId });
    if (error) {
      showToast('Could not add friend or already connected.', 'error');
    } else {
      showToast(`${targetName || 'Friend'} added to your network.`, 'success');
      setSearchQuery('');
      setSearchResults([]);
      fetchNetworkAndSuggestions();
    }
  };

  const handleScannedFriendUrl = async (scannedText: string) => {
    const parsed = utils.parseEkwlyQr(scannedText);
    if (parsed?.type !== 'friend') {
      showToast('Invalid friend QR code.', 'error');
      return;
    }
    await handleConnectUser(parsed.friendId);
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
    const updated = friends.filter((f) => f.id !== friendId);
    setFriends(updated);
    swrCache.set<CachedFriendsData>(cacheKey, { friends: updated, suggestions, myUpiId });
    if (selectedFriend?.id === friendId) setSelectedFriend(null);
    showToast('Friend removed.', 'success');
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
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Add me on Ekwly',
          text: 'Connect with me on Ekwly so we can split bills faster.',
          url: friendLink,
        });
      } catch (err) {
        console.error('Error sharing:', err);
      }
    } else {
      navigator.clipboard.writeText(friendLink);
      showToast('Invite link copied.', 'success');
    }
  };

  if (isLoading) {
    return <BrandLoader label="Loading network..." fullScreen />;
  }

  return (
    <div className="w-full flex flex-col flex-1 px-4 py-5 md:px-6 bg-page pb-28">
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
        description={`Remove ${friendToRemove?.name || 'this user'} from your Ekwly connections?`}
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
      <div className="flex items-start justify-between gap-3 mb-5">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-main tracking-tight">Friends &amp; squads</h1>
          <p className="text-muted text-xs mt-0.5">
            Quick-add crews, UPI profiles, and shared outings
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowMyQR(true)}
            aria-label="Show my friend QR"
            className="h-9 px-2.5 surface-card hover:border-primary/40 text-main rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors"
          >
            <QrCode size={15} className="text-primary" /> My QR
          </button>
          <button
            type="button"
            onClick={() => setIsScanningFriend(true)}
            aria-label="Scan friend QR"
            className="h-9 w-9 surface-card hover:border-primary/40 text-primary rounded-xl flex items-center justify-center transition-colors"
          >
            <ScanLine size={16} />
          </button>
        </div>
      </div>

      {/* Live User Search + Share Invite */}
      <div className="flex flex-col gap-2.5 mb-6">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <div className="absolute inset-y-0 left-0 flex items-center pl-3.5 pointer-events-none text-muted">
              {isSearchingUsers ? (
                <Loader2 size={15} className="animate-spin text-primary" />
              ) : (
                <Search size={15} />
              )}
            </div>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Ekwly users by name..."
              className="w-full h-11 bg-surface border border-border rounded-xl pl-10 pr-4 text-sm font-medium text-main"
            />
          </div>
          <button
            type="button"
            onClick={handleShareLink}
            className="h-11 px-3.5 surface-card hover:border-primary/40 text-primary rounded-xl font-semibold text-xs flex items-center gap-1.5 shrink-0 transition-colors"
          >
            {typeof navigator !== 'undefined' && typeof navigator.share === 'function' ? (
              <Share size={15} />
            ) : (
              <Copy size={15} />
            )}
            Invite
          </button>
        </div>

        {searchResults.length > 0 && (
          <div className="surface-card rounded-2xl divide-y divide-border overflow-hidden">
            {searchResults.map((profile) => {
              const isAlreadyFriend = friends.some((f) => f.id === profile.id);
              return (
                <div
                  key={profile.id}
                  className="flex items-center justify-between px-3.5 py-2.5 hover:bg-subtle/40"
                >
                  <div className="flex items-center gap-3 min-w-0 pr-2">
                    <div className="w-9 h-9 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold overflow-hidden shrink-0 border border-primary/20">
                      {profile.avatar_url ? (
                        <img
                          src={profile.avatar_url}
                          alt=""
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <User size={16} />
                      )}
                    </div>
                    <span className="font-semibold text-sm text-main truncate">{profile.name}</span>
                  </div>
                  <button
                    type="button"
                    disabled={isAlreadyFriend}
                    onClick={() => handleConnectUser(profile.id, profile.name)}
                    className={`h-8 px-3 rounded-lg font-semibold text-xs shrink-0 ${
                      isAlreadyFriend
                        ? 'bg-page text-muted border border-border'
                        : 'bg-primary text-white'
                    }`}
                  >
                    {isAlreadyFriend ? 'Connected' : '+ Connect'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <SavedSquadsSection
        squads={savedSquads}
        onOpenCreate={() => {
          utils.haptic('light');
          setShowSquadModal(true);
        }}
        onRequestDelete={setSquadToDelete}
      />

      {suggestions.length > 0 && (
        <section className="mb-6">
          <h2 className="text-xs font-semibold text-muted mb-2.5 px-0.5">
            People you&apos;ve dined with
          </h2>
          <div className="surface-card rounded-2xl divide-y divide-border overflow-hidden">
            {suggestions.map((s) => (
              <div key={s.id} className="flex items-center justify-between p-3.5">
                <div className="flex items-center gap-3 min-w-0 pr-2">
                  <div className="w-9 h-9 rounded-full bg-amber-500/12 text-amber-500 flex items-center justify-center font-bold overflow-hidden shrink-0">
                    {s.avatar_url ? (
                      <img src={s.avatar_url} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <User size={16} />
                    )}
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className="font-semibold text-sm text-main truncate">{s.name}</span>
                    <span className="text-xs text-muted tabular-nums">
                      {s.sharedCount} shared {s.sharedCount === 1 ? 'bill' : 'bills'}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleConnectUser(s.id, s.name)}
                  className="h-8 px-3 bg-page hover:bg-subtle text-primary border border-border rounded-lg font-semibold text-xs shrink-0"
                >
                  + Add
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Connected Friends List (Semantic Buttons — No Nested Clickables) */}
      <section>
        <div className="flex items-center justify-between mb-2.5 px-0.5">
          <h2 className="text-xs font-semibold text-muted">Your friends ({friends.length})</h2>
          {friends.length > 0 && <span className="text-xs text-muted">Tap a friend for stats</span>}
        </div>

        <div className="surface-card rounded-2xl divide-y divide-border overflow-hidden flex flex-col">
          {friends.length === 0 ? (
            <div className="p-8 flex flex-col items-center justify-center text-center">
              <UserPlus size={26} className="text-muted/50 mb-2" />
              <p className="text-main font-semibold text-sm mb-1">No friends connected yet</p>
              <p className="text-muted text-xs max-w-xs">
                Search by name above or share your invite link to add friends.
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
                  <div className="w-10 h-10 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold overflow-hidden shrink-0 border border-primary/20">
                    {friend.avatar_url ? (
                      <img src={friend.avatar_url} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <User size={18} />
                    )}
                  </div>
                  <div className="flex flex-col min-w-0 flex-1 pr-2">
                    <span className="font-semibold text-main text-sm truncate">
                      {friend.name || 'Ekwly User'}
                    </span>
                    <span className="text-xs text-muted truncate mt-0.5">
                      {friend.upi_id || 'View shared outings & balance'}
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

      <BottomSheet isOpen={showMyQR} onClose={() => setShowMyQR(false)} title="My friend QR">
        <div className="flex flex-col items-center pb-4">
          <p className="text-xs text-muted text-center mb-5 max-w-xs">
            Have a friend scan this code to connect with you on Ekwly.
          </p>
          <div className="bg-white p-5 rounded-3xl border border-border mb-5">
            <QRCode value={friendLink} size={210} />
          </div>
          <div className="bg-page border border-border rounded-xl px-5 py-3 w-full text-center">
            <p className="text-xs font-medium text-muted mb-0.5">Friend ID</p>
            <p className="text-base font-mono font-bold text-primary truncate tabular-nums">
              {user?.id.split('-')[0]}
            </p>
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
      />
    </div>
  );
}
