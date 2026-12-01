import { useState } from 'react';
import { Check } from 'lucide-react';
import type { DatabaseSession } from '../../lib/types';
import { showToast, utils } from '../../lib/utils';
import BottomSheet from '../ui/BottomSheet';

export interface LocalTripFolder {
  id: string;
  name: string;
  sessionIds: string[];
  createdAt: string;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  recentSessions: DatabaseSession[];
  getSessionTitle: (session: DatabaseSession) => string;
  onCreateTrip: (trip: LocalTripFolder) => void;
}

export default function CreateTripSheet({
  isOpen,
  onClose,
  recentSessions,
  getSessionTitle,
  onCreateTrip,
}: Props) {
  const [newTripName, setNewTripName] = useState('');
  const [selectedSessionIds, setSelectedSessionIds] = useState<string[]>([]);

  const handleSubmit = (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = newTripName.trim();
    if (!trimmed) {
      showToast('Enter a trip or outing name (e.g. Goa Oct 26).', 'error');
      return;
    }
    utils.haptic('medium');
    onCreateTrip({
      id: utils.generateId(),
      name: trimmed,
      sessionIds: selectedSessionIds,
      createdAt: new Date().toISOString(),
    });
    setNewTripName('');
    setSelectedSessionIds([]);
    onClose();
  };

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title="New trip folder">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4 pb-4">
        <p className="text-xs text-muted leading-relaxed">
          Group multiple bills from a trip or bar crawl into one folder to settle everything in a
          single transfer per person.
        </p>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-muted">Trip or outing name</label>
          <input
            type="text"
            value={newTripName}
            onChange={(e) => setNewTripName(e.target.value)}
            placeholder="e.g. Goa Oct '26, Koramangala crawl"
            className="w-full h-11 bg-page border border-border rounded-xl px-3.5 text-sm font-medium"
            required
          />
        </div>

        {recentSessions.length > 0 && (
          <div className="flex flex-col gap-2">
            <label className="text-xs font-semibold text-muted">
              Include bills ({selectedSessionIds.length})
            </label>
            <div className="bg-page border border-border rounded-2xl divide-y divide-border max-h-52 overflow-y-auto">
              {recentSessions.map((s) => {
                const isSel = selectedSessionIds.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() =>
                      setSelectedSessionIds((prev) =>
                        isSel ? prev.filter((id) => id !== s.id) : [...prev, s.id]
                      )
                    }
                    className="w-full flex items-center justify-between px-3.5 py-2.5 text-left hover:bg-subtle/50"
                  >
                    <div className="flex flex-col min-w-0 pr-2">
                      <span className="font-semibold text-sm text-main truncate">
                        {getSessionTitle(s)}
                      </span>
                      <span className="text-xs text-muted truncate">
                        {s.venue_name || 'Dining bill'} ·{' '}
                        {new Date(s.created_at).toLocaleDateString()}
                      </span>
                    </div>
                    <div
                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                        isSel ? 'bg-primary border-primary text-white' : 'border-border'
                      }`}
                    >
                      {isSel && <Check size={13} />}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <button
          type="submit"
          className="w-full h-11 mt-1 bg-primary hover:bg-primary-hover text-white font-semibold rounded-xl text-sm transition-colors"
        >
          Save trip folder
        </button>
      </form>
    </BottomSheet>
  );
}
