import { Radio, Trash2 } from 'lucide-react';
import { showToast, utils } from '../../lib/utils';
import type { TripMember } from '../../lib/types';
import BottomSheet from '../ui/BottomSheet';
import MemberHandlePicker from '../ui/MemberHandlePicker';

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
  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title="Group crew">
      <div className="flex flex-col gap-5 pb-4">
        <p className="text-xs text-muted leading-relaxed">
          Everyone listed here is automatically pre-populated into every venue bill and quick
          expense you add.
        </p>

        {isHost && (
          <MemberHandlePicker
            isOpen={isOpen}
            currentUserId={currentUserId}
            existingMembers={crew}
            contextNoun="crew"
            onAddMember={onAddMember}
          />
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
                  : 'Turns on automatically when you add a linked friend or share QR'}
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
