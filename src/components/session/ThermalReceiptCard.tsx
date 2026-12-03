import { useState, useMemo, useCallback } from 'react';
import { AnimatePresence } from 'framer-motion';
import { ChevronRight, Plus, Receipt, Sparkles } from 'lucide-react';
import { useSessionContext } from '../../lib/SessionContext';
import { mathEngine, type ItemBreakdownResult } from '../../lib/mathEngine';
import { utils } from '../../lib/utils';
import type { BillItem } from '../../lib/types';
import AnimatedNumber from '../ui/AnimatedNumber';
import ReceiptItemRow from './ReceiptItemRow';

function ThermalReceiptSawtooth({ position }: { position: 'top' | 'bottom' }) {
  const teethCount = 32;
  const width = 640;
  const height = 14;
  const step = width / teethCount;
  const pts: string[] = [];
  if (position === 'top') {
    pts.push(`0,${height}`);
    for (let i = 0; i < teethCount; i++) {
      const xStart = i * step;
      const xMid = xStart + step / 2;
      pts.push(`${xStart},${height}`);
      pts.push(`${xMid},1`);
    }
    pts.push(`${width},${height}`);
  } else {
    pts.push('0,0');
    for (let i = 0; i < teethCount; i++) {
      const xStart = i * step;
      const xMid = xStart + step / 2;
      pts.push(`${xStart},0`);
      pts.push(`${xMid},${height - 1}`);
    }
    pts.push(`${width},0`);
  }
  const edgePolyline = pts.slice(1, -1).join(' ');
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      shapeRendering="geometricPrecision"
      className={`w-full h-3.5 block select-none pointer-events-none relative z-20 ${
        position === 'top' ? '-mb-px' : '-mt-px'
      }`}
      aria-hidden="true"
    >
      <polygon points={pts.join(' ')} fill="var(--receipt-bg)" />
      <polyline
        points={edgePolyline}
        fill="none"
        stroke="var(--receipt-border)"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

interface Props {
  isProUser: boolean;
  scansRemaining: number;
  onOpenMagicScan: () => void;
  onOpenAddItem: () => void;
  onEditItem: (item: BillItem) => void;
  onOpenRuleSheet: (sheet: 'sc' | 'discount' | 'taxes' | 'roundoff') => void;
}

export default function ThermalReceiptCard({
  isProUser,
  scansRemaining,
  onOpenMagicScan,
  onOpenAddItem,
  onEditItem,
  onOpenRuleSheet,
}: Props) {
  const {
    isHost,
    items,
    members,
    taxPresets,
    sessionRules,
    formattedClaims,
    liveCalculation,
    actions,
  } = useSessionContext();
  const [expandedCustomSplitItemId, setExpandedCustomSplitItemId] = useState<string | null>(null);

  const gs = liveCalculation.globalSummary;
  const preTaxMultiplier = useMemo(
    () => mathEngine.computePreTaxMultiplier(items, gs.preTaxDiscountAmount),
    [items, gs.preTaxDiscountAmount]
  );

  const itemBreakdowns = useMemo(() => {
    const map: Record<string, ItemBreakdownResult> = {};
    for (const item of items) {
      map[item.id] = mathEngine.calculateItemBreakdown(item, {
        taxPresets,
        isScApplicable: sessionRules.isScApplicable,
        serviceChargeRate: sessionRules.serviceChargeRate,
        scTaxPresetId: sessionRules.scTaxPresetId,
        preTaxMultiplier,
      });
    }
    return map;
  }, [
    items,
    taxPresets,
    sessionRules.isScApplicable,
    sessionRules.serviceChargeRate,
    sessionRules.scTaxPresetId,
    preTaxMultiplier,
  ]);

  const claimsByItem = useMemo(() => {
    const map: Record<string, Record<string, string>> = {};
    for (const item of items) {
      const perMember: Record<string, string> = {};
      for (const m of members) {
        const val = formattedClaims[m.id]?.[item.id];
        if (val) perMember[m.id] = val;
      }
      map[item.id] = perMember;
    }
    return map;
  }, [items, members, formattedClaims]);

  const handleToggleCustom = useCallback((itemId: string) => {
    setExpandedCustomSplitItemId((prev) => (prev === itemId ? null : itemId));
  }, []);

  const handleToggleMember = useCallback(
    (itemId: string, memberId: string) => {
      void actions.toggleItemClaimInDB(itemId, memberId);
    },
    [actions]
  );

  const handleToggleAll = useCallback(
    (itemId: string) => {
      void actions.toggleItemClaimInDB(itemId, null);
    },
    [actions]
  );

  const hasActivePreTaxBillDiscount = gs.preTaxDiscountAmount > 0;
  const scPercent = Number((sessionRules.serviceChargeRate * 100).toFixed(2));
  const taxEntries = Object.entries(gs.taxBreakdown).filter(([, amount]) => amount > 0);

  return (
    <div className="relative z-10">
      <ThermalReceiptSawtooth position="top" />
      <div className="pos-receipt px-4 py-5 flex flex-col gap-3">
        <div className="flex flex-col items-center text-center pb-3 pos-double-line pt-1">
          <h3 className="text-base font-bold text-main tracking-tight">
            {sessionRules.venueName || 'Dining bill'}
          </h3>
          <span className="text-xs font-mono text-muted tabular-nums mt-0.5">
            {new Date().toLocaleDateString(undefined, {
              weekday: 'short',
              month: 'short',
              day: 'numeric',
            })}{' '}
            · {members.length} {members.length === 1 ? 'person' : 'people'} · {items.length}{' '}
            {items.length === 1 ? 'item' : 'items'}
          </span>
        </div>

        {items.length === 0 ? (
          <div className="py-6 text-center flex flex-col items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-page border border-border text-muted flex items-center justify-center">
              <Receipt size={20} />
            </div>
            <div className="flex flex-col gap-1 max-w-xs">
              <p className="text-sm font-semibold text-main">Start your receipt</p>
              <p className="text-xs text-muted leading-relaxed">
                {isHost
                  ? 'Scan the paper bill to extract dishes and taxes automatically, or add items manually.'
                  : 'Waiting for the host to add items to this bill.'}
              </p>
            </div>
            {isHost && (
              <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 max-w-md">
                <button
                  type="button"
                  onClick={onOpenMagicScan}
                  className="h-11 px-4 bg-primary hover:bg-primary-hover text-white rounded-xl font-semibold text-xs flex items-center justify-center gap-2 transition-colors active:scale-[0.98]"
                >
                  <Sparkles size={15} />
                  <span>Scan paper bill</span>
                  <span className="px-1.5 py-0.5 rounded-md bg-white/20 text-[0.65rem] font-bold tabular-nums">
                    {isProUser ? 'Pro' : `${scansRemaining}/3`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onOpenAddItem}
                  className="h-11 px-4 bg-page hover:bg-subtle text-main border border-border rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors active:scale-[0.98]"
                >
                  <Plus size={15} className="text-primary" /> Add item manually
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col divide-y divide-dashed divide-border/80">
            <AnimatePresence initial={false}>
              {items.map((item, idx) => (
                <ReceiptItemRow
                  key={item.id}
                  item={item}
                  index={idx}
                  isHost={isHost}
                  members={members}
                  taxPresets={taxPresets}
                  isScApplicable={sessionRules.isScApplicable}
                  serviceChargeRate={sessionRules.serviceChargeRate}
                  hasActivePreTaxBillDiscount={hasActivePreTaxBillDiscount}
                  breakdown={itemBreakdowns[item.id]}
                  itemClaims={claimsByItem[item.id] || {}}
                  isCustomOpen={expandedCustomSplitItemId === item.id}
                  onToggleCustom={handleToggleCustom}
                  onEdit={onEditItem}
                  onUpdateItem={actions.updateItemInDB}
                  onRemoveItem={actions.removeItemFromDB}
                  onToggleMember={handleToggleMember}
                  onToggleAll={handleToggleAll}
                  onUpdateClaim={actions.updateClaimInDB}
                />
              ))}
            </AnimatePresence>
          </div>
        )}

        {/* Perforated Tear Divider */}
        <div className="relative py-2 my-0.5">
          <div className="pos-notch-left" />
          <div className="pos-notch-right" />
          <div className="pos-dashed-line w-full" />
        </div>

        {/* Single Source of Truth for Bill Taxes, Service Charge & Discounts */}
        <div className="flex flex-col gap-1.5 font-mono text-xs">
          <div className="flex items-center justify-between gap-2 pb-1.5">
            <span className="text-xs font-sans font-semibold text-muted">Taxes &amp; charges</span>
            {isHost && (
              <div className="flex items-center gap-1.5 font-sans">
                <button
                  type="button"
                  onClick={() => onOpenRuleSheet('taxes')}
                  className="px-2 py-1 rounded-lg bg-page border border-border text-[0.7rem] font-semibold text-main hover:border-primary/40"
                >
                  Taxes ({taxPresets.length})
                </button>
                <button
                  type="button"
                  onClick={() => onOpenRuleSheet('sc')}
                  className="px-2 py-1 rounded-lg bg-page border border-border text-[0.7rem] font-semibold text-main hover:border-primary/40"
                >
                  S.C. {sessionRules.isScApplicable && scPercent > 0 ? `${scPercent}%` : 'Off'}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenRuleSheet('discount')}
                  className="px-2 py-1 rounded-lg bg-page border border-border text-[0.7rem] font-semibold text-main hover:border-primary/40"
                >
                  Offers
                </button>
              </div>
            )}
          </div>
          {(gs.itemDiscountAmount > 0 || gs.preTaxDiscountAmount > 0) && (
            <div className="flex justify-between py-1">
              <span className="text-muted">Raw subtotal</span>
              <span className="font-semibold text-main tabular-nums">
                {utils.formatMoney(gs.rawSubTotal)}
              </span>
            </div>
          )}
          {gs.itemDiscountAmount > 0 && (
            <button
              type="button"
              disabled={!isHost}
              onClick={() => onOpenRuleSheet('discount')}
              className="flex justify-between py-1 text-emerald-500 w-full text-left hover:opacity-80 disabled:pointer-events-none"
            >
              <span className={isHost ? 'underline decoration-dotted' : ''}>Item discounts</span>
              <span className="font-semibold tabular-nums">
                - {utils.formatMoney(gs.itemDiscountAmount)}
              </span>
            </button>
          )}
          {gs.preTaxDiscountAmount > 0 && (
            <button
              type="button"
              disabled={!isHost}
              onClick={() => onOpenRuleSheet('discount')}
              className="flex justify-between py-1 text-emerald-500 w-full text-left hover:opacity-80 disabled:pointer-events-none"
            >
              <span className={isHost ? 'underline decoration-dotted' : ''}>Pre-tax discount</span>
              <span className="font-semibold tabular-nums">
                - {utils.formatMoney(gs.preTaxDiscountAmount)}
              </span>
            </button>
          )}
          <div className="flex justify-between py-1">
            <span className="text-muted">Taxable subtotal</span>
            <span className="font-semibold text-main tabular-nums">
              {utils.formatMoney(gs.subTotal)}
            </span>
          </div>
          {taxEntries.length > 0 ? (
            taxEntries.map(([taxName, amount]) => (
              <button
                key={taxName}
                type="button"
                disabled={!isHost}
                onClick={() => onOpenRuleSheet('taxes')}
                className="flex justify-between py-1 w-full text-left hover:opacity-80 disabled:pointer-events-none"
              >
                <span className={`text-muted ${isHost ? 'underline decoration-dotted' : ''}`}>
                  {taxName}
                </span>
                <span className="font-semibold text-main tabular-nums">
                  {utils.formatMoney(amount)}
                </span>
              </button>
            ))
          ) : isHost ? (
            <button
              type="button"
              onClick={() => onOpenRuleSheet('taxes')}
              className="flex justify-between items-center py-1 w-full text-left text-muted hover:text-main"
            >
              <span className="underline decoration-dotted">
                Taxes ({taxPresets.map((t) => `${t.rate}%`).join(', ')})
              </span>
              <span className="inline-flex items-center gap-0.5 text-primary font-sans font-semibold text-[0.7rem]">
                Edit <ChevronRight size={12} />
              </span>
            </button>
          ) : null}
          <button
            type="button"
            disabled={!isHost}
            onClick={() => onOpenRuleSheet('sc')}
            className="flex justify-between py-1 w-full text-left hover:opacity-80 disabled:pointer-events-none"
          >
            <span className={`text-muted ${isHost ? 'underline decoration-dotted' : ''}`}>
              Service charge ({sessionRules.isScApplicable ? `${scPercent}%` : 'Off'})
            </span>
            <span className="font-semibold text-main tabular-nums">
              {utils.formatMoney(gs.serviceCharge)}
            </span>
          </button>
          {gs.postTaxDiscountAmount > 0 ? (
            <>
              <div className="flex justify-between py-1">
                <span className="text-muted">Gross total</span>
                <span className="font-semibold text-main tabular-nums">
                  {utils.formatMoney(gs.grossTotal)}
                </span>
              </div>
              <button
                type="button"
                disabled={!isHost}
                onClick={() => onOpenRuleSheet('discount')}
                className="flex justify-between py-1 text-emerald-500 w-full text-left hover:opacity-80 disabled:pointer-events-none"
              >
                <span className={isHost ? 'underline decoration-dotted' : ''}>Post-tax coupon</span>
                <span className="font-semibold tabular-nums">
                  - {utils.formatMoney(gs.postTaxDiscountAmount)}
                </span>
              </button>
            </>
          ) : (
            isHost &&
            gs.discountAmount === 0 && (
              <button
                type="button"
                onClick={() => onOpenRuleSheet('discount')}
                className="flex justify-between items-center py-1 w-full text-left text-muted hover:text-main"
              >
                <span className="underline decoration-dotted">Discounts &amp; coupons</span>
                <span className="inline-flex items-center gap-0.5 text-primary font-sans font-semibold text-[0.7rem]">
                  Add <ChevronRight size={12} />
                </span>
              </button>
            )
          )}
          {isHost ? (
            <button
              type="button"
              onClick={() => onOpenRuleSheet('roundoff')}
              className="flex justify-between py-1 w-full text-left hover:opacity-80"
            >
              <span className="text-muted underline decoration-dotted">POS round off</span>
              <span className="font-semibold text-main tabular-nums">
                {gs.roundOff > 0 ? '+' : ''}
                {utils.formatMoney(gs.roundOff)}
              </span>
            </button>
          ) : gs.roundOff !== 0 ? (
            <div className="flex justify-between py-1">
              <span className="text-muted">POS round off</span>
              <span className="font-semibold text-main tabular-nums">
                {gs.roundOff > 0 ? '+' : ''}
                {utils.formatMoney(gs.roundOff)}
              </span>
            </div>
          ) : null}
          <div className="pos-double-line my-2" />
          <div className="flex justify-between items-baseline pt-1">
            <span className="font-sans font-bold text-main text-base tracking-tight">
              Grand total
            </span>
            <span className="font-mono font-extrabold text-primary text-2xl tabular-nums">
              <AnimatedNumber value={gs.grandTotal} />
            </span>
          </div>
        </div>
      </div>
      <ThermalReceiptSawtooth position="bottom" />
    </div>
  );
}
