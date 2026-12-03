import { useState, useEffect } from 'react';
import { ArrowRight, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useSessionContext } from '../../lib/SessionContext';
import { useUserEntitlement } from '../../lib/entitlements';
import { fetchSavedSquads } from '../../lib/squads';
import { storage } from '../../lib/storage';
import { swrCache } from '../../lib/swrCache';
import { cacheKeys } from '../../lib/cacheKeys';
import { utils, showToast } from '../../lib/utils';
import type { BillItem, SavedSquad } from '../../lib/types';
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
  const { isHost, items, members, currentUserId, actions, liveCalculation } = useSessionContext();
  const entitlement = useUserEntitlement(currentUserId);
  const [savedSquads, setSavedSquads] = useState<SavedSquad[]>(
    () =>
      swrCache.get<SavedSquad[]>(cacheKeys.squads(currentUserId)) ||
      storage.getLocalSquads(currentUserId)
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
    let active = true;
    fetchSavedSquads(currentUserId, !currentUserId).then((list) => {
      if (active) setSavedSquads(list);
    });
    return () => {
      active = false;
    };
  }, [currentUserId]);

  useEffect(() => {
    if (!isHost || typeof window === 'undefined') return;
    const sId = new URLSearchParams(window.location.search).get('s');
    if (!sId) return;
    const pendingMembers = storage.takePendingSquad(sId);
    if (!pendingMembers) return;
    actions.addMembersBatchToDB(pendingMembers).then((count) => {
      if (count > 0) showToast(`Added ${count} squad members to the table.`, 'success');
    });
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
    <div className="w-full px-4 sm:px-6 pt-4 pb-32 lg:pb-12 relative z-10">
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
        {/* Left Column on Desktop (Sticky Context + Live Per-Person Shares + Desktop Action Bar) */}
        <div className="flex flex-col gap-4 lg:col-span-5 lg:sticky lg:top-28">
          <SessionContextBar
            savedSquads={savedSquads}
            onApplySquad={handleApplySquad}
            onOpenRoster={() => setShowRosterSheet(true)}
          />

          {/* Desktop-Only Live Per-Person Summary & Quick Actions */}
          <div className="hidden lg:flex flex-col gap-3 surface-card rounded-2xl p-4">
            <div className="flex items-baseline justify-between gap-2 pb-2.5 border-b border-border/70">
              <div className="flex flex-col">
                <span className="text-xs font-semibold text-muted">Live grand total</span>
                <span className="text-2xl font-extrabold text-primary tabular-nums mt-0.5">
                  <AnimatedNumber value={grandTotal} />
                </span>
              </div>
              <span className="text-xs text-muted tabular-nums">
                {items.length} {items.length === 1 ? 'item' : 'items'}
              </span>
            </div>

            {members.length > 0 && (
              <div className="flex flex-col divide-y divide-border/60">
                {members.map((m) => {
                  const share = liveCalculation.individualBreakdowns[m.id]?.totalOwed || 0;
                  return (
                    <div key={m.id} className="py-2 flex items-center justify-between text-xs">
                      <span className="font-semibold text-main truncate pr-2">{m.name}</span>
                      <span className="font-mono font-bold text-main tabular-nums">
                        <AnimatedNumber value={share} />
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex flex-col gap-2 pt-2 border-t border-border/70">
              {isHost && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleOpenMagicScan}
                    className="h-10 px-3 rounded-xl bg-page hover:bg-subtle text-primary border border-border font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Sparkles size={15} /> Scan bill
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenNewItem}
                    className="h-10 px-3 rounded-xl bg-page hover:bg-subtle text-main border border-border font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Plus size={15} className="text-primary" /> Add item
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={onSwitchToSettle}
                className="h-11 w-full bg-primary hover:bg-primary-hover text-white rounded-xl font-semibold text-sm flex items-center justify-center gap-1.5 transition-colors"
              >
                Settle &amp; collect <ArrowRight size={15} />
              </button>
            </div>
          </div>

          {isHost && (
            <div className="hidden lg:flex justify-center">
              <button
                type="button"
                onClick={onRequestDeleteRoom}
                className="text-xs font-semibold text-muted hover:text-danger flex items-center gap-1.5 py-1.5 px-3 rounded-xl transition-colors"
              >
                <Trash2 size={14} /> Delete room
              </button>
            </div>
          )}
        </div>

        {/* Right Column on Desktop: Full Thermal POS Receipt */}
        <div className="flex flex-col gap-4 lg:col-span-7">
          <ThermalReceiptCard
            isProUser={entitlement.isPro}
            scansRemaining={entitlement.scansRemaining}
            onOpenMagicScan={handleOpenMagicScan}
            onOpenAddItem={handleOpenNewItem}
            onEditItem={handleEditItem}
            onOpenRuleSheet={setActiveRuleSheet}
          />
          {isHost && (
            <div className="pt-2 flex justify-center lg:hidden">
              <button
                type="button"
                onClick={onRequestDeleteRoom}
                className="text-xs font-semibold text-muted hover:text-danger flex items-center gap-1.5 py-2 px-4 rounded-xl transition-colors"
              >
                <Trash2 size={14} /> Delete room
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Mobile & Tablet Floating Action Dock (Hidden on Desktop Split-Screen where Left Sidebar is Sticky) */}
      <div className="fixed bottom-0 left-0 right-0 z-30 pointer-events-none flex justify-center px-4 pb-4 pb-safe lg:hidden">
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
