import { useState, useEffect } from 'react';
import { ArrowRight, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useSessionContext } from '../../lib/SessionContext';
import { useUserEntitlement } from '../../lib/entitlements';
import { utils, showToast } from '../../lib/utils';
import type { BillItem, SavedSquad, SquadMember } from '../../lib/types';
import SessionContextBar from './SessionContextBar';
import ThermalReceiptCard from './ThermalReceiptCard';
import AddItemSheet from './AddItemSheet';
import TableRosterSheet from './TableRosterSheet';
import WorkbenchRuleDrawers from './WorkbenchRuleDrawers';
import MagicScanner from './MagicScanner';
import BottomSheet from '../ui/BottomSheet';
import ProUpgradeSheet from '../ui/ProUpgradeSheet';
import AnimatedNumber from '../ui/AnimatedNumber';

interface Props {
  onSwitchToSettle: () => void;
  onRequestDeleteRoom: () => void;
}

export default function ReceiptWorkbench({ onSwitchToSettle, onRequestDeleteRoom }: Props) {
  const { isHost, items, currentUserId, actions, liveCalculation } = useSessionContext();
  const entitlement = useUserEntitlement(currentUserId);

  const [savedSquads, setSavedSquads] = useState<SavedSquad[]>(() =>
    utils.getSavedSquads(currentUserId)
  );
  const [showRosterSheet, setShowRosterSheet] = useState(false);
  const [showScannerDrawer, setShowScannerDrawer] = useState(false);
  const [showQuotaUpsellModal, setShowQuotaUpsellModal] = useState(false);
  const [activeRuleSheet, setActiveRuleSheet] = useState<
    'sc' | 'discount' | 'taxes' | 'roundoff' | null
  >(null);
  const [isItemSheetOpen, setIsItemSheetOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<BillItem | null>(null);

  useEffect(() => {
    setSavedSquads(utils.getSavedSquads(currentUserId));
  }, [currentUserId]);

  // Auto-populate pending Saved Squad if launched via 1-Tap Squad Split from Home
  useEffect(() => {
    if (!isHost || typeof window === 'undefined') return;
    const sId = new URLSearchParams(window.location.search).get('s');
    if (!sId) return;
    const pendingKey = `ekwly_pending_squad_${sId}`;
    const rawPending = localStorage.getItem(pendingKey);
    if (!rawPending) return;
    localStorage.removeItem(pendingKey);
    try {
      const parsedMembers = JSON.parse(rawPending) as SquadMember[];
      if (Array.isArray(parsedMembers) && parsedMembers.length > 0) {
        actions.addMembersBatchToDB(parsedMembers).then((count) => {
          if (count > 0) showToast(`Added ${count} squad members to the table.`, 'success');
        });
      }
    } catch {
      // Ignore malformed storage entry
    }
  }, [isHost, actions]);

  const handleApplySquad = async (squad: SavedSquad) => {
    utils.haptic('medium');
    const addedCount = await actions.addMembersBatchToDB(squad.members);
    if (addedCount > 0) {
      showToast(`Added ${addedCount} from "${squad.name}".`, 'success');
    } else {
      showToast(`Everyone from "${squad.name}" is already at the table.`, 'default');
    }
  };

  const handleOpenMagicScan = () => {
    utils.haptic('medium');
    if (!entitlement.isPro && entitlement.scansRemaining <= 0) {
      showToast('No free AI Magic Scans remaining this month.', 'error');
      setShowQuotaUpsellModal(true);
      return;
    }
    setShowScannerDrawer(true);
  };

  const handleOpenNewItem = () => {
    utils.haptic('light');
    setEditingItem(null);
    setIsItemSheetOpen(true);
  };

  const handleEditItem = (item: BillItem) => {
    utils.haptic('light');
    setEditingItem(item);
    setIsItemSheetOpen(true);
  };

  const grandTotal = liveCalculation.globalSummary.grandTotal;

  return (
    <div className="w-full flex flex-col gap-4 px-4 sm:px-6 pt-4 pb-32 relative z-10">
      <SessionContextBar
        savedSquads={savedSquads}
        onApplySquad={handleApplySquad}
        onOpenRoster={() => setShowRosterSheet(true)}
      />

      <ThermalReceiptCard
        isProUser={entitlement.isPro}
        scansRemaining={entitlement.scansRemaining}
        onOpenMagicScan={handleOpenMagicScan}
        onOpenAddItem={handleOpenNewItem}
        onEditItem={handleEditItem}
        onOpenRuleSheet={setActiveRuleSheet}
      />

      {isHost && (
        <div className="pt-2 flex justify-center">
          <button
            type="button"
            onClick={onRequestDeleteRoom}
            className="text-xs font-semibold text-muted hover:text-danger flex items-center gap-1.5 py-2 px-4 rounded-xl transition-colors"
          >
            <Trash2 size={14} /> Delete room
          </button>
        </div>
      )}

      {/* Floating Tab 1 Action Dock: Total + Scan + Add Item + Settle */}
      <div className="fixed bottom-0 left-0 right-0 z-30 pointer-events-none flex justify-center px-4 pb-4 pb-safe">
        <div className="pointer-events-auto w-full max-w-xl glass-dock rounded-3xl p-3 flex items-center justify-between gap-2.5 gpu-layer">
          <div className="flex flex-col pl-2 min-w-0">
            <span className="text-[0.7rem] font-medium text-muted truncate">
              Total · {items.length} {items.length === 1 ? 'item' : 'items'}
            </span>
            <span className="text-lg sm:text-xl font-extrabold text-main tabular-nums leading-tight">
              <AnimatedNumber value={grandTotal} />
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isHost && (
              <>
                <button
                  type="button"
                  onClick={handleOpenMagicScan}
                  aria-label="Scan paper bill with AI"
                  title="Scan paper bill"
                  className="h-10 w-10 rounded-2xl bg-page hover:bg-subtle text-primary border border-border flex items-center justify-center active:scale-95 transition-transform"
                >
                  <Sparkles size={17} />
                </button>
                <button
                  type="button"
                  onClick={handleOpenNewItem}
                  className="h-10 px-3 rounded-2xl bg-page hover:bg-subtle text-main border border-border font-semibold text-xs flex items-center gap-1 active:scale-95 transition-transform"
                >
                  <Plus size={15} className="text-primary" /> Item
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onSwitchToSettle}
              className="h-10 px-4 bg-primary hover:bg-primary-hover text-white rounded-2xl font-semibold text-xs sm:text-sm flex items-center gap-1.5 active:scale-95 transition-transform"
            >
              Settle <ArrowRight size={15} />
            </button>
          </div>
        </div>
      </div>

      {/* Drawers & Sheets */}
      <AddItemSheet
        isOpen={isItemSheetOpen}
        onClose={() => {
          setIsItemSheetOpen(false);
          setEditingItem(null);
        }}
        editingItem={editingItem}
        onOpenTaxes={() => setActiveRuleSheet('taxes')}
      />

      <TableRosterSheet
        isOpen={showRosterSheet}
        onClose={() => setShowRosterSheet(false)}
        savedSquads={savedSquads}
        onSquadsChange={setSavedSquads}
        onApplySquad={handleApplySquad}
      />

      <WorkbenchRuleDrawers
        activeSheet={activeRuleSheet}
        onClose={() => setActiveRuleSheet(null)}
      />

      <BottomSheet
        isOpen={showScannerDrawer}
        onClose={() => setShowScannerDrawer(false)}
        title="AI Magic Scan"
      >
        <MagicScanner
          onScanComplete={() => {
            setShowScannerDrawer(false);
            entitlement.refresh();
          }}
          onOpenManualAdd={() => {
            setShowScannerDrawer(false);
            handleOpenNewItem();
          }}
        />
      </BottomSheet>

      <ProUpgradeSheet
        isOpen={showQuotaUpsellModal}
        onClose={() => setShowQuotaUpsellModal(false)}
        userId={currentUserId}
        userEmail={entitlement.email}
        reasonTitle="No free Magic Scans left this month"
        onActivated={() => entitlement.refresh()}
      />
    </div>
  );
}
