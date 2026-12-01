import { useState, useEffect } from 'react';
import { Minus, Plus, Tag, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useSessionContext } from '../../lib/SessionContext';
import { utils, showToast } from '../../lib/utils';
import type { BillItem, DatabaseItem } from '../../lib/types';
import BottomSheet from '../ui/BottomSheet';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  editingItem: BillItem | null;
  onOpenTaxes: () => void;
}

export default function AddItemSheet({ isOpen, onClose, editingItem, onOpenTaxes }: Props) {
  const { taxPresets, sessionRules, actions } = useSessionContext();

  const [name, setName] = useState('');
  const [qty, setQty] = useState('1');
  const [price, setPrice] = useState('');
  const [taxId, setTaxId] = useState(taxPresets[0]?.id || '');
  const [applySC, setApplySC] = useState(true);
  const [hasOffer, setHasOffer] = useState(false);
  const [discType, setDiscType] = useState<'percentage' | 'flat'>('percentage');
  const [discVal, setDiscVal] = useState('');
  const [itemResults, setItemResults] = useState<DatabaseItem[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (editingItem) {
      setName(editingItem.name);
      setQty(editingItem.qty.toString());
      setPrice(editingItem.unitPrice.toString());
      setTaxId(editingItem.taxPresetId || taxPresets[0]?.id || '');
      setApplySC(editingItem.applySC);
      const itemHasOffer =
        Boolean(editingItem.discountType && editingItem.discountType !== 'none') &&
        Number(editingItem.discountValue) > 0;
      setHasOffer(itemHasOffer);
      setDiscType(editingItem.discountType === 'flat' ? 'flat' : 'percentage');
      setDiscVal(editingItem.discountValue ? editingItem.discountValue.toString() : '');
    } else {
      setName('');
      setQty('1');
      setPrice('');
      setTaxId(taxPresets[0]?.id || '');
      setApplySC(true);
      setHasOffer(false);
      setDiscType('percentage');
      setDiscVal('');
    }
    setItemResults([]);
    setShowDropdown(false);
  }, [isOpen, editingItem, taxPresets]);

  useEffect(() => {
    if (taxPresets.length > 0 && !taxPresets.some((t) => t.id === taxId)) {
      setTaxId(taxPresets[0].id);
    }
  }, [taxPresets, taxId]);

  useEffect(() => {
    if (!isOpen || name.trim().length < 2 || !sessionRules.venueName) {
      setItemResults([]);
      setShowDropdown(false);
      return;
    }
    const timer = setTimeout(async () => {
      const { data } = await supabase.rpc('search_venue_items', {
        p_venue_name: sessionRules.venueName,
        p_search_term: name.trim(),
      });
      const results = (data || []) as DatabaseItem[];
      if (results.length > 0 && results[0].name.toLowerCase() !== name.trim().toLowerCase()) {
        setItemResults(results);
        setShowDropdown(true);
      } else {
        setShowDropdown(false);
      }
    }, 260);
    return () => clearTimeout(timer);
  }, [isOpen, name, sessionRules.venueName]);

  const adjustQty = (delta: number) => {
    utils.haptic('light');
    const current = parseFloat(qty) || 1;
    const next = Math.max(1, utils.round2(current + delta));
    setQty(next.toString());
  };

  const commitItem = (keepOpen: boolean) => {
    const qtyParsed = parseFloat(qty) || 0;
    const priceParsed = parseFloat(price);
    if (!name.trim() || qtyParsed <= 0 || isNaN(priceParsed) || priceParsed < 0) {
      showToast('Enter a valid item name, quantity, and price.', 'error');
      return;
    }

    utils.haptic('light');
    const preset = taxPresets.find((t) => t.id === taxId);
    const taxRate = preset ? preset.rate / 100 : 0;
    const totalBase = qtyParsed * priceParsed;
    const parsedDiscVal = hasOffer ? parseFloat(discVal) || 0 : 0;
    const finalDiscType = hasOffer && parsedDiscVal > 0 ? discType : 'none';

    if (editingItem) {
      actions.updateItemInDB({
        id: editingItem.id,
        name: name.trim(),
        qty: qtyParsed,
        unitPrice: priceParsed,
        taxRate,
        taxPresetId: taxId,
        applySC,
        applyDiscount: editingItem.applyDiscount !== false,
        discountType: finalDiscType,
        discountValue: finalDiscType === 'none' ? 0 : parsedDiscVal,
        totalBase,
      });
      onClose();
      return;
    }

    actions.addItemToDB({
      id: utils.generateId(),
      name: name.trim(),
      qty: qtyParsed,
      unitPrice: priceParsed,
      taxRate,
      taxPresetId: taxId,
      applySC,
      applyDiscount: true,
      discountType: finalDiscType,
      discountValue: finalDiscType === 'none' ? 0 : parsedDiscVal,
      totalBase,
    });

    if (keepOpen) {
      setName('');
      setQty('1');
      setPrice('');
      setHasOffer(false);
      setDiscVal('');
      setShowDropdown(false);
      showToast('Item added — ready for next.', 'success');
    } else {
      onClose();
    }
  };

  const handleSubmit = (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    commitItem(false);
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title={editingItem ? 'Edit item' : 'Add item to bill'}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4 pb-4">
        <div className="flex flex-col gap-2">
          <label className="text-xs font-semibold text-muted">Item name</label>
          <input
            type="text"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Paneer Tikka, Craft Beer"
            className="w-full h-11 bg-page border border-border rounded-xl px-3.5 text-sm font-semibold text-main"
          />
          {showDropdown && itemResults.length > 0 && (
            <div className="bg-page border border-primary/30 rounded-xl overflow-hidden flex flex-col divide-y divide-border/70">
              <div className="px-3 py-1.5 bg-subtle/60 flex items-center justify-between">
                <span className="text-[0.7rem] font-semibold text-muted">
                  Menu prices at {sessionRules.venueName}
                </span>
                <button
                  type="button"
                  onClick={() => setShowDropdown(false)}
                  className="p-1 text-muted hover:text-main"
                  aria-label="Close menu suggestions"
                >
                  <X size={13} />
                </button>
              </div>
              {itemResults.map((item, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setName(item.name);
                    setPrice(item.price.toString());
                    setShowDropdown(false);
                  }}
                  className="min-h-10 flex items-center justify-between px-3 py-2 hover:bg-subtle/50 text-left"
                >
                  <span className="font-medium text-main text-xs truncate pr-3">{item.name}</span>
                  <span className="text-xs font-bold text-primary tabular-nums shrink-0">
                    {utils.formatMoney(item.price)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Quantity & Unit Price (stacks cleanly on narrow/zoomed viewports) */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-5 flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-muted">Quantity</label>
            <div className="h-11 bg-page border border-border rounded-xl overflow-hidden grid grid-cols-[44px_1fr_44px] divide-x divide-border">
              <button
                type="button"
                onClick={() => adjustQty(-1)}
                className="h-full w-full bg-surface/60 hover:bg-subtle text-muted hover:text-main flex items-center justify-center"
                aria-label="Decrease quantity"
              >
                <Minus size={15} strokeWidth={2.5} />
              </button>
              <input
                type="number"
                inputMode="decimal"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                min="0.01"
                step="any"
                className="w-full h-full bg-transparent border-0 rounded-none px-2 text-center text-sm font-bold text-main tabular-nums focus:ring-0 focus:shadow-none"
              />
              <button
                type="button"
                onClick={() => adjustQty(1)}
                className="h-full w-full bg-surface/60 hover:bg-subtle text-muted hover:text-main flex items-center justify-center"
                aria-label="Increase quantity"
              >
                <Plus size={15} strokeWidth={2.5} />
              </button>
            </div>
          </div>

          <div className="sm:col-span-7 flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-muted">Unit price (₹)</label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 flex items-center pl-3.5 pointer-events-none text-muted font-semibold text-sm">
                ₹
              </div>
              <input
                type="number"
                inputMode="decimal"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="0.00"
                min="0"
                step="any"
                className="w-full h-11 bg-page border border-border rounded-xl pl-8 pr-3.5 text-sm font-bold tabular-nums"
              />
            </div>
          </div>
        </div>

        {/* Tax Bracket Selector */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted">Tax bracket</span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenTaxes();
              }}
              className="text-xs font-semibold text-primary hover:underline"
            >
              + Custom tax
            </button>
          </div>
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
            {taxPresets.map((t) => {
              const isSelected = taxId === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    utils.haptic('light');
                    setTaxId(t.id);
                  }}
                  className={`shrink-0 h-9 px-3 rounded-xl text-xs font-semibold border transition-colors flex items-center gap-1.5 tabular-nums ${
                    isSelected
                      ? 'bg-primary text-white border-primary'
                      : 'bg-page text-muted border-border hover:text-main'
                  }`}
                >
                  <span>{t.name}</span>
                  <span className={isSelected ? 'text-white/90' : 'text-primary'}>{t.rate}%</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Optional Item Modifiers */}
        <div className="flex flex-wrap items-center gap-2">
          {sessionRules.isScApplicable && sessionRules.serviceChargeRate > 0 && (
            <button
              type="button"
              onClick={() => setApplySC(!applySC)}
              className={`h-9 px-3 rounded-xl text-xs font-semibold border transition-colors ${
                applySC
                  ? 'bg-primary/10 border-primary/35 text-primary'
                  : 'bg-page border-border text-muted line-through'
              }`}
            >
              + Service charge
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              utils.haptic('light');
              setHasOffer(!hasOffer);
            }}
            className={`h-9 px-3 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition-colors ${
              hasOffer
                ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-500'
                : 'bg-page border-border text-muted hover:text-main'
            }`}
          >
            <Tag size={12} />
            <span>{hasOffer ? 'Item discount active' : '+ Item discount'}</span>
            {hasOffer && <X size={12} />}
          </button>
        </div>

        {hasOffer && (
          <div className="flex flex-wrap items-center gap-2 bg-page border border-emerald-500/35 p-2.5 rounded-xl">
            <div className="flex bg-surface p-1 rounded-lg border border-border shrink-0">
              <button
                type="button"
                onClick={() => setDiscType('percentage')}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold ${
                  discType === 'percentage' ? 'bg-emerald-500 text-white' : 'text-muted'
                }`}
              >
                % Off
              </button>
              <button
                type="button"
                onClick={() => setDiscType('flat')}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold ${
                  discType === 'flat' ? 'bg-emerald-500 text-white' : 'text-muted'
                }`}
              >
                ₹ Off
              </button>
            </div>
            <input
              type="number"
              inputMode="decimal"
              value={discVal}
              onChange={(e) => setDiscVal(e.target.value)}
              placeholder={discType === 'percentage' ? 'e.g. 20%' : 'e.g. ₹100'}
              className="flex-1 min-w-36 h-9 bg-surface border border-border rounded-lg px-3 text-sm font-bold tabular-nums"
            />
          </div>
        )}

        {/* Submit Actions */}
        <div className="flex gap-2.5 pt-2 border-t border-border/60">
          {!editingItem && (
            <button
              type="button"
              onClick={() => commitItem(true)}
              className="flex-1 h-11 bg-page hover:bg-subtle text-main border border-border rounded-xl font-semibold text-xs transition-colors"
            >
              Add &amp; next
            </button>
          )}
          <button
            type="submit"
            className="flex-1 h-11 bg-primary hover:bg-primary-hover text-white rounded-xl font-semibold text-sm flex items-center justify-center gap-1.5 transition-colors"
          >
            <Plus size={16} /> {editingItem ? 'Save changes' : 'Add item'}
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}
