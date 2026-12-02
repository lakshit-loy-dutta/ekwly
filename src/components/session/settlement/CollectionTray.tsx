import { useState, useRef } from 'react';
import QRCode from 'react-qr-code';
import {
  DownloadCloud,
  Home,
  Image as ImageIcon,
  Loader2,
  MessageCircle,
  QrCode,
  Share2,
  ShieldCheck,
  Smartphone,
  Unlock,
} from 'lucide-react';
import {
  exportBentoReceiptImage,
  exportPersonalNudgeImage,
  type CreditorQrEntry,
  type TransferQrEntry,
} from '../../../lib/bentoReceipt';
import type { CalculationResult } from '../../../lib/types';
import type { DBMember } from '../../../lib/useSession';
import { utils } from '../../../lib/utils';
import ToggleSwitch from '../../ui/ToggleSwitch';
import SectionHeader from '../../ui/SectionHeader';
import UpiQrPaySheet, { type SessionLedgerRow } from './UpiQrPaySheet';

interface Props {
  calculationResult: CalculationResult;
  receiptTitle: string;
  ledger: SessionLedgerRow[];
  isHost: boolean;
  currentUserId: string | null;
  members?: DBMember[];
  upiMap: Record<string, string>;
  verifiedProfileUpiKeys: Record<string, boolean>;
  onUpiSaved: (creditorKey: string, upi: string, isVerified: boolean) => void;
  handleToggleSettled: (id: string, current: boolean) => void;
  handleExportPDF: (
    mode?: 'download' | 'share',
    upiMap?: Record<string, string>,
    qrSvgMap?: Record<string, SVGElement | null>,
    transferQrSvgMap?: Record<string, SVGElement | null>
  ) => void | Promise<unknown>;
  handleUnlockSession: () => void;
  handleGoHome: () => void;
  venueName: string;
}

export default function CollectionTray(props: Props) {
  const [activeQrLedgerRow, setActiveQrLedgerRow] = useState<SessionLedgerRow | null>(null);
  const [exportingAction, setExportingAction] = useState<
    'bento' | 'pdf-download' | 'pdf-share' | null
  >(null);
  const multiCreditorQrRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const personalNudgeQrRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const uniqueUnsettledCreditors = (() => {
    const map = new Map<
      string,
      { key: string; creditorName: string; upiId: string; totalReceivable: number }
    >();
    props.ledger.forEach((row) => {
      if (row.settled) return;
      const key = row.creditor_id || `fallback:${row.creditor_name}`;
      const upi = props.upiMap[key];
      if (!upi) return;
      const existing = map.get(key);
      if (existing) {
        existing.totalReceivable = utils.round2(existing.totalReceivable + Number(row.amount || 0));
      } else {
        map.set(key, {
          key,
          creditorName: row.creditor_name,
          upiId: upi,
          totalReceivable: utils.round2(Number(row.amount || 0)),
        });
      }
    });
    return Array.from(map.values());
  })();

  const collectQrSvgMap = () => {
    const svgMap: Record<string, SVGElement | null> = {};
    for (const c of uniqueUnsettledCreditors) {
      svgMap[c.key] = multiCreditorQrRefs.current[c.key]?.querySelector('svg') || null;
    }
    return svgMap;
  };

  const collectTransferQrSvgMap = () => {
    const svgMap: Record<string, SVGElement | null> = {};
    for (const row of props.ledger) {
      if (!row.settled) {
        svgMap[row.id] = personalNudgeQrRefs.current[row.id]?.querySelector('svg') || null;
      }
    }
    return svgMap;
  };

  const totalExpected = props.ledger.reduce((sum, l) => sum + Number(l.amount), 0);
  const totalCollected = props.ledger
    .filter((l) => l.settled)
    .reduce((sum, l) => sum + Number(l.amount), 0);
  const progress = totalExpected === 0 ? 0 : (totalCollected / totalExpected) * 100;

  return (
    <div className="w-full flex flex-col pb-10">
      {/* Hidden QR SVGs for Multi-Creditor Receipt Image, PDF & 1-on-1 Nudge Cards */}
      <div className="hidden" aria-hidden="true">
        {uniqueUnsettledCreditors.map((c) => {
          const uri = `upi://pay?pa=${encodeURIComponent(c.upiId)}&pn=${encodeURIComponent(
            c.creditorName
          )}&cu=INR`;
          return (
            <div
              key={c.key}
              ref={(el) => {
                multiCreditorQrRefs.current[c.key] = el;
              }}
            >
              <QRCode value={uri} size={200} />
            </div>
          );
        })}
        {props.ledger.map((l) => {
          const key = l.creditor_id || `fallback:${l.creditor_name}`;
          const upi = props.upiMap[key];
          if (!upi) return null;
          const exactUri = utils.buildUpiUrl({
            upiId: upi,
            payeeName: l.creditor_name,
            amount: Number(l.amount),
            note: props.venueName ? `Ekwly: ${props.venueName}` : 'Ekwly Split',
          });
          return (
            <div
              key={l.id}
              ref={(el) => {
                personalNudgeQrRefs.current[l.id] = el;
              }}
            >
              <QRCode value={exactUri} size={200} />
            </div>
          );
        })}
      </div>

      {/* Collection Progress Card */}
      <div className="mx-4 mt-2 premium-gradient-card rounded-3xl p-6 text-white flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold tracking-tight">Collection tray</h2>
            <p className="text-white/80 text-xs mt-0.5">
              Room locked · Scan UPI QR or mark transfers paid
            </p>
          </div>
          <span className="text-xs font-bold bg-white/20 px-2.5 py-1 rounded-full tabular-nums">
            {Math.round(progress)}%
          </span>
        </div>

        <div className="text-3xl font-extrabold tabular-nums tracking-tight">
          {utils.formatMoney(totalCollected)}{' '}
          <span className="text-base text-white/70 font-semibold">
            / {utils.formatMoney(totalExpected)}
          </span>
        </div>

        <div className="w-full bg-black/25 h-2 rounded-full overflow-hidden">
          <div
            className="bg-success h-full w-full origin-left transition-transform duration-500 ease-out"
            style={{ transform: `scaleX(${Math.min(1, Math.max(0, progress / 100))})` }}
          />
        </div>
      </div>

      <SectionHeader
        title="Settlements"
        helpText="Tap 'Show UPI QR' so friends at the table can scan your screen with GPay, PhonePe, or Paytm, or send a WhatsApp payment card."
      />

      <div className="mx-4 surface-card rounded-2xl divide-y divide-border overflow-hidden">
        {props.ledger.length === 0 && (
          <div className="p-8 text-center text-sm text-muted font-medium">
            Everyone is settled. No pending transfers.
          </div>
        )}
        {props.ledger.map((l) => {
          const creditorKey = l.creditor_id || `fallback:${l.creditor_name}`;
          const creditorUpi = props.upiMap[creditorKey] || null;
          const isVerifiedUpi = Boolean(props.verifiedProfileUpiKeys[creditorKey]);
          const amICreditor = Boolean(l.creditor_id && l.creditor_id === props.currentUserId);
          const upiDeepLink = creditorUpi
            ? utils.buildUpiUrl({
                upiId: creditorUpi,
                payeeName: l.creditor_name,
                amount: Number(l.amount),
                note: props.venueName ? `Ekwly: ${props.venueName}` : 'Ekwly Split',
              })
            : null;
          const whatsappUrl = utils.buildWhatsAppReminderUrl({
            debtorName: l.debtor_name,
            creditorName: l.creditor_name,
            amount: Number(l.amount),
            venueName: props.venueName,
            upiId: creditorUpi,
            isReminder: false,
          });
          const matchedDebtorMember =
            l.debtor_id && props.members
              ? props.members.find((m) => m.user_id === l.debtor_id)
              : undefined;
          const debtorBreakdown =
            (matchedDebtorMember &&
              props.calculationResult.individualBreakdowns[matchedDebtorMember.id]) ||
            Object.values(props.calculationResult.individualBreakdowns).find(
              (b) =>
                b.memberName.trim().toLowerCase() ===
                String(l.debtor_name || '')
                  .trim()
                  .toLowerCase()
            );

          return (
            <div key={l.id} className="p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-col min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-semibold text-main text-sm truncate">
                      {l.debtor_name}{' '}
                      <span className="text-muted text-xs font-normal mx-0.5">owes</span>{' '}
                      {l.creditor_name}
                    </span>
                    {creditorUpi && isVerifiedUpi && (
                      <span
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-500/12 text-emerald-500 text-[0.65rem] font-semibold"
                        title="UPI ID verified from linked Ekwly profile"
                      >
                        <ShieldCheck size={11} /> Verified UPI
                      </span>
                    )}
                  </div>
                  <span className="text-primary text-base font-bold tabular-nums mt-0.5">
                    {utils.formatMoney(Number(l.amount))}
                  </span>
                </div>

                {props.isHost || amICreditor ? (
                  <label className="flex items-center gap-2 cursor-pointer shrink-0">
                    <span
                      className={`text-xs font-semibold ${
                        l.settled ? 'text-success' : 'text-muted'
                      }`}
                    >
                      {l.settled ? 'Paid' : 'Unpaid'}
                    </span>
                    <ToggleSwitch
                      checked={l.settled}
                      onChange={() => props.handleToggleSettled(l.id, l.settled)}
                    />
                  </label>
                ) : (
                  <div
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold shrink-0 ${
                      l.settled ? 'bg-success/15 text-success' : 'bg-warning/15 text-warning-700'
                    }`}
                  >
                    {l.settled ? 'Paid' : 'Unpaid'}
                  </div>
                )}
              </div>

              {!l.settled && (
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  {upiDeepLink && !amICreditor && (
                    <a
                      href={upiDeepLink}
                      onClick={() => utils.haptic('light')}
                      className="flex-1 min-w-32 h-9 px-3 bg-primary text-white hover:bg-primary-hover active:scale-95 rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Smartphone size={14} /> Pay UPI
                    </a>
                  )}
                  {(creditorUpi || props.isHost || amICreditor) && (
                    <button
                      type="button"
                      onClick={() => {
                        utils.haptic('light');
                        setActiveQrLedgerRow(l);
                      }}
                      className="flex-1 min-w-28 h-9 px-3 bg-page hover:bg-subtle active:scale-95 text-main border border-border rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <QrCode size={14} className="text-primary" /> Show QR
                    </button>
                  )}
                  {(props.isHost || amICreditor) && (
                    <button
                      type="button"
                      onClick={() => {
                        utils.haptic('light');
                        const qrSvg =
                          personalNudgeQrRefs.current[l.id]?.querySelector('svg') || null;
                        exportPersonalNudgeImage({
                          debtorName: l.debtor_name,
                          creditorName: l.creditor_name,
                          amount: Number(l.amount),
                          venueName: props.venueName || props.receiptTitle,
                          upiId: creditorUpi,
                          memberBreakdown: debtorBreakdown || null,
                          qrSvgElement: qrSvg,
                          isReminder: false,
                          whatsappTextUrl: whatsappUrl,
                        });
                      }}
                      className="flex-1 min-w-32 h-9 px-3 bg-emerald-500/10 hover:bg-emerald-500/20 active:scale-95 text-emerald-500 border border-emerald-500/25 rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <MessageCircle size={14} /> WhatsApp nudge
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Export & Room Lifecycle Actions */}
      <div className="px-4 mt-6 flex flex-col gap-2.5">
        <button
          type="button"
          disabled={Boolean(exportingAction)}
          onClick={async () => {
            utils.haptic('medium');
            setExportingAction('bento');
            try {
              const creditorQrList: CreditorQrEntry[] = uniqueUnsettledCreditors.map((c) => ({
                creditorName: c.creditorName,
                upiId: c.upiId,
                totalReceivable: c.totalReceivable,
                qrSvgElement: multiCreditorQrRefs.current[c.key]?.querySelector('svg') || null,
              }));
              const transferQrList: TransferQrEntry[] = props.ledger
                .filter((row) => {
                  if (row.settled) return false;
                  const key = row.creditor_id || `fallback:${row.creditor_name}`;
                  return Boolean(props.upiMap[key]);
                })
                .map((row) => ({
                  debtorName: row.debtor_name,
                  creditorName: row.creditor_name,
                  upiId: props.upiMap[row.creditor_id || `fallback:${row.creditor_name}`],
                  amount: Number(row.amount),
                  qrSvgElement: personalNudgeQrRefs.current[row.id]?.querySelector('svg') || null,
                }));
              await exportBentoReceiptImage({
                calculationResult: props.calculationResult,
                venueName: props.venueName,
                receiptTitle: props.receiptTitle,
                ledger: props.ledger,
                creditorQrList,
                transferQrList,
                mode: 'share',
              });
            } finally {
              setExportingAction(null);
            }
          }}
          className="h-12 w-full bg-primary hover:bg-primary-hover disabled:opacity-65 text-white rounded-xl font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.99] transition-colors"
        >
          {exportingAction === 'bento' ? (
            <>
              <Loader2 size={16} className="animate-spin" /> Preparing receipt card...
            </>
          ) : (
            <>
              <ImageIcon size={16} /> Share receipt card (with QR)
            </>
          )}
        </button>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={Boolean(exportingAction)}
            className="h-11 bg-surface hover:bg-subtle disabled:opacity-65 text-main border border-border rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
            onClick={async () => {
              setExportingAction('pdf-download');
              try {
                await props.handleExportPDF(
                  'download',
                  props.upiMap,
                  collectQrSvgMap(),
                  collectTransferQrSvgMap()
                );
              } finally {
                setExportingAction(null);
              }
            }}
          >
            {exportingAction === 'pdf-download' ? (
              <Loader2 size={15} className="animate-spin text-primary" />
            ) : (
              <DownloadCloud size={16} className="text-primary" />
            )}
            {exportingAction === 'pdf-download' ? 'Preparing...' : 'Download PDF'}
          </button>
          <button
            type="button"
            disabled={Boolean(exportingAction)}
            className="h-11 bg-surface hover:bg-subtle disabled:opacity-65 text-main border border-border rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
            onClick={async () => {
              setExportingAction('pdf-share');
              try {
                await props.handleExportPDF(
                  'share',
                  props.upiMap,
                  collectQrSvgMap(),
                  collectTransferQrSvgMap()
                );
              } finally {
                setExportingAction(null);
              }
            }}
          >
            {exportingAction === 'pdf-share' ? (
              <Loader2 size={15} className="animate-spin text-primary" />
            ) : (
              <Share2 size={15} className="text-primary" />
            )}
            {exportingAction === 'pdf-share' ? 'Preparing...' : 'Share PDF'}
          </button>
        </div>

        <button
          type="button"
          className="h-11 w-full bg-surface hover:bg-subtle text-main border border-border rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
          onClick={props.handleGoHome}
        >
          <Home size={16} className="text-muted" /> Back to dashboard
        </button>

        {props.isHost && (
          <button
            type="button"
            className="h-11 w-full bg-surface hover:bg-danger/10 text-danger border border-border rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition-colors mt-1"
            onClick={props.handleUnlockSession}
          >
            <Unlock size={16} /> Unlock &amp; edit bill
          </button>
        )}
      </div>

      <UpiQrPaySheet
        ledgerRow={activeQrLedgerRow}
        onClose={() => setActiveQrLedgerRow(null)}
        upiMap={props.upiMap}
        verifiedProfileUpiKeys={props.verifiedProfileUpiKeys}
        onUpiSaved={props.onUpiSaved}
        isHost={props.isHost}
        currentUserId={props.currentUserId}
        venueName={props.venueName}
        onToggleSettled={props.handleToggleSettled}
      />
    </div>
  );
}
