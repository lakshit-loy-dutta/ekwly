import { useState, useEffect, useMemo } from 'react';
import { motion } from 'framer-motion';
import {
  BedDouble,
  Car,
  Check,
  Loader2,
  Receipt,
  Ticket,
  Users,
  Utensils,
  Wine,
} from 'lucide-react';
import { splitAmountEqually } from '../../lib/tripMath';
import { showToast, utils } from '../../lib/utils';
import type { ExpenseCategory, QuickExpenseParty, TripMember } from '../../lib/types';
import BottomSheet from '../ui/BottomSheet';

const CATEGORY_OPTIONS: { id: ExpenseCategory; label: string; icon: typeof Car }[] = [
  { id: 'cab', label: 'Cab', icon: Car },
  { id: 'stay', label: 'Stay', icon: BedDouble },
  { id: 'drinks', label: 'Drinks', icon: Wine },
  { id: 'food', label: 'Food', icon: Utensils },
  { id: 'tickets', label: 'Tickets', icon: Ticket },
  { id: 'other', label: 'Other', icon: Receipt },
];

interface Props {
  isOpen: boolean;
  onClose: () => void;
  crew: TripMember[];
  currentUserId: string | null;
  onSave: (params: {
    title: string;
    category: ExpenseCategory;
    expenseAt: string;
    payers: QuickExpenseParty[];
    shares: QuickExpenseParty[];
  }) => Promise<boolean>;
}

export default function QuickExpenseSheet({ isOpen, onClose, crew, currentUserId, onSave }: Props) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('cab');
  const [amountStr, setAmountStr] = useState('');
  const [isMultiPayer, setIsMultiPayer] = useState(false);
  const [singlePayerId, setSinglePayerId] = useState<string>('');
  const [multiPayerAmounts, setMultiPayerAmounts] = useState<Record<string, string>>({});

  const [splitMode, setSplitMode] = useState<'all' | 'pick' | 'exact'>('all');
  const [pickedIds, setPickedIds] = useState<string[]>([]);
  const [exactShares, setExactShares] = useState<Record<string, string>>({});
  const [dateInput, setDateInput] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setTitle('');
    setCategory('cab');
    setAmountStr('');
    setIsMultiPayer(false);
    const defaultPayer = crew.find((m) => currentUserId && m.user_id === currentUserId) || crew[0];
    setSinglePayerId(defaultPayer?.id || '');
    setMultiPayerAmounts({});
    setSplitMode('all');
    setPickedIds(crew.map((m) => m.id));
    setExactShares({});
    const now = new Date();
    const localIso = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    setDateInput(localIso);
  }, [isOpen, crew, currentUserId]);

  const totalAmount = useMemo(() => {
    const n = parseFloat(amountStr);
    return Number.isFinite(n) && n > 0 ? utils.round2(n) : 0;
  }, [amountStr]);

  const multiPaidTotal = useMemo(() => {
    return utils.round2(
      crew.reduce((sum, m) => sum + Math.max(0, parseFloat(multiPayerAmounts[m.id] || '0') || 0), 0)
    );
  }, [crew, multiPayerAmounts]);

  const multiPaidRemaining = utils.round2(totalAmount - multiPaidTotal);

  const exactSharesTotal = useMemo(() => {
    return utils.round2(
      crew.reduce((sum, m) => sum + Math.max(0, parseFloat(exactShares[m.id] || '0') || 0), 0)
    );
  }, [crew, exactShares]);

  const exactSharesRemaining = utils.round2(totalAmount - exactSharesTotal);

  const handleEqualMultiPayers = () => {
    if (totalAmount <= 0 || crew.length === 0) return;
    utils.haptic('light');
    const parts = splitAmountEqually(totalAmount, crew.length);
    const next: Record<string, string> = {};
    crew.forEach((m, i) => {
      next[m.id] = parts[i].toString();
    });
    setMultiPayerAmounts(next);
  };

  const handleSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!title.trim()) {
      showToast('Enter an expense title (e.g. Uber to Baga).', 'error');
      return;
    }
    if (totalAmount <= 0) {
      showToast('Enter a valid amount greater than ₹0.', 'error');
      return;
    }
    if (crew.length === 0) {
      showToast('Add at least one person to the crew first.', 'error');
      return;
    }

    // 1. Build Payers array
    let payers: QuickExpenseParty[];
    if (!isMultiPayer) {
      const payer = crew.find((m) => m.id === singlePayerId) || crew[0];
      payers = [{ name: payer.name, user_id: payer.user_id, amount: totalAmount }];
    } else {
      payers = crew
        .map((m) => ({
          name: m.name,
          user_id: m.user_id,
          amount: utils.round2(Math.max(0, parseFloat(multiPayerAmounts[m.id] || '0') || 0)),
        }))
        .filter((p) => p.amount > 0);
      if (Math.abs(multiPaidRemaining) > 0.05) {
        showToast('Payer amounts must add up to the total expense.', 'error');
        return;
      }
    }

    // 2. Build Shares array
    let shares: QuickExpenseParty[];
    if (splitMode === 'all' || splitMode === 'pick') {
      const targetCrew = splitMode === 'all' ? crew : crew.filter((m) => pickedIds.includes(m.id));
      if (targetCrew.length === 0) {
        showToast('Select at least one person to split with.', 'error');
        return;
      }
      const splitParts = splitAmountEqually(totalAmount, targetCrew.length);
      shares = targetCrew.map((m, idx) => ({
        name: m.name,
        user_id: m.user_id,
        amount: splitParts[idx],
      }));
    } else {
      shares = crew
        .map((m) => ({
          name: m.name,
          user_id: m.user_id,
          amount: utils.round2(Math.max(0, parseFloat(exactShares[m.id] || '0') || 0)),
        }))
        .filter((s) => s.amount > 0);
      if (Math.abs(exactSharesRemaining) > 0.05) {
        showToast('Exact shares must add up to the total expense.', 'error');
        return;
      }
    }

    setIsSaving(true);
    try {
      const expenseAtIso = dateInput ? new Date(dateInput).toISOString() : new Date().toISOString();
      const ok = await onSave({
        title: title.trim(),
        category,
        expenseAt: expenseAtIso,
        payers,
        shares,
      });
      if (ok) {
        utils.haptic('medium');
        onClose();
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title="Add quick expense">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4 pb-4">
        {/* Category Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {CATEGORY_OPTIONS.map((cat) => {
            const Icon = cat.icon;
            const active = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  utils.haptic('light');
                  setCategory(cat.id);
                }}
                className={`shrink-0 h-9 px-3 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition-colors ${
                  active
                    ? 'bg-primary text-white border-primary'
                    : 'bg-page text-muted border-border hover:text-main'
                }`}
              >
                <Icon size={13} /> {cat.label}
              </button>
            );
          })}
        </div>

        {/* Title & Amount */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-7 flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-muted">Description</label>
            <input
              type="text"
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Uber to Baga, Airbnb, Cover charge"
              className="w-full h-11 bg-page border border-border rounded-xl px-3.5 text-sm font-medium"
              required
            />
          </div>
          <div className="sm:col-span-5 flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-muted">Amount (₹)</label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 flex items-center pl-3.5 pointer-events-none text-muted font-semibold text-sm">
                ₹
              </div>
              <input
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                placeholder="0.00"
                className="w-full h-11 bg-page border border-border rounded-xl pl-8 pr-3 text-sm font-bold tabular-nums"
                required
              />
            </div>
          </div>
        </div>

        {/* Who Paid (Single-Payer 1-Tap Chips OR Multi-Payer Split) */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted">Who paid?</span>
            {crew.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  utils.haptic('light');
                  setIsMultiPayer(!isMultiPayer);
                }}
                className="text-xs font-semibold text-primary hover:underline flex items-center gap-1"
              >
                <Users size={12} /> {isMultiPayer ? 'Single payer' : 'Multiple payers'}
              </button>
            )}
          </div>

          {!isMultiPayer ? (
            <div className="flex flex-wrap gap-1.5">
              {crew.map((m) => {
                const selected = singlePayerId === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      utils.haptic('light');
                      setSinglePayerId(m.id);
                    }}
                    className={`h-9 px-3 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition-colors ${
                      selected
                        ? 'bg-primary text-white border-primary'
                        : 'bg-page text-main border-border hover:border-primary/40'
                    }`}
                  >
                    {selected && <Check size={12} />}
                    <span>{m.name}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="bg-page border border-border rounded-2xl p-3 flex flex-col gap-2.5">
              <div className="flex items-center justify-between text-xs">
                <span
                  className={`font-semibold tabular-nums ${
                    Math.abs(multiPaidRemaining) <= 0.05
                      ? 'text-emerald-500'
                      : multiPaidRemaining < 0
                        ? 'text-danger'
                        : 'text-amber-500'
                  }`}
                >
                  {Math.abs(multiPaidRemaining) <= 0.05
                    ? 'Payer total matched'
                    : multiPaidRemaining > 0
                      ? `${utils.formatMoney(multiPaidRemaining)} left to assign`
                      : `Over by ${utils.formatMoney(Math.abs(multiPaidRemaining))}`}
                </span>
                <button
                  type="button"
                  onClick={handleEqualMultiPayers}
                  className="text-xs font-semibold text-primary hover:underline"
                >
                  Paid equally
                </button>
              </div>
              <div className="divide-y divide-border/70">
                {crew.map((m) => (
                  <div
                    key={m.id}
                    className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2"
                  >
                    <div className="flex flex-col min-w-0">
                      <span className="text-xs font-semibold text-main truncate">{m.name}</span>
                      {multiPaidRemaining > 0.05 && (
                        <button
                          type="button"
                          onClick={() => {
                            const cur = parseFloat(multiPayerAmounts[m.id] || '0') || 0;
                            setMultiPayerAmounts((prev) => ({
                              ...prev,
                              [m.id]: utils.round2(cur + multiPaidRemaining).toString(),
                            }));
                          }}
                          className="self-start text-[0.65rem] font-semibold text-emerald-500 hover:underline tabular-nums"
                        >
                          + Fill {utils.formatMoney(multiPaidRemaining)}
                        </button>
                      )}
                    </div>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min="0"
                      value={multiPayerAmounts[m.id] || ''}
                      onChange={(e) =>
                        setMultiPayerAmounts((prev) => ({ ...prev, [m.id]: e.target.value }))
                      }
                      placeholder="0"
                      className="w-28 h-9 bg-surface border border-border rounded-lg px-2.5 text-right text-xs font-bold tabular-nums"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Split Mode */}
        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold text-muted">Split between</span>
          <div className="grid grid-cols-3 gap-1 bg-page p-1 rounded-xl border border-border relative">
            {[
              { id: 'all' as const, label: `Everyone (${crew.length})` },
              { id: 'pick' as const, label: 'Pick people' },
              { id: 'exact' as const, label: 'Exact ₹' },
            ].map((tab) => {
              const isActive = splitMode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    utils.haptic('light');
                    setSplitMode(tab.id);
                  }}
                  className={`relative z-10 py-2 rounded-lg text-xs font-semibold transition-colors ${
                    isActive ? 'text-white' : 'text-muted hover:text-main'
                  }`}
                >
                  {isActive && (
                    <motion.div
                      layoutId="ekwly-quick-split-tab"
                      transition={{ type: 'spring', stiffness: 520, damping: 34, mass: 0.75 }}
                      className="absolute inset-0 bg-primary rounded-lg -z-10"
                    />
                  )}
                  {tab.label}
                </button>
              );
            })}
          </div>

          {splitMode === 'all' && totalAmount > 0 && crew.length > 0 && (
            <p className="text-xs text-muted tabular-nums">
              {utils.formatMoney(utils.round2(totalAmount / crew.length))} per person across all{' '}
              {crew.length} crew members.
            </p>
          )}

          {splitMode === 'pick' && (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap gap-1.5">
                {crew.map((m) => {
                  const selected = pickedIds.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        utils.haptic('light');
                        setPickedIds((prev) =>
                          selected ? prev.filter((id) => id !== m.id) : [...prev, m.id]
                        );
                      }}
                      className={`h-9 px-3 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition-colors ${
                        selected
                          ? 'bg-primary/15 text-primary border-primary/40'
                          : 'bg-page text-muted border-border'
                      }`}
                    >
                      {selected && <Check size={12} />}
                      <span>{m.name}</span>
                    </button>
                  );
                })}
              </div>
              {totalAmount > 0 && pickedIds.length > 0 && (
                <p className="text-xs text-muted tabular-nums">
                  {utils.formatMoney(utils.round2(totalAmount / pickedIds.length))} each for{' '}
                  {pickedIds.length} {pickedIds.length === 1 ? 'person' : 'people'}.
                </p>
              )}
            </div>
          )}

          {splitMode === 'exact' && (
            <div className="bg-page border border-border rounded-2xl p-3 flex flex-col gap-2">
              <span
                className={`text-xs font-semibold tabular-nums ${
                  Math.abs(exactSharesRemaining) <= 0.05
                    ? 'text-emerald-500'
                    : exactSharesRemaining < 0
                      ? 'text-danger'
                      : 'text-amber-500'
                }`}
              >
                {Math.abs(exactSharesRemaining) <= 0.05
                  ? 'Shares match total'
                  : exactSharesRemaining > 0
                    ? `${utils.formatMoney(exactSharesRemaining)} remaining`
                    : `Over by ${utils.formatMoney(Math.abs(exactSharesRemaining))}`}
              </span>
              <div className="divide-y divide-border/70">
                {crew.map((m) => (
                  <div
                    key={m.id}
                    className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2"
                  >
                    <div className="flex flex-col min-w-0">
                      <span className="text-xs font-semibold text-main truncate">{m.name}</span>
                      {exactSharesRemaining > 0.05 && (
                        <button
                          type="button"
                          onClick={() => {
                            const cur = parseFloat(exactShares[m.id] || '0') || 0;
                            setExactShares((prev) => ({
                              ...prev,
                              [m.id]: utils.round2(cur + exactSharesRemaining).toString(),
                            }));
                          }}
                          className="self-start text-[0.65rem] font-semibold text-emerald-500 hover:underline tabular-nums"
                        >
                          + Fill {utils.formatMoney(exactSharesRemaining)}
                        </button>
                      )}
                    </div>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min="0"
                      value={exactShares[m.id] || ''}
                      onChange={(e) =>
                        setExactShares((prev) => ({ ...prev, [m.id]: e.target.value }))
                      }
                      placeholder="0"
                      className="w-28 h-9 bg-surface border border-border rounded-lg px-2.5 text-right text-xs font-bold tabular-nums"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Date / Time Stamp (useful for Multi-Day Trip Day grouping) */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-muted">Date &amp; time</label>
          <input
            type="datetime-local"
            value={dateInput}
            onChange={(e) => setDateInput(e.target.value)}
            className="w-full h-10 bg-page border border-border rounded-xl px-3 text-xs font-semibold text-main tabular-nums"
          />
        </div>

        <button
          type="submit"
          disabled={isSaving}
          className="w-full h-12 mt-1 bg-primary hover:bg-primary-hover text-white rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
        >
          {isSaving && <Loader2 size={16} className="animate-spin" />}
          Save expense
        </button>
      </form>
    </BottomSheet>
  );
}
