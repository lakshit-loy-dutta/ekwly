import { ChevronRight, UserCheck } from 'lucide-react';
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
        className="w-full text-left surface-card border-amber-500/35 rounded-2xl p-4 flex items-center justify-between gap-3 hover:border-amber-500/60 transition-colors active:scale-[0.99]"
      >
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-amber-500/12 text-amber-500 flex items-center justify-center shrink-0 mt-0.5">
            <UserCheck size={18} />
          </div>
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="text-main font-semibold text-sm">Guest mode active</span>
            <span className="text-muted text-xs leading-relaxed">
              Link Google or Email to back up rooms, friends, and your global ledger.
            </span>
          </div>
        </div>
        <ChevronRight size={18} className="text-muted shrink-0" />
      </button>
    );
  }

  return (
    <div className="w-full premium-gradient-card text-white rounded-3xl p-5 flex flex-col gap-3.5">
      <div className="flex justify-between items-end gap-3">
        <div className="flex flex-col">
          <span className="text-white/80 text-xs font-medium mb-1">Net owed to you</span>
          <span className="text-3xl sm:text-4xl font-extrabold tracking-tight tabular-nums leading-none">
            <AnimatedNumber value={owedToMe} />
          </span>
        </div>
        <button
          type="button"
          onClick={() => {
            utils.haptic('light');
            onViewLedger();
          }}
          className="flex items-center gap-1 text-white text-xs font-semibold bg-white/18 hover:bg-white/28 px-3.5 py-2 rounded-full transition-colors shrink-0"
        >
          Ledger <ChevronRight size={14} />
        </button>
      </div>

      <div className="h-px w-full bg-white/18" />

      <div className="flex justify-between items-center gap-2 text-xs sm:text-sm">
        <span className="text-white/85 font-medium">Net you owe</span>
        <span className="font-bold tabular-nums">
          <AnimatedNumber value={iOwe} />
        </span>
      </div>

      {topPending.length > 0 && (
        <div className="pt-2 border-t border-white/15 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <span className="text-xs font-medium text-white/75 shrink-0 mr-1">Pending:</span>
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
