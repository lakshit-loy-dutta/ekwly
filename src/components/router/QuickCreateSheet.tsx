import { Calendar, Compass, Receipt } from 'lucide-react';
import { getGroupMeta } from '../../lib/groupMeta';
import { utils } from '../../lib/utils';
import BottomSheet from '../ui/BottomSheet';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSplitBill: () => void;
  onStartHangout: () => void;
  onPlanVacation: () => void;
}

export default function QuickCreateSheet({
  isOpen,
  onClose,
  onSplitBill,
  onStartHangout,
  onPlanVacation,
}: Props) {
  const hangout = getGroupMeta('continuous');
  const vacation = getGroupMeta('by_day');

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title="Start something new">
      <div className="flex flex-col gap-2.5 pb-2">
        <button
          type="button"
          onClick={() => {
            utils.haptic('medium');
            onClose();
            onSplitBill();
          }}
          className="w-full p-4 rounded-2xl bg-page/80 hover:bg-subtle border border-border hover:border-primary/45 text-left flex items-center gap-3.5 transition-colors active:scale-[0.98]"
        >
          <div className="w-11 h-11 rounded-xl bg-primary/14 text-primary flex items-center justify-center shrink-0">
            <Receipt size={20} />
          </div>
          <div className="flex flex-col min-w-0">
            <span className="font-semibold text-sm text-main">Split a bill</span>
            <span className="text-xs text-muted">Scan a paper bill or add items for one table</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            utils.haptic('medium');
            onClose();
            onStartHangout();
          }}
          className="w-full p-4 rounded-2xl bg-page/80 hover:bg-subtle border border-border hover:border-primary/45 text-left flex items-center gap-3.5 transition-colors active:scale-[0.98]"
        >
          <div className="w-11 h-11 rounded-xl bg-primary/14 text-primary flex items-center justify-center shrink-0">
            <Compass size={20} />
          </div>
          <div className="flex flex-col min-w-0">
            <span className="font-semibold text-sm text-main">{hangout.createTitle}</span>
            <span className="text-xs text-muted">{hangout.modeDescription}</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            utils.haptic('medium');
            onClose();
            onPlanVacation();
          }}
          className="w-full p-4 rounded-2xl bg-page/80 hover:bg-subtle border border-border hover:border-primary/45 text-left flex items-center gap-3.5 transition-colors active:scale-[0.98]"
        >
          <div className="w-11 h-11 rounded-xl bg-primary/14 text-primary flex items-center justify-center shrink-0">
            <Calendar size={20} />
          </div>
          <div className="flex flex-col min-w-0">
            <span className="font-semibold text-sm text-main">{vacation.createTitle}</span>
            <span className="text-xs text-muted">{vacation.modeDescription}</span>
          </div>
        </button>
      </div>
    </BottomSheet>
  );
}
