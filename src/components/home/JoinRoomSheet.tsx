import { useState } from 'react';
import { ArrowRight, KeyRound, QrCode } from 'lucide-react';
import { showToast, utils } from '../../lib/utils';
import BottomSheet from '../ui/BottomSheet';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onScanQr: () => void;
  onJoinSession: (sessionId: string, pin: string) => void;
  onJoinTrip: (tripId: string, pin: string) => void;
}

export default function JoinRoomSheet({
  isOpen,
  onClose,
  onScanQr,
  onJoinSession,
  onJoinTrip,
}: Props) {
  const [joinId, setJoinId] = useState('');
  const [joinPin, setJoinPin] = useState('');

  const handleSubmit = (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const cleanId = joinId.trim().toLowerCase();
    const cleanPin = joinPin.trim();
    if (!cleanId || !cleanPin) {
      showToast('Enter the room or group ID and 4-digit PIN.', 'error');
      return;
    }
    utils.haptic('medium');
    setJoinId('');
    setJoinPin('');
    onClose();
    if (cleanId.startsWith('tr-')) {
      onJoinTrip(cleanId, cleanPin);
    } else {
      onJoinSession(cleanId, cleanPin);
    }
  };

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title="Join a bill, hangout, or vacation">
      <div className="flex flex-col gap-5 pb-4">
        <button
          type="button"
          onClick={() => {
            utils.haptic('medium');
            onClose();
            onScanQr();
          }}
          className="w-full h-14 bg-primary hover:bg-primary-hover text-white rounded-2xl font-semibold text-sm flex items-center justify-center gap-2.5 active:scale-[0.98] transition-transform"
        >
          <QrCode size={19} /> Scan host&apos;s QR code
        </button>

        <div className="flex items-center gap-3">
          <div className="flex-1 h-px bg-border" />
          <span className="text-xs font-medium text-muted">or enter ID &amp; PIN</span>
          <div className="flex-1 h-px bg-border" />
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <div className="grid grid-cols-12 gap-2.5">
            <div className="col-span-7 flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-muted">Room or Group ID</label>
              <input
                type="text"
                value={joinId}
                onChange={(e) => setJoinId(e.target.value)}
                placeholder="e.g. kz2x9a"
                className="w-full h-11 bg-page border border-border rounded-xl px-3.5 text-sm font-mono font-bold text-main lowercase"
                required
              />
            </div>
            <div className="col-span-5 flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-muted">4-digit PIN</label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none text-muted">
                  <KeyRound size={14} />
                </div>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  value={joinPin}
                  onChange={(e) => setJoinPin(e.target.value)}
                  placeholder="0000"
                  className="w-full h-11 bg-page border border-border rounded-xl pl-8 pr-2.5 text-sm font-mono font-bold tracking-[0.18em] text-main tabular-nums"
                  required
                />
              </div>
            </div>
          </div>
          <button
            type="submit"
            className="w-full h-11 mt-1 bg-surface hover:bg-subtle text-main border border-border rounded-xl font-semibold text-sm flex items-center justify-center gap-1.5 active:scale-[0.98] transition-transform"
          >
            Enter <ArrowRight size={15} className="text-primary" />
          </button>
        </form>
      </div>
    </BottomSheet>
  );
}
