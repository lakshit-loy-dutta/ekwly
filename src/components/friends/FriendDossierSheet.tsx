import { useState, useEffect } from 'react';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import QRCode from 'react-qr-code';
import {
  Calendar,
  CheckCircle2,
  MessageCircle,
  QrCode,
  Smartphone,
  Store,
  User,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { swrCache } from '../../lib/swrCache';
import { showToast, utils } from '../../lib/utils';
import type { FriendDossierStats, GlobalLedgerRow, NettedBalanceRow } from '../../lib/types';
import BottomSheet from '../ui/BottomSheet';
import ConfirmSheet from '../ui/ConfirmSheet';
import BrandLoader from '../ui/BrandLoader';
import type { FriendProfileItem } from './CreateSquadSheet';

interface Props {
  friend: FriendProfileItem | null;
  onClose: () => void;
  user: SupabaseUser | null;
  myUpiId: string | null;
}

export default function FriendDossierSheet({ friend, onClose, user, myUpiId }: Props) {
  const [dossierStats, setDossierStats] = useState<FriendDossierStats | null>(null);
  const [dossierBalance, setDossierBalance] = useState<NettedBalanceRow | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [confirmSettle, setConfirmSettle] = useState(false);

  useEffect(() => {
    if (!friend || !user) return;
    let active = true;
    setShowQr(false);
    setIsLoading(true);

    const loadDossier = async () => {
      try {
        const [
          myMembershipsRes,
          friendMembershipsRes,
          myHostedRes,
          friendHostedRes,
          credRes,
          debtRes,
        ] = await Promise.all([
          supabase.from('members').select('session_id').eq('user_id', user.id),
          supabase.from('members').select('session_id').eq('user_id', friend.id),
          supabase.from('sessions').select('id').eq('host_id', user.id),
          supabase.from('sessions').select('id').eq('host_id', friend.id),
          supabase
            .from('global_ledger')
            .select('*')
            .eq('creditor_id', user.id)
            .eq('debtor_id', friend.id),
          supabase
            .from('global_ledger')
            .select('*')
            .eq('debtor_id', user.id)
            .eq('creditor_id', friend.id),
        ]);

        if (!active) return;

        const mySessionSet = new Set([
          ...(myMembershipsRes.data || []).map((m) => m.session_id),
          ...(myHostedRes.data || []).map((s) => s.id),
        ]);
        const friendSessionSet = new Set([
          ...(friendMembershipsRes.data || []).map((m) => m.session_id),
          ...(friendHostedRes.data || []).map((s) => s.id),
        ]);
        const sharedIds = Array.from(mySessionSet).filter((id) => friendSessionSet.has(id));

        if (sharedIds.length > 0) {
          const { data: sharedSessions } = await supabase
            .from('sessions')
            .select('id, name, venue_name, created_at')
            .in('id', sharedIds);
          if (active) setDossierStats(utils.computeFriendDossierStats(sharedSessions || []));
        } else if (active) {
          setDossierStats({ sharedSessionCount: 0, favoriteVenue: null, recentSessions: [] });
        }

        const netted = utils.netBilateralBalances(
          (credRes.data || []) as GlobalLedgerRow[],
          (debtRes.data || []) as GlobalLedgerRow[]
        );
        if (active) {
          setDossierBalance(netted.netOwedToMe[0] || netted.netIOwe[0] || null);
        }
      } finally {
        if (active) setIsLoading(false);
      }
    };

    loadDossier();
    return () => {
      active = false;
    };
  }, [friend, user]);

  const handleSettleBalance = async () => {
    if (!user || !friend || !dossierBalance) return;
    await Promise.all([
      supabase
        .from('ledger')
        .update({ settled: true })
        .eq('settled', false)
        .eq('creditor_id', user.id)
        .eq('debtor_id', friend.id),
      supabase
        .from('ledger')
        .update({ settled: true })
        .eq('settled', false)
        .eq('debtor_id', user.id)
        .eq('creditor_id', friend.id),
    ]);
    swrCache.invalidate('ledger_');
    swrCache.invalidate('home_');
    setDossierBalance(null);
    setConfirmSettle(false);
    showToast(`Settled up with ${friend.name}.`, 'success');
  };

  return (
    <>
      <ConfirmSheet
        isOpen={confirmSettle}
        onClose={() => setConfirmSettle(false)}
        onConfirm={handleSettleBalance}
        title="Settle net balance?"
        description={
          dossierBalance && friend
            ? `Mark your net balance of ${utils.formatMoney(dossierBalance.netAmount)} with ${friend.name} as settled?`
            : ''
        }
        confirmLabel="Mark settled"
        variant="success"
      />

      <BottomSheet
        isOpen={Boolean(friend)}
        onClose={onClose}
        title={friend ? friend.name : 'Friend details'}
      >
        {friend && (
          <div className="flex flex-col gap-4 pb-4">
            <div className="flex items-center gap-3.5 bg-page border border-border rounded-2xl p-3.5">
              <div className="w-12 h-12 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold overflow-hidden shrink-0 border border-primary/20">
                {friend.avatar_url ? (
                  <img src={friend.avatar_url} alt="" className="w-full h-full object-cover" />
                ) : (
                  <User size={22} />
                )}
              </div>
              <div className="flex flex-col min-w-0 flex-1">
                <span className="font-bold text-main text-base truncate">{friend.name}</span>
                <span className="text-xs font-mono text-muted truncate">
                  {friend.upi_id || 'No UPI ID linked'}
                </span>
              </div>
            </div>

            {isLoading ? (
              <BrandLoader label="Loading shared history..." />
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div className="bg-page border border-border rounded-2xl p-3.5 flex flex-col">
                    <span className="text-xs font-medium text-muted flex items-center gap-1.5">
                      <Calendar size={12} className="text-primary" /> Shared bills
                    </span>
                    <span className="text-2xl font-bold text-main tabular-nums mt-1">
                      {dossierStats?.sharedSessionCount || 0}
                    </span>
                  </div>
                  <div className="bg-page border border-border rounded-2xl p-3.5 flex flex-col min-w-0">
                    <span className="text-xs font-medium text-muted flex items-center gap-1.5">
                      <Store size={12} className="text-success" /> Top spot
                    </span>
                    <span className="text-sm font-bold text-main truncate mt-2">
                      {dossierStats?.favoriteVenue || 'None yet'}
                    </span>
                  </div>
                </div>

                <div className="bg-page border border-border rounded-2xl p-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-muted">Net balance</span>
                    {dossierBalance ? (
                      <span
                        className={`text-base font-bold tabular-nums ${
                          dossierBalance.direction === 'owed_to_me' ? 'text-success' : 'text-danger'
                        }`}
                      >
                        {dossierBalance.direction === 'owed_to_me' ? '+' : '-'}
                        {utils.formatMoney(dossierBalance.netAmount)}
                      </span>
                    ) : (
                      <span className="text-xs font-semibold text-success bg-success/12 px-2.5 py-0.5 rounded-full">
                        Settled up
                      </span>
                    )}
                  </div>

                  {dossierBalance && (
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      {dossierBalance.direction === 'owed_to_me' ? (
                        <>
                          <a
                            href={utils.buildWhatsAppReminderUrl({
                              debtorName: friend.name,
                              creditorName: user?.user_metadata?.full_name || 'me',
                              amount: dossierBalance.netAmount,
                              upiId: myUpiId,
                              isReminder: true,
                            })}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex-1 h-10 px-3 bg-emerald-500/10 text-emerald-500 border border-emerald-500/25 rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5"
                          >
                            <MessageCircle size={14} /> WhatsApp nudge
                          </a>
                          <button
                            type="button"
                            onClick={() => setConfirmSettle(true)}
                            className="flex-1 h-10 px-3 bg-primary hover:bg-primary-hover text-white rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5"
                          >
                            <CheckCircle2 size={14} /> Settle up
                          </button>
                        </>
                      ) : (
                        <>
                          {friend.upi_id && (
                            <>
                              <a
                                href={utils.buildUpiUrl({
                                  upiId: friend.upi_id,
                                  payeeName: friend.name,
                                  amount: dossierBalance.netAmount,
                                  note: 'Ekwly Net Settlement',
                                })}
                                className="flex-1 h-10 px-3 bg-primary hover:bg-primary-hover text-white rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5"
                              >
                                <Smartphone size={14} /> Pay UPI
                              </a>
                              <button
                                type="button"
                                onClick={() => setShowQr(!showQr)}
                                className="h-10 px-3 bg-surface text-main border border-border rounded-xl font-semibold text-xs flex items-center justify-center gap-1"
                              >
                                <QrCode size={14} /> QR
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => setConfirmSettle(true)}
                            className="flex-1 h-10 px-3 bg-success hover:bg-success-dark text-white rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5"
                          >
                            <CheckCircle2 size={14} /> Mark paid
                          </button>
                        </>
                      )}
                    </div>
                  )}

                  {showQr && friend.upi_id && dossierBalance && (
                    <div className="flex flex-col items-center pt-3 border-t border-border">
                      <div className="bg-white p-4 rounded-2xl border border-border">
                        <QRCode
                          value={utils.buildUpiUrl({
                            upiId: friend.upi_id,
                            payeeName: friend.name,
                            amount: dossierBalance.netAmount,
                            note: 'Ekwly Net Settlement',
                          })}
                          size={180}
                        />
                      </div>
                      <span className="text-xs font-mono text-muted mt-2">{friend.upi_id}</span>
                    </div>
                  )}
                </div>

                {dossierStats && dossierStats.recentSessions.length > 0 && (
                  <div className="flex flex-col gap-2">
                    <span className="text-xs font-semibold text-muted">Recent outings</span>
                    <div className="bg-page border border-border rounded-2xl divide-y divide-border overflow-hidden">
                      {dossierStats.recentSessions.map((s) => (
                        <div
                          key={s.id}
                          className="flex items-center justify-between px-3.5 py-2.5 text-xs"
                        >
                          <span className="font-semibold text-main truncate pr-2">{s.title}</span>
                          <span className="text-muted tabular-nums shrink-0">
                            {new Date(s.created_at).toLocaleDateString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </BottomSheet>
    </>
  );
}
