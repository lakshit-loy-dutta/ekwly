import { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, ChevronLeft, KeyRound, QrCode } from 'lucide-react';
import { showToast, utils } from '../lib/utils';
import QrScannerModal from './ui/QrScannerModal';

interface Props {
  initialMode?: 'create' | 'join';
  onClose: () => void;
  onLaunch?: (name: string, pin: string) => void;
  onJoin: (id: string, pin: string) => void;
  onJoinTrip?: (tripId: string, pin: string) => void;
}

export default function Lobby({ onClose, onJoin, onJoinTrip }: Props) {
  const [joinId, setJoinId] = useState('');
  const [joinPin, setJoinPin] = useState('');
  const [isScanningQr, setIsScanningQr] = useState(false);

  const handleJoin = (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!joinId.trim() || !joinPin.trim()) {
      showToast('Enter room ID and 4-digit PIN.', 'error');
      return;
    }
    utils.haptic('medium');
    const cleanId = joinId.trim().toLowerCase();
    if (cleanId.startsWith('tr-') && onJoinTrip) {
      onJoinTrip(cleanId, joinPin.trim());
    } else {
      onJoin(cleanId, joinPin.trim());
    }
  };

  const handleScannedRoomUrl = (scannedUrl: string) => {
    const parsed = utils.parseEkwlyQr(scannedUrl);
    if (parsed?.type === 'session' && parsed.pin) {
      onJoin(parsed.sessionId, parsed.pin);
    } else if (parsed?.type === 'trip' && parsed.pin && onJoinTrip) {
      onJoinTrip(parsed.tripId, parsed.pin);
    } else {
      showToast('Invalid room or trip QR code.', 'error');
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 12 }}
      transition={{ type: 'spring', stiffness: 380, damping: 32 }}
      className="w-full flex flex-col flex-1 bg-page min-h-dvh z-50"
    >
      <QrScannerModal
        isOpen={isScanningQr}
        title="Scan room QR"
        onClose={() => setIsScanningQr(false)}
        onScanSuccess={handleScannedRoomUrl}
      />

      <div className="w-full h-15 flex items-center justify-between px-4 border-b border-border glass-chrome pt-safe">
        <button
          type="button"
          onClick={onClose}
          className="p-2 -ml-2 rounded-full text-primary hover:bg-subtle transition-colors"
          aria-label="Back to dashboard"
        >
          <ChevronLeft size={24} />
        </button>
        <span className="font-semibold text-main text-sm">Join live room</span>
        <div className="w-8" />
      </div>

      <div className="flex flex-col flex-1 px-6 pt-8 pb-10 max-w-md mx-auto w-full">
        <form onSubmit={handleJoin} className="flex flex-col flex-1">
          <div className="mb-6">
            <h1 className="text-2xl font-bold text-main tracking-tight mb-1">Enter room details</h1>
            <p className="text-muted text-xs leading-relaxed">
              Ask the table host for the room ID and 4-digit PIN, or scan their Invite QR code.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              utils.haptic('light');
              setIsScanningQr(true);
            }}
            className="w-full h-11 mb-6 surface-card hover:border-primary/40 text-primary rounded-xl font-semibold text-xs flex items-center justify-center gap-2 transition-colors"
          >
            <QrCode size={15} /> Scan host&apos;s QR code
          </button>

          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-muted">Room ID</label>
              <input
                type="text"
                autoFocus
                value={joinId}
                onChange={(e) => setJoinId(e.target.value)}
                placeholder="e.g. kz2x9a"
                className="w-full h-12 bg-surface border border-border rounded-xl px-4 text-base font-mono font-bold text-main lowercase"
                required
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-muted">4-digit PIN</label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 flex items-center pl-4 pointer-events-none text-muted">
                  <KeyRound size={16} />
                </div>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  value={joinPin}
                  onChange={(e) => setJoinPin(e.target.value)}
                  placeholder="0000"
                  className="w-full h-12 bg-surface border border-border rounded-xl pl-11 pr-4 text-lg font-mono font-bold tracking-[0.2em] text-main tabular-nums"
                  required
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            className="mt-7 h-12 w-full bg-primary hover:bg-primary-hover text-white rounded-xl font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.99] transition-colors"
          >
            Enter room <ArrowRight size={16} />
          </button>
        </form>
      </div>
    </motion.div>
  );
}
