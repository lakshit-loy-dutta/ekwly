import { useState, useEffect } from 'react';
import {
  BedDouble,
  Calendar,
  Car,
  ChevronRight,
  Compass,
  FileEdit,
  Link2,
  Lock,
  Plus,
  Receipt,
  Sparkles,
  Ticket,
  Trash2,
  Unlink,
  Users,
  Utensils,
  Wine,
  Zap,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { getGroupMeta } from '../../lib/groupMeta';
import { useUserEntitlement } from '../../lib/entitlements';
import { utils } from '../../lib/utils';
import type { TripAnalyticsSummary, TripStopSummary } from '../../lib/tripMath';
import type { DatabaseSession, DatabaseTrip, TripGroupingMode, TripMember } from '../../lib/types';
import BottomSheet from '../ui/BottomSheet';
import ConfirmSheet from '../ui/ConfirmSheet';
import ProUpgradeSheet from '../ui/ProUpgradeSheet';

function getCategoryIcon(category: string) {
  switch (category) {
    case 'cab':
      return Car;
    case 'stay':
      return BedDouble;
    case 'drinks':
      return Wine;
    case 'tickets':
      return Ticket;
    case 'food':
      return Utensils;
    default:
      return Receipt;
  }
}

interface Props {
  trip: DatabaseTrip;
  isHost: boolean;
  currentUserId: string | null;
  crew: TripMember[];
  analytics: TripAnalyticsSummary;
  onOpenCrew: () => void;
  onAddVenueBill: () => void;
  onAddQuickExpense: () => void;
  onOpenSession: (sessionId: string) => void;
  onLinkExistingBill: (sessionId: string) => Promise<void>;
  onUnlinkBill: (sessionId: string) => Promise<void>;
  onDeleteStop: (sessionId: string) => Promise<void>;
  onChangeGroupingMode: (mode: TripGroupingMode) => Promise<void>;
  onRequestDeleteTrip: () => void;
}

export default function TripTimelineTab({
  trip,
  isHost,
  currentUserId,
  crew,
  analytics,
  onOpenCrew,
  onAddVenueBill,
  onAddQuickExpense,
  onOpenSession,
  onLinkExistingBill,
  onUnlinkBill,
  onDeleteStop,
  onChangeGroupingMode,
  onRequestDeleteTrip,
}: Props) {
  const entitlement = useUserEntitlement(currentUserId);
  const [showLinkSheet, setShowLinkSheet] = useState(false);
  const [unlinkedBills, setUnlinkedBills] = useState<DatabaseSession[]>([]);
  const [stopToDelete, setStopToDelete] = useState<TripStopSummary | null>(null);
  const [showVacationPassSheet, setShowVacationPassSheet] = useState(false);

  useEffect(() => {
    if (!showLinkSheet || !currentUserId) return;
    let active = true;
    supabase
      .from('sessions')
      .select('id, name, venue_name, host_id, status, created_at, trip_id')
      .eq('host_id', currentUserId)
      .is('trip_id', null)
      .order('created_at', { ascending: false })
      .limit(25)
      .then(({ data }) => {
        if (active) setUnlinkedBills((data || []) as DatabaseSession[]);
      });
    return () => {
      active = false;
    };
  }, [showLinkSheet, currentUserId]);

  const meta = getGroupMeta(trip.grouping_mode);
  const showVacationPassBanner =
    !meta.isHangout &&
    Boolean(currentUserId) &&
    !entitlement.isPro &&
    entitlement.scansRemaining <= 0;

  return (
    <div className="w-full flex flex-col gap-4 px-4 sm:px-6 pt-4 pb-36">
      <ConfirmSheet
        isOpen={Boolean(stopToDelete)}
        onClose={() => setStopToDelete(null)}
        onConfirm={() => {
          if (stopToDelete) void onDeleteStop(stopToDelete.session.id);
        }}
        title="Delete expense?"
        description={`Permanently delete "${stopToDelete?.title || ''}" from this ${meta.singularLower}?`}
        confirmLabel="Delete"
        variant="danger"
      />
      <ProUpgradeSheet
        isOpen={showVacationPassSheet}
        onClose={() => setShowVacationPassSheet(false)}
        userId={currentUserId}
        userEmail={entitlement.email}
        defaultPlan="trip_pass_7d"
        reasonTitle="7-Day Vacation Pass"
        onActivated={() => entitlement.refresh()}
      />

      {/* Top Context Card: Mode Switcher + Crew Strip */}
      <div className="surface-card rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-main tracking-tight truncate">{trip.name}</h2>
            <p className="text-xs text-muted mt-0.5 tabular-nums">
              {meta.subtitleTag} · {analytics.stops.length}{' '}
              {analytics.stops.length === 1 ? 'stop' : 'stops'}
              {analytics.draftCount > 0 ? ` · ${analytics.draftCount} draft` : ''}
            </p>
          </div>
          {isHost && (
            <button
              type="button"
              onClick={() => {
                utils.haptic('light');
                void onChangeGroupingMode(meta.isHangout ? 'by_day' : 'continuous');
              }}
              className="shrink-0 h-8 px-2.5 rounded-lg bg-page hover:bg-subtle border border-border text-xs font-semibold text-main flex items-center gap-1.5 transition-colors"
              title="Switch timeline grouping"
            >
              {meta.isHangout ? (
                <>
                  <Calendar size={13} className="text-primary" /> Vacation view
                </>
              ) : (
                <>
                  <Compass size={13} className="text-primary" /> Hangout view
                </>
              )}
            </button>
          )}
        </div>

        {/* Crew Strip */}
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/60">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar flex-1">
            {crew.map((m) => (
              <span
                key={m.id}
                className="shrink-0 h-7 px-2.5 rounded-lg bg-page border border-border text-xs font-medium text-main inline-flex items-center"
              >
                {m.name}
              </span>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              utils.haptic('light');
              onOpenCrew();
            }}
            className="shrink-0 text-xs font-semibold text-primary hover:underline flex items-center gap-1"
          >
            <Users size={13} /> {isHost ? 'Manage' : 'Crew'}
          </button>
        </div>
      </div>

      {/* Contextual ₹49 7-Day Vacation Pass Trigger when 0/3 Free Scans Remain */}
      {showVacationPassBanner && (
        <button
          type="button"
          onClick={() => {
            utils.haptic('light');
            setShowVacationPassSheet(true);
          }}
          className="surface-card border-primary/35 rounded-2xl p-3.5 flex items-center justify-between gap-3 text-left hover:border-primary/60 transition-colors"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-primary/12 text-primary flex items-center justify-center shrink-0 mt-0.5">
              <Sparkles size={15} />
            </div>
            <div className="flex flex-col min-w-0">
              <span className="text-xs font-semibold text-main">
                Out of free scans for this vacation?
              </span>
              <span className="text-[0.7rem] text-muted leading-snug">
                Unlock unlimited AI receipt scans for 7 days — ₹49 one-time.
              </span>
            </div>
          </div>
          <span className="px-2.5 py-1.5 rounded-lg bg-primary text-white text-xs font-semibold shrink-0">
            ₹49 Pass
          </span>
        </button>
      )}

      {/* Empty State or Grouped Stop Timeline */}
      {analytics.stops.length === 0 ? (
        <div className="surface-card border-dashed rounded-2xl p-6 text-center flex flex-col items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-page border border-border text-primary flex items-center justify-center">
            <Receipt size={20} />
          </div>
          <div className="flex flex-col gap-1 max-w-xs">
            <h3 className="text-sm font-semibold text-main">Log your first stop</h3>
            <p className="text-xs text-muted leading-relaxed">
              Add an itemized <strong>Venue bill</strong> (with AI scan &amp; GST/VAT routing) or a
              5-second <strong>Quick expense</strong> for cabs, stays, or cover charges.
            </p>
          </div>
          <div className="w-full max-w-sm grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={onAddVenueBill}
              className="h-10 px-3 bg-primary hover:bg-primary-hover text-white rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5"
            >
              <Receipt size={14} /> + Venue bill
            </button>
            <button
              type="button"
              onClick={onAddQuickExpense}
              className="h-10 px-3 bg-page hover:bg-subtle text-main border border-border rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5"
            >
              <Zap size={14} className="text-primary" /> + Quick expense
            </button>
          </div>
          <button
            type="button"
            onClick={() => setShowLinkSheet(true)}
            className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1 pt-1"
          >
            <Link2 size={13} /> Link an existing standalone bill
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {analytics.timelineGroups.map((group) => (
            <section key={group.key} className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between px-0.5">
                <div className="flex flex-col">
                  <h3 className="text-xs font-semibold text-muted">{group.label}</h3>
                  {group.sublabel && (
                    <span className="text-[0.68rem] text-muted/80">{group.sublabel}</span>
                  )}
                </div>
                <span className="text-xs font-bold text-main tabular-nums">
                  {utils.formatMoney(group.totalAmount)}
                </span>
              </div>
              <div className="flex flex-col gap-2">
                {group.stops.map((stop) => {
                  const CatIcon = getCategoryIcon(stop.category);
                  const isBill = stop.kind === 'bill';
                  const canManageStop =
                    isHost || (currentUserId && stop.session.host_id === currentUserId);
                  const timeStr = new Date(stop.timestamp).toLocaleTimeString([], {
                    hour: 'numeric',
                    minute: '2-digit',
                  });
                  const payerLabel =
                    stop.payers.length === 0
                      ? stop.status === 'draft'
                        ? 'Draft · tap to split'
                        : 'No payer set'
                      : stop.payers.length === 1
                        ? `Paid by ${stop.payers[0].name}`
                        : `Paid by ${stop.payers.length} people`;
                  return (
                    <div
                      key={stop.session.id}
                      className="surface-card hover:border-primary/40 rounded-2xl p-3.5 flex items-center justify-between gap-2.5 transition-colors"
                    >
                      <button
                        type="button"
                        disabled={!isBill}
                        onClick={() => {
                          if (isBill) {
                            utils.haptic('light');
                            onOpenSession(stop.session.id);
                          }
                        }}
                        className="flex items-center gap-3 flex-1 min-w-0 text-left disabled:cursor-default"
                      >
                        <div className="w-10 h-10 rounded-xl bg-page border border-border text-primary flex items-center justify-center shrink-0 relative">
                          <CatIcon size={17} />
                          {meta.isHangout && (
                            <span className="absolute -top-1.5 -left-1.5 w-4.5 h-4.5 rounded-full bg-primary text-white text-[0.62rem] font-bold flex items-center justify-center tabular-nums">
                              {stop.stopNumber}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-col min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-semibold text-sm text-main truncate">
                              {stop.title}
                            </span>
                            {isBill ? (
                              <span
                                className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[0.65rem] font-semibold shrink-0 ${
                                  stop.status === 'locked'
                                    ? 'bg-emerald-500/15 text-emerald-500'
                                    : 'bg-amber-500/15 text-amber-500'
                                }`}
                              >
                                {stop.status === 'locked' ? (
                                  <Lock size={9} />
                                ) : (
                                  <FileEdit size={9} />
                                )}
                                {stop.status === 'locked' ? 'Bill' : 'Draft'}
                              </span>
                            ) : (
                              <span className="px-1.5 py-0.5 rounded-md bg-primary/12 text-primary text-[0.65rem] font-semibold shrink-0 capitalize">
                                {stop.category}
                              </span>
                            )}
                          </div>
                          <span className="text-xs text-muted truncate mt-0.5 tabular-nums">
                            {timeStr} · {payerLabel}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="font-mono font-bold text-sm text-main tabular-nums">
                            {stop.totalAmount > 0 ? utils.formatMoney(stop.totalAmount) : '—'}
                          </span>
                          {isBill && <ChevronRight size={15} className="text-muted/70" />}
                        </div>
                      </button>
                      {canManageStop && (
                        <div className="flex items-center gap-0.5 shrink-0">
                          {isBill ? (
                            <button
                              type="button"
                              onClick={() => void onUnlinkBill(stop.session.id)}
                              title={`Remove bill from ${meta.singularLower} (keeps standalone bill)`}
                              aria-label={`Unlink ${stop.title}`}
                              className="p-1.5 text-muted hover:text-main rounded-lg hover:bg-subtle"
                            >
                              <Unlink size={14} />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setStopToDelete(stop)}
                              aria-label={`Delete ${stop.title}`}
                              className="p-1.5 text-muted hover:text-danger rounded-lg hover:bg-danger/10"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
          <div className="flex items-center justify-center gap-4 pt-1">
            <button
              type="button"
              onClick={() => setShowLinkSheet(true)}
              className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1 py-1.5"
            >
              <Link2 size={13} /> Link existing bill
            </button>
            {isHost && (
              <button
                type="button"
                onClick={onRequestDeleteTrip}
                className="text-xs font-semibold text-muted hover:text-danger inline-flex items-center gap-1 py-1.5"
              >
                <Trash2 size={13} /> Delete {meta.singularLower}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Link Standalone Bill Sheet */}
      <BottomSheet
        isOpen={showLinkSheet}
        onClose={() => setShowLinkSheet(false)}
        title="Link an existing bill"
      >
        <div className="flex flex-col gap-3 pb-4">
          <p className="text-xs text-muted leading-relaxed">
            Attach any standalone dining bill you hosted so its balances roll into this{' '}
            {meta.singularLower}&apos;s consolidated ledger.
          </p>
          {unlinkedBills.length === 0 ? (
            <div className="p-6 bg-page border border-border rounded-2xl text-center text-xs text-muted">
              No unlinked bills found.
            </div>
          ) : (
            <div className="bg-page border border-border rounded-2xl divide-y divide-border max-h-64 overflow-y-auto">
              {unlinkedBills.map((bill) => (
                <button
                  key={bill.id}
                  type="button"
                  onClick={async () => {
                    await onLinkExistingBill(bill.id);
                    setShowLinkSheet(false);
                  }}
                  className="w-full px-3.5 py-3 flex items-center justify-between text-left hover:bg-subtle/60"
                >
                  <div className="flex flex-col min-w-0 pr-2">
                    <span className="text-sm font-semibold text-main truncate">
                      {bill.name || bill.venue_name || 'Dining bill'}
                    </span>
                    <span className="text-xs text-muted">
                      {new Date(bill.created_at).toLocaleDateString()} · {bill.status}
                    </span>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-primary text-white text-xs font-semibold shrink-0 inline-flex items-center gap-1">
                    <Plus size={12} /> Link
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </BottomSheet>
    </div>
  );
}
