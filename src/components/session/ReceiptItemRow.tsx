import { memo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Edit2, Minus, Plus, SlidersHorizontal, Trash2 } from 'lucide-react';
import type { ItemBreakdownResult } from '../../lib/mathEngine';
import { utils } from '../../lib/utils';
import type { BillItem, TaxPreset } from '../../lib/types';
import type { DBMember } from '../../lib/useSession';

const FRACTION_PILLS = [
  { label: 'Clear', value: '' },
  { label: '1/4', value: '1/4' },
  { label: '1/3', value: '1/3' },
  { label: '1/2', value: '1/2' },
  { label: '1', value: '1' },
];

interface Props {
  item: BillItem;
  index: number;
  isHost: boolean;
  members: DBMember[];
  taxPresets: TaxPreset[];
  isScApplicable: boolean;
  serviceChargeRate: number;
  hasActivePreTaxBillDiscount: boolean;
  breakdown: ItemBreakdownResult;
  itemClaims: Record<string, string>;
  isCustomOpen: boolean;
  onToggleCustom: (itemId: string) => void;
  onEdit: (item: BillItem) => void;
  onUpdateItem: (item: BillItem) => void;
  onRemoveItem: (itemId: string) => void;
  onToggleMember: (itemId: string, memberId: string) => void;
  onToggleAll: (itemId: string) => void;
  onUpdateClaim: (memberId: string, itemId: string, value: string) => void;
}

function shallowEqualRecord(a: Record<string, string>, b: Record<string, string>): boolean {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const k of keysA) {
    if (a[k] !== b[k]) return false;
  }
  return true;
}

function ReceiptItemRowInner({
  item,
  index,
  isHost,
  members,
  taxPresets,
  isScApplicable,
  serviceChargeRate,
  hasActivePreTaxBillDiscount,
  breakdown,
  itemClaims,
  isCustomOpen,
  onToggleCustom,
  onEdit,
  onUpdateItem,
  onRemoveItem,
  onToggleMember,
  onToggleAll,
  onUpdateClaim,
}: Props) {
  let claimedQty = 0;
  members.forEach((m) => {
    claimedQty += utils.parseQty(itemClaims[m.id]);
  });
  const remainingQty = utils.round2(item.qty - claimedQty);
  const isFullyClaimed = Math.abs(remainingQty) < 0.01;
  const isOverClaimed = remainingQty < -0.01;
  const hasItemDisc = breakdown.itemDiscountAmount > 0;
  const allClaimed =
    members.length > 0 && members.every((m) => utils.parseQty(itemClaims[m.id]) > 0);

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97 }}
      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
      className="py-3.5 first:pt-1 flex flex-col gap-2.5"
    >
      {/* Line 1: Index, Name, Qty, Status & Line Total */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-col min-w-0 flex-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[0.7rem] font-mono text-muted tabular-nums">
              {String(index + 1).padStart(2, '0')}.
            </span>
            <span className="font-semibold text-main text-[0.94rem] leading-snug">{item.name}</span>
            <span className="text-[0.68rem] font-mono font-semibold text-muted bg-page px-1.5 py-0.5 rounded border border-border tabular-nums">
              x{item.qty}
            </span>
            {hasItemDisc && (
              <span className="text-[0.65rem] font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-500 tabular-nums">
                -
                {item.discountType === 'percentage'
                  ? `${item.discountValue}%`
                  : utils.formatMoney(breakdown.itemDiscountAmount)}
              </span>
            )}
            <span
              className={`text-[0.65rem] font-semibold px-2 py-0.5 rounded-full tabular-nums ${
                isFullyClaimed
                  ? 'bg-emerald-500/15 text-emerald-500'
                  : isOverClaimed
                    ? 'bg-rose-500/15 text-rose-500'
                    : 'bg-amber-500/15 text-amber-500'
              }`}
            >
              {isFullyClaimed
                ? 'Split'
                : isOverClaimed
                  ? `Over ${Math.abs(remainingQty)}`
                  : `${remainingQty} left`}
            </span>
          </div>
          {/* Sub-Line: Unit Price + Compact Tax & SC Controls */}
          <div className="flex items-center gap-1.5 mt-1 flex-wrap pl-5">
            <span className="text-[0.72rem] font-mono text-muted tabular-nums">
              {utils.formatMoney(item.unitPrice)}/ea
            </span>
            <span className="text-muted text-xs">·</span>
            {isHost ? (
              <select
                value={item.taxPresetId}
                aria-label={`Tax bracket for ${item.name}`}
                onChange={(e) => {
                  const nextPreset = taxPresets.find((t) => t.id === e.target.value);
                  onUpdateItem({
                    ...item,
                    taxPresetId: e.target.value,
                    taxRate: nextPreset ? nextPreset.rate / 100 : 0,
                  });
                }}
                className="receipt-select h-6 w-auto py-0 px-2 text-[0.68rem] font-semibold bg-page border border-border rounded-md text-primary cursor-pointer"
              >
                {taxPresets.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.rate}%)
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-[0.68rem] font-medium text-muted">
                {breakdown.preset ? `${breakdown.preset.name} (${breakdown.preset.rate}%)` : 'Tax'}
              </span>
            )}
            {isScApplicable && serviceChargeRate > 0 && (
              <button
                type="button"
                disabled={!isHost}
                onClick={() => onUpdateItem({ ...item, applySC: !item.applySC })}
                className={`px-1.5 py-0.5 rounded text-[0.65rem] font-semibold border transition-colors ${
                  item.applySC
                    ? 'bg-primary/10 border-primary/30 text-primary'
                    : 'bg-page border-border text-muted line-through'
                }`}
              >
                +S.C.
              </button>
            )}
            {hasActivePreTaxBillDiscount && (
              <button
                type="button"
                disabled={!isHost}
                onClick={() =>
                  onUpdateItem({
                    ...item,
                    applyDiscount: item.applyDiscount === false,
                  })
                }
                className={`px-1.5 py-0.5 rounded text-[0.65rem] font-semibold border transition-colors ${
                  item.applyDiscount !== false
                    ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-500'
                    : 'bg-page border-border text-muted line-through'
                }`}
              >
                Pre-tax
              </button>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <span className="font-mono font-bold text-main tabular-nums text-[0.94rem]">
            {utils.formatMoney(breakdown.finalTotal)}
          </span>
          {isHost && (
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => onEdit(item)}
                className="p-1.5 text-muted hover:text-main rounded-lg hover:bg-subtle"
                aria-label={`Edit ${item.name}`}
              >
                <Edit2 size={13} />
              </button>
              <button
                type="button"
                onClick={() => onRemoveItem(item.id)}
                className="p-1.5 text-muted hover:text-danger rounded-lg hover:bg-danger/10"
                aria-label={`Delete ${item.name}`}
              >
                <Trash2 size={13} />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 1-Tap Atomic Member Split Chips */}
      {members.length > 0 && (
        <div className="flex items-center justify-between gap-2 pl-5">
          <div className="flex items-center gap-1.5 flex-wrap flex-1">
            <motion.button
              type="button"
              whileTap={{ scale: 0.93 }}
              onClick={() => {
                utils.haptic('medium');
                onToggleAll(item.id);
              }}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                allClaimed
                  ? 'bg-primary text-white border-primary'
                  : 'bg-page text-muted border-border hover:text-main'
              }`}
            >
              All
            </motion.button>
            {members.map((m) => {
              const rawClaim = itemClaims[m.id] || '';
              const isClaimed = utils.parseQty(rawClaim) > 0;
              return (
                <motion.button
                  key={m.id}
                  type="button"
                  whileTap={{ scale: 0.93 }}
                  onClick={() => {
                    utils.haptic('light');
                    onToggleMember(item.id, m.id);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors flex items-center gap-1 ${
                    isClaimed
                      ? 'bg-primary/15 text-primary border-primary/40 font-semibold'
                      : 'bg-page text-muted border-border hover:text-main'
                  }`}
                >
                  <span>{m.name}</span>
                  {isClaimed && (
                    <span className="text-[0.65rem] font-mono bg-primary/15 px-1 rounded tabular-nums">
                      {rawClaim}
                    </span>
                  )}
                </motion.button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => onToggleCustom(item.id)}
            className={`p-1.5 rounded-lg border text-xs shrink-0 transition-colors ${
              isCustomOpen
                ? 'bg-primary text-white border-primary'
                : 'bg-page text-muted border-border hover:text-main'
            }`}
            aria-label={`Custom split for ${item.name}`}
            title="Custom fractions or quantities"
          >
            <SlidersHorizontal size={13} />
          </button>
        </div>
      )}

      {/* Expandable Fractional Stepper */}
      <AnimatePresence initial={false}>
        {isCustomOpen && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ type: 'spring', stiffness: 460, damping: 32 }}
            className="bg-page border border-border rounded-xl p-3 flex flex-col gap-2 mt-0.5"
          >
            <span className="text-xs font-semibold text-muted">
              Custom shares (fractions like 1/3 or quantities)
            </span>
            {members.map((m) => {
              const currentStr = itemClaims[m.id] || '';
              return (
                <div
                  key={m.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-1.5 border-b border-border/50 last:border-0"
                >
                  <span className="text-xs font-semibold text-main truncate">{m.name}</span>
                  <div className="flex items-center gap-1.5 flex-wrap justify-end">
                    {FRACTION_PILLS.map((pill) => (
                      <button
                        key={pill.label}
                        type="button"
                        onClick={() => onUpdateClaim(m.id, item.id, pill.value)}
                        className={`px-2 py-1 text-[0.68rem] font-semibold rounded border transition-colors ${
                          currentStr === pill.value
                            ? 'bg-primary text-white border-primary'
                            : 'bg-surface text-muted border-border'
                        }`}
                      >
                        {pill.label}
                      </button>
                    ))}
                    <div className="flex items-center gap-1 ml-1">
                      <button
                        type="button"
                        aria-label={`Decrease share for ${m.name}`}
                        onClick={() => {
                          const next = Math.max(0, utils.round2(utils.parseQty(currentStr) - 1));
                          onUpdateClaim(m.id, item.id, next === 0 ? '' : next.toString());
                        }}
                        className="w-7 h-7 rounded bg-surface border border-border flex items-center justify-center text-muted"
                      >
                        <Minus size={12} />
                      </button>
                      <input
                        type="text"
                        value={currentStr}
                        onChange={(e) => onUpdateClaim(m.id, item.id, e.target.value)}
                        placeholder="0"
                        className="w-14 h-7 px-1 text-center text-xs font-bold tabular-nums bg-surface border border-border rounded"
                      />
                      <button
                        type="button"
                        aria-label={`Increase share for ${m.name}`}
                        onClick={() => {
                          const next = utils.round2(utils.parseQty(currentStr) + 1);
                          onUpdateClaim(m.id, item.id, next.toString());
                        }}
                        className="w-7 h-7 rounded bg-surface border border-border flex items-center justify-center text-muted"
                      >
                        <Plus size={12} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

const ReceiptItemRow = memo(ReceiptItemRowInner, (prev, next) => {
  return (
    prev.item === next.item &&
    prev.index === next.index &&
    prev.isHost === next.isHost &&
    prev.members === next.members &&
    prev.taxPresets === next.taxPresets &&
    prev.isScApplicable === next.isScApplicable &&
    prev.serviceChargeRate === next.serviceChargeRate &&
    prev.hasActivePreTaxBillDiscount === next.hasActivePreTaxBillDiscount &&
    prev.isCustomOpen === next.isCustomOpen &&
    prev.breakdown.finalTotal === next.breakdown.finalTotal &&
    prev.breakdown.itemDiscountAmount === next.breakdown.itemDiscountAmount &&
    prev.breakdown.preset?.id === next.breakdown.preset?.id &&
    shallowEqualRecord(prev.itemClaims, next.itemClaims)
  );
});

export default ReceiptItemRow;
