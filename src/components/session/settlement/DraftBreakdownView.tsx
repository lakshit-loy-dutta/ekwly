import { useState } from 'react';
import { DownloadCloud, Image as ImageIcon, Loader2, LockKeyhole, Share2 } from 'lucide-react';
import { exportBentoReceiptImage } from '../../../lib/bentoReceipt';
import type { CalculationResult } from '../../../lib/types';
import { utils } from '../../../lib/utils';
import type { SessionLedgerRow } from './UpiQrPaySheet';

interface Props {
  calculationResult: CalculationResult;
  receiptTitle: string;
  setReceiptTitle: (val: string) => void;
  ledger: SessionLedgerRow[];
  isHost: boolean;
  handleLockSession: () => void;
  handleExportPDF: (
    mode?: 'download' | 'share',
    upiMap?: Record<string, string>,
    qrSvgMap?: Record<string, SVGElement | null>
  ) => void | Promise<unknown>;
  venueName: string;
}

export default function DraftBreakdownView(props: Props) {
  const [exportingAction, setExportingAction] = useState<
    'bento' | 'pdf-download' | 'pdf-share' | null
  >(null);
  const gs = props.calculationResult.globalSummary;

  return (
    <div className="w-full flex flex-col pb-10">
      <div className="px-4 py-2">
        <h3 className="text-xs font-semibold text-muted">Bill summary</h3>
      </div>

      <div className="mx-4 surface-card rounded-2xl px-4 py-2.5 flex flex-col divide-y divide-border/70">
        <div className="flex justify-between py-2.5 text-sm">
          <span className="text-muted">Total items</span>
          <span className="font-semibold text-main tabular-nums">
            {gs.totalQty.toFixed(2).replace(/\.00$/, '')}
          </span>
        </div>
        {(gs.itemDiscountAmount > 0 || gs.preTaxDiscountAmount > 0) && (
          <div className="flex justify-between py-2.5 text-sm">
            <span className="text-muted">Raw subtotal</span>
            <span className="font-semibold text-main tabular-nums">
              {utils.formatMoney(gs.rawSubTotal)}
            </span>
          </div>
        )}
        {gs.itemDiscountAmount > 0 && (
          <div className="flex justify-between py-2.5 text-sm text-success">
            <span className="font-medium">Item discounts</span>
            <span className="font-semibold tabular-nums">
              - {utils.formatMoney(gs.itemDiscountAmount)}
            </span>
          </div>
        )}
        {gs.preTaxDiscountAmount > 0 && (
          <div className="flex justify-between py-2.5 text-sm text-success">
            <span className="font-medium">Pre-tax discount</span>
            <span className="font-semibold tabular-nums">
              - {utils.formatMoney(gs.preTaxDiscountAmount)}
            </span>
          </div>
        )}
        <div className="flex justify-between py-2.5 text-sm">
          <span className="text-muted">Taxable subtotal</span>
          <span className="font-semibold text-main tabular-nums">
            {utils.formatMoney(gs.subTotal)}
          </span>
        </div>
        {Object.entries(gs.taxBreakdown).map(
          ([taxName, amount]) =>
            amount > 0 && (
              <div key={taxName} className="flex justify-between py-2.5 text-sm">
                <span className="text-muted">{taxName}</span>
                <span className="font-semibold text-main tabular-nums">
                  {utils.formatMoney(amount)}
                </span>
              </div>
            )
        )}
        {gs.serviceCharge > 0 && (
          <div className="flex justify-between py-2.5 text-sm">
            <span className="text-muted">Service charge</span>
            <span className="font-semibold text-main tabular-nums">
              {utils.formatMoney(gs.serviceCharge)}
            </span>
          </div>
        )}
        {gs.postTaxDiscountAmount > 0 && (
          <>
            <div className="flex justify-between py-2.5 text-sm">
              <span className="text-muted">Gross total</span>
              <span className="font-semibold text-main tabular-nums">
                {utils.formatMoney(gs.grossTotal)}
              </span>
            </div>
            <div className="flex justify-between py-2.5 text-sm text-success">
              <span className="font-medium">Post-tax coupon</span>
              <span className="font-semibold tabular-nums">
                - {utils.formatMoney(gs.postTaxDiscountAmount)}
              </span>
            </div>
          </>
        )}
        {gs.roundOff !== 0 && (
          <div className="flex justify-between py-2.5 text-sm">
            <span className="text-muted">POS round off</span>
            <span className="font-semibold text-main tabular-nums">
              {gs.roundOff > 0 ? '+' : ''}
              {utils.formatMoney(gs.roundOff)}
            </span>
          </div>
        )}
        <div className="flex justify-between py-3.5 items-baseline">
          <span className="font-bold text-main text-base">Grand total</span>
          <span className="font-extrabold text-primary text-xl tabular-nums">
            {utils.formatMoney(gs.grandTotal)}
          </span>
        </div>
      </div>

      <div className="px-4 py-3 mt-3">
        <h3 className="text-xs font-semibold text-muted">Individual shares</h3>
      </div>

      <div className="flex flex-col gap-3 px-4">
        {Object.entries(props.calculationResult.individualBreakdowns).map(
          ([personKey, b]) =>
            b.totalOwed > 0 && (
              <div
                key={personKey}
                className="surface-card rounded-2xl overflow-hidden flex flex-col"
              >
                <div className="px-4 py-3 border-b border-border bg-page/50 flex items-center justify-between">
                  <h3 className="font-semibold text-main text-sm">{b.memberName || personKey}</h3>
                  <span className="text-xs font-medium text-muted tabular-nums">
                    {b.items.length} {b.items.length === 1 ? 'item' : 'items'}
                  </span>
                </div>
                <div className="flex flex-col divide-y divide-border/50 px-4">
                  {b.items.map((i, idx) => (
                    <div key={idx} className="flex justify-between py-2.5 text-sm">
                      <span className="text-muted truncate pr-2">
                        {i.name}{' '}
                        <span className="text-xs font-semibold ml-1 bg-page px-1.5 py-0.5 rounded border border-border tabular-nums">
                          x{i.qtyString}
                        </span>
                      </span>
                      <span className="font-semibold text-main tabular-nums shrink-0">
                        {utils.formatMoney(i.cost)}
                      </span>
                    </div>
                  ))}
                  {b.serviceCharge > 0 && (
                    <div className="flex justify-between py-2.5 text-sm">
                      <span className="text-muted">Service charge (inc. tax)</span>
                      <span className="font-semibold text-main tabular-nums">
                        {utils.formatMoney(b.serviceCharge)}
                      </span>
                    </div>
                  )}
                </div>
                <div className="px-4 py-3 border-t border-border flex justify-between items-center bg-primary/5">
                  <span className="font-semibold text-primary text-xs">Final share</span>
                  <span className="font-extrabold text-primary text-lg tabular-nums">
                    {utils.formatMoney(b.totalOwed)}
                  </span>
                </div>
              </div>
            )
        )}
      </div>

      {props.isHost && (
        <div className="px-4 mt-6">
          <div className="surface-card rounded-2xl p-4 flex flex-col gap-3">
            <h3 className="text-sm font-semibold text-main">Finalize &amp; collect</h3>
            <input
              type="text"
              value={props.receiptTitle}
              onChange={(e) => props.setReceiptTitle(e.target.value)}
              placeholder={
                props.venueName
                  ? `${props.venueName} receipt`
                  : 'Receipt title (e.g. Friday dinner)'
              }
              className="w-full h-11 bg-page border border-border rounded-xl px-3.5 font-medium text-sm"
            />
            <button
              type="button"
              className="h-12 w-full bg-primary hover:bg-primary-hover active:scale-[0.99] text-white rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
              onClick={props.handleLockSession}
            >
              <LockKeyhole size={17} /> Lock room &amp; generate UPI links
            </button>
            <button
              type="button"
              disabled={Boolean(exportingAction)}
              onClick={async () => {
                utils.haptic('medium');
                setExportingAction('bento');
                try {
                  await exportBentoReceiptImage({
                    calculationResult: props.calculationResult,
                    venueName: props.venueName,
                    receiptTitle: props.receiptTitle,
                    ledger: props.ledger,
                    mode: 'share',
                  });
                } finally {
                  setExportingAction(null);
                }
              }}
              className="h-11 w-full bg-page hover:bg-subtle disabled:opacity-65 text-main border border-border rounded-xl font-semibold text-xs flex items-center justify-center gap-2 transition-colors"
            >
              {exportingAction === 'bento' ? (
                <Loader2 size={15} className="animate-spin text-primary" />
              ) : (
                <ImageIcon size={15} className="text-primary" />
              )}
              {exportingAction === 'bento' ? 'Preparing card...' : 'Share receipt preview card'}
            </button>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={Boolean(exportingAction)}
                className="h-10 bg-page hover:bg-subtle disabled:opacity-65 text-main border border-border rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                onClick={async () => {
                  setExportingAction('pdf-download');
                  try {
                    await props.handleExportPDF('download');
                  } finally {
                    setExportingAction(null);
                  }
                }}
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
                className="h-10 bg-page hover:bg-subtle disabled:opacity-65 text-main border border-border rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                onClick={async () => {
                  setExportingAction('pdf-share');
                  try {
                    await props.handleExportPDF('share');
                  } finally {
                    setExportingAction(null);
                  }
                }}
              >
                {exportingAction === 'pdf-share' ? (
                  <Loader2 size={14} className="animate-spin text-primary" />
                ) : (
                  <Share2 size={14} className="text-primary" />
                )}
                {exportingAction === 'pdf-share' ? 'Preparing...' : 'Share PDF'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
