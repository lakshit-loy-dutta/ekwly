import { useState, useEffect, useMemo } from 'react';
import { Loader2, Radio, Trash2, UserPlus } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { showToast, utils } from '../../lib/utils';
import type { TripMember } from '../../lib/types';
import BottomSheet from '../ui/BottomSheet';
import UserAvatar from '../ui/UserAvatar';

interface QuickProfile {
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
  isHost: boolean;
  currentUserId: string | null;
  hostId: string | null;
  crew: TripMember[];
  isRealtimeActive: boolean;
  onEnableRealtime: () => void;
  onAddMember: (name: string, userId?: string | null) => Promise<void>;
  onRemoveMember: (memberId: string) => Promise<void>;
}

export default function TripCrewSheet({
  isOpen,
  onClose,
  isHost,
  currentUserId,
  hostId,
  crew,
  isRealtimeActive,
  onEnableRealtime,
  onAddMember,
  onRemoveMember,
}: Props) {
  const [nameInput, setNameInput] = useState('');
  const [friends, setFriends] = useState<QuickProfile[]>([]);
  const [exactMatch, setExactMatch] = useState<ExactHandleMatch | null>(null);
  const [isLookingUpHandle, setIsLookingUpHandle] = useState(false);
  const [friendPromptUser, setFriendPromptUser] = useState<ExactHandleMatch | null>(null);
  const [isSendingReq, setIsSendingReq] = useState(false);

  useEffect(() => {
    if (!currentUserId || !isOpen) return;
    let active = true;
    setFriendPromptUser(null);
    supabase.rpc('get_social_graph').then(({ data }) => {
      if (!active || !data) return;
      const payload = data as { friends?: QuickProfile[] };
      if (Array.isArray(payload.friends)) setFriends(payload.friends);
    });
    return () => {
      active = false;
    };
  }, [currentUserId, isOpen]);

  useEffect(() => {
    const raw = nameInput.trim();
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
  }, [isHost, isOpen, nameInput]);

  const filteredFriends = useMemo(() => {
    const q = nameInput.trim().toLowerCase().replace(/^@/, '');
    if (!q) return friends;
    return friends.filter(
      (f) =>
        f.name.toLowerCase().includes(q) || (f.username && f.username.toLowerCase().includes(q))
    );
  }, [friends, nameInput]);

  const handleAddTyped = async () => {
    const clean = nameInput.trim().replace(/^@/, '');
    if (!clean) return;
    await onAddMember(clean, null);
    setNameInput('');
  };

  const handleAddLinkedHandle = async (match: ExactHandleMatch) => {
    await onAddMember(match.name, match.id);
    setNameInput('');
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

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title="Group crew">
      <div className="flex flex-col gap-5 pb-4">
        <p className="text-xs text-muted leading-relaxed">
          Everyone listed here is automatically pre-populated into every venue bill and quick
          expense you add.
        </p>

        {isHost && (
          <>
            <div className="flex flex-col gap-1.5">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (exactMatch) void handleAddLinkedHandle(exactMatch);
                      else if (!nameInput.trim().startsWith('@')) void handleAddTyped();
                    }
                  }}
                  placeholder="Guest name, filter friends, or @username"
                  className="flex-1 h-11 bg-page border border-border rounded-xl px-3.5 text-sm font-medium"
                />
                <button
                  type="button"
                  onClick={() => void handleAddTyped()}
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
                    disabled={crew.some((m) => m.user_id === exactMatch.id)}
                    onClick={() => void handleAddLinkedHandle(exactMatch)}
                    className="h-8 px-3 bg-primary hover:bg-primary-hover disabled:opacity-50 text-white rounded-lg text-xs font-semibold shrink-0"
                  >
                    {crew.some((m) => m.user_id === exactMatch.id) ? 'In crew' : '+ Add to crew'}
                  </button>
                </div>
              )
            )}

            {friendPromptUser && (
              <div className="bg-primary/10 border border-primary/30 rounded-2xl p-3.5 flex flex-col gap-2.5">
                <div className="flex items-start gap-2.5">
                  <UserPlus size={16} className="text-primary shrink-0 mt-0.5" />
                  <p className="text-xs text-main leading-relaxed">
                    Added <strong>{friendPromptUser.name}</strong> to the crew. Send a friend
                    request for faster splits next time?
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

            {filteredFriends.length > 0 && (
              <div className="flex flex-col gap-2">
                <span className="text-xs font-semibold text-muted">
                  {nameInput.trim() ? 'Matching friends' : 'Your friends'}
                </span>
                <div className="flex flex-wrap gap-2">
                  {filteredFriends.map((f) => {
                    const inCrew = crew.some(
                      (m) => m.user_id === f.id || m.name.toLowerCase() === f.name.toLowerCase()
                    );
                    return (
                      <button
                        key={f.id}
                        type="button"
                        disabled={inCrew}
                        onClick={() => {
                          utils.haptic('light');
                          void onAddMember(f.name, f.id);
                          setNameInput('');
                        }}
                        className={`min-h-9 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors flex items-center gap-1.5 ${
                          inCrew
                            ? 'bg-primary/10 border-primary/30 text-primary opacity-65'
                            : 'bg-page border-border text-main hover:border-primary/40'
                        }`}
                      >
                        <span>{inCrew ? `✓ ${f.name}` : `+ ${f.name}`}</span>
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
        )}

        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold text-muted">Crew ({crew.length})</span>
          <div className="bg-page border border-border rounded-2xl divide-y divide-border">
            {crew.map((m) => (
              <div key={m.id} className="min-h-12 flex items-center justify-between px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-sm text-main">{m.name}</span>
                  {m.user_id && m.user_id === hostId && (
                    <span className="text-[0.68rem] font-semibold px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-500">
                      Host
                    </span>
                  )}
                  {m.user_id && m.user_id === currentUserId && (
                    <span className="text-[0.68rem] font-semibold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-500">
                      You
                    </span>
                  )}
                </div>
                {isHost && m.user_id !== hostId && (
                  <button
                    type="button"
                    onClick={() => onRemoveMember(m.id)}
                    aria-label={`Remove ${m.name}`}
                    className="p-2 text-muted hover:text-danger"
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between bg-page border border-border rounded-xl px-3.5 py-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Radio size={15} className={isRealtimeActive ? 'text-emerald-500' : 'text-muted'} />
            <div className="flex flex-col min-w-0">
              <span className="text-xs font-semibold text-main">
                {isRealtimeActive ? 'Live sync active' : 'Solo host mode'}
              </span>
              <span className="text-[0.7rem] text-muted truncate">
                {isRealtimeActive
                  ? 'Stops and expenses sync live for all participants'
                  : 'Turns on automatically when you share the Invite QR'}
              </span>
            </div>
          </div>
          {!isRealtimeActive && (
            <button
              type="button"
              onClick={() => {
                utils.haptic('light');
                onEnableRealtime();
                showToast('Live sync enabled.', 'success');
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
