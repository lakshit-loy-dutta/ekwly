import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Receipt, CreditCard, Wallet, Check, Users } from 'lucide-react';
import { SessionProvider, useSessionContext } from '../lib/SessionContext';
import { mathEngine } from '../lib/mathEngine';
import { exportToPDF } from '../lib/pdf';
import { utils, showToast } from '../lib/utils';
import ReceiptWorkbench from './session/ReceiptWorkbench';
import DebtMatrix from './session/DebtMatrix';
import Payments from './session/Payments';
import BottomSheet from './ui/BottomSheet';
import ConfirmSheet from './ui/ConfirmSheet';
import BrandLoader from './ui/BrandLoader';
import { triggerSuccessPulse } from './ui/SuccessPulse';

interface Props {
  sessionId: string | null;
  pin: string | null;
  initialName?: string | null;
  isHost: boolean;
  onExit: () => void;
}

function ActiveSessionContent({
  sessionId,
  initialName,
  onExit,
}: {
  sessionId: string | null;
  initialName?: string | null;
  onExit: () => void;
}) {
  const {
    isLoading,
    isHost,
    items,
    members,
    taxPresets,
    sessionRules,
    sessionStatus,
    ledger,
    currentUserId,
    hostId,
    actions,
    liveCalculation,
  } = useSessionContext();

  const [activeTab, setActiveTab] = useState<'workbench' | 'settle'>('workbench');
  const [receiptTitle, setReceiptTitle] = useState<string>(initialName || '');
  const hasEditedTitleRef = useRef<boolean>(Boolean(initialName));
  const [headerSlotEl, setHeaderSlotEl] = useState<HTMLElement | null>(null);
  const [showPayerSheet, setShowPayerSheet] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const onExitRef = useRef(onExit);
  onExitRef.current = onExit;

  const effectiveIsHost = hostId && currentUserId ? hostId === currentUserId : isHost;

  useEffect(() => {
    setHeaderSlotEl(document.getElementById('ekwly-header-subnav'));
  }, []);

  useEffect(() => {
    if (!sessionId || typeof window === 'undefined') return;
    const onDeleted = (e: Event) => {
      const custom = e as CustomEvent<{ sessionId?: string }>;
      if (!custom.detail?.sessionId || custom.detail.sessionId === sessionId) {
        onExitRef.current();
      }
    };
    window.addEventListener('ekwly:session-deleted', onDeleted);
    return () => window.removeEventListener('ekwly:session-deleted', onDeleted);
  }, [sessionId]);

  useEffect(() => {
    if (!hasEditedTitleRef.current && !receiptTitle && sessionRules.venueName) {
      setReceiptTitle(sessionRules.venueName);
    }
  }, [sessionRules.venueName, receiptTitle]);

  useEffect(() => {
    if (sessionStatus === 'locked') {
      setActiveTab('settle');
    }
  }, [sessionStatus]);

  if (isLoading) {
    return <BrandLoader label="Syncing Room..." fullScreen />;
  }

  const grandTotal = liveCalculation.globalSummary.grandTotal;
  const totalPaid = members.reduce((sum, m) => sum + (m.paid_amount || 0), 0);

  const assignSinglePayer = async (targetMemberId: string) => {
    if (!effectiveIsHost || grandTotal <= 0) return;
    utils.haptic('light');
    await actions.batchUpdateMemberPaymentsInDB(
      members.map((m) => ({
        memberId: m.id,
        amount: m.id === targetMemberId ? grandTotal : 0,
      }))
    );
  };

  const applySmartCashierDefault = async () => {
    if (!effectiveIsHost || members.length === 0 || grandTotal <= 0) return;
    if (totalPaid === 0) {
      const hostMember =
        members.find((m) => m.user_id && (m.user_id === hostId || m.user_id === currentUserId)) ||
        members[0];
      if (hostMember) {
        await actions.updateMemberPaymentInDB(hostMember.id, grandTotal);
      }
    }
  };

  const handleSwitchTab = async (tab: 'workbench' | 'settle') => {
    if (tab === activeTab) return;
    utils.haptic('light');
    if (tab === 'settle') {
      await applySmartCashierDefault();
    }
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const handleUpdatePayment = (memberId: string, amountStr: string) => {
    const parsed = parseFloat(amountStr);
    actions.updateMemberPaymentInDB(memberId, isNaN(parsed) || parsed < 0 ? 0 : parsed);
  };

  const handleLockSession = async () => {
    if (items.length === 0) {
      return showToast('Add at least one item before locking the bill.', 'error');
    }
    let updatedMembers = [...members];
    const currentTotalPaid = updatedMembers.reduce((s, m) => s + (m.paid_amount || 0), 0);
    if (currentTotalPaid === 0 && updatedMembers.length > 0) {
      const hostMember =
        updatedMembers.find(
          (m) => m.user_id && (m.user_id === hostId || m.user_id === currentUserId)
        ) || updatedMembers[0];
      await actions.updateMemberPaymentInDB(hostMember.id, grandTotal);
      updatedMembers = updatedMembers.map((m) =>
        m.id === hostMember.id ? { ...m, paid_amount: grandTotal } : m
      );
    } else if (Math.abs(grandTotal - currentTotalPaid) > 0.5) {
      showToast('Cashier payments do not match the Grand Total. Adjust payer amounts.', 'error');
      setShowPayerSheet(true);
      return;
    }
    utils.haptic('heavy');
    const transactions = mathEngine.generateTransactions(
      updatedMembers,
      liveCalculation.individualBreakdowns
    );
    await actions.saveLedgerToDB(transactions);
    await actions.lockSessionInDB();
    triggerSuccessPulse('Bill locked');
    showToast('Bill locked! UPI links & QR codes are ready.', 'success');
  };

  const handleUnlockSession = async () => {
    utils.haptic('medium');
    await actions.unlockSessionInDB();
    showToast('Bill unlocked for editing.', 'default');
  };

  const handleExportPDF = (
    mode: 'download' | 'share' = 'download',
    upiMap: Record<string, string> = {},
    qrSvgMap: Record<string, SVGElement | null> = {},
    transferQrSvgMap: Record<string, SVGElement | null> = {}
  ) => {
    utils.haptic('light');
    return exportToPDF(
      liveCalculation,
      receiptTitle || sessionRules.venueName || 'Settlement Receipt',
      items,
      taxPresets,
      sessionRules.scTaxPresetId,
      sessionRules.isScApplicable ? sessionRules.serviceChargeRate : 0,
      members,
      ledger,
      mode,
      upiMap,
      qrSvgMap,
      transferQrSvgMap
    );
  };

  const handleDeleteRoom = async () => {
    await actions.deleteActiveSessionInDB();
    showToast('Session deleted.', 'success');
    onExit();
  };

  const activePayers = members.filter((m) => (m.paid_amount || 0) > 0.01);

  return (
    <div className="w-full flex flex-col flex-1 bg-transparent relative">
      <ConfirmSheet
        isOpen={showDeleteConfirm}
        onClose={() => setShowDeleteConfirm(false)}
        onConfirm={handleDeleteRoom}
        title="Delete This Room?"
        description="This permanently deletes the current receipt, all items, and member claims for everyone in the room."
        confirmLabel="Delete Room"
        variant="danger"
      />

      {(() => {
        const tabSwitcher = (
          <div className="px-4 pb-2.5 pt-0.5">
            <div className="bg-page/60 border border-border rounded-2xl p-1 grid grid-cols-2 gap-1 relative">
              <button
                type="button"
                onClick={() => handleSwitchTab('workbench')}
                className={`relative py-2 px-3 rounded-xl text-xs font-semibold tracking-tight flex items-center justify-center gap-2 transition-colors z-10 ${
                  activeTab === 'workbench' ? 'text-white' : 'text-muted hover:text-main'
                }`}
              >
                {activeTab === 'workbench' && (
                  <motion.div
                    layoutId="ekwly-workbench-tab"
                    transition={{ type: 'spring', stiffness: 500, damping: 34, mass: 0.8 }}
                    className="absolute inset-0 bg-primary rounded-xl -z-10"
                  />
                )}
                <Receipt size={15} />
                <span>Receipt &amp; split</span>
              </button>
              <button
                type="button"
                onClick={() => handleSwitchTab('settle')}
                className={`relative py-2 px-3 rounded-xl text-xs font-semibold tracking-tight flex items-center justify-center gap-2 transition-colors z-10 ${
                  activeTab === 'settle' ? 'text-white' : 'text-muted hover:text-main'
                }`}
              >
                {activeTab === 'settle' && (
                  <motion.div
                    layoutId="ekwly-workbench-tab"
                    transition={{ type: 'spring', stiffness: 500, damping: 34, mass: 0.8 }}
                    className="absolute inset-0 bg-primary rounded-xl -z-10"
                  />
                )}
                <CreditCard size={15} />
                <span>Settle &amp; collect</span>
              </button>
            </div>
          </div>
        );
        return headerSlotEl ? createPortal(tabSwitcher, headerSlotEl) : tabSwitcher;
      })()}

      <AnimatePresence mode="wait" initial={false}>
        {activeTab === 'workbench' ? (
          <motion.div
            key="workbench"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="flex flex-col flex-1 relative z-10"
          >
            <ReceiptWorkbench
              onSwitchToSettle={() => handleSwitchTab('settle')}
              onRequestDeleteRoom={() => setShowDeleteConfirm(true)}
            />
          </motion.div>
        ) : (
          <motion.div
            key="settle"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="flex flex-col flex-1 pt-4 relative z-10"
          >
            {sessionStatus !== 'locked' && (
              <div className="mx-4 mb-4 surface-card rounded-2xl p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Wallet size={15} className="text-primary" />
                    <span className="text-sm font-semibold text-main">
                      Who paid the restaurant?
                    </span>
                  </div>
                  <span className="text-xs font-bold text-primary tabular-nums">
                    {utils.formatMoney(grandTotal)}
                  </span>
                </div>
                <p className="text-xs text-muted leading-relaxed -mt-1">
                  Select who settled the cashier bill so everyone else&apos;s transfers route to
                  them.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {members.map((m) => {
                    const isSolePayer =
                      activePayers.length === 1 &&
                      activePayers[0].id === m.id &&
                      Math.abs(m.paid_amount - grandTotal) <= 0.5;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        disabled={!effectiveIsHost}
                        onClick={() => assignSinglePayer(m.id)}
                        className={`h-9 px-3 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition-colors active:scale-95 ${
                          isSolePayer
                            ? 'bg-primary text-white border-primary'
                            : 'bg-page text-main border-border hover:border-primary/40'
                        }`}
                      >
                        {isSolePayer && <Check size={13} />}
                        <span>{m.name}</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => {
                      utils.haptic('light');
                      setShowPayerSheet(true);
                    }}
                    className={`h-9 px-3 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition-colors ${
                      activePayers.length > 1
                        ? 'bg-primary/15 text-primary border-primary/40'
                        : 'bg-page text-muted border-border hover:text-main'
                    }`}
                  >
                    <Users size={13} />
                    <span>
                      {activePayers.length > 1
                        ? `${activePayers.length} payers split bill`
                        : 'Multiple payers'}
                    </span>
                  </button>
                </div>
              </div>
            )}
            <DebtMatrix
              calculationResult={liveCalculation}
              receiptTitle={receiptTitle}
              setReceiptTitle={(val) => {
                hasEditedTitleRef.current = true;
                setReceiptTitle(val);
              }}
              sessionStatus={sessionStatus}
              ledger={ledger}
              isHost={effectiveIsHost}
              currentUserId={currentUserId}
              members={members}
              handleLockSession={handleLockSession}
              handleToggleSettled={actions.toggleLedgerSettledInDB}
              handleExportPDF={handleExportPDF}
              handleUnlockSession={handleUnlockSession}
              handleGoHome={onExit}
              venueName={sessionRules.venueName}
            />
          </motion.div>
        )}
      </AnimatePresence>

      <BottomSheet
        isOpen={showPayerSheet}
        onClose={() => setShowPayerSheet(false)}
        title="Split Cashier Payment"
      >
        <div className="flex flex-col gap-4 pb-4">
          <Payments
            isHost={effectiveIsHost}
            members={members}
            grandTotal={grandTotal}
            handleUpdatePayment={handleUpdatePayment}
            handleBatchUpdatePayments={actions.batchUpdateMemberPaymentsInDB}
          />
          <button
            type="button"
            onClick={() => setShowPayerSheet(false)}
            className="w-full h-12 bg-primary text-white rounded-xl font-bold text-sm shadow-sm"
          >
            Done
          </button>
        </div>
      </BottomSheet>
    </div>
  );
}

export default function ActiveSession(props: Props) {
  return (
    <SessionProvider sessionId={props.sessionId} isHost={props.isHost}>
      <ActiveSessionContent
        sessionId={props.sessionId}
        initialName={props.initialName}
        onExit={props.onExit}
      />
    </SessionProvider>
  );
}
