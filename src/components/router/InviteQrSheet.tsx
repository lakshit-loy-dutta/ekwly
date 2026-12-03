import QRCode from 'react-qr-code';
import { Copy, Share } from 'lucide-react';
import { showToast } from '../../lib/utils';
import BottomSheet from '../ui/BottomSheet';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  isTripInvite: boolean;
  inviteId: string | null;
  invitePin: string | null;
  inviteUrl: string;
}

export default function InviteQrSheet({
  isOpen,
  onClose,
  isTripInvite,
  inviteId,
  invitePin,
  inviteUrl,
}: Props) {
  const handleShareInvite = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: isTripInvite ? 'Join my Ekwly Group!' : 'Join my Ekwly Split!',
          text: isTripInvite
            ? `Tap to join our shared hangout/vacation on Ekwly (PIN: ${invitePin}):`
            : `Tap to join my live bill split on Ekwly (PIN: ${invitePin}):`,
          url: inviteUrl,
        });
      } catch (err) {
        if (err instanceof Error && err.name !== 'AbortError') {
          console.warn('Error sharing invite:', err);
        }
      }
    } else {
      navigator.clipboard.writeText(inviteUrl);
      showToast('Invite link copied to clipboard!', 'success');
    }
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title={isTripInvite ? 'Invite to Group' : 'Invite to Table'}
    >
      <div className="flex flex-col items-center">
        <p className="text-sm text-muted text-center mb-6">
          {isTripInvite
            ? 'Have friends scan this QR code to join this hangout or vacation, log expenses, and view the shared ledger.'
            : 'Have your friends scan this QR code to join the live session, or share the direct link below.'}
        </p>
        <div className="bg-white p-6 rounded-3xl shadow-sm border border-border mb-6">
          <QRCode value={inviteUrl} size={200} />
        </div>
        <button
          type="button"
          onClick={() => void handleShareInvite()}
          className="w-full min-h-12 mb-6 bg-primary/10 active:bg-primary/20 text-primary border border-primary/20 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-colors shadow-2xs"
        >
          {typeof navigator !== 'undefined' && typeof navigator.share === 'function' ? (
            <Share size={18} />
          ) : (
            <Copy size={18} />
          )}
          {isTripInvite ? 'Share Group Link' : 'Share Room Link'}
        </button>
        <div className="flex gap-4 w-full">
          <div className="flex-1 bg-subtle border border-border rounded-xl p-3 text-center">
            <p className="text-xs font-semibold text-muted mb-1">
              {isTripInvite ? 'Group ID' : 'Room ID'}
            </p>
            <p className="text-base font-mono font-bold text-main truncate">{inviteId}</p>
          </div>
          <div className="flex-1 bg-subtle border border-border rounded-xl p-3 text-center">
            <p className="text-xs font-semibold text-muted mb-1">
              {isTripInvite ? 'Group PIN' : 'Room PIN'}
            </p>
            <p className="text-base font-mono font-bold text-primary tracking-widest tabular-nums">
              {invitePin}
            </p>
          </div>
        </div>
      </div>
    </BottomSheet>
  );
}
