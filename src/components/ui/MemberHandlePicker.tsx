import { useState, useEffect, useMemo } from 'react';
import { Loader2, UserPlus } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { normalizeHandle } from '../../lib/validators';
import { showToast, utils } from '../../lib/utils';
import UserAvatar from './UserAvatar';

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

interface ExistingEntry {
  name: string;
  user_id?: string | null;
}

interface Props {
  isOpen: boolean;
  currentUserId: string | null;
  existingMembers: ExistingEntry[];
  contextNoun: 'table' | 'crew';
  onAddMember: (name: string, userId?: string | null) => void | Promise<unknown>;
}

export default function MemberHandlePicker({
  isOpen,
  currentUserId,
  existingMembers,
  contextNoun,
  onAddMember,
}: Props) {
  const [inputValue, setInputValue] = useState('');
  const [myFriends, setMyFriends] = useState<FriendQuickChip[]>([]);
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
      const payload = data as { friends?: FriendQuickChip[] };
      if (Array.isArray(payload.friends)) {
        setMyFriends(payload.friends);
      }
    });
    return () => {
      active = false;
    };
  }, [currentUserId, isOpen]);

  // Only query backend when explicitly prefixed with @handle (zero global name scraping)
  useEffect(() => {
    const raw = inputValue.trim();
    if (!isOpen || !raw.startsWith('@') || raw.length < 4) {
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
  }, [isOpen, inputValue]);

  const filteredFriends = useMemo(() => {
    const q = normalizeHandle(inputValue);
    if (!q) return myFriends;
    return myFriends.filter(
      (f) =>
        f.name.toLowerCase().includes(q) || (f.username && f.username.toLowerCase().includes(q))
    );
  }, [myFriends, inputValue]);

  const handleAddGuest = async () => {
    const clean = inputValue.trim().replace(/^@+/, '');
    if (!clean) return;
    await onAddMember(clean, null);
    setInputValue('');
  };

  const handleAddLinkedMatch = async (match: ExactHandleMatch) => {
    await onAddMember(match.name, match.id);
    setInputValue('');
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

  const matchAlreadyAdded = Boolean(
    exactMatch && existingMembers.some((m) => m.user_id === exactMatch.id)
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <div className="flex gap-2">
          <input
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && inputValue.trim()) {
                e.preventDefault();
                if (exactMatch && !matchAlreadyAdded) {
                  void handleAddLinkedMatch(exactMatch);
                } else if (!inputValue.trim().startsWith('@')) {
                  void handleAddGuest();
                }
              }
            }}
            placeholder="Guest name, filter friends, or @username"
            className="flex-1 h-11 bg-page border border-border rounded-xl px-3.5 text-sm font-medium"
          />
          <button
            type="button"
            onClick={() => void handleAddGuest()}
            className="h-11 px-4 bg-primary hover:bg-primary-hover text-white rounded-xl font-semibold text-xs shrink-0"
          >
            Add guest
          </button>
        </div>
        <p className="text-[0.7rem] text-muted px-0.5">
          Type any name to add as guest, or prefix with <strong>@username</strong> to link an Ekwly
          user.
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
                <span className="font-semibold text-sm text-main truncate">{exactMatch.name}</span>
                {exactMatch.username && (
                  <span className="text-[0.7rem] font-mono text-primary truncate">
                    @{exactMatch.username}
                  </span>
                )}
              </div>
            </div>
            <button
              type="button"
              disabled={matchAlreadyAdded}
              onClick={() => void handleAddLinkedMatch(exactMatch)}
              className="h-8 px-3 bg-primary hover:bg-primary-hover disabled:opacity-50 text-white rounded-lg text-xs font-semibold shrink-0"
            >
              {matchAlreadyAdded
                ? contextNoun === 'table'
                  ? 'At table'
                  : 'In crew'
                : `+ Add to ${contextNoun}`}
            </button>
          </div>
        )
      )}

      {friendPromptUser && (
        <div className="bg-primary/10 border border-primary/30 rounded-2xl p-3.5 flex flex-col gap-2.5">
          <div className="flex items-start gap-2.5">
            <UserPlus size={16} className="text-primary shrink-0 mt-0.5" />
            <p className="text-xs text-main leading-relaxed">
              Added <strong>{friendPromptUser.name}</strong> to the {contextNoun}. Send a friend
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

      {filteredFriends.length > 0 && (
        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold text-muted">
            {inputValue.trim() ? 'Matching friends' : 'Your friends'}
          </span>
          <div className="flex flex-wrap gap-2">
            {filteredFriends.map((f) => {
              const alreadyIn = existingMembers.some(
                (m) => m.user_id === f.id || m.name.toLowerCase() === f.name.toLowerCase()
              );
              return (
                <button
                  key={f.id}
                  type="button"
                  disabled={alreadyIn}
                  onClick={() => {
                    utils.haptic('light');
                    void onAddMember(f.name, f.id);
                    setInputValue('');
                  }}
                  className={`min-h-9 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors flex items-center gap-1.5 ${
                    alreadyIn
                      ? 'bg-primary/10 border-primary/30 text-primary opacity-65'
                      : 'bg-page border-border text-main hover:border-primary/40'
                  }`}
                >
                  <span>{alreadyIn ? `✓ ${f.name}` : `+ ${f.name}`}</span>
                  {f.username && (
                    <span className="text-[0.65rem] font-mono text-muted">@{f.username}</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
