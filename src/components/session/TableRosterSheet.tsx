import { useState, useEffect, useMemo } from 'react';
import { BookmarkPlus, Loader2, Radio, Trash2, UserPlus, Users } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useSessionContext } from '../../lib/SessionContext';
import { utils, showToast } from '../../lib/utils';
import type { SavedSquad } from '../../lib/types';
import BottomSheet from '../ui/BottomSheet';
import UserAvatar from '../ui/UserAvatar';

interface FriendQuickChip {
  id: string;
  name: string;
  username?: string | null;
  avatar_url: string | null;
}

interface ExactHandleMatch {
  id: string;
  name: string;
  username: string | null;
  avatar_url: string | null;
  relation_status: 'none' | 'accepted' | 'incoming' | 'outgoing';
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  savedSquads: SavedSquad[];
  onSquadsChange: (next: SavedSquad[]) => void;
  onApplySquad: (squad: SavedSquad) => void;
}

export default function TableRosterSheet({
  isOpen,
  onClose,
  savedSquads,
  onSquadsChange,
  onApplySquad,
}: Props) {
  const { isHost, members, currentUserId, hostId, isRealtimeActive, enableRealtime, actions } =
    useSessionContext();
  const [newMemberName, setNewMemberName] = useState('');
  const [myFriends, setMyFriends] = useState<FriendQuickChip[]>([]);
  const [exactMatch, setExactMatch] = useState<ExactHandleMatch | null>(null);
  const [isLookingUpHandle, setIsLookingUpHandle] = useState(false);
  const [friendPromptUser, setFriendPromptUser] = useState<ExactHandleMatch | null>(null);
  const [isSendingReq, setIsSendingReq] = useState(false);
  const [showSaveSquadForm, setShowSaveSquadForm] = useState(false);
  const [newSquadNameInput, setNewSquadNameInput] = useState('');

  useEffect(() => {
    if (!currentUserId || !isOpen) return;
    let active = true;
    setFriendPromptUser(null);
    supabase.rpc('get_social_graph').then(({ data }) => {
      if (!active || !data) return;
      const payload = data as { friends?: FriendQuickChip[] };
      if (Array.isArray(payload.friends)) {
        setMyFriends(payload.friends);
      }
    });
    return () => {
      active = false;
    };
  }, [currentUserId, isOpen]);

  // Only query backend when the host explicitly types an @handle (never scrapes all users by name)
  useEffect(() => {
    const raw = newMemberName.trim();
    if (!isHost || !isOpen || !raw.startsWith('@') || raw.length < 4) {
      setExactMatch(null);
      setIsLookingUpHandle(false);
      return;
    }
    let active = true;
    setIsLookingUpHandle(true);
    const timer = window.setTimeout(async () => {
      const { data } = await supabase.rpc('lookup_user_by_handle', { p_handle: raw });
      if (!active) return;
      const rows = (data || []) as ExactHandleMatch[];
      setExactMatch(rows[0] || null);
      setIsLookingUpHandle(false);
    }, 300);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [isHost, isOpen, newMemberName]);

  const filteredFriends = useMemo(() => {
    const q = newMemberName.trim().toLowerCase().replace(/^@/, '');
    if (!q) return myFriends;
    return myFriends.filter(
      (f) =>
        f.name.toLowerCase().includes(q) || (f.username && f.username.toLowerCase().includes(q))
    );
  }, [myFriends, newMemberName]);

  const handleAddLinkedHandle = async (match: ExactHandleMatch) => {
    await actions.addMemberToDB(match.name, match.id);
    setNewMemberName('');
    setExactMatch(null);
    if (match.relation_status === 'none') {
      setFriendPromptUser(match);
    }
  };

  const handleSendFriendPrompt = async () => {
    if (!friendPromptUser) return;
    setIsSendingReq(true);
    try {
      const { data, error } = await supabase.rpc('send_friend_request', {
        p_target_user_id: friendPromptUser.id,
      });
      if (error) throw error;
      showToast(
        data === 'accepted'
          ? `Connected with ${friendPromptUser.name}!`
          : `Friend request sent to ${friendPromptUser.name}.`,
        'success'
      );
      setFriendPromptUser(null);
    } catch {
      showToast('Could not send friend request.', 'error');
    } finally {
      setIsSendingReq(false);
    }
  };

  const handleSaveCurrentTableAsSquad = () => {
    const trimmed = newSquadNameInput.trim();
    if (!trimmed) return showToast('Enter a name for this squad.', 'error');
    const nonSelfMembers = members
      .filter((m) => !currentUserId || m.user_id !== currentUserId)
      .map((m) => ({ name: m.name, user_id: m.user_id || null }));
    if (nonSelfMembers.length === 0) {
      return showToast('Add at least one other person to save a squad.', 'error');
    }
    const newSquad: SavedSquad = {
      id: utils.generateId(),
      name: trimmed,
      members: nonSelfMembers,
      createdAt: new Date().toISOString(),
    };
    const next = [newSquad, ...savedSquads];
    utils.saveSquads(currentUserId, next);
    onSquadsChange(next);
    setNewSquadNameInput('');
    setShowSaveSquadForm(false);
    showToast(`Saved "${trimmed}" squad.`, 'success');
  };

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title="People at the table">
      <div className="flex flex-col gap-5 pb-4">
        {isHost ? (
          <>
            <div className="flex flex-col gap-1.5">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newMemberName}
                  onChange={(e) => setNewMemberName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && newMemberName.trim()) {
                      if (exactMatch) {
                        void handleAddLinkedHandle(exactMatch);
                      } else if (!newMemberName.trim().startsWith('@')) {
                        actions.addMemberToDB(newMemberName.trim());
                        setNewMemberName('');
                      }
                    }
                  }}
                  placeholder="Guest name, filter friends, or @username"
                  className="flex-1 h-11 bg-page border border-border rounded-xl px-3.5 text-sm font-medium"
                />
                <button
                  type="button"
                  onClick={() => {
                    const clean = newMemberName.trim().replace(/^@/, '');
                    if (!clean) return;
                    actions.addMemberToDB(clean);
                    setNewMemberName('');
                  }}
                  className="h-11 px-4 bg-primary hover:bg-primary-hover text-white rounded-xl font-semibold text-xs shrink-0"
                >
                  Add guest
                </button>
              </div>
              <p className="text-[0.7rem] text-muted px-0.5">
                Type any name to add as guest, or prefix with <strong>@username</strong> to link an
                Ekwly user.
              </p>
            </div>

            {/* Exact @username Match Card */}
            {isLookingUpHandle ? (
              <div className="flex items-center gap-2 px-3 py-2 text-xs text-muted">
                <Loader2 size={13} className="animate-spin text-primary" /> Checking handle...
              </div>
            ) : (
              exactMatch && (
                <div className="bg-page border border-primary/35 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <UserAvatar
                      src={exactMatch.avatar_url}
                      name={exactMatch.name}
                      sizeClass="w-8 h-8"
                      iconSize={15}
                    />
                    <div className="flex flex-col min-w-0">
                      <span className="font-semibold text-sm text-main truncate">
                        {exactMatch.name}
                      </span>
                      {exactMatch.username && (
                        <span className="text-[0.7rem] font-mono text-primary truncate">
                          @{exactMatch.username}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={members.some((m) => m.user_id === exactMatch.id)}
                    onClick={() => void handleAddLinkedHandle(exactMatch)}
                    className="h-8 px-3 bg-primary hover:bg-primary-hover disabled:opacity-50 text-white rounded-lg text-xs font-semibold shrink-0"
                  >
                    {members.some((m) => m.user_id === exactMatch.id)
                      ? 'At table'
                      : '+ Add to table'}
                  </button>
                </div>
              )
            )}

            {/* Optional Friend Request Prompt After Adding a Non-Friend Ekwly User */}
            {friendPromptUser && (
              <div className="bg-primary/10 border border-primary/30 rounded-2xl p-3.5 flex flex-col gap-2.5">
                <div className="flex items-start gap-2.5">
                  <UserPlus size={16} className="text-primary shrink-0 mt-0.5" />
                  <p className="text-xs text-main leading-relaxed">
                    Added <strong>{friendPromptUser.name}</strong> to the table. Send a friend
                    request so they&apos;re 1 tap away next time?
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isSendingReq}
                    onClick={handleSendFriendPrompt}
                    className="flex-1 h-9 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    {isSendingReq && <Loader2 size={12} className="animate-spin" />}
                    Send request
                  </button>
                  <button
                    type="button"
                    onClick={() => setFriendPromptUser(null)}
                    className="h-9 px-3.5 bg-surface border border-border text-muted hover:text-main rounded-xl text-xs font-semibold"
                  >
                    Skip
                  </button>
                </div>
              </div>
            )}

            {savedSquads.length > 0 && (
              <div className="flex flex-col gap-2">
                <span className="text-xs font-semibold text-muted flex items-center gap-1.5">
                  <Users size={12} className="text-primary" /> Saved squads
                </span>
                <div className="flex flex-wrap gap-2">
                  {savedSquads.map((squad) => (
                    <button
                      key={squad.id}
                      type="button"
                      onClick={() => onApplySquad(squad)}
                      className="min-h-9 px-3 py-1.5 rounded-xl text-xs font-semibold bg-primary/10 hover:bg-primary/15 text-primary border border-primary/25 transition-colors"
                    >
                      + {squad.name} ({squad.members.length})
                    </button>
                  ))}
                </div>
              </div>
            )}

            {filteredFriends.length > 0 && (
              <div className="flex flex-col gap-2">
                <span className="text-xs font-semibold text-muted">
                  {newMemberName.trim() ? 'Matching friends' : 'Your friends'}
                </span>
                <div className="flex flex-wrap gap-2">
                  {filteredFriends.map((f) => {
                    const inRoom = members.some(
                      (m) => m.user_id === f.id || m.name.toLowerCase() === f.name.toLowerCase()
                    );
                    return (
                      <button
                        key={f.id}
                        type="button"
                        disabled={inRoom}
                        onClick={() => {
                          utils.haptic('light');
                          actions.addMemberToDB(f.name, f.id);
                          setNewMemberName('');
                        }}
                        className={`min-h-9 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors flex items-center gap-1.5 ${
                          inRoom
                            ? 'bg-primary/10 border-primary/30 text-primary opacity-65'
                            : 'bg-page border-border text-main hover:border-primary/40'
                        }`}
                      >
                        <span>{inRoom ? `✓ ${f.name}` : `+ ${f.name}`}</span>
                        {f.username && (
                          <span className="text-[0.65rem] font-mono text-muted">@{f.username}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        ) : (
          currentUserId &&
          !members.some((m) => m.user_id === currentUserId) && (
            <div className="flex gap-2">
              <input
                type="text"
                value={newMemberName}
                onChange={(e) => setNewMemberName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && newMemberName.trim()) {
                    actions.addMemberToDB(newMemberName.trim(), currentUserId);
                    setNewMemberName('');
                  }
                }}
                placeholder="Your name to join table..."
                className="flex-1 h-11 bg-page border border-border rounded-xl px-3.5 text-sm font-medium"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newMemberName.trim()) return;
                  actions.addMemberToDB(newMemberName.trim(), currentUserId);
                  setNewMemberName('');
                }}
                className="h-11 px-4 bg-primary text-white rounded-xl font-semibold text-xs shrink-0"
              >
                Join table
              </button>
            </div>
          )
        )}

        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted">
              Current table ({members.length})
            </span>
            {members.length > 1 && (
              <button
                type="button"
                onClick={() => setShowSaveSquadForm(!showSaveSquadForm)}
                className="text-xs font-semibold text-primary flex items-center gap-1 hover:underline"
              >
                <BookmarkPlus size={13} /> Save as squad
              </button>
            )}
          </div>
          {showSaveSquadForm && (
            <div className="flex gap-2 bg-page border border-primary/30 p-2.5 rounded-xl">
              <input
                type="text"
                value={newSquadNameInput}
                onChange={(e) => setNewSquadNameInput(e.target.value)}
                placeholder="Squad name (e.g. Friday Crew)"
                className="flex-1 h-9 bg-surface border border-border rounded-lg px-3 text-xs font-medium"
              />
              <button
                type="button"
                onClick={handleSaveCurrentTableAsSquad}
                className="h-9 px-3.5 bg-primary text-white rounded-lg font-semibold text-xs shrink-0"
              >
                Save
              </button>
            </div>
          )}
          <div className="bg-page border border-border rounded-2xl divide-y divide-border">
            {members.map((m) => {
              const isMe = m.user_id === currentUserId;
              const canClaim =
                !m.user_id &&
                currentUserId &&
                !members.some((mem) => mem.user_id === currentUserId);
              return (
                <div
                  key={m.id}
                  className="min-h-12 flex items-center justify-between px-3.5 py-2.5"
                >
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-sm text-main">{m.name}</span>
                    {m.user_id === hostId && (
                      <span className="text-[0.68rem] font-semibold px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-500">
                        Host
                      </span>
                    )}
                    {isMe && (
                      <span className="text-[0.68rem] font-semibold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-500">
                        You
                      </span>
                    )}
                    {canClaim && (
                      <button
                        type="button"
                        onClick={() => actions.claimMemberIdentity(m.id)}
                        className="text-xs font-semibold text-primary bg-primary/10 px-2.5 py-1 rounded-lg"
                      >
                        Claim my slot
                      </button>
                    )}
                  </div>
                  {(isHost || isMe) && (
                    <button
                      type="button"
                      onClick={() => actions.removeMemberFromDB(m.id)}
                      aria-label={isMe && !isHost ? 'Leave table' : `Remove ${m.name}`}
                      className="p-2 text-muted hover:text-danger"
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between bg-page border border-border rounded-xl px-3.5 py-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Radio size={15} className={isRealtimeActive ? 'text-emerald-500' : 'text-muted'} />
            <div className="flex flex-col min-w-0">
              <span className="text-xs font-semibold text-main">
                {isRealtimeActive ? 'Live multiplayer sync active' : 'Solo host mode'}
              </span>
              <span className="text-[0.7rem] text-muted truncate">
                {isRealtimeActive
                  ? 'Changes stream live to everyone in the room'
                  : 'Turns on automatically when you share the Invite QR'}
              </span>
            </div>
          </div>
          {!isRealtimeActive && (
            <button
              type="button"
              onClick={() => {
                utils.haptic('light');
                enableRealtime();
                showToast('Live multiplayer sync enabled.', 'success');
              }}
              className="px-2.5 py-1.5 rounded-lg bg-surface border border-border text-xs font-semibold text-primary shrink-0"
            >
              Enable
            </button>
          )}
        </div>
      </div>
    </BottomSheet>
  );
}
