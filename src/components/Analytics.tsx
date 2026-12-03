import { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import {
  CheckCircle2,
  Download,
  Lock,
  PieChart,
  Sparkles,
  Store,
  TrendingUp,
  Users,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { swrCache } from '../lib/swrCache';
import { FREE_MONTHLY_AI_SCANS, useUserEntitlement } from '../lib/entitlements';
import { exportOrShareBlob } from '../lib/fileExport';
import { utils } from '../lib/utils';
import BrandLoader from './ui/BrandLoader';
import ProUpgradeSheet from './ui/ProUpgradeSheet';

interface VenueStat {
  venue_name: string;
  visits: number;
  total_spent: number;
}

interface DebtorStat {
  debtor_name: string;
  total_owed: number;
}

interface CategoryAuditStat {
  foodBase: number;
  liquorAndHighTaxBase: number;
  taxesAndSc: number;
}

interface CachedAnalyticsData {
  venueStats: VenueStat[];
  topDebtors: DebtorStat[];
  totalSettledSpend: number;
  totalSessionsHosted: number;
  categoryAudit: CategoryAuditStat;
}

interface CategoryAuditRpcRow {
  total_sessions_hosted: number | null;
  food_base: number | string | null;
  liquor_high_tax_base: number | string | null;
  taxes_and_sc: number | string | null;
}

interface Props {
  user: SupabaseUser | null;
  onBack: () => void;
}

export default function Analytics({ user }: Props) {
  const cacheKey = `analytics_${user?.id || 'guest'}`;
  const cached = swrCache.get<CachedAnalyticsData>(cacheKey);
  const entitlement = useUserEntitlement(user && !user.is_anonymous ? user.id : null);

  const [isLoading, setIsLoading] = useState(!cached);
  const [showUpgradeSheet, setShowUpgradeSheet] = useState(false);
  const [venueStats, setVenueStats] = useState<VenueStat[]>(cached?.venueStats || []);
  const [topDebtors, setTopDebtors] = useState<DebtorStat[]>(cached?.topDebtors || []);
  const [totalSettledSpend, setTotalSettledSpend] = useState(cached?.totalSettledSpend || 0);
  const [totalSessionsHosted, setTotalSessionsHosted] = useState(cached?.totalSessionsHosted || 0);
  const [categoryAudit, setCategoryAudit] = useState<CategoryAuditStat>(
    cached?.categoryAudit || { foodBase: 0, liquorAndHighTaxBase: 0, taxesAndSc: 0 }
  );

  const fetchAnalytics = useCallback(async () => {
    if (!user || user.is_anonymous) {
      setIsLoading(false);
      return;
    }

    const [venueRes, creditorRes, auditRes] = await Promise.all([
      supabase
        .from('personal_analytics')
        .select('venue_name, visits, total_spent')
        .eq('user_id', user.id)
        .order('total_spent', { ascending: false })
        .limit(6),
      supabase
        .from('global_ledger')
        .select('debtor_name, total_owed')
        .eq('creditor_id', user.id)
        .order('total_owed', { ascending: false })
        .limit(5),
      supabase.rpc('get_personal_category_audit'),
    ]);

    const mappedVenues: VenueStat[] = (
      (venueRes.data || []) as {
        venue_name: string | null;
        visits: number | string | null;
        total_spent: number | string | null;
      }[]
    ).map((v) => ({
      venue_name: v.venue_name || 'Unnamed venue',
      visits: Number(v.visits || 1),
      total_spent: Number(v.total_spent || 0),
    }));

    const nextSettledSpend = mappedVenues.reduce((acc, row) => acc + row.total_spent, 0);

    const mappedDebtors: DebtorStat[] = (
      (creditorRes.data || []) as {
        debtor_name: string | null;
        total_owed: number | string | null;
      }[]
    ).map((d) => ({
      debtor_name: d.debtor_name || 'Guest',
      total_owed: Number(d.total_owed || 0),
    }));

    const auditRow = (
      Array.isArray(auditRes.data) ? auditRes.data[0] : auditRes.data
    ) as CategoryAuditRpcRow | null;
    const nextHosted = Number(auditRow?.total_sessions_hosted || 0);

    const nextCategoryAudit: CategoryAuditStat = {
      foodBase: utils.round2(Number(auditRow?.food_base || 0)),
      liquorAndHighTaxBase: utils.round2(Number(auditRow?.liquor_high_tax_base || 0)),
      taxesAndSc: utils.round2(Number(auditRow?.taxes_and_sc || 0)),
    };

    setVenueStats(mappedVenues);
    setTotalSettledSpend(nextSettledSpend);
    setTopDebtors(mappedDebtors);
    setTotalSessionsHosted(nextHosted);
    setCategoryAudit(nextCategoryAudit);

    swrCache.set<CachedAnalyticsData>(cacheKey, {
      venueStats: mappedVenues,
      topDebtors: mappedDebtors,
      totalSettledSpend: nextSettledSpend,
      totalSessionsHosted: nextHosted,
      categoryAudit: nextCategoryAudit,
    });
    setIsLoading(false);
  }, [user, cacheKey]);

  useEffect(() => {
    fetchAnalytics();
  }, [fetchAnalytics]);

  const handleExportCsv = async () => {
    utils.haptic('light');
    const lines = [
      'Category / Venue,Metric,Amount (INR)',
      `Category Audit,Food & Regular Dining Base,${categoryAudit.foodBase.toFixed(2)}`,
      `Category Audit,Liquor / Bar & High-Tax Items,${categoryAudit.liquorAndHighTaxBase.toFixed(2)}`,
      `Category Audit,GST / VAT & Service Charges Paid,${categoryAudit.taxesAndSc.toFixed(2)}`,
      ...venueStats.map(
        (v) =>
          `"${v.venue_name.replace(/"/g, '""')}",${v.visits} visits,${v.total_spent.toFixed(2)}`
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    await exportOrShareBlob({
      blob,
      fileName: `Ekwly_Analytics_${new Date().toISOString().slice(0, 10)}.csv`,
      mimeType: 'text/csv',
      mode: 'download',
      downloadToast: 'Analytics CSV downloaded.',
    });
  };

  if (isLoading) {
    return (
      <div className="flex h-full flex-1 items-center justify-center p-12">
        <BrandLoader state="equalizer" fullScreen label="Analyzing spend..." />
      </div>
    );
  }

  const maxVenueSpend = Math.max(...venueStats.map((v) => v.total_spent), 1);
  const maxDebtorAmount = Math.max(...topDebtors.map((d) => d.total_owed), 1);
  const totalAuditedSpend = Math.max(
    categoryAudit.foodBase + categoryAudit.liquorAndHighTaxBase + categoryAudit.taxesAndSc,
    1
  );

  return (
    <div className="w-full flex flex-col flex-1 px-4 py-5 md:px-6 bg-transparent pb-28">
      <ProUpgradeSheet
        isOpen={showUpgradeSheet}
        onClose={() => setShowUpgradeSheet(false)}
        userId={user?.id}
        userEmail={user?.email}
        userName={user?.user_metadata?.full_name}
        onActivated={() => {
          entitlement.refresh();
          fetchAnalytics();
        }}
      />

      {/* Compact Editorial Header */}
      <div className="flex items-start justify-between gap-3 mb-5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-main tracking-tight">Insights</h1>
            {entitlement.isPro && (
              <span className="px-2 py-0.5 text-[0.65rem] font-bold bg-amber-500/15 text-amber-500 border border-amber-500/30 rounded-full">
                Pro
              </span>
            )}
          </div>
          <p className="text-muted text-xs mt-0.5">Dining spend, tax breakdown, and top venues</p>
        </div>

        {entitlement.isPro && (
          <button
            type="button"
            onClick={handleExportCsv}
            className="h-9 px-3 surface-card hover:border-primary/40 text-main rounded-xl font-semibold text-xs flex items-center gap-1.5 shrink-0 transition-colors"
          >
            <Download size={14} className="text-primary" /> Export CSV
          </button>
        )}
      </div>

      {/* AI Magic Scan Quota */}
      <div className="glass-panel rounded-2xl p-4 mb-4 flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Sparkles size={15} className="text-primary" />
            <span className="text-xs font-semibold text-main">AI Magic Scan quota</span>
          </div>
          <span className="text-xs font-bold text-primary tabular-nums">
            {entitlement.isPro
              ? 'Unlimited (Pro)'
              : `${Math.min(entitlement.scansUsed, FREE_MONTHLY_AI_SCANS)} / ${FREE_MONTHLY_AI_SCANS} used`}
          </span>
        </div>
        <div className="w-full h-2 bg-page rounded-full overflow-hidden border border-border">
          <div
            className="h-full w-full bg-primary origin-left transition-transform duration-500 ease-out"
            style={{
              transform: `scaleX(${
                entitlement.isPro ? 1 : Math.min(entitlement.scansUsed / FREE_MONTHLY_AI_SCANS, 1)
              })`,
            }}
          />
        </div>
        {entitlement.isPro && entitlement.proExpiresAt && (
          <p className="text-xs text-muted">
            Active through{' '}
            <strong className="text-main">
              {new Date(entitlement.proExpiresAt).toLocaleDateString()}
            </strong>
          </p>
        )}
      </div>

      {/* KPI Summary Grid */}
      <div className="grid grid-cols-2 gap-3 mb-5">
        <div className="glass-panel rounded-2xl p-4 flex flex-col gap-1">
          <span className="text-xs font-medium text-muted flex items-center gap-1.5">
            <TrendingUp size={14} className="text-primary" /> Settled spend
          </span>
          <span className="text-xl font-bold text-main tabular-nums">
            {utils.formatMoney(totalSettledSpend)}
          </span>
        </div>
        <div className="glass-panel rounded-2xl p-4 flex flex-col gap-1">
          <span className="text-xs font-medium text-muted flex items-center gap-1.5">
            <Store size={14} className="text-success" /> Rooms hosted
          </span>
          <span className="text-xl font-bold text-main tabular-nums">{totalSessionsHosted}</span>
        </div>
      </div>

      {!entitlement.isPro ? (
        <div className="surface-card rounded-2xl p-6 text-center flex flex-col items-center">
          <div className="w-11 h-11 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mb-3.5">
            <Lock size={20} />
          </div>
          <h2 className="text-base font-bold text-main mb-1">Unlock dining &amp; tax analytics</h2>
          <p className="text-xs text-muted mb-5 max-w-xs leading-relaxed">
            Start with a ₹49 7-day Trip Pass or Ekwly Pro for food vs. liquor tax audits, top
            venues, and unlimited AI receipt scans.
          </p>
          <ul className="flex flex-col gap-2 text-left w-full bg-page border border-border rounded-xl p-4 mb-5">
            <li className="flex items-center gap-2 text-xs font-medium text-main">
              <CheckCircle2 size={15} className="text-success shrink-0" /> Food vs. liquor vs. tax
              &amp; S.C. spend audit
            </li>
            <li className="flex items-center gap-2 text-xs font-medium text-main">
              <CheckCircle2 size={15} className="text-success shrink-0" /> Top dining venues &amp;
              debtor breakdown
            </li>
            <li className="flex items-center gap-2 text-xs font-medium text-main">
              <CheckCircle2 size={15} className="text-success shrink-0" /> Unlimited AI Magic Scans
              &amp; CSV export
            </li>
          </ul>
          <button
            type="button"
            onClick={() => {
              utils.haptic('medium');
              setShowUpgradeSheet(true);
            }}
            className="w-full h-11 bg-primary hover:bg-primary-hover text-white rounded-xl font-semibold text-sm transition-colors"
          >
            View plans — starting at ₹49
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {/* Category Spend & Tax Audit */}
          <div className="surface-card rounded-2xl p-4 flex flex-col gap-4">
            <h2 className="text-xs font-semibold text-muted flex items-center gap-1.5">
              <PieChart size={14} className="text-primary" /> Category &amp; tax audit
            </h2>
            {[
              {
                label: 'Food & dining (≤5% GST)',
                val: categoryAudit.foodBase,
                color: 'bg-primary',
              },
              {
                label: 'Liquor & high-tax items (>5%)',
                val: categoryAudit.liquorAndHighTaxBase,
                color: 'bg-amber-500',
              },
              {
                label: 'Total GST, VAT & service charges',
                val: categoryAudit.taxesAndSc,
                color: 'bg-rose-500',
              },
            ].map((row, idx) => {
              const pct = Math.round((row.val / totalAuditedSpend) * 100);
              return (
                <div key={idx} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-xs sm:text-sm">
                    <span className="font-medium text-main truncate pr-2">{row.label}</span>
                    <span className="font-semibold text-main tabular-nums shrink-0">
                      {utils.formatMoney(row.val)}{' '}
                      <span className="text-xs text-muted font-normal">({pct}%)</span>
                    </span>
                  </div>
                  <div className="w-full h-2 bg-page rounded-full overflow-hidden">
                    <motion.div
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: Math.max(pct, 4) / 100 }}
                      transition={{ duration: 0.45, delay: idx * 0.05 }}
                      className={`h-full w-full origin-left rounded-full ${row.color}`}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Top Venues */}
          <div className="surface-card rounded-2xl p-4 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-muted flex items-center gap-1.5">
                <Store size={14} className="text-primary" /> Top dining venues
              </h2>
              <span className="text-xs text-muted">Settled spend</span>
            </div>
            {venueStats.length === 0 ? (
              <p className="text-xs text-muted py-4 text-center">
                Complete and settle a session to see your venue breakdown.
              </p>
            ) : (
              <div className="flex flex-col gap-3.5">
                {venueStats.map((v, idx) => {
                  const pct = Math.max((v.total_spent / maxVenueSpend) * 100, 6);
                  return (
                    <div key={idx} className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between text-xs sm:text-sm">
                        <span className="font-medium text-main truncate pr-2">{v.venue_name}</span>
                        <span className="font-semibold text-main tabular-nums shrink-0">
                          {utils.formatMoney(v.total_spent)}{' '}
                          <span className="text-xs text-muted font-normal">
                            ({v.visits} {v.visits === 1 ? 'visit' : 'visits'})
                          </span>
                        </span>
                      </div>
                      <div className="w-full h-2 bg-page rounded-full overflow-hidden">
                        <motion.div
                          initial={{ scaleX: 0 }}
                          animate={{ scaleX: pct / 100 }}
                          transition={{ duration: 0.45, delay: idx * 0.05 }}
                          className="h-full w-full origin-left bg-primary rounded-full"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Outstanding Debtors */}
          <div className="surface-card rounded-2xl p-4 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-muted flex items-center gap-1.5">
                <Users size={14} className="text-success" /> Top outstanding balances
              </h2>
              <span className="text-xs text-muted">Unsettled</span>
            </div>
            {topDebtors.length === 0 ? (
              <p className="text-xs text-muted py-4 text-center">
                Everyone has settled up with you.
              </p>
            ) : (
              <div className="flex flex-col gap-3.5">
                {topDebtors.map((d, idx) => {
                  const pct = Math.max((d.total_owed / maxDebtorAmount) * 100, 6);
                  return (
                    <div key={idx} className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between text-xs sm:text-sm">
                        <span className="font-medium text-main truncate pr-2">{d.debtor_name}</span>
                        <span className="font-semibold text-success tabular-nums shrink-0">
                          +{utils.formatMoney(d.total_owed)}
                        </span>
                      </div>
                      <div className="w-full h-2 bg-page rounded-full overflow-hidden">
                        <motion.div
                          initial={{ scaleX: 0 }}
                          animate={{ scaleX: pct / 100 }}
                          transition={{ duration: 0.45, delay: idx * 0.05 }}
                          className="h-full w-full origin-left bg-success rounded-full"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
