import { useState, useEffect } from 'react';
import { Radio, Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { showToast, utils } from '../../lib/utils';
import type { TripMember } from '../../lib/types';
import BottomSheet from '../ui/BottomSheet';

interface QuickProfile {
  id: string;
  name: string;
  avatar_url: string | null;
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
  const [searchResults, setSearchResults] = useState<QuickProfile[]>([]);

  useEffect(() => {
    if (!currentUserId || !isOpen) return;
    let active = true;
    const loadFriends = async () => {
      const { data: conns } = await supabase
        .from('connections')
        .select('user_id, friend_id')
        .or(`user_id.eq.${currentUserId},friend_id.eq.${currentUserId}`);
      if (!active || !conns || conns.length === 0) return;
      const ids = conns.map((c) => (c.user_id === currentUserId ? c.friend_id : c.user_id));
      const { data: profiles } = await supabase.rpc('get_related_profiles', { p_user_ids: ids });
      if (active && profiles) setFriends(profiles as QuickProfile[]);
    };
    loadFriends();
    return () => {
      active = false;
    };
  }, [currentUserId, isOpen]);

  useEffect(() => {
    if (!isHost || !isOpen || nameInput.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      const { data } = await supabase.rpc('search_public_profiles', { p_query: nameInput.trim() });
      setSearchResults((data || []) as QuickProfile[]);
    }, 260);
    return () => clearTimeout(timer);
  }, [isHost, isOpen, nameInput]);

  const handleAddTyped = async () => {
    if (!nameInput.trim()) return;
    await onAddMember(nameInput.trim(), null);
    setNameInput('');
  };

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title="Trip crew roster">
      <div className="flex flex-col gap-5 pb-4">
        <p className="text-xs text-muted leading-relaxed">
          Everyone listed here is automatically pre-populated into every venue bill and quick
          expense you add.
        </p>

        {isHost && (
          <>
            <div className="flex gap-2">
              <input
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddTyped();
                  }
                }}
                placeholder="Type guest name or search Ekwly user..."
                className="flex-1 h-11 bg-page border border-border rounded-xl px-3.5 text-sm font-medium"
              />
              <button
                type="button"
                onClick={handleAddTyped}
                className="h-11 px-4 bg-primary hover:bg-primary-hover text-white rounded-xl font-semibold text-xs shrink-0"
              >
                Add
              </button>
            </div>

            {searchResults.length > 0 && (
              <div className="bg-page border border-border rounded-xl divide-y divide-border overflow-hidden">
                {searchResults.map((p) => {
                  const exists = crew.some((m) => m.user_id === p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      disabled={exists}
                      onClick={async () => {
                        await onAddMember(p.name, p.id);
                        setNameInput('');
                        setSearchResults([]);
                      }}
                      className="w-full min-h-11 flex items-center justify-between px-3.5 py-2.5 text-left hover:bg-subtle disabled:opacity-50"
                    >
                      <span className="font-semibold text-sm text-main">{p.name}</span>
                      <span className="text-xs font-semibold text-primary">
                        {exists ? 'In crew' : '+ Link user'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {friends.length > 0 && (
              <div className="flex flex-col gap-2">
                <span className="text-xs font-semibold text-muted">Your friends</span>
                <div className="flex flex-wrap gap-2">
                  {friends.map((f) => {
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
                          onAddMember(f.name, f.id);
                        }}
                        className={`min-h-9 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                          inCrew
                            ? 'bg-primary/10 border-primary/30 text-primary opacity-65'
                            : 'bg-page border-border text-main hover:border-primary/40'
                        }`}
                      >
                        {inCrew ? `✓ ${f.name}` : `+ ${f.name}`}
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
                {isRealtimeActive ? 'Live trip sync active' : 'Solo host mode'}
              </span>
              <span className="text-[0.7rem] text-muted truncate">
                {isRealtimeActive
                  ? 'Stops and expenses sync live for all trip participants'
                  : 'Turns on automatically when you share the Trip Invite QR'}
              </span>
            </div>
          </div>
          {!isRealtimeActive && (
            <button
              type="button"
              onClick={() => {
                utils.haptic('light');
                onEnableRealtime();
                showToast('Live trip sync enabled.', 'success');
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
