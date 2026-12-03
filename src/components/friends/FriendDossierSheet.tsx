import { useState, useEffect } from 'react';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import QRCode from 'react-qr-code';
import {
  Calendar,
  CheckCircle2,
  MessageCircle,
  QrCode,
  Receipt,
  Smartphone,
  Store,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { swrCache } from '../../lib/swrCache';
import { showToast, utils } from '../../lib/utils';
import type { FriendDossierStats, GlobalLedgerRow, NettedBalanceRow } from '../../lib/types';
import BottomSheet from '../ui/BottomSheet';
import ConfirmSheet from '../ui/ConfirmSheet';
import BrandLoader from '../ui/BrandLoader';
import UserAvatar from '../ui/UserAvatar';
import { triggerSuccessPulse } from '../ui/SuccessPulse';
import type { FriendProfileItem } from './CreateSquadSheet';

interface FriendDossierRpcPayload {
  shared_session_count?: number;
  favorite_venue?: string | null;
  recent_sessions?: { id: string; title: string; created_at: string }[];
  gross_owed_to_me?: number | string;
  gross_i_owe?: number | string;
}

interface Props {
  friend: FriendProfileItem | null;
  onClose: () => void;
  user: SupabaseUser | null;
  myUpiId: string | null;
  onQuickSplitWithFriend?: (friend: FriendProfileItem) => void;
}

export default function FriendDossierSheet({
  friend,
  onClose,
  user,
  myUpiId,
  onQuickSplitWithFriend,
}: Props) {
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
        const { data } = await supabase.rpc('get_friend_dossier', {
          p_friend_id: friend.id,
        });

        if (!active) return;

        const payload = (data || {}) as FriendDossierRpcPayload;
        setDossierStats({
          sharedSessionCount: Number(payload.shared_session_count || 0),
          favoriteVenue: payload.favorite_venue || null,
          recentSessions: Array.isArray(payload.recent_sessions) ? payload.recent_sessions : [],
        });
        const owedToMeAmt = Number(payload.gross_owed_to_me || 0);
        const iOweAmt = Number(payload.gross_i_owe || 0);
        const selfName = user.user_metadata?.full_name || 'Me';
        const owedRows: GlobalLedgerRow[] =
          owedToMeAmt > 0
            ? [
                {
                  creditor_id: user.id,
                  creditor_name: selfName,
                  debtor_id: friend.id,
                  debtor_name: friend.name,
                  total_owed: owedToMeAmt,
                },
              ]
            : [];
        const oweRows: GlobalLedgerRow[] =
          iOweAmt > 0
            ? [
                {
                  creditor_id: friend.id,
                  creditor_name: friend.name,
                  debtor_id: user.id,
                  debtor_name: selfName,
                  total_owed: iOweAmt,
                },
              ]
            : [];

        const netted = utils.netBilateralBalances(owedRows, oweRows);
        setDossierBalance(netted.netOwedToMe[0] || netted.netIOwe[0] || null);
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
    triggerSuccessPulse('Settled up');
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
              <UserAvatar
                src={friend.avatar_url}
                name={friend.name}
                sizeClass="w-12 h-12"
                iconSize={22}
              />
              <div className="flex flex-col min-w-0 flex-1">
                <span className="font-bold text-main text-base truncate">{friend.name}</span>
                <span className="text-xs font-mono text-primary truncate">
                  {friend.username ? `@${friend.username}` : friend.upi_id || 'Ekwly friend'}
                </span>
                {friend.username && friend.upi_id && (
                  <span className="text-[0.7rem] font-mono text-muted truncate mt-0.5">
                    {friend.upi_id}
                  </span>
                )}
              </div>
            </div>
            {onQuickSplitWithFriend && (
              <button
                type="button"
                onClick={() => {
                  utils.haptic('medium');
                  onClose();
                  onQuickSplitWithFriend(friend);
                }}
                className="w-full h-11 bg-primary hover:bg-primary-hover text-white rounded-xl font-semibold text-xs flex items-center justify-center gap-2 transition-colors active:scale-[0.98]"
              >
                <Receipt size={15} /> Split a bill with {friend.name.split(' ')[0]}
              </button>
            )}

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
