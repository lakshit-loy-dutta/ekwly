import { useState, useRef } from 'react';
import QRCode from 'react-qr-code';
import {
  CheckCircle2,
  Copy,
  CreditCard,
  DownloadCloud,
  Image as ImageIcon,
  Loader2,
  MessageCircle,
  QrCode,
  Share2,
  Smartphone,
} from 'lucide-react';
import { showToast, utils } from '../../lib/utils';
import type { TripAnalyticsSummary, TripConsolidatedTransfer } from '../../lib/tripMath';
import type { DatabaseTrip } from '../../lib/types';
import BottomSheet from '../ui/BottomSheet';
import ConfirmSheet from '../ui/ConfirmSheet';
import AnimatedNumber from '../ui/AnimatedNumber';

export interface TripExportQrRefs {
  transferQrMap: Record<string, SVGElement | null>;
  creditorQrMap: Record<string, SVGElement | null>;
}

interface Props {
  trip: DatabaseTrip;
  isHost: boolean;
  currentUserId: string | null;
  analytics: TripAnalyticsSummary;
  upiMap: Record<string, string>;
  onManualUpiSaved: (partyKey: string, upi: string) => void;
  onSettlePair: (params: {
    partyAId: string | null;
    partyAName: string;
    partyBId: string | null;
    partyBName: string;
  }) => Promise<void>;
  onSettleEntireTrip: () => Promise<void>;
  onExportTripBento?: (refs: TripExportQrRefs) => void | Promise<unknown>;
  onExportTripPdf?: (mode: 'download' | 'share', refs: TripExportQrRefs) => void | Promise<unknown>;
}

export default function TripLedgerTab({
  trip,
  isHost,
  currentUserId,
  analytics,
  upiMap,
  onManualUpiSaved,
  onSettlePair,
  onSettleEntireTrip,
  onExportTripBento,
  onExportTripPdf,
}: Props) {
  const [activeQrTransfer, setActiveQrTransfer] = useState<TripConsolidatedTransfer | null>(null);
  const [inlineUpiInput, setInlineUpiInput] = useState('');
  const [pendingPairSettle, setPendingPairSettle] = useState<TripConsolidatedTransfer | null>(null);
  const [confirmSettleAll, setConfirmSettleAll] = useState(false);
  const [exportingAction, setExportingAction] = useState<
    'bento' | 'pdf-download' | 'pdf-share' | null
  >(null);
  const transferQrRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const creditorQrRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const uniqueCreditors = (() => {
    const map = new Map<string, { key: string; name: string; upiId: string }>();
    for (const t of analytics.consolidatedTransfers) {
      const upi = upiMap[t.toKey];
      if (!upi || map.has(t.toKey)) continue;
      map.set(t.toKey, { key: t.toKey, name: t.toName, upiId: upi });
    }
    return Array.from(map.values());
  })();

  const collectQrRefs = (): TripExportQrRefs => {
    const transferQrMap: Record<string, SVGElement | null> = {};
    for (const t of analytics.consolidatedTransfers) {
      transferQrMap[t.id] = transferQrRefs.current[t.id]?.querySelector('svg') || null;
    }
    const creditorQrMap: Record<string, SVGElement | null> = {};
    for (const c of uniqueCreditors) {
      creditorQrMap[c.key] = creditorQrRefs.current[c.key]?.querySelector('svg') || null;
    }
    return { transferQrMap, creditorQrMap };
  };

  const mySummary = currentUserId
    ? analytics.memberSummaries.find((m) => m.userId === currentUserId)
    : undefined;

  const activeQrUpi = activeQrTransfer ? upiMap[activeQrTransfer.toKey] || null : null;
  const activeQrUri =
    activeQrTransfer && activeQrUpi
      ? utils.buildUpiUrl({
          upiId: activeQrUpi,
          payeeName: activeQrTransfer.toName,
          amount: activeQrTransfer.amount,
          note: `Ekwly: ${trip.name}`,
        })
      : '';

  const handleSaveManualUpi = () => {
    if (!activeQrTransfer) return;
    const trimmed = inlineUpiInput.trim().toLowerCase();
    if (!trimmed || !/^[\w.-]+@[\w.-]+$/i.test(trimmed)) {
      showToast('Enter a valid UPI ID (e.g. name@okaxis).', 'error');
      return;
    }
    onManualUpiSaved(activeQrTransfer.toKey, trimmed);
    setInlineUpiInput('');
    showToast('UPI ID linked for QR payment.', 'success');
  };

  return (
    <div className="w-full flex flex-col gap-5 px-4 sm:px-6 pt-4 pb-28">
      {/* Hidden QR SVGs for Per-Transfer & Open-Amount Creditor Exports */}
      <div className="hidden" aria-hidden="true">
        {analytics.consolidatedTransfers.map((t) => {
          const upi = upiMap[t.toKey];
          if (!upi) return null;
          const uri = utils.buildUpiUrl({
            upiId: upi,
            payeeName: t.toName,
            amount: t.amount,
            note: `Ekwly: ${trip.name}`,
          });
          return (
            <div
              key={t.id}
              ref={(el) => {
                transferQrRefs.current[t.id] = el;
              }}
            >
              <QRCode value={uri} size={200} />
            </div>
          );
        })}
        {uniqueCreditors.map((c) => {
          const openUri = `upi://pay?pa=${encodeURIComponent(c.upiId)}&pn=${encodeURIComponent(c.name)}&cu=INR`;
          return (
            <div
              key={c.key}
              ref={(el) => {
                creditorQrRefs.current[c.key] = el;
              }}
            >
              <QRCode value={openUri} size={200} />
            </div>
          );
        })}
      </div>

      <ConfirmSheet
        isOpen={Boolean(pendingPairSettle)}
        onClose={() => setPendingPairSettle(null)}
        onConfirm={() => {
          if (!pendingPairSettle) return;
          onSettlePair({
            partyAId: pendingPairSettle.toUserId,
            partyAName: pendingPairSettle.toName,
            partyBId: pendingPairSettle.fromUserId,
            partyBName: pendingPairSettle.fromName,
          });
        }}
        title="Mark transfer settled?"
        description={
          pendingPairSettle
            ? `Mark ${pendingPairSettle.fromName} → ${pendingPairSettle.toName} (${utils.formatMoney(pendingPairSettle.amount)}) settled across all bills in "${trip.name}"?`
            : ''
        }
        confirmLabel="Mark paid"
        variant="success"
      />

      {/* Dynamic noun for hangout vs vacation */}
      <ConfirmSheet
        isOpen={confirmSettleAll}
        onClose={() => setConfirmSettleAll(false)}
        onConfirm={onSettleEntireTrip}
        title={`Settle entire ${trip.grouping_mode === 'continuous' ? 'hangout' : 'vacation'}?`}
        description={`Mark every remaining unsettled balance across "${trip.name}" as paid?`}
        confirmLabel="Mark all paid"
        variant="success"
      />

      {/* Trip Financial Hero Card */}
      <div className="glass-hero rounded-3xl p-5 text-white flex flex-col gap-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-col">
            <span className="text-white/80 text-xs font-medium">
              Total {trip.grouping_mode === 'continuous' ? 'hangout' : 'vacation'} spend
            </span>
            <span className="text-3xl font-extrabold tracking-tight tabular-nums mt-0.5">
              <AnimatedNumber value={analytics.totalSpend} />
            </span>
          </div>
          <span className="text-xs font-semibold bg-white/18 px-2.5 py-1 rounded-full tabular-nums">
            {analytics.lockedCount} locked
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 pt-2.5 border-t border-white/18 text-xs">
          <div className="flex flex-col">
            <span className="text-white/75">Average / person</span>
            <span className="font-bold text-sm tabular-nums mt-0.5">
              {utils.formatMoney(analytics.averagePerPerson)}
            </span>
          </div>
          <div className="flex flex-col">
            <span className="text-white/75">
              {mySummary ? 'Your total share' : 'Pending settlement'}
            </span>
            <span className="font-bold text-sm tabular-nums mt-0.5">
              {mySummary
                ? utils.formatMoney(mySummary.fairShare)
                : utils.formatMoney(analytics.totalUnsettled)}
            </span>
          </div>
        </div>
      </div>

      {analytics.draftCount > 0 && (
        <div className="surface-card border-amber-500/35 rounded-xl px-3.5 py-2.5 text-xs text-amber-500 font-medium">
          {analytics.draftCount} draft {analytics.draftCount === 1 ? 'bill is' : 'bills are'} still
          open. Lock them on the Stops tab to include them in final transfers.
        </div>
      )}

      {/* Consolidated Minimum Transfers */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="text-xs font-semibold text-muted">
            Consolidated transfers ({analytics.consolidatedTransfers.length})
          </h2>
          {isHost && analytics.consolidatedTransfers.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmSettleAll(true)}
              className="text-xs font-semibold text-emerald-500 hover:underline"
            >
              Settle all
            </button>
          )}
        </div>

        <div className="surface-card rounded-2xl divide-y divide-border overflow-hidden">
          {analytics.consolidatedTransfers.length === 0 ? (
            <div className="p-7 text-center text-sm text-muted">
              {analytics.lockedCount === 0
                ? 'Add a quick expense or lock a venue bill to calculate transfers.'
                : 'Everyone is settled up across this trip.'}
            </div>
          ) : (
            analytics.consolidatedTransfers.map((t) => {
              const creditorUpi = upiMap[t.toKey] || null;
              const amICreditor = Boolean(currentUserId && t.toUserId === currentUserId);
              const canSettle =
                isHost || amICreditor || Boolean(currentUserId && t.fromUserId === currentUserId);
              const upiDeepLink = creditorUpi
                ? utils.buildUpiUrl({
                    upiId: creditorUpi,
                    payeeName: t.toName,
                    amount: t.amount,
                    note: `Ekwly: ${trip.name}`,
                  })
                : null;
              const whatsappUrl = utils.buildWhatsAppReminderUrl({
                debtorName: t.fromName,
                creditorName: t.toName,
                amount: t.amount,
                venueName: trip.name,
                upiId: creditorUpi,
                isReminder: true,
              });

              return (
                <div key={t.id} className="p-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-col min-w-0">
                      <span className="font-semibold text-main text-sm truncate">
                        {t.fromName}{' '}
                        <span className="text-muted text-xs font-normal mx-0.5">pays</span>{' '}
                        {t.toName}
                      </span>
                      <span className="text-primary font-bold text-base tabular-nums mt-0.5">
                        {utils.formatMoney(t.amount)}
                      </span>
                    </div>
                    {canSettle && (
                      <button
                        type="button"
                        onClick={() => setPendingPairSettle(t)}
                        className="h-9 px-3 bg-primary hover:bg-primary-hover text-white rounded-xl font-semibold text-xs flex items-center gap-1.5 shrink-0 transition-colors"
                      >
                        <CheckCircle2 size={14} /> Mark paid
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    {upiDeepLink && !amICreditor && (
                      <a
                        href={upiDeepLink}
                        onClick={() => utils.haptic('light')}
                        className="flex-1 min-w-28 h-9 px-3 bg-page hover:bg-subtle text-primary border border-border rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5"
                      >
                        <Smartphone size={14} /> Pay UPI
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        utils.haptic('light');
                        setActiveQrTransfer(t);
                      }}
                      className="flex-1 min-w-24 h-9 px-3 bg-page hover:bg-subtle text-main border border-border rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5"
                    >
                      <QrCode size={14} className="text-primary" /> Show QR
                    </button>
                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 min-w-28 h-9 px-3 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-500 border border-emerald-500/25 rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5"
                    >
                      <MessageCircle size={14} /> Nudge
                    </a>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Per-Person Contribution Breakdown */}
      {analytics.memberSummaries.length > 0 && (
        <section className="flex flex-col gap-2.5">
          <h2 className="text-xs font-semibold text-muted px-0.5">
            Member breakdown ({analytics.memberSummaries.length})
          </h2>
          <div className="surface-card rounded-2xl overflow-hidden">
            <div className="grid grid-cols-12 px-4 py-2.5 bg-page/70 border-b border-border text-[0.7rem] font-semibold text-muted">
              <span className="col-span-5">Member</span>
              <span className="col-span-2 text-right">Paid</span>
              <span className="col-span-2 text-right">Share</span>
              <span className="col-span-3 text-right">Net</span>
            </div>
            <div className="divide-y divide-border/70">
              {analytics.memberSummaries.map((m) => (
                <div
                  key={m.key}
                  className="grid grid-cols-12 items-center px-4 py-3 text-xs tabular-nums"
                >
                  <span className="col-span-5 font-semibold text-main truncate pr-2">{m.name}</span>
                  <span className="col-span-2 text-right text-muted">
                    ₹{Math.round(m.totalPaid)}
                  </span>
                  <span className="col-span-2 text-right text-muted">
                    ₹{Math.round(m.fairShare)}
                  </span>
                  <span
                    className={`col-span-3 text-right font-bold ${
                      m.netBalance > 0.05
                        ? 'text-success'
                        : m.netBalance < -0.05
                          ? 'text-danger'
                          : 'text-muted'
                    }`}
                  >
                    {m.netBalance > 0.05 ? '+' : ''}
                    {utils.formatMoney(m.netBalance)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Trip Export Actions (wired to revamped Trip Bento & PDF builders in Stage 5B-2) */}
      {(onExportTripBento || onExportTripPdf) && analytics.lockedCount > 0 && (
        <div className="flex flex-col gap-2.5 pt-1">
          {onExportTripBento && (
            <button
              type="button"
              disabled={Boolean(exportingAction)}
              onClick={async () => {
                utils.haptic('medium');
                setExportingAction('bento');
                try {
                  await onExportTripBento(collectQrRefs());
                } finally {
                  setExportingAction(null);
                }
              }}
              className="h-12 w-full bg-primary hover:bg-primary-hover disabled:opacity-65 text-white rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
            >
              {exportingAction === 'bento' ? (
                <>
                  <Loader2 size={16} className="animate-spin" /> Preparing summary card...
                </>
              ) : (
                <>
                  <ImageIcon size={16} /> Share trip summary card (with QR)
                </>
              )}
            </button>
          )}
          {onExportTripPdf && (
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={Boolean(exportingAction)}
                onClick={async () => {
                  setExportingAction('pdf-download');
                  try {
                    await onExportTripPdf('download', collectQrRefs());
                  } finally {
                    setExportingAction(null);
                  }
                }}
                className="h-11 bg-surface hover:bg-subtle disabled:opacity-65 text-main border border-border rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
              >
                {exportingAction === 'pdf-download' ? (
                  <Loader2 size={15} className="animate-spin text-primary" />
                ) : (
                  <DownloadCloud size={15} className="text-primary" />
                )}
                {exportingAction === 'pdf-download' ? 'Preparing...' : 'Download PDF'}
              </button>
              <button
                type="button"
                disabled={Boolean(exportingAction)}
                onClick={async () => {
                  setExportingAction('pdf-share');
                  try {
                    await onExportTripPdf('share', collectQrRefs());
                  } finally {
                    setExportingAction(null);
                  }
                }}
                className="h-11 bg-surface hover:bg-subtle disabled:opacity-65 text-main border border-border rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
              >
                {exportingAction === 'pdf-share' ? (
                  <Loader2 size={14} className="animate-spin text-primary" />
                ) : (
                  <Share2 size={14} className="text-primary" />
                )}
                {exportingAction === 'pdf-share' ? 'Preparing...' : 'Share PDF'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Individual Pre-Filled UPI QR Sheet */}
      <BottomSheet
        isOpen={Boolean(activeQrTransfer)}
        onClose={() => setActiveQrTransfer(null)}
        title="Scan to pay via UPI"
      >
        {activeQrTransfer && (
          <div className="flex flex-col items-center gap-4 pb-4">
            <div className="text-center">
              <p className="text-xs font-semibold text-muted">
                {activeQrTransfer.fromName} pays {activeQrTransfer.toName}
              </p>
              <p className="text-3xl font-extrabold text-primary tabular-nums mt-1">
                {utils.formatMoney(activeQrTransfer.amount)}
              </p>
              <p className="text-xs text-muted mt-0.5">{trip.name}</p>
            </div>

            {activeQrUpi ? (
              <>
                <div className="bg-white p-5 rounded-3xl border border-border">
                  <QRCode value={activeQrUri} size={210} />
                </div>
                <div className="w-full bg-page border border-border rounded-xl px-4 py-2.5 flex items-center justify-between gap-2">
                  <span className="text-sm font-mono font-bold text-main truncate">
                    {activeQrUpi}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(activeQrUpi);
                      showToast('UPI ID copied.', 'success');
                    }}
                    className="p-2 text-primary hover:bg-primary/10 rounded-lg shrink-0"
                    aria-label="Copy UPI ID"
                  >
                    <Copy size={16} />
                  </button>
                </div>
              </>
            ) : (
              <div className="w-full bg-page border border-border rounded-2xl p-4 flex flex-col gap-3 text-center">
                <div className="w-10 h-10 rounded-full bg-primary/10 text-primary flex items-center justify-center mx-auto">
                  <CreditCard size={20} />
                </div>
                <p className="text-sm font-semibold text-main">
                  No UPI ID linked for {activeQrTransfer.toName}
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
                    onClick={handleSaveManualUpi}
                    className="h-11 px-4 bg-primary text-white rounded-xl font-semibold text-xs shrink-0"
                  >
                    Generate QR
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </BottomSheet>
    </div>
  );
}
