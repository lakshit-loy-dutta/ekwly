import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ListOrdered, Receipt, Wallet, Zap } from 'lucide-react';
import { useTrip } from '../../lib/useTrip';
import { getGroupMeta } from '../../lib/groupMeta';
import { utils } from '../../lib/utils';
import BrandLoader from '../ui/BrandLoader';
import ConfirmSheet from '../ui/ConfirmSheet';
import AnimatedNumber from '../ui/AnimatedNumber';
import TripTimelineTab from './TripTimelineTab';
import TripLedgerTab, { type TripExportQrRefs } from './TripLedgerTab';
import QuickExpenseSheet from './QuickExpenseSheet';
import TripCrewSheet from './TripCrewSheet';

interface Props {
  tripId: string;
  onExit: () => void;
  onOpenSession: (sessionId: string) => void;
  onCreateVenueBillInTrip: (tripId: string, tripName: string) => void;
  onExportTripBento?: (
    trip: NonNullable<ReturnType<typeof useTrip>['trip']>,
    analytics: ReturnType<typeof useTrip>['analytics'],
    upiMap: Record<string, string>,
    refs: TripExportQrRefs
  ) => void | Promise<unknown>;
  onExportTripPdf?: (
    mode: 'download' | 'share',
    trip: NonNullable<ReturnType<typeof useTrip>['trip']>,
    analytics: ReturnType<typeof useTrip>['analytics'],
    upiMap: Record<string, string>,
    refs: TripExportQrRefs
  ) => void | Promise<unknown>;
}

export default function TripWorkspace({
  tripId,
  onExit,
  onOpenSession,
  onCreateVenueBillInTrip,
  onExportTripBento,
  onExportTripPdf,
}: Props) {
  const {
    isLoading,
    currentUserId,
    isHost,
    trip,
    tripMembers,
    upiMap,
    isRealtimeActive,
    enableRealtime,
    analytics,
    actions,
  } = useTrip(tripId);

  const [activeTab, setActiveTab] = useState<'stops' | 'ledger'>('stops');
  const [headerSlotEl, setHeaderSlotEl] = useState<HTMLElement | null>(null);
  const [showQuickExpense, setShowQuickExpense] = useState(false);
  const [showCrewSheet, setShowCrewSheet] = useState(false);
  const [showDeleteTripConfirm, setShowDeleteTripConfirm] = useState(false);
  const onExitRef = useRef(onExit);
  onExitRef.current = onExit;

  useEffect(() => {
    setHeaderSlotEl(document.getElementById('ekwly-header-subnav'));
  }, []);

  useEffect(() => {
    if (!tripId || typeof window === 'undefined') return;
    const onDeleted = (e: Event) => {
      const custom = e as CustomEvent<{ tripId?: string }>;
      if (!custom.detail?.tripId || custom.detail.tripId === tripId) {
        onExitRef.current();
      }
    };
    window.addEventListener('ekwly:trip-deleted', onDeleted);
    return () => window.removeEventListener('ekwly:trip-deleted', onDeleted);
  }, [tripId]);

  if (isLoading) {
    return <BrandLoader state="equalizer" label="Syncing group ledger..." fullScreen />;
  }

  if (!trip) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center gap-3">
        <p className="text-sm font-semibold text-main">
          Group workspace not found or access denied.
        </p>
        <button
          type="button"
          onClick={onExit}
          className="h-10 px-4 bg-primary text-white rounded-xl text-xs font-semibold"
        >
          Back to dashboard
        </button>
      </div>
    );
  }

  const meta = getGroupMeta(trip.grouping_mode);

  const switchTab = (next: 'stops' | 'ledger') => {
    if (next === activeTab) return;
    utils.haptic('light');
    setActiveTab(next);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  // Mobile/Tablet 2-Tab Switcher (Hidden on lg: Desktop Split-Screen where both panels show side by side)
  const tabSwitcher = (
    <div className="px-4 pb-2.5 pt-0.5 lg:hidden">
      <div className="bg-page/60 border border-border rounded-2xl p-1 grid grid-cols-2 gap-1 relative">
        <button
          type="button"
          onClick={() => switchTab('stops')}
          className={`relative py-2 px-3 rounded-xl text-xs font-semibold tracking-tight flex items-center justify-center gap-2 transition-colors z-10 ${
            activeTab === 'stops' ? 'text-white' : 'text-muted hover:text-main'
          }`}
        >
          {activeTab === 'stops' && (
            <motion.div
              layoutId="ekwly-trip-tab"
              transition={{ type: 'spring', stiffness: 500, damping: 34, mass: 0.8 }}
              className="absolute inset-0 bg-primary rounded-xl -z-10"
            />
          )}
          <ListOrdered size={15} />
          <span>{meta.tabLabel}</span>
        </button>
        <button
          type="button"
          onClick={() => switchTab('ledger')}
          className={`relative py-2 px-3 rounded-xl text-xs font-semibold tracking-tight flex items-center justify-center gap-2 transition-colors z-10 ${
            activeTab === 'ledger' ? 'text-white' : 'text-muted hover:text-main'
          }`}
        >
          {activeTab === 'ledger' && (
            <motion.div
              layoutId="ekwly-trip-tab"
              transition={{ type: 'spring', stiffness: 500, damping: 34, mass: 0.8 }}
              className="absolute inset-0 bg-primary rounded-xl -z-10"
            />
          )}
          <Wallet size={15} />
          <span>Group ledger</span>
        </button>
      </div>
    </div>
  );

  const timelineNode = (
    <TripTimelineTab
      trip={trip}
      isHost={isHost}
      currentUserId={currentUserId}
      crew={tripMembers}
      analytics={analytics}
      onOpenCrew={() => setShowCrewSheet(true)}
      onAddVenueBill={() => onCreateVenueBillInTrip(trip.id, trip.name)}
      onAddQuickExpense={() => setShowQuickExpense(true)}
      onOpenSession={onOpenSession}
      onLinkExistingBill={actions.linkBillToTrip}
      onUnlinkBill={actions.unlinkBillFromTrip}
      onDeleteStop={actions.deleteStop}
      onChangeGroupingMode={(mode) => actions.updateTripSettings({ grouping_mode: mode })}
      onRequestDeleteTrip={() => setShowDeleteTripConfirm(true)}
    />
  );

  const ledgerNode = (
    <TripLedgerTab
      trip={trip}
      isHost={isHost}
      currentUserId={currentUserId}
      analytics={analytics}
      upiMap={upiMap}
      onManualUpiSaved={actions.setManualUpi}
      onSettlePair={actions.settlePair}
      onSettleEntireTrip={actions.settleEntireTrip}
      onExportTripBento={
        onExportTripBento ? (refs) => onExportTripBento(trip, analytics, upiMap, refs) : undefined
      }
      onExportTripPdf={
        onExportTripPdf
          ? (mode, refs) => onExportTripPdf(mode, trip, analytics, upiMap, refs)
          : undefined
      }
    />
  );

  return (
    <div className="w-full flex flex-col flex-1 bg-transparent relative">
      <ConfirmSheet
        isOpen={showDeleteTripConfirm}
        onClose={() => setShowDeleteTripConfirm(false)}
        onConfirm={async () => {
          const ok = await actions.deleteTrip();
          if (ok) onExit();
        }}
        title={`Delete "${trip.name}"?`}
        description={`Removes this ${meta.singularLower} workspace. Individual venue bills stay safely in your bill history.`}
        confirmLabel={`Delete ${meta.singularLower}`}
        variant="danger"
      />
      {headerSlotEl ? createPortal(tabSwitcher, headerSlotEl) : tabSwitcher}

      {/* Mobile & Tablet Tabbed View (< lg) */}
      <div className="flex flex-col flex-1 lg:hidden">
        <AnimatePresence mode="wait" initial={false}>
          {activeTab === 'stops' ? (
            <motion.div
              key="stops"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14 }}
              className="flex flex-col flex-1"
            >
              {timelineNode}
            </motion.div>
          ) : (
            <motion.div
              key="ledger"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14 }}
              className="flex flex-col flex-1"
            >
              {ledgerNode}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Desktop 2-Column Split-Screen View (>= lg) */}
      <div className="hidden lg:grid lg:grid-cols-12 lg:gap-2 lg:items-start flex-1">
        <div className="lg:col-span-7">{timelineNode}</div>
        <div className="lg:col-span-5 lg:sticky lg:top-20">{ledgerNode}</div>
      </div>

      {/* Floating Bottom Action Dock (Always shown on Stops tab on mobile, and pinned neatly on desktop) */}
      <div
        className={`fixed bottom-0 left-0 right-0 z-30 pointer-events-none justify-center px-4 pb-4 pb-safe ${
          activeTab === 'ledger' ? 'hidden lg:flex' : 'flex'
        }`}
      >
        <div className="pointer-events-auto w-full max-w-xl glass-dock rounded-3xl p-3 flex items-center justify-between gap-2 gpu-layer">
          <div className="flex flex-col pl-2 min-w-0">
            <span className="text-[0.7rem] font-medium text-muted truncate">
              Total · {analytics.stops.length} {analytics.stops.length === 1 ? 'stop' : 'stops'}
            </span>
            <span className="text-lg font-extrabold text-main tabular-nums leading-tight">
              <AnimatedNumber value={analytics.totalSpend} />
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                utils.haptic('light');
                setShowQuickExpense(true);
              }}
              className="h-10 px-3 rounded-2xl bg-page hover:bg-subtle text-main border border-border font-semibold text-xs flex items-center gap-1 active:scale-95 transition-transform"
            >
              <Zap size={14} className="text-primary" /> Quick
            </button>
            <button
              type="button"
              onClick={() => {
                utils.haptic('medium');
                onCreateVenueBillInTrip(trip.id, trip.name);
              }}
              className="h-10 px-3.5 bg-primary hover:bg-primary-hover text-white rounded-2xl font-semibold text-xs sm:text-sm flex items-center gap-1.5 active:scale-95 transition-transform"
            >
              <Receipt size={15} /> + Venue bill
            </button>
          </div>
        </div>
      </div>

      <QuickExpenseSheet
        isOpen={showQuickExpense}
        onClose={() => setShowQuickExpense(false)}
        crew={tripMembers}
        currentUserId={currentUserId}
        onSave={actions.addQuickExpense}
      />
      <TripCrewSheet
        isOpen={showCrewSheet}
        onClose={() => setShowCrewSheet(false)}
        isHost={isHost}
        currentUserId={currentUserId}
        hostId={trip.host_id}
        crew={tripMembers}
        isRealtimeActive={isRealtimeActive}
        onEnableRealtime={enableRealtime}
        onAddMember={actions.addCrewMember}
        onRemoveMember={actions.removeCrewMember}
      />
    </div>
  );
}
