import { useState } from 'react';
import { CheckCircle2, ChevronRight, FolderKanban, MessageCircle, Plus } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { mathEngine } from '../../lib/mathEngine';
import { swrCache } from '../../lib/swrCache';
import { showToast, utils } from '../../lib/utils';
import BottomSheet from '../ui/BottomSheet';
import ConfirmSheet from '../ui/ConfirmSheet';
import BrandLoader from '../ui/BrandLoader';
import type { LocalTripFolder } from './CreateTripSheet';

interface Props {
  tripFolders: LocalTripFolder[];
  onSaveTrips: (next: LocalTripFolder[]) => void;
  onOpenCreateTrip: () => void;
  onAddBillToTrip: (tripName: string) => void;
}

export default function TripsSection({
  tripFolders,
  onSaveTrips,
  onOpenCreateTrip,
  onAddBillToTrip,
}: Props) {
  const [activeTripFolder, setActiveTripFolder] = useState<LocalTripFolder | null>(null);
  const [tripNettedDebts, setTripNettedDebts] = useState<
    { from: string; to: string; amount: number }[]
  >([]);
  const [isLoadingTripStats, setIsLoadingTripStats] = useState(false);
  const [confirmSettleTrip, setConfirmSettleTrip] = useState(false);

  const openTripFolderDetails = async (trip: LocalTripFolder) => {
    utils.haptic('light');
    setActiveTripFolder(trip);
    if (trip.sessionIds.length === 0) {
      setTripNettedDebts([]);
      return;
    }
    setIsLoadingTripStats(true);
    try {
      const { data: ledgerRows } = await supabase
        .from('ledger')
        .select('*')
        .in('session_id', trip.sessionIds)
        .eq('settled', false);

      const netByKey = new Map<string, { name: string; userId: string | null; balance: number }>();
      const addDelta = (uid: string | null, fallbackName: string, delta: number) => {
        const cleanName = fallbackName.trim() || 'Guest';
        const key = uid ? `id:${uid}` : `name:${cleanName.toLowerCase()}`;
        const existing = netByKey.get(key);
        if (existing) {
          existing.balance += delta;
        } else {
          netByKey.set(key, { name: cleanName, userId: uid, balance: delta });
        }
      };

      (
        (ledgerRows || []) as Array<{
          creditor_id?: string | null;
          creditor_fallback_name?: string | null;
          debtor_id?: string | null;
          debtor_fallback_name?: string | null;
          amount?: number | string | null;
        }>
      ).forEach((row) => {
        const amt = Number(row.amount || 0);
        addDelta(row.creditor_id || null, row.creditor_fallback_name || 'Host', amt);
        addDelta(row.debtor_id || null, row.debtor_fallback_name || 'Guest', -amt);
      });

      const entries = Array.from(netByKey.entries()).map(([key, val]) => ({
        key,
        name: val.name,
        userId: val.userId,
        balance: val.balance,
      }));

      const transfers = mathEngine.minimizeBalances(entries, 0.05);
      setTripNettedDebts(
        transfers.map((t) => ({ from: t.fromName, to: t.toName, amount: t.amount }))
      );
    } finally {
      setIsLoadingTripStats(false);
    }
  };

  const handleSettleEntireTrip = async () => {
    if (!activeTripFolder || activeTripFolder.sessionIds.length === 0) return;
    utils.haptic('heavy');
    const { error } = await supabase
      .from('ledger')
      .update({ settled: true })
      .in('session_id', activeTripFolder.sessionIds)
      .eq('settled', false);
    if (error) {
      showToast(error.message || 'Could not settle trip balances.', 'error');
      return;
    }
    swrCache.invalidate('home_');
    swrCache.invalidate('ledger_');
    setTripNettedDebts([]);
    showToast(`All bills in "${activeTripFolder.name}" marked settled.`, 'success');
  };

  return (
    <>
      <ConfirmSheet
        isOpen={confirmSettleTrip}
        onClose={() => setConfirmSettleTrip(false)}
        onConfirm={handleSettleEntireTrip}
        title="Settle entire trip?"
        description={
          activeTripFolder
            ? `Mark all unsettled balances across "${activeTripFolder.name}" as paid?`
            : ''
        }
        confirmLabel="Mark all paid"
        variant="success"
      />

      {tripFolders.length === 0 ? (
        <div className="surface-card rounded-2xl p-6 text-center flex flex-col items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-page border border-border text-primary flex items-center justify-center">
            <FolderKanban size={20} />
          </div>
          <div className="flex flex-col gap-1 max-w-xs">
            <h4 className="font-semibold text-main text-sm">Group multi-bill trips</h4>
            <p className="text-xs text-muted leading-relaxed">
              Combine restaurant, cab, and bar bills from a trip or outing to settle in one transfer
              per person.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenCreateTrip}
            className="h-10 px-4 bg-primary hover:bg-primary-hover text-white rounded-xl font-semibold text-xs flex items-center gap-1.5 transition-colors"
          >
            <Plus size={14} /> Create trip folder
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {tripFolders.map((trip) => (
            <button
              key={trip.id}
              type="button"
              onClick={() => openTripFolderDetails(trip)}
              className="surface-card hover:border-primary/40 rounded-2xl p-4 text-left flex items-center justify-between gap-3 transition-colors active:scale-[0.99]"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-primary/12 text-primary flex items-center justify-center shrink-0">
                  <FolderKanban size={18} />
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="font-semibold text-main text-sm truncate">{trip.name}</span>
                  <span className="text-xs text-muted tabular-nums mt-0.5">
                    {trip.sessionIds.length} {trip.sessionIds.length === 1 ? 'bill' : 'bills'} · Tap
                    to consolidate
                  </span>
                </div>
              </div>
              <ChevronRight size={17} className="text-muted shrink-0" />
            </button>
          ))}
        </div>
      )}

      <BottomSheet
        isOpen={Boolean(activeTripFolder)}
        onClose={() => setActiveTripFolder(null)}
        title={activeTripFolder ? activeTripFolder.name : 'Trip folder'}
      >
        {activeTripFolder && (
          <div className="flex flex-col gap-5 pb-4">
            <div className="flex items-center justify-between gap-2 bg-page border border-border rounded-2xl p-4">
              <div className="flex flex-col">
                <span className="text-xs font-medium text-muted">Bills in this trip</span>
                <span className="text-lg font-bold text-main tabular-nums">
                  {activeTripFolder.sessionIds.length}{' '}
                  {activeTripFolder.sessionIds.length === 1 ? 'session' : 'sessions'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  const tripName = activeTripFolder.name;
                  setActiveTripFolder(null);
                  onAddBillToTrip(tripName);
                }}
                className="h-9 px-3.5 bg-primary hover:bg-primary-hover text-white rounded-xl font-semibold text-xs flex items-center gap-1.5"
              >
                <Plus size={14} /> Add bill
              </button>
            </div>

            {isLoadingTripStats ? (
              <BrandLoader label="Consolidating trip balances..." />
            ) : (
              <div className="flex flex-col gap-3">
                <span className="text-xs font-semibold text-muted">
                  Consolidated transfers across all bills
                </span>
                {tripNettedDebts.length === 0 ? (
                  <div className="p-6 bg-page border border-border rounded-2xl text-center text-xs text-muted">
                    No unsettled balances across the locked bills in this trip.
                  </div>
                ) : (
                  <div className="bg-page border border-border rounded-2xl divide-y divide-border overflow-hidden">
                    {tripNettedDebts.map((t, idx) => (
                      <div
                        key={idx}
                        className="p-3.5 flex items-center justify-between gap-2 text-sm"
                      >
                        <span className="font-semibold text-main">
                          {t.from} <span className="text-muted font-normal mx-1">pays</span> {t.to}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-primary tabular-nums">
                            {utils.formatMoney(t.amount)}
                          </span>
                          <a
                            href={utils.buildWhatsAppReminderUrl({
                              debtorName: t.from,
                              creditorName: t.to,
                              amount: t.amount,
                              venueName: activeTripFolder.name,
                              isReminder: true,
                            })}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-2 rounded-lg bg-emerald-500/12 text-emerald-500 hover:bg-emerald-500/20"
                            aria-label={`Send WhatsApp reminder to ${t.from}`}
                          >
                            <MessageCircle size={15} />
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {tripNettedDebts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setConfirmSettleTrip(true)}
                    className="w-full h-11 bg-emerald-500 hover:bg-emerald-600 text-white rounded-xl font-semibold text-xs flex items-center justify-center gap-2 transition-colors"
                  >
                    <CheckCircle2 size={16} /> Mark entire trip settled
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                const next = tripFolders.filter((t) => t.id !== activeTripFolder.id);
                onSaveTrips(next);
                setActiveTripFolder(null);
                showToast('Trip folder removed.', 'default');
              }}
              className="text-xs font-semibold text-danger self-center hover:underline pt-1"
            >
              Remove trip folder
            </button>
          </div>
        )}
      </BottomSheet>
    </>
  );
}
