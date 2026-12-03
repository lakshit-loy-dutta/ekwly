import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Check, Layers, Percent, Tag } from 'lucide-react';
import { useSessionContext } from '../../../lib/SessionContext';
import { utils, showToast } from '../../../lib/utils';
import BottomSheet from '../../ui/BottomSheet';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

export default function DiscountsSheet({ isOpen, onClose }: Props) {
  const { isHost, items, taxPresets, sessionRules, actions } = useSessionContext();

  const [discountTab, setDiscountTab] = useState<'pre' | 'post' | 'section'>('pre');
  const [localPreDiscount, setLocalPreDiscount] = useState<string>(sessionRules.discountValue);
  const [localPostDiscount, setLocalPostDiscount] = useState<string>(
    sessionRules.postTaxDiscountValue || ''
  );

  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [sectionDiscType, setSectionDiscType] = useState<'percentage' | 'flat'>('percentage');
  const [sectionDiscValue, setSectionDiscValue] = useState<string>('');

  useEffect(() => {
    setLocalPreDiscount(sessionRules.discountValue);
  }, [sessionRules.discountValue]);

  useEffect(() => {
    setLocalPostDiscount(sessionRules.postTaxDiscountValue || '');
  }, [sessionRules.postTaxDiscountValue]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (localPreDiscount !== sessionRules.discountValue) {
        actions.updateSessionRulesInDB({
          discountValue: localPreDiscount,
          discountMode: 'pre-tax',
        });
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [localPreDiscount, sessionRules.discountValue, actions]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (localPostDiscount !== (sessionRules.postTaxDiscountValue || '')) {
        actions.updateSessionRulesInDB({
          postTaxDiscountValue: localPostDiscount,
        });
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [localPostDiscount, sessionRules.postTaxDiscountValue, actions]);

  const handleApplySectionDiscount = async () => {
    const val = parseFloat(sectionDiscValue);
    if (selectedItemIds.length === 0) {
      return showToast('Select at least one item or category.', 'error');
    }
    if (isNaN(val) || val < 0) {
      return showToast('Enter a valid discount value.', 'error');
    }
    utils.haptic('medium');
    const targetItems = items.filter((i) => selectedItemIds.includes(i.id));
    const totalSelectedBase = targetItems.reduce((sum, i) => sum + i.totalBase, 0);
    const updated = targetItems.map((item) => {
      if (val === 0) {
        return { ...item, discountType: 'none' as const, discountValue: 0 };
      }
      if (sectionDiscType === 'percentage') {
        return { ...item, discountType: 'percentage' as const, discountValue: val };
      }
      const itemShare =
        totalSelectedBase > 0 ? utils.round2(val * (item.totalBase / totalSelectedBase)) : 0;
      return { ...item, discountType: 'flat' as const, discountValue: itemShare };
    });
    await actions.batchUpdateItemsInDB(updated);
    setSectionDiscValue('');
    showToast(
      val === 0
        ? `Cleared item discounts on ${updated.length} items.`
        : `Applied discount to ${updated.length} items.`,
      'success'
    );
  };

  const handleClearAllItemDiscounts = async () => {
    const discounted = items.filter(
      (i) => i.discountType && i.discountType !== 'none' && (i.discountValue || 0) > 0
    );
    if (discounted.length === 0) return;
    utils.haptic('light');
    await actions.batchUpdateItemsInDB(
      discounted.map((i) => ({ ...i, discountType: 'none' as const, discountValue: 0 }))
    );
    showToast('Cleared all item discounts.', 'success');
  };

  const postTaxType = sessionRules.postTaxDiscountType || 'none';

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title="Discounts & coupons">
      <div className="flex flex-col gap-4 pb-4">
        <div className="grid grid-cols-3 gap-1 bg-page p-1 rounded-xl border border-border relative">
          {(
            [
              { id: 'pre', label: 'Pre-tax', icon: Percent },
              { id: 'post', label: 'Post-tax', icon: Tag },
              { id: 'section', label: 'By item', icon: Layers },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const isActive = discountTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  utils.haptic('light');
                  setDiscountTab(tab.id);
                }}
                className={`relative z-10 py-2 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                  isActive ? 'text-white' : 'text-muted hover:text-main'
                }`}
              >
                {isActive && (
                  <motion.div
                    layoutId="ekwly-discount-tab"
                    transition={{ type: 'spring', stiffness: 520, damping: 34, mass: 0.75 }}
                    className="absolute inset-0 bg-primary rounded-lg -z-10"
                  />
                )}
                <Icon size={12} /> {tab.label}
              </button>
            );
          })}
        </div>

        {discountTab === 'pre' && (
          <div className="flex flex-col gap-4">
            <p className="text-xs text-muted leading-relaxed">
              Restaurant discounts subtracted <em>before</em> GST/VAT is calculated. Exclude alcohol
              or MRP items below if the offer applies to food only.
            </p>
            <div className="flex items-center gap-1 bg-page p-1 rounded-xl border border-border">
              {(['none', 'percentage', 'flat'] as const).map((type) => (
                <button
                  key={type}
                  type="button"
                  disabled={!isHost}
                  onClick={() =>
                    actions.updateSessionRulesInDB({
                      discountType: type,
                      discountMode: 'pre-tax',
                    })
                  }
                  className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors ${
                    sessionRules.discountType === type
                      ? 'bg-surface text-primary border border-primary/30'
                      : 'text-muted hover:text-main'
                  }`}
                >
                  {type === 'flat' ? 'Flat (₹)' : type === 'percentage' ? 'Percent (%)' : 'None'}
                </button>
              ))}
            </div>

            {sessionRules.discountType !== 'none' && (
              <>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-muted">
                    {sessionRules.discountType === 'flat'
                      ? 'Discount amount (₹)'
                      : 'Discount percentage (%)'}
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    disabled={!isHost}
                    value={localPreDiscount}
                    onChange={(e) => setLocalPreDiscount(e.target.value)}
                    placeholder="0"
                    className="w-full h-11 bg-page border border-border rounded-xl px-3.5 font-bold tabular-nums"
                  />
                </div>

                {items.length > 0 && (
                  <div className="flex flex-col gap-2 pt-1">
                    <span className="text-xs font-semibold text-muted">
                      Eligible items (tap to exclude)
                    </span>
                    <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto p-0.5">
                      {items.map((item) => {
                        const eligible = item.applyDiscount !== false;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            disabled={!isHost}
                            onClick={() =>
                              actions.updateItemInDB({
                                ...item,
                                applyDiscount: !eligible,
                              })
                            }
                            className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition-colors ${
                              eligible
                                ? 'bg-emerald-500/12 text-emerald-500 border-emerald-500/30'
                                : 'bg-page text-muted border-border line-through opacity-70'
                            }`}
                          >
                            {eligible && <Check size={12} />}
                            <span className="truncate max-w-36">{item.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {discountTab === 'post' && (
          <div className="flex flex-col gap-4">
            <p className="text-xs text-muted leading-relaxed">
              Dining app or bank coupons (Swiggy Dineout, Zomato Gold, EazyDiner) subtracted{' '}
              <em>after</em> taxes. Stacks cleanly with pre-tax discounts.
            </p>
            <div className="flex items-center gap-1 bg-page p-1 rounded-xl border border-border">
              {(['none', 'percentage', 'flat'] as const).map((type) => (
                <button
                  key={type}
                  type="button"
                  disabled={!isHost}
                  onClick={() =>
                    actions.updateSessionRulesInDB({
                      postTaxDiscountType: type,
                      ...(type === 'none' ? { postTaxDiscountValue: '' } : {}),
                    })
                  }
                  className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors ${
                    postTaxType === type
                      ? 'bg-surface text-primary border border-primary/30'
                      : 'text-muted hover:text-main'
                  }`}
                >
                  {type === 'flat' ? 'Flat (₹)' : type === 'percentage' ? 'Percent (%)' : 'None'}
                </button>
              ))}
            </div>

            {postTaxType !== 'none' && (
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-muted">
                  {postTaxType === 'flat' ? 'Coupon amount (₹)' : 'Coupon percentage (%)'}
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  disabled={!isHost}
                  value={localPostDiscount}
                  onChange={(e) => setLocalPostDiscount(e.target.value)}
                  placeholder="0"
                  className="w-full h-11 bg-page border border-border rounded-xl px-3.5 font-bold tabular-nums"
                />
              </div>
            )}
          </div>
        )}

        {discountTab === 'section' && (
          <div className="flex flex-col gap-4">
            <p className="text-xs text-muted leading-relaxed">
              Apply a Happy Hour or dessert discount strictly to selected items or tax categories.
            </p>
            {items.length === 0 ? (
              <div className="p-4 bg-page border border-border rounded-xl text-center text-xs text-muted">
                Add items to the bill first to apply item-level discounts.
              </div>
            ) : (
              <>
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold text-muted">
                    Select items ({selectedItemIds.length} selected)
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedItemIds(
                          selectedItemIds.length === items.length ? [] : items.map((i) => i.id)
                        )
                      }
                      className="px-2.5 py-1 rounded-lg bg-page border border-border text-xs font-semibold text-main"
                    >
                      {selectedItemIds.length === items.length ? 'Clear all' : 'Select all'}
                    </button>
                    {taxPresets.map((preset) => {
                      const matchingIds = items
                        .filter((i) => i.taxPresetId === preset.id)
                        .map((i) => i.id);
                      if (matchingIds.length === 0) return null;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setSelectedItemIds(matchingIds)}
                          className="px-2.5 py-1 rounded-lg bg-primary/10 text-primary border border-primary/25 text-xs font-semibold"
                        >
                          {preset.name} ({matchingIds.length})
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="bg-page border border-border rounded-xl divide-y divide-border max-h-44 overflow-y-auto">
                  {items.map((item) => {
                    const isSelected = selectedItemIds.includes(item.id);
                    const hasItemDisc =
                      item.discountType &&
                      item.discountType !== 'none' &&
                      (item.discountValue || 0) > 0;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() =>
                          setSelectedItemIds((prev) =>
                            isSelected ? prev.filter((id) => id !== item.id) : [...prev, item.id]
                          )
                        }
                        className="w-full flex items-center justify-between px-3 py-2.5 text-left hover:bg-subtle/50"
                      >
                        <div className="flex items-center gap-2.5 min-w-0 pr-2">
                          <div
                            className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                              isSelected
                                ? 'bg-primary border-primary text-white'
                                : 'border-border bg-surface'
                            }`}
                          >
                            {isSelected && <Check size={11} />}
                          </div>
                          <span className="text-xs font-semibold text-main truncate">
                            {item.name}
                          </span>
                          {hasItemDisc && (
                            <span className="text-[0.68rem] font-bold text-emerald-500 bg-emerald-500/12 px-1.5 py-0.5 rounded tabular-nums shrink-0">
                              -
                              {item.discountType === 'percentage'
                                ? `${item.discountValue}%`
                                : `₹${item.discountValue}`}
                            </span>
                          )}
                        </div>
                        <span className="text-xs font-semibold text-muted tabular-nums shrink-0">
                          {utils.formatMoney(item.totalBase)}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {isHost && (
                  <div className="flex flex-col gap-2.5 pt-1">
                    <div className="flex gap-2">
                      <div className="flex bg-page p-1 rounded-xl border border-border shrink-0">
                        <button
                          type="button"
                          onClick={() => setSectionDiscType('percentage')}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                            sectionDiscType === 'percentage'
                              ? 'bg-primary text-white'
                              : 'text-muted'
                          }`}
                        >
                          % Off
                        </button>
                        <button
                          type="button"
                          onClick={() => setSectionDiscType('flat')}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                            sectionDiscType === 'flat' ? 'bg-primary text-white' : 'text-muted'
                          }`}
                        >
                          ₹ Flat
                        </button>
                      </div>
                      <input
                        type="number"
                        inputMode="decimal"
                        value={sectionDiscValue}
                        onChange={(e) => setSectionDiscValue(e.target.value)}
                        placeholder={
                          sectionDiscType === 'percentage' ? 'e.g. 20' : 'e.g. 250 total'
                        }
                        className="flex-1 h-10 bg-page border border-border rounded-xl px-3 text-sm font-bold tabular-nums"
                      />
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={handleClearAllItemDiscounts}
                        className="h-10 px-3 bg-page border border-border text-muted hover:text-danger rounded-xl font-semibold text-xs shrink-0"
                      >
                        Reset all
                      </button>
                      <button
                        type="button"
                        onClick={handleApplySectionDiscount}
                        className="flex-1 h-10 bg-primary hover:bg-primary-hover text-white rounded-xl font-semibold text-xs transition-colors"
                      >
                        Apply to {selectedItemIds.length}{' '}
                        {selectedItemIds.length === 1 ? 'item' : 'items'}
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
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
