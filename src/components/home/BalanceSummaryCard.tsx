import { ArrowDownLeft, ArrowUpRight, ChevronRight, UserCheck } from 'lucide-react';
import type { NettedBalanceRow } from '../../lib/types';
import { utils } from '../../lib/utils';
import AnimatedNumber from '../ui/AnimatedNumber';

interface Props {
  isAnonymous: boolean;
  owedToMe: number;
  iOwe: number;
  topPending: NettedBalanceRow[];
  onViewLedger: () => void;
  onRequireSignIn?: () => void;
}

export default function BalanceSummaryCard({
  isAnonymous,
  owedToMe,
  iOwe,
  topPending,
  onViewLedger,
  onRequireSignIn,
}: Props) {
  if (isAnonymous) {
    return (
      <button
        type="button"
        onClick={() => {
          utils.haptic('light');
          if (onRequireSignIn) onRequireSignIn();
        }}
        className="w-full text-left glass-panel border-amber-500/35 rounded-2xl p-4 flex items-center justify-between gap-3 hover:border-amber-500/60 transition-colors active:scale-[0.99]"
      >
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-amber-500/12 text-amber-500 flex items-center justify-center shrink-0 mt-0.5">
            <UserCheck size={18} />
          </div>
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="text-main font-semibold text-sm">Guest mode active</span>
            <span className="text-muted text-xs leading-relaxed">
              Sign in with Google or Email to sync bills, friends, and your global ledger.
            </span>
          </div>
        </div>
        <ChevronRight size={18} className="text-muted shrink-0" />
      </button>
    );
  }

  return (
    <div className="w-full glass-hero text-white rounded-3xl p-5 flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-white/80">Your balances</span>
        <button
          type="button"
          onClick={() => {
            utils.haptic('light');
            onViewLedger();
          }}
          className="flex items-center gap-1 text-white text-xs font-semibold bg-white/15 hover:bg-white/25 px-3 py-1.5 rounded-full transition-colors shrink-0"
        >
          Ledger <ChevronRight size={13} />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1 pr-2 border-r border-white/15">
          <span className="text-xs font-medium text-white/75 flex items-center gap-1">
            <ArrowDownLeft size={13} className="text-emerald-300" /> Owed to you
          </span>
          <span className="text-2xl sm:text-3xl font-extrabold tracking-tight tabular-nums leading-none">
            <AnimatedNumber value={owedToMe} />
          </span>
        </div>
        <div className="flex flex-col gap-1 pl-1">
          <span className="text-xs font-medium text-white/75 flex items-center gap-1">
            <ArrowUpRight size={13} className="text-rose-300" /> You owe
          </span>
          <span className="text-2xl sm:text-3xl font-extrabold tracking-tight tabular-nums leading-none">
            <AnimatedNumber value={iOwe} />
          </span>
        </div>
      </div>

      {topPending.length > 0 && (
        <div className="pt-2.5 border-t border-white/15 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <span className="text-xs font-medium text-white/70 shrink-0 mr-1">Pending:</span>
          {topPending.map((row) => (
            <button
              key={row.counterpartyKey}
              type="button"
              onClick={onViewLedger}
              className="shrink-0 px-2.5 py-1 rounded-full bg-black/22 hover:bg-black/32 text-white text-xs font-semibold tabular-nums flex items-center gap-1 transition-colors"
            >
              <span>{row.counterpartyName.split(' ')[0]}</span>
              <span className="text-emerald-300">+{utils.formatMoney(row.netAmount)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
