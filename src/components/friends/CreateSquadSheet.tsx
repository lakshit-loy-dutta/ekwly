import { useState } from 'react';
import { Check, X } from 'lucide-react';
import type { SavedSquad, SquadMember } from '../../lib/types';
import { showToast, utils } from '../../lib/utils';
import BottomSheet from '../ui/BottomSheet';

export interface FriendProfileItem {
  id: string;
  name: string;
  username?: string | null;
  avatar_url: string | null;
  upi_id: string | null;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  friends: FriendProfileItem[];
  onCreateSquad: (squad: SavedSquad) => void;
}

export default function CreateSquadSheet({ isOpen, onClose, friends, onCreateSquad }: Props) {
  const [name, setName] = useState('');
  const [selectedFriendIds, setSelectedFriendIds] = useState<string[]>([]);
  const [customGuests, setCustomGuests] = useState<string[]>([]);
  const [guestInput, setGuestInput] = useState('');

  const addGuest = () => {
    const trimmed = guestInput.trim();
    if (trimmed && !customGuests.includes(trimmed)) {
      setCustomGuests((prev) => [...prev, trimmed]);
      setGuestInput('');
    }
  };

  const handleSubmit = (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      showToast('Enter a squad name (e.g. Friday Crew).', 'error');
      return;
    }
    const selectedFriends: SquadMember[] = friends
      .filter((f) => selectedFriendIds.includes(f.id))
      .map((f) => ({ name: f.name, user_id: f.id }));
    const guestMembers: SquadMember[] = customGuests.map((g) => ({
      name: g,
      user_id: null,
    }));
    const combined = [...selectedFriends, ...guestMembers];
    if (combined.length === 0) {
      showToast('Select at least one friend or guest for this squad.', 'error');
      return;
    }

    utils.haptic('medium');
    onCreateSquad({
      id: utils.generateId(),
      name: trimmedName,
      members: combined,
      createdAt: new Date().toISOString(),
    });
    setName('');
    setSelectedFriendIds([]);
    setCustomGuests([]);
    setGuestInput('');
    onClose();
  };

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title="Create saved squad">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4 pb-4">
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-muted">Squad name</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. BLR Flatmates, Friday Crew"
            className="w-full h-11 bg-page border border-border rounded-xl px-3.5 text-sm font-medium"
            required
          />
        </div>

        {friends.length > 0 && (
          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold text-muted">
              Include friends ({selectedFriendIds.length})
            </span>
            <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto p-0.5">
              {friends.map((f) => {
                const isSelected = selectedFriendIds.includes(f.id);
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      utils.haptic('light');
                      setSelectedFriendIds((prev) =>
                        isSelected ? prev.filter((id) => id !== f.id) : [...prev, f.id]
                      );
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition-colors ${
                      isSelected
                        ? 'bg-primary text-white border-primary'
                        : 'bg-page text-main border-border hover:border-primary/40'
                    }`}
                  >
                    {isSelected && <Check size={13} />}
                    <span>{f.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex flex-col gap-2">
          <label className="text-xs font-semibold text-muted">Add guests (optional)</label>
          <div className="flex gap-2">
            <input
              type="text"
              value={guestInput}
              onChange={(e) => setGuestInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addGuest();
                }
              }}
              placeholder="Type guest name..."
              className="flex-1 h-10 bg-page border border-border rounded-xl px-3 text-sm font-medium"
            />
            <button
              type="button"
              onClick={addGuest}
              className="h-10 px-3.5 bg-page hover:bg-subtle text-primary border border-border rounded-xl font-semibold text-xs shrink-0"
            >
              Add
            </button>
          </div>
          {customGuests.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {customGuests.map((g, idx) => (
                <span
                  key={idx}
                  className="px-2.5 py-1 rounded-lg bg-page border border-border text-xs font-medium text-main inline-flex items-center gap-1.5"
                >
                  {g}
                  <button
                    type="button"
                    aria-label={`Remove ${g}`}
                    onClick={() => setCustomGuests((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-muted hover:text-danger"
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        <button
          type="submit"
          className="w-full h-11 mt-1 bg-primary hover:bg-primary-hover text-white font-semibold rounded-xl text-sm transition-colors"
        >
          Save squad
        </button>
      </form>
    </BottomSheet>
  );
}
