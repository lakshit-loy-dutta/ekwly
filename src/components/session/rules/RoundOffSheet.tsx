import { useState, useEffect } from 'react';
import { useSessionContext } from '../../../lib/SessionContext';
import { utils } from '../../../lib/utils';
import BottomSheet from '../../ui/BottomSheet';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

export default function RoundOffSheet({ isOpen, onClose }: Props) {
  const { isHost, sessionRules, liveCalculation, actions } = useSessionContext();
  const gs = liveCalculation.globalSummary;
  const rawTotal = utils.round2(Math.max(0, gs.grossTotal - gs.postTaxDiscountAmount));

  const [customRoundOff, setCustomRoundOff] = useState('');
  const [printedGrandTotal, setPrintedGrandTotal] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setCustomRoundOff(
      sessionRules.roundOffOverride !== null && sessionRules.roundOffOverride !== undefined
        ? sessionRules.roundOffOverride.toString()
        : ''
    );
    setPrintedGrandTotal('');
  }, [isOpen, sessionRules.roundOffOverride]);

  const currentOverride = sessionRules.roundOffOverride ?? null;
  const isAuto = currentOverride === null;
  const isExact = currentOverride === 0;

  const applyCustomRoundOff = (valStr: string) => {
    setCustomRoundOff(valStr);
    const parsed = parseFloat(valStr);
    if (valStr.trim() === '') {
      actions.updateSessionRulesInDB({ roundOffOverride: null });
    } else if (Number.isFinite(parsed)) {
      actions.updateSessionRulesInDB({ roundOffOverride: utils.round2(parsed) });
    }
  };

  const applyPrintedTotal = (valStr: string) => {
    setPrintedGrandTotal(valStr);
    const target = parseFloat(valStr);
    if (!Number.isFinite(target) || target <= 0) return;
    const diff = utils.round2(target - rawTotal);
    setCustomRoundOff(diff.toString());
    actions.updateSessionRulesInDB({ roundOffOverride: diff });
  };

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title="POS round off">
      <div className="flex flex-col gap-4 pb-4">
        <p className="text-xs text-muted leading-relaxed">
          Match the restaurant&apos;s exact printed payable total — whether they round to the
          nearest rupee, floor down (e.g. -₹0.99), or charge exact paisa.
        </p>

        <div className="bg-page border border-border rounded-xl p-3.5 flex items-center justify-between text-xs">
          <span className="text-muted">Unrounded bill total</span>
          <span className="font-mono font-bold text-main tabular-nums">
            {utils.formatMoney(rawTotal)}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={!isHost}
            onClick={() => {
              utils.haptic('light');
              setCustomRoundOff('');
              actions.updateSessionRulesInDB({ roundOffOverride: null });
            }}
            className={`h-10 rounded-xl text-xs font-semibold border transition-colors ${
              isAuto
                ? 'bg-primary text-white border-primary'
                : 'bg-page text-main border-border hover:border-primary/40'
            }`}
          >
            Auto (nearest ₹)
          </button>
          <button
            type="button"
            disabled={!isHost}
            onClick={() => {
              utils.haptic('light');
              setCustomRoundOff('0');
              actions.updateSessionRulesInDB({ roundOffOverride: 0 });
            }}
            className={`h-10 rounded-xl text-xs font-semibold border transition-colors ${
              isExact
                ? 'bg-primary text-white border-primary'
                : 'bg-page text-main border-border hover:border-primary/40'
            }`}
          >
            None (exact paisa)
          </button>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-muted">
            Match printed payable total (₹)
          </label>
          <input
            type="number"
            inputMode="decimal"
            disabled={!isHost}
            value={printedGrandTotal}
            onChange={(e) => applyPrintedTotal(e.target.value)}
            placeholder={`e.g. ${Math.floor(rawTotal)}`}
            className="w-full h-11 bg-page border border-border rounded-xl px-3.5 text-sm font-bold tabular-nums"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-muted">
            Or enter exact round-off (+/- ₹)
          </label>
          <input
            type="number"
            inputMode="decimal"
            step="0.01"
            disabled={!isHost}
            value={customRoundOff}
            onChange={(e) => applyCustomRoundOff(e.target.value)}
            placeholder="e.g. -0.99 or +0.40"
            className="w-full h-11 bg-page border border-border rounded-xl px-3.5 text-sm font-bold tabular-nums"
          />
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full h-11 bg-primary hover:bg-primary-hover text-white rounded-xl font-semibold text-sm transition-colors"
        >
          Done
        </button>
      </div>
    </BottomSheet>
  );
}
