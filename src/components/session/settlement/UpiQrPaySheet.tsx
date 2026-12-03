import { useState } from 'react';
import QRCode from 'react-qr-code';
import { CheckCircle2, Copy, CreditCard, ShieldCheck } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { isValidUpiId, normalizeUpiId } from '../../../lib/validators';
import { utils, showToast } from '../../../lib/utils';
import BottomSheet from '../../ui/BottomSheet';

export interface SessionLedgerRow {
  id: string;
  creditor_id?: string | null;
  creditor_name: string;
  debtor_id?: string | null;
  debtor_name: string;
  amount: number | string;
  settled: boolean;
}

interface Props {
  ledgerRow: SessionLedgerRow | null;
  onClose: () => void;
  upiMap: Record<string, string>;
  verifiedProfileUpiKeys: Record<string, boolean>;
  onUpiSaved: (creditorKey: string, upi: string, isVerified: boolean) => void;
  isHost: boolean;
  currentUserId: string | null;
  venueName: string;
  onToggleSettled: (id: string, current: boolean) => void;
}

export default function UpiQrPaySheet({
  ledgerRow,
  onClose,
  upiMap,
  verifiedProfileUpiKeys,
  onUpiSaved,
  isHost,
  currentUserId,
  venueName,
  onToggleSettled,
}: Props) {
  const [inlineUpiInput, setInlineUpiInput] = useState('');
  const [isSavingUpi, setIsSavingUpi] = useState(false);

  const creditorKey = ledgerRow
    ? ledgerRow.creditor_id || `fallback:${ledgerRow.creditor_name}`
    : '';
  const activeQrUpi = creditorKey ? upiMap[creditorKey] : null;
  const isVerified = Boolean(creditorKey && verifiedProfileUpiKeys[creditorKey]);
  const activeQrUri =
    ledgerRow && activeQrUpi
      ? utils.buildUpiUrl({
          upiId: activeQrUpi,
          payeeName: ledgerRow.creditor_name,
          amount: Number(ledgerRow.amount),
          note: venueName ? `Ekwly: ${venueName}` : 'Ekwly Split',
        })
      : '';

  const handleSaveInlineUpi = async () => {
    if (!ledgerRow) return;
    const trimmed = normalizeUpiId(inlineUpiInput);
    if (!trimmed || !isValidUpiId(trimmed)) {
      showToast('Enter a valid UPI ID (e.g. name@okaxis).', 'error');
      return;
    }
    setIsSavingUpi(true);
    try {
      const creditorId = ledgerRow.creditor_id || null;
      const isSelf = Boolean(creditorId && creditorId === currentUserId);
      if (isSelf && creditorId) {
        await supabase
          .from('profiles')
          .update({ upi_id: trimmed, updated_at: new Date().toISOString() })
          .eq('id', creditorId);
      }
      onUpiSaved(creditorKey, trimmed, isSelf);
      setInlineUpiInput('');
      showToast('UPI ID linked for QR payment.', 'success');
    } catch {
      showToast('Could not save UPI ID.', 'error');
    } finally {
      setIsSavingUpi(false);
    }
  };

  return (
    <BottomSheet isOpen={Boolean(ledgerRow)} onClose={onClose} title="Scan to pay via UPI">
      {ledgerRow && (
        <div className="flex flex-col items-center gap-4 pb-4">
          <div className="text-center">
            <p className="text-xs font-semibold text-muted">
              {ledgerRow.debtor_name} pays {ledgerRow.creditor_name}
            </p>
            <p className="text-3xl font-extrabold text-primary tabular-nums mt-1">
              {utils.formatMoney(Number(ledgerRow.amount))}
            </p>
            {venueName && <p className="text-xs text-muted mt-0.5">{venueName}</p>}
          </div>
          {activeQrUpi ? (
            <>
              <div className="bg-white p-5 rounded-3xl border border-border">
                <QRCode value={activeQrUri} size={210} />
              </div>
              <div className="w-full bg-page border border-border rounded-xl px-4 py-2.5 flex items-center justify-between gap-2">
                <div className="flex flex-col min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-semibold text-muted">Creditor UPI</span>
                    {isVerified ? (
                      <span className="inline-flex items-center gap-0.5 text-[0.68rem] font-semibold text-emerald-500">
                        <ShieldCheck size={12} /> Verified
                      </span>
                    ) : (
                      <span className="text-[0.68rem] font-semibold text-amber-500">Manual</span>
                    )}
                  </div>
                  <span className="text-sm font-mono font-bold text-main truncate">
                    {activeQrUpi}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(activeQrUpi);
                    showToast('UPI ID copied.', 'success');
                  }}
                  className="p-2 text-primary hover:bg-primary/10 rounded-lg transition-colors shrink-0"
                  aria-label="Copy UPI ID"
                >
                  <Copy size={16} />
                </button>
              </div>
              {(isHost || ledgerRow.creditor_id === currentUserId) && !ledgerRow.settled && (
                <button
                  type="button"
                  onClick={() => {
                    utils.haptic('medium');
                    onToggleSettled(ledgerRow.id, ledgerRow.settled);
                    onClose();
                    showToast(`Marked ${ledgerRow.debtor_name} as paid.`, 'success');
                  }}
                  className="w-full h-12 bg-success hover:bg-success-dark active:scale-[0.99] text-white rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
                >
                  <CheckCircle2 size={18} /> Payment received — mark paid
                </button>
              )}
            </>
          ) : (
            <div className="w-full bg-page border border-border rounded-2xl p-4 flex flex-col gap-3 text-center">
              <div className="w-10 h-10 rounded-full bg-primary/10 text-primary flex items-center justify-center mx-auto">
                <CreditCard size={20} />
              </div>
              <p className="text-sm font-semibold text-main">
                No UPI ID linked for {ledgerRow.creditor_name}
              </p>
              <p className="text-xs text-muted leading-relaxed">
                Enter {ledgerRow.creditor_name}&apos;s UPI ID (VPA) to generate a scan-to-pay QR
                code for this bill.
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={inlineUpiInput}
                  onChange={(e) => setInlineUpiInput(e.target.value)}
                  placeholder="e.g. name@okhdfcbank"
                  className="flex-1 h-11 bg-surface border border-border rounded-xl px-3 text-sm font-semibold lowercase"
                />
                <button
                  type="button"
                  disabled={isSavingUpi}
                  onClick={() => void handleSaveInlineUpi()}
                  className="h-11 px-4 bg-primary hover:bg-primary-hover text-white rounded-xl font-semibold text-xs shrink-0"
                >
                  Generate QR
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </BottomSheet>
  );
}
