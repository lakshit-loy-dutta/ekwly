import { useState } from 'react';
import { BookmarkPlus, Radio, Trash2, Users } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { createSavedSquad } from '../../lib/squads';
import { useSessionContext } from '../../lib/SessionContext';
import { utils, showToast } from '../../lib/utils';
import type { SavedSquad } from '../../lib/types';
import BottomSheet from '../ui/BottomSheet';
import MemberHandlePicker from '../ui/MemberHandlePicker';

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
  const [guestJoinName, setGuestJoinName] = useState('');
  const [showSaveSquadForm, setShowSaveSquadForm] = useState(false);
  const [newSquadNameInput, setNewSquadNameInput] = useState('');

  const handleSaveCurrentTableAsSquad = async () => {
    const trimmed = newSquadNameInput.trim();
    if (!trimmed) return showToast('Enter a name for this squad.', 'error');
    const nonSelfMembers = members
      .filter((m) => !currentUserId || m.user_id !== currentUserId)
      .map((m) => ({ name: m.name, user_id: m.user_id || null }));
    if (nonSelfMembers.length === 0) {
      return showToast('Add at least one other person to save a squad.', 'error');
    }
    try {
      const { data } = await supabase.auth.getSession();
      const created = await createSavedSquad({
        userId: currentUserId,
        isAnonymous: Boolean(data.session?.user?.is_anonymous),
        name: trimmed,
        members: nonSelfMembers,
      });
      onSquadsChange([created, ...savedSquads]);
      setNewSquadNameInput('');
      setShowSaveSquadForm(false);
      showToast(`Saved "${trimmed}" squad.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save squad.', 'error');
    }
  };

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title="People at the table">
      <div className="flex flex-col gap-5 pb-4">
        {isHost ? (
          <>
            <MemberHandlePicker
              isOpen={isOpen}
              currentUserId={currentUserId}
              existingMembers={members}
              contextNoun="table"
              onAddMember={(name, uid) => actions.addMemberToDB(name, uid || undefined)}
            />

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
          </>
        ) : (
          currentUserId &&
          !members.some((m) => m.user_id === currentUserId) && (
            <div className="flex gap-2">
              <input
                type="text"
                value={guestJoinName}
                onChange={(e) => setGuestJoinName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && guestJoinName.trim()) {
                    actions.addMemberToDB(guestJoinName.trim(), currentUserId);
                    setGuestJoinName('');
                  }
                }}
                placeholder="Your name to join table..."
                className="flex-1 h-11 bg-page border border-border rounded-xl px-3.5 text-sm font-medium"
              />
              <button
                type="button"
                onClick={() => {
                  if (!guestJoinName.trim()) return;
                  actions.addMemberToDB(guestJoinName.trim(), currentUserId);
                  setGuestJoinName('');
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
                onClick={() => void handleSaveCurrentTableAsSquad()}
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
                  : 'Turns on automatically when a linked friend joins or you share QR'}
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
