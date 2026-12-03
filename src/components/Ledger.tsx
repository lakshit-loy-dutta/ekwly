import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import QRCode from 'react-qr-code';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  MessageCircle,
  QrCode,
  Smartphone,
  Upload,
  User,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { swrCache } from '../lib/swrCache';
import { showToast, utils } from '../lib/utils';
import type { GlobalLedgerRow, NettedBalanceRow } from '../lib/types';
import { splitwiseCsv, type SplitwiseParseResult } from '../lib/splitwiseCsv';
import { exportPersonalNudgeImage } from '../lib/bentoReceipt';
import BottomSheet from './ui/BottomSheet';
import ConfirmSheet from './ui/ConfirmSheet';
import BrandLoader from './ui/BrandLoader';
import AnimatedNumber from './ui/AnimatedNumber';
import { triggerSuccessPulse } from './ui/SuccessPulse';

interface CachedLedgerData {
  rawOwedToMe: GlobalLedgerRow[];
  rawIOwe: GlobalLedgerRow[];
  creditorUpiMap: Record<string, string>;
  myUpiId: string | null;
}

interface Props {
  user: SupabaseUser | null;
  onBack: () => void;
}

export default function Ledger({ user }: Props) {
  const cacheKey = `ledger_${user?.id || 'guest'}`;
  const cached = swrCache.get<CachedLedgerData>(cacheKey);

  const [rawOwedToMe, setRawOwedToMe] = useState<GlobalLedgerRow[]>(cached?.rawOwedToMe || []);
  const [rawIOwe, setRawIOwe] = useState<GlobalLedgerRow[]>(cached?.rawIOwe || []);
  const [creditorUpiMap, setCreditorUpiMap] = useState<Record<string, string>>(
    cached?.creditorUpiMap || {}
  );
  const [myUpiId, setMyUpiId] = useState<string | null>(cached?.myUpiId || null);
  const [isLoading, setIsLoading] = useState(!cached);

  const [pendingSettle, setPendingSettle] = useState<NettedBalanceRow | null>(null);
  const [activeQrRow, setActiveQrRow] = useState<NettedBalanceRow | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const nudgeQrRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const attemptedZeroKeysRef = useRef<Set<string>>(new Set());

  const [parsedCsv, setParsedCsv] = useState<SplitwiseParseResult | null>(null);
  const [selectedSelfName, setSelectedSelfName] = useState<string>('');
  const [isImporting, setIsImporting] = useState(false);

  const settleBothDirectionsInDB = useCallback(
    async (row: NettedBalanceRow, currentUserId: string) => {
      const escapeIlike = (val: string) => val.replace(/[\\%_]/g, (ch) => `\\${ch}`);
      const safeGuestName = escapeIlike(row.counterpartyName.trim());

      let qCreditor = supabase
        .from('ledger')
        .update({ settled: true })
        .eq('settled', false)
        .eq('creditor_id', currentUserId);
      if (row.counterpartyId) {
        qCreditor = qCreditor.eq('debtor_id', row.counterpartyId);
      } else {
        qCreditor = qCreditor.is('debtor_id', null).ilike('debtor_fallback_name', safeGuestName);
      }

      let qDebtor = supabase
        .from('ledger')
        .update({ settled: true })
        .eq('settled', false)
        .eq('debtor_id', currentUserId);
      if (row.counterpartyId) {
        qDebtor = qDebtor.eq('creditor_id', row.counterpartyId);
      } else {
        qDebtor = qDebtor.is('creditor_id', null).ilike('creditor_fallback_name', safeGuestName);
      }

      const [resA, resB] = await Promise.all([qCreditor, qDebtor]);
      if (resA.error) throw resA.error;
      if (resB.error) throw resB.error;
    },
    []
  );

  const fetchLedger = useCallback(async () => {
    if (!user || user.is_anonymous) {
      setIsLoading(false);
      return;
    }
    const [creditorRes, debtorRes, myProfileRes] = await Promise.all([
      supabase.from('global_ledger').select('*').eq('creditor_id', user.id),
      supabase.from('global_ledger').select('*').eq('debtor_id', user.id),
      supabase.from('profiles').select('upi_id').eq('id', user.id).maybeSingle(),
    ]);

    const owedRows = (creditorRes.data || []) as GlobalLedgerRow[];
    const oweRows = (debtorRes.data || []) as GlobalLedgerRow[];
    const resolvedMyUpi = myProfileRes.data?.upi_id || null;

    setRawOwedToMe(owedRows);
    setRawIOwe(oweRows);
    setMyUpiId(resolvedMyUpi);

    const creditorIds = Array.from(
      new Set(oweRows.map((r) => r.creditor_id).filter((id): id is string => Boolean(id)))
    );
    const upiMap: Record<string, string> = {};
    if (creditorIds.length > 0) {
      const { data } = await supabase.rpc('get_related_profiles', { p_user_ids: creditorIds });
      ((data || []) as { id: string; upi_id: string | null }[]).forEach((p) => {
        if (p.upi_id) upiMap[p.id] = p.upi_id;
      });
      setCreditorUpiMap(upiMap);
    }

    swrCache.set<CachedLedgerData>(cacheKey, {
      rawOwedToMe: owedRows,
      rawIOwe: oweRows,
      creditorUpiMap: upiMap,
      myUpiId: resolvedMyUpi,
    });
    setIsLoading(false);
  }, [user, cacheKey]);

  useEffect(() => {
    fetchLedger();
  }, [fetchLedger]);

  const netted = useMemo(
    () => utils.netBilateralBalances(rawOwedToMe, rawIOwe),
    [rawOwedToMe, rawIOwe]
  );

  useEffect(() => {
    if (!user || netted.zeroedCounterparties.length === 0) return;
    const unattempted = netted.zeroedCounterparties.filter(
      (row) => !attemptedZeroKeysRef.current.has(row.counterpartyKey)
    );
    if (unattempted.length === 0) return;
    unattempted.forEach((row) => attemptedZeroKeysRef.current.add(row.counterpartyKey));

    const clearZeroed = async () => {
      try {
        for (const zeroRow of unattempted) {
          await settleBothDirectionsInDB(zeroRow, user.id);
        }
        swrCache.invalidate('home_');
        showToast('Opposing equal balances were automatically netted and settled.', 'success');
        await fetchLedger();
      } catch (err) {
        console.error('Auto-settle zeroed balances failed:', err);
      }
    };
    clearZeroed();
  }, [netted.zeroedCounterparties, user, fetchLedger, settleBothDirectionsInDB]);

  const executeSettleUp = async () => {
    if (!pendingSettle || !user) return;
    try {
      await settleBothDirectionsInDB(pendingSettle, user.id);
      swrCache.invalidate('home_');
      swrCache.invalidate('analytics_');
      triggerSuccessPulse('Balance settled');
      showToast(`Settled up with ${pendingSettle.counterpartyName}.`, 'success');
      setPendingSettle(null);
      fetchLedger();
    } catch {
      showToast('Failed to settle balance.', 'error');
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const result = splitwiseCsv.parse(text);
      setParsedCsv(result);
      const userFirst = (user?.user_metadata?.full_name || '').split(' ')[0].toLowerCase();
      const autoMatch =
        result.people.find((p) => userFirst && p.toLowerCase().includes(userFirst)) ||
        result.people[0];
      setSelectedSelfName(autoMatch);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not parse Splitwise CSV.';
      showToast(msg, 'error');
    } finally {
      if (e.target) e.target.value = '';
    }
  };

  const handleConfirmImport = async () => {
    if (!user || !parsedCsv || !selectedSelfName) return;
    const debts = splitwiseCsv.extractUserDebts(parsedCsv.netBalances, selectedSelfName);
    if (debts.length === 0) {
      showToast('No outstanding balances found for your name in this CSV.', 'default');
      setParsedCsv(null);
      return;
    }
    setIsImporting(true);
    try {
      const migrationSessionId =
        'sw-' + Date.now().toString(36) + Math.random().toString(36).substring(2, 6);
      const myDisplayName = user.user_metadata?.full_name || selectedSelfName;
      const { error: importErr } = await supabase.rpc('import_splitwise_balances', {
        p_session_id: migrationSessionId,
        p_entries: debts.map((d) => ({
          direction: d.direction,
          self_name: myDisplayName,
          counterparty_name: d.counterpartyName,
          amount: d.amount,
        })),
      });
      if (importErr) throw importErr;
      swrCache.invalidate('home_');
      triggerSuccessPulse('Balances imported');
      showToast(`Imported ${debts.length} balances from Splitwise.`, 'success');
      setParsedCsv(null);
      fetchLedger();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to import balances.';
      showToast(msg, 'error');
    } finally {
      setIsImporting(false);
    }
  };

  if (isLoading) {
    return <BrandLoader state="equalizer" label="Balancing ledger..." fullScreen />;
  }

  const previewDebts =
    parsedCsv && selectedSelfName
      ? splitwiseCsv.extractUserDebts(parsedCsv.netBalances, selectedSelfName)
      : [];

  const qrPayeeUpi =
    activeQrRow?.direction === 'owed_to_me'
      ? myUpiId
      : activeQrRow?.counterpartyId
        ? creditorUpiMap[activeQrRow.counterpartyId]
        : null;
  const qrPayeeName =
    activeQrRow?.direction === 'owed_to_me'
      ? activeQrRow.selfName
      : activeQrRow?.counterpartyName || 'Creditor';
  const qrUri =
    activeQrRow && qrPayeeUpi
      ? utils.buildUpiUrl({
          upiId: qrPayeeUpi,
          payeeName: qrPayeeName,
          amount: activeQrRow.netAmount,
          note: 'Ekwly Net Settlement',
        })
      : '';

  return (
    <div className="w-full flex flex-col flex-1 px-4 py-5 md:px-6 bg-transparent pb-28">
      <div className="hidden" aria-hidden="true">
        {myUpiId &&
          netted.netOwedToMe.map((entry) => {
            const exactUri = utils.buildUpiUrl({
              upiId: myUpiId,
              payeeName: entry.selfName || user?.user_metadata?.full_name || 'Host',
              amount: entry.netAmount,
              note: 'Ekwly Net Settlement',
            });
            return (
              <div
                key={entry.counterpartyKey}
                ref={(el) => {
                  nudgeQrRefs.current[entry.counterpartyKey] = el;
                }}
              >
                <QRCode value={exactUri} size={200} />
              </div>
            );
          })}
      </div>

      <ConfirmSheet
        isOpen={Boolean(pendingSettle)}
        onClose={() => setPendingSettle(null)}
        onConfirm={executeSettleUp}
        title="Settle net balance?"
        description={
          pendingSettle
            ? `Mark your consolidated balance of ${utils.formatMoney(pendingSettle.netAmount)} with ${pendingSettle.counterpartyName} as settled?`
            : ''
        }
        confirmLabel="Mark settled"
        variant="success"
      />

      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,text/csv"
        onChange={handleFileUpload}
        className="hidden"
      />

      {/* Compact Editorial Header */}
      <div className="flex items-start justify-between gap-3 mb-5">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-main tracking-tight">Global ledger</h1>
          <p className="text-muted text-xs mt-0.5">Netted balances across all shared bills</p>
        </div>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="h-9 px-3 surface-card hover:border-primary/40 text-main rounded-xl font-semibold text-xs flex items-center gap-1.5 shrink-0 transition-colors"
        >
          <Upload size={14} className="text-primary" /> Import CSV
        </button>
      </div>

      {/* Bilateral KPI Strip */}
      <div className="grid grid-cols-2 gap-3 mb-6">
        <div className="glass-panel rounded-2xl p-4 flex flex-col gap-1">
          <span className="text-xs font-medium text-muted flex items-center gap-1">
            <ArrowDownLeft size={14} className="text-success" /> Owed to you
          </span>
          <span className="text-xl font-bold text-main tabular-nums">
            <AnimatedNumber value={netted.totalOwedToMe} />
          </span>
        </div>
        <div className="glass-panel rounded-2xl p-4 flex flex-col gap-1">
          <span className="text-xs font-medium text-muted flex items-center gap-1">
            <ArrowUpRight size={14} className="text-danger" /> You owe
          </span>
          <span className="text-xl font-bold text-main tabular-nums">
            <AnimatedNumber value={netted.totalIOwe} />
          </span>
        </div>
      </div>

      {/* Owed to You */}
      <section className="mb-6">
        <h2 className="text-xs font-semibold text-muted mb-2.5 px-0.5">
          Owed to you ({netted.netOwedToMe.length})
        </h2>
        <div className="surface-card rounded-2xl divide-y divide-border overflow-hidden">
          {netted.netOwedToMe.length === 0 ? (
            <div className="p-7 text-center text-sm text-muted">No pending incoming payments.</div>
          ) : (
            netted.netOwedToMe.map((entry) => {
              const whatsappUrl = utils.buildWhatsAppReminderUrl({
                debtorName: entry.counterpartyName,
                creditorName: entry.selfName || 'me',
                amount: entry.netAmount,
                upiId: myUpiId,
                isReminder: true,
              });
              return (
                <div key={entry.counterpartyKey} className="flex flex-col p-4 gap-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0">
                        <User size={16} />
                      </div>
                      <div className="flex flex-col min-w-0">
                        <span className="font-semibold text-main text-sm truncate">
                          {entry.counterpartyName}
                        </span>
                        {entry.hasOpposing ? (
                          <span className="text-xs text-muted inline-flex items-center gap-1 tabular-nums">
                            <ArrowLeftRight size={10} className="text-primary" /> Net of +
                            {utils.formatMoney(entry.grossOwedToMe)} / -
                            {utils.formatMoney(entry.grossIOwe)}
                          </span>
                        ) : (
                          <span className="text-xs text-muted">Owes you</span>
                        )}
                      </div>
                    </div>
                    <span className="text-base font-bold text-success tabular-nums shrink-0">
                      +{utils.formatMoney(entry.netAmount)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border/60">
                    {myUpiId && (
                      <button
                        type="button"
                        onClick={() => {
                          utils.haptic('light');
                          setActiveQrRow(entry);
                        }}
                        className="flex-1 min-w-22 h-9 px-3 bg-page hover:bg-subtle text-main border border-border rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <QrCode size={14} className="text-primary" /> Show QR
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        utils.haptic('light');
                        const qrSvg =
                          nudgeQrRefs.current[entry.counterpartyKey]?.querySelector('svg') || null;
                        exportPersonalNudgeImage({
                          debtorName: entry.counterpartyName,
                          creditorName: entry.selfName || user?.user_metadata?.full_name || 'Me',
                          amount: entry.netAmount,
                          venueName: 'Consolidated Net Balance',
                          upiId: myUpiId,
                          qrSvgElement: qrSvg,
                          isReminder: true,
                          whatsappTextUrl: whatsappUrl,
                        });
                      }}
                      className="flex-1 h-9 px-3 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-500 border border-emerald-500/25 rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <MessageCircle size={14} /> Nudge
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingSettle(entry)}
                      className="flex-1 min-w-22 h-9 px-3 bg-primary hover:bg-primary-hover text-white rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <CheckCircle2 size={14} /> Settle
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* You Owe Others */}
      <section>
        <h2 className="text-xs font-semibold text-muted mb-2.5 px-0.5">
          You owe ({netted.netIOwe.length})
        </h2>
        <div className="surface-card rounded-2xl divide-y divide-border overflow-hidden">
          {netted.netIOwe.length === 0 ? (
            <div className="p-7 text-center text-sm text-muted">You are all settled up.</div>
          ) : (
            netted.netIOwe.map((entry) => {
              const creditorUpi = entry.counterpartyId
                ? creditorUpiMap[entry.counterpartyId]
                : undefined;
              const upiLink = creditorUpi
                ? utils.buildUpiUrl({
                    upiId: creditorUpi,
                    payeeName: entry.counterpartyName,
                    amount: entry.netAmount,
                    note: 'Ekwly Net Settlement',
                  })
                : null;
              return (
                <div key={entry.counterpartyKey} className="flex flex-col p-4 gap-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-danger/10 text-danger flex items-center justify-center shrink-0">
                        <User size={16} />
                      </div>
                      <div className="flex flex-col min-w-0">
                        <span className="font-semibold text-main text-sm truncate">
                          {entry.counterpartyName}
                        </span>
                        {entry.hasOpposing ? (
                          <span className="text-xs text-muted inline-flex items-center gap-1 tabular-nums">
                            <ArrowLeftRight size={10} className="text-primary" /> Net of -
                            {utils.formatMoney(entry.grossIOwe)} / +
                            {utils.formatMoney(entry.grossOwedToMe)}
                          </span>
                        ) : (
                          <span className="text-xs text-muted">You owe</span>
                        )}
                      </div>
                    </div>
                    <span className="text-base font-bold text-danger tabular-nums shrink-0">
                      -{utils.formatMoney(entry.netAmount)}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-border/60">
                    {upiLink && (
                      <>
                        <a
                          href={upiLink}
                          onClick={() => utils.haptic('light')}
                          className="flex-1 h-9 px-3 bg-page hover:bg-subtle text-primary border border-border rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Smartphone size={14} /> Pay UPI
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            utils.haptic('light');
                            setActiveQrRow(entry);
                          }}
                          className="h-9 px-3 bg-page hover:bg-subtle text-main border border-border rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5"
                          title="Scan creditor UPI QR"
                        >
                          <QrCode size={14} /> QR
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => setPendingSettle(entry)}
                      className="flex-1 h-9 px-3 bg-primary hover:bg-primary-hover text-white rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <CheckCircle2 size={14} /> Mark paid
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      <BottomSheet
        isOpen={Boolean(activeQrRow)}
        onClose={() => setActiveQrRow(null)}
        title="Net settlement UPI QR"
      >
        {activeQrRow && qrPayeeUpi && (
          <div className="flex flex-col items-center gap-4 pb-4">
            <div className="text-center">
              <p className="text-xs font-medium text-muted">
                {activeQrRow.direction === 'owed_to_me'
                  ? `${activeQrRow.counterpartyName} pays you`
                  : `You pay ${activeQrRow.counterpartyName}`}
              </p>
              <p className="text-3xl font-extrabold text-primary tabular-nums mt-1">
                {utils.formatMoney(activeQrRow.netAmount)}
              </p>
            </div>
            <div className="bg-white p-5 rounded-3xl border border-border">
              <QRCode value={qrUri} size={210} />
            </div>
            <p className="text-xs font-mono font-semibold text-muted">{qrPayeeUpi}</p>
          </div>
        )}
      </BottomSheet>

      <BottomSheet
        isOpen={Boolean(parsedCsv)}
        onClose={() => setParsedCsv(null)}
        title="Import Splitwise CSV"
      >
        {parsedCsv && (
          <div className="flex flex-col gap-4 pb-4">
            <div className="flex items-start gap-3 bg-page border border-border p-3.5 rounded-xl">
              <FileSpreadsheet size={18} className="text-primary shrink-0 mt-0.5" />
              <p className="text-xs text-muted leading-relaxed">
                Select which column in the export represents <strong>you</strong> to import your net
                balances into Ekwly.
              </p>
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-muted">Which member are you?</label>
              <select
                value={selectedSelfName}
                onChange={(e) => setSelectedSelfName(e.target.value)}
                className="w-full h-11 bg-page border border-border rounded-xl px-3 font-medium text-main"
              >
                {parsedCsv.people.map((person) => (
                  <option key={person} value={person}>
                    {person}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold text-muted">
                Detected balances ({previewDebts.length})
              </span>
              {previewDebts.length === 0 ? (
                <div className="p-4 bg-page border border-border rounded-xl text-center text-xs text-muted">
                  No open balances found in this CSV.
                </div>
              ) : (
                <div className="bg-page border border-border rounded-xl divide-y divide-border max-h-48 overflow-y-auto">
                  {previewDebts.map((d, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between px-3.5 py-2.5 text-sm"
                    >
                      <span className="font-medium text-main truncate pr-2">
                        {d.direction === 'owed_to_me'
                          ? `${d.counterpartyName} owes you`
                          : `You owe ${d.counterpartyName}`}
                      </span>
                      <span
                        className={`font-bold tabular-nums shrink-0 ${
                          d.direction === 'owed_to_me' ? 'text-success' : 'text-danger'
                        }`}
                      >
                        {d.direction === 'owed_to_me' ? '+' : '-'}
                        {utils.formatMoney(d.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <button
              type="button"
              disabled={isImporting || previewDebts.length === 0}
              onClick={handleConfirmImport}
              className="w-full h-11 bg-primary hover:bg-primary-hover disabled:opacity-50 text-white font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors"
            >
              {isImporting ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}
              Import {previewDebts.length} balances
            </button>
          </div>
        )}
      </BottomSheet>
    </div>
  );
}
