import { useState, useMemo } from 'react';
import { Check, Wand2 } from 'lucide-react';
import { useSessionContext } from '../../../lib/SessionContext';
import { mathEngine } from '../../../lib/mathEngine';
import { utils } from '../../../lib/utils';
import BottomSheet from '../../ui/BottomSheet';
import ToggleSwitch from '../../ui/ToggleSwitch';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

const PRESET_SC_RATES = [5, 7.5, 10];

export default function ServiceChargeSheet({ isOpen, onClose }: Props) {
  const { isHost, items, members, formattedClaims, taxPresets, sessionRules, actions } =
    useSessionContext();

  const [printedBillTotalInput, setPrintedBillTotalInput] = useState('');
  const [autoMatchedModeLabel, setAutoMatchedModeLabel] = useState<string | null>(null);

  const foodPresetId = useMemo(() => {
    const found = taxPresets.find((t) => /food|gst/i.test(t.name) && t.rate > 0) || taxPresets[0];
    return found?.id || 'none';
  }, [taxPresets]);

  const scModePreviews = useMemo(() => {
    if (!isOpen || items.length === 0) {
      const empty = { totalTax: 0, grandTotal: 0, rawTotal: 0 };
      return { inherit: empty, global: empty, none: empty };
    }
    const computeForPresetId = (targetScTaxPresetId: string) => {
      const res = mathEngine.generateSplit({
        items,
        members,
        formattedClaims,
        discountType: sessionRules.discountType,
        discountMode: sessionRules.discountMode,
        discountValue: sessionRules.discountValue,
        postTaxDiscountType: sessionRules.postTaxDiscountType,
        postTaxDiscountValue: sessionRules.postTaxDiscountValue,
        taxPresets,
        scTaxPresetId: targetScTaxPresetId,
        isScApplicable: sessionRules.isScApplicable,
        serviceChargeRate: sessionRules.isScApplicable ? sessionRules.serviceChargeRate : 0,
      });
      return {
        totalTax: res.globalSummary.totalTax,
        grandTotal: res.globalSummary.grandTotal,
        rawTotal: res.globalSummary.grossTotal - res.globalSummary.postTaxDiscountAmount,
      };
    };
    return {
      inherit: computeForPresetId('inherit'),
      global: computeForPresetId(foodPresetId),
      none: computeForPresetId('none'),
    };
  }, [isOpen, items, members, formattedClaims, sessionRules, taxPresets, foodPresetId]);

  const handleAutoDetectScMode = (inputStr: string) => {
    setPrintedBillTotalInput(inputStr);
    const target = parseFloat(inputStr);
    if (isNaN(target) || target <= 0 || items.length === 0) {
      setAutoMatchedModeLabel(null);
      return;
    }
    const candidates = [
      {
        presetVal: 'inherit',
        label: 'Taxed along with items',
        diff: Math.min(
          Math.abs(scModePreviews.inherit.grandTotal - target),
          Math.abs(scModePreviews.inherit.rawTotal - target)
        ),
      },
      {
        presetVal: foodPresetId,
        label: 'Taxed separately under Food GST',
        diff: Math.min(
          Math.abs(scModePreviews.global.grandTotal - target),
          Math.abs(scModePreviews.global.rawTotal - target)
        ),
      },
      {
        presetVal: 'none',
        label: 'No extra tax on Service Charge',
        diff: Math.min(
          Math.abs(scModePreviews.none.grandTotal - target),
          Math.abs(scModePreviews.none.rawTotal - target)
        ),
      },
    ].sort((a, b) => a.diff - b.diff);

    const best = candidates[0];
    if (best.diff <= 2.0) {
      utils.haptic('medium');
      actions.updateSessionRulesInDB({ scTaxPresetId: best.presetVal });
      setAutoMatchedModeLabel(best.label);
    } else {
      setAutoMatchedModeLabel(null);
    }
  };

  const scRatePct = Number((sessionRules.serviceChargeRate * 100).toFixed(2));
  const isPresetScRate = PRESET_SC_RATES.some((p) => Math.abs(scRatePct - p) < 0.01);
  const currentMode =
    sessionRules.scTaxPresetId === 'inherit' || sessionRules.scTaxPresetId === 'none'
      ? sessionRules.scTaxPresetId
      : 'global';

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title="Service charge">
      <div className="flex flex-col gap-4 pb-4">
        <p className="text-xs text-muted leading-relaxed">
          Enable this if the bill includes a restaurant service charge (typically 5% or 10%).
        </p>

        <label className="flex items-center justify-between p-3.5 bg-page border border-border rounded-xl cursor-pointer">
          <span className="font-semibold text-sm text-main">Bill includes service charge</span>
          <ToggleSwitch
            checked={sessionRules.isScApplicable}
            onChange={(val) =>
              actions.updateSessionRulesInDB({
                isScApplicable: val,
                ...(val && sessionRules.serviceChargeRate === 0
                  ? { serviceChargeRate: 0.1, scTaxPresetId: 'inherit' }
                  : {}),
                ...(!val ? { serviceChargeRate: 0, scTaxPresetId: 'none' } : {}),
              })
            }
          />
        </label>

        {sessionRules.isScApplicable && (
          <>
            <div className="flex flex-col gap-2">
              <label className="text-xs font-semibold text-muted">Rate (%)</label>
              <div className="grid grid-cols-4 gap-2">
                {PRESET_SC_RATES.map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    disabled={!isHost}
                    onClick={() => {
                      utils.haptic('light');
                      actions.updateSessionRulesInDB({ serviceChargeRate: pct / 100 });
                    }}
                    className={`h-10 rounded-xl font-bold text-xs border tabular-nums transition-colors ${
                      Math.abs(scRatePct - pct) < 0.01
                        ? 'bg-primary text-white border-primary'
                        : 'bg-page text-main border-border hover:border-primary/40'
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
                <input
                  type="number"
                  inputMode="decimal"
                  disabled={!isHost}
                  value={!isPresetScRate && scRatePct > 0 ? scRatePct : ''}
                  onChange={(e) =>
                    actions.updateSessionRulesInDB({
                      serviceChargeRate: (parseFloat(e.target.value) || 0) / 100,
                    })
                  }
                  placeholder="Other %"
                  className={`h-10 bg-page border rounded-xl px-2 text-center text-xs font-bold tabular-nums ${
                    !isPresetScRate && scRatePct > 0
                      ? 'border-primary text-primary'
                      : 'border-border text-main'
                  }`}
                />
              </div>
            </div>

            {items.length > 0 && (
              <div className="bg-page border border-border rounded-2xl p-3.5 flex flex-col gap-2">
                <div className="flex items-center gap-1.5 text-primary">
                  <Wand2 size={14} />
                  <span className="text-xs font-semibold">Match printed Grand Total</span>
                </div>
                <p className="text-xs text-muted leading-relaxed">
                  Unsure how this restaurant taxes service charge? Type the printed final total to
                  auto-select the matching rule.
                </p>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none text-muted font-semibold text-xs">
                    ₹
                  </div>
                  <input
                    type="number"
                    inputMode="decimal"
                    value={printedBillTotalInput}
                    onChange={(e) => handleAutoDetectScMode(e.target.value)}
                    placeholder="Printed total (e.g. 1453)"
                    className="w-full h-10 bg-surface border border-border rounded-xl pl-7 pr-3 text-xs font-bold tabular-nums"
                  />
                </div>
                {autoMatchedModeLabel && (
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-500 pt-0.5">
                    <Check size={13} /> Matched: {autoMatchedModeLabel}
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-col gap-2 pt-1">
              <span className="text-xs font-semibold text-muted">How is service charge taxed?</span>
              {[
                {
                  id: 'inherit' as const,
                  title: 'Taxed with each item (most common)',
                  desc: 'GST/VAT is calculated on item price plus service charge.',
                  preview: scModePreviews.inherit,
                },
                {
                  id: 'global' as const,
                  title: 'Taxed separately under Food GST',
                  desc: 'Service charge attracts Food GST even on liquor items.',
                  preview: scModePreviews.global,
                },
                {
                  id: 'none' as const,
                  title: 'No tax on service charge',
                  desc: 'Service charge is added flat after item taxes.',
                  preview: scModePreviews.none,
                },
              ].map((opt) => {
                const isSelected = currentMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={!isHost}
                    onClick={() => {
                      utils.haptic('light');
                      actions.updateSessionRulesInDB({
                        scTaxPresetId:
                          opt.id === 'inherit' || opt.id === 'none' ? opt.id : foodPresetId,
                      });
                    }}
                    className={`p-3.5 rounded-2xl border text-left flex items-start gap-3 transition-colors ${
                      isSelected
                        ? 'bg-primary/8 border-primary/45 text-main'
                        : 'bg-page border-border text-muted hover:text-main'
                    }`}
                  >
                    <div
                      className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${
                        isSelected ? 'bg-primary border-primary text-white' : 'border-border'
                      }`}
                    >
                      {isSelected && <Check size={12} />}
                    </div>
                    <div className="flex flex-col gap-1 flex-1 min-w-0">
                      <span className="text-xs font-bold text-main">{opt.title}</span>
                      <span className="text-xs text-muted leading-relaxed">{opt.desc}</span>
                      {items.length > 0 && (
                        <div className="mt-1 pt-1.5 border-t border-border/60 flex items-center justify-between text-xs font-mono tabular-nums">
                          <span className="text-muted">
                            Tax:{' '}
                            <strong className="text-main">
                              {utils.formatMoney(opt.preview.totalTax)}
                            </strong>
                          </span>
                          <span className="text-primary font-bold">
                            Total: {utils.formatMoney(opt.preview.grandTotal)}
                          </span>
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}

        <button
          type="button"
          onClick={onClose}
          className="w-full h-11 mt-1 bg-primary hover:bg-primary-hover text-white rounded-xl font-semibold text-sm transition-colors"
        >
          Done
        </button>
      </div>
    </BottomSheet>
  );
}
