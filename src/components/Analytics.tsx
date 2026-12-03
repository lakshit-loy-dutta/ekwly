import { useState, useEffect, useCallback, useRef } from 'react';
import { motion } from 'framer-motion';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import {
  Calendar,
  Download,
  FileText,
  Lock,
  PieChart,
  Sparkles,
  Store,
  Tag,
  TrendingUp,
  Users,
  Zap,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { swrCache } from '../lib/swrCache';
import { cacheKeys } from '../lib/cacheKeys';
import { FREE_MONTHLY_AI_SCANS, useUserEntitlement } from '../lib/entitlements';
import {
  EMPTY_INSIGHTS,
  exportInsightsCsv,
  exportInsightsPdf,
  normalizeInsights,
  type InsightsPayload,
  type TimeframeKey,
} from '../lib/insightsExport';
import { utils } from '../lib/utils';
import BrandLoader from './ui/BrandLoader';
import ProUpgradeSheet from './ui/ProUpgradeSheet';
import AnimatedNumber from './ui/AnimatedNumber';

interface Props {
  user: SupabaseUser | null;
  onBack: () => void;
}

export default function Analytics({ user }: Props) {
  const [timeframe, setTimeframe] = useState<TimeframeKey>('all');
  const cacheKey = cacheKeys.insights(user?.id, timeframe);
  const cached = swrCache.get<InsightsPayload>(cacheKey);
  const entitlement = useUserEntitlement(user && !user.is_anonymous ? user.id : null);

  const [insights, setInsights] = useState<InsightsPayload>(cached || EMPTY_INSIGHTS);
  const [isLoading, setIsLoading] = useState(!cached);
  const [showUpgradeSheet, setShowUpgradeSheet] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const fetchSeqRef = useRef(0);

  const fetchInsights = useCallback(async () => {
    const seq = ++fetchSeqRef.current;
    if (!user || user.is_anonymous) {
      if (seq === fetchSeqRef.current) setIsLoading(false);
      return;
    }
    const pDays = timeframe === '30d' ? 30 : timeframe === '90d' ? 90 : null;
    const { data, error } = await supabase.rpc('get_personal_insights', { p_days: pDays });
    if (seq !== fetchSeqRef.current) return;
    if (!error && data) {
      const normalized = normalizeInsights(data);
      setInsights(normalized);
      swrCache.set(cacheKey, normalized);
    }
    setIsLoading(false);
  }, [user, timeframe, cacheKey]);

  useEffect(() => {
    const existing = swrCache.get<InsightsPayload>(cacheKey);
    if (existing) {
      setInsights(existing);
      setIsLoading(false);
    } else {
      setIsLoading(true);
    }
    void fetchInsights();
    return () => {
      fetchSeqRef.current += 1;
    };
  }, [cacheKey, fetchInsights]);

  const handleExportCsv = async () => {
    utils.haptic('light');
    await exportInsightsCsv(insights, timeframe);
  };

  const handleExportPdfStatement = async () => {
    setIsExportingPdf(true);
    utils.haptic('medium');
    try {
      await exportInsightsPdf(insights, timeframe);
    } finally {
      setIsExportingPdf(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex h-full flex-1 items-center justify-center p-12">
        <BrandLoader state="equalizer" fullScreen label="Analyzing spend..." />
      </div>
    );
  }

  const maxMonthly = Math.max(...insights.monthly_trend.map((m) => m.total), 1);
  const maxVenueSpend = Math.max(...insights.top_venues.map((v) => v.total_spent), 1);
  const maxDebtor = Math.max(...insights.top_debtors.map((d) => d.total_owed), 1);
  const totalAudited = Math.max(
    insights.category_audit.food_base +
      insights.category_audit.liquor_high_tax_base +
      insights.category_audit.taxes_and_sc,
    1
  );
  const weekendTotal = Math.max(
    insights.spending_rhythm.weekend_spend + insights.spending_rhythm.weekday_spend,
    1
  );
  const weekendPct = Math.round((insights.spending_rhythm.weekend_spend / weekendTotal) * 100);
  const weekdayPct = 100 - weekendPct;

  return (
    <div className="w-full flex flex-col flex-1 px-4 py-5 md:px-6 bg-transparent pb-32">
      <ProUpgradeSheet
        isOpen={showUpgradeSheet}
        onClose={() => setShowUpgradeSheet(false)}
        userId={user?.id}
        userEmail={user?.email}
        userName={user?.user_metadata?.full_name}
        onActivated={() => {
          entitlement.refresh();
          void fetchInsights();
        }}
      />

      {/* Editorial Header + Compact Scan Quota Pill */}
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-main tracking-tight">Insights</h1>
            {entitlement.isPro && (
              <span className="px-2 py-0.5 text-[0.65rem] font-bold bg-amber-500/15 text-amber-500 border border-amber-500/30 rounded-full">
                Pro
              </span>
            )}
          </div>
          <p className="text-muted text-xs mt-0.5">
            Personal spend trends, tax audits &amp; venues
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            utils.haptic('light');
            if (!entitlement.isPro) setShowUpgradeSheet(true);
          }}
          className="h-8 px-2.5 surface-card rounded-xl text-xs font-semibold flex items-center gap-1.5 shrink-0 text-main"
          title="AI Magic Scan quota"
        >
          <Sparkles size={13} className="text-primary" />
          <span className="tabular-nums">
            {entitlement.isPro
              ? 'Pro scans'
              : `${entitlement.scansRemaining}/${FREE_MONTHLY_AI_SCANS} scans`}
          </span>
        </button>
      </div>

      {/* Timeframe Switcher (30D | 90D | All) */}
      <div className="surface-card rounded-2xl p-1 grid grid-cols-3 gap-1 relative mb-4">
        {(
          [
            { id: '30d', label: 'Last 30 days' },
            { id: '90d', label: 'Last 90 days' },
            { id: 'all', label: 'All time' },
          ] as const
        ).map((tab) => {
          const isActive = timeframe === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                utils.haptic('light');
                setTimeframe(tab.id);
              }}
              className={`relative z-10 py-2 rounded-xl text-xs font-semibold transition-colors ${
                isActive ? 'text-white' : 'text-muted hover:text-main'
              }`}
            >
              {isActive && (
                <motion.div
                  layoutId="ekwly-insights-tf"
                  transition={{ type: 'spring', stiffness: 500, damping: 34, mass: 0.8 }}
                  className="absolute inset-0 bg-primary rounded-xl -z-10"
                />
              )}
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* FREE SECTION 1: 3-Stat Overview Strip */}
      <div className="grid grid-cols-3 gap-2.5 mb-5">
        <div className="surface-card rounded-2xl p-3.5 flex flex-col gap-1">
          <span className="text-[0.7rem] font-medium text-muted">Total spend</span>
          <span className="text-base sm:text-lg font-extrabold text-main tabular-nums leading-tight">
            <AnimatedNumber value={insights.total_spend} />
          </span>
        </div>
        <div className="surface-card rounded-2xl p-3.5 flex flex-col gap-1">
          <span className="text-[0.7rem] font-medium text-muted">Avg / bill</span>
          <span className="text-base sm:text-lg font-extrabold text-primary tabular-nums leading-tight">
            <AnimatedNumber value={insights.avg_per_bill} />
          </span>
        </div>
        <div className="surface-card rounded-2xl p-3.5 flex flex-col gap-1">
          <span className="text-[0.7rem] font-medium text-muted">Bills &amp; plans</span>
          <span className="text-base sm:text-lg font-extrabold text-main tabular-nums leading-tight">
            {insights.bill_count}
          </span>
          <span className="text-[0.62rem] text-muted tabular-nums truncate">
            {insights.hangouts_count + insights.vacations_count} groups
          </span>
        </div>
      </div>

      {/* FREE SECTION 2: 6-Month Spend Trend */}
      {insights.monthly_trend.length > 0 && (
        <div className="surface-card rounded-2xl p-4 mb-5 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold text-muted flex items-center gap-1.5">
              <TrendingUp size={14} className="text-primary" /> 6-month spend trend
            </h2>
            <span className="text-[0.7rem] text-muted">Your settled share</span>
          </div>
          <div className="grid grid-cols-6 gap-2 items-end h-32 pt-4">
            {insights.monthly_trend.map((pt, idx) => {
              const ratio = pt.total > 0 ? Math.max(0.12, pt.total / maxMonthly) : 0.04;
              const isCurrent = idx === insights.monthly_trend.length - 1;
              return (
                <div
                  key={pt.month_key}
                  className="flex flex-col items-center gap-1.5 h-full justify-end"
                >
                  <span className="text-[0.62rem] font-mono text-muted tabular-nums">
                    {pt.total > 0 ? `₹${Math.round(pt.total / 100) / 10}k` : '—'}
                  </span>
                  <div className="w-full max-w-8 flex-1 bg-page rounded-lg overflow-hidden flex items-end">
                    <motion.div
                      initial={{ scaleY: 0 }}
                      animate={{ scaleY: ratio }}
                      transition={{ duration: 0.45, delay: idx * 0.04 }}
                      className={`w-full h-full origin-bottom rounded-lg ${
                        isCurrent ? 'bg-primary' : 'bg-primary/45'
                      }`}
                    />
                  </div>
                  <span
                    className={`text-[0.68rem] font-semibold ${
                      isCurrent ? 'text-primary' : 'text-muted'
                    }`}
                  >
                    {pt.month_label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* FREE SECTION 3: Top Companions */}
      <div className="surface-card rounded-2xl p-4 mb-6 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold text-muted flex items-center gap-1.5">
            <Users size={14} className="text-primary" /> Top companions
          </h2>
          <span className="text-[0.7rem] text-muted">Most shared bills</span>
        </div>
        {insights.top_companions.length === 0 ? (
          <p className="text-xs text-muted py-3 text-center">
            Split bills with friends to see your favorite dining companions here.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {insights.top_companions.map((c, idx) => (
              <div
                key={`${c.name}-${idx}`}
                className="px-3 py-1.5 rounded-xl bg-page border border-border flex items-center gap-2 text-xs"
              >
                <span className="font-semibold text-main">{c.name}</span>
                <span className="px-1.5 py-0.5 rounded-md bg-primary/12 text-primary font-bold text-[0.68rem] tabular-nums">
                  {c.shared_bills}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* PRO INTELLIGENCE SUITE */}
      {!entitlement.isPro ? (
        <div className="glass-panel border-primary/30 rounded-3xl p-5 flex flex-col gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-primary/14 text-primary flex items-center justify-center shrink-0">
              <Lock size={19} />
            </div>
            <div className="flex flex-col gap-0.5">
              <h2 className="text-base font-bold text-main">Pro spend intelligence</h2>
              <p className="text-xs text-muted leading-relaxed">
                Go beyond totals with exact tax overhead, coupon savings, venue surcharges, and
                reimbursement-ready statements.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            {[
              {
                icon: PieChart,
                title: 'Personal tax & category audit',
                desc: 'Your exact Food vs. Drinks vs. GST/VAT/S.C. share across hosted & joined bills.',
              },
              {
                icon: Tag,
                title: 'Discounts & coupons tracker',
                desc: 'Total rupees saved across Happy Hour, pre-tax offers, and dining app coupons.',
              },
              {
                icon: Store,
                title: 'Venue surcharge intelligence',
                desc: 'Avg spend per visit plus effective tax & service charge overhead % per spot.',
              },
              {
                icon: FileText,
                title: 'PDF & CSV spend statements',
                desc: 'Export clean monthly summaries for personal budgeting or reimbursements.',
              },
            ].map((perk) => {
              const Icon = perk.icon;
              return (
                <div
                  key={perk.title}
                  className="bg-page/75 border border-border rounded-2xl p-3 flex items-start gap-2.5"
                >
                  <Icon size={15} className="text-primary shrink-0 mt-0.5" />
                  <div className="flex flex-col gap-0.5">
                    <span className="font-semibold text-main">{perk.title}</span>
                    <span className="text-[0.7rem] text-muted leading-snug">{perk.desc}</span>
                  </div>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => {
              utils.haptic('medium');
              setShowUpgradeSheet(true);
            }}
            className="w-full h-11 bg-primary hover:bg-primary-hover text-white rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
          >
            <Zap size={15} /> Unlock Ekwly Pro — starting at ₹49
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {/* Pro Export Bar */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={isExportingPdf}
              onClick={() => void handleExportPdfStatement()}
              className="h-10 surface-card hover:border-primary/40 text-main rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60"
            >
              <FileText size={14} className="text-primary" />
              {isExportingPdf ? 'Preparing PDF...' : 'PDF Statement'}
            </button>
            <button
              type="button"
              onClick={() => void handleExportCsv()}
              className="h-10 surface-card hover:border-primary/40 text-main rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
            >
              <Download size={14} className="text-primary" /> Export CSV
            </button>
          </div>

          {/* PRO 1: Savings & Discounts Tracker */}
          <div className="glass-panel border-emerald-500/30 rounded-2xl p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted flex items-center gap-1.5">
                <Tag size={14} className="text-emerald-500" /> Discounts &amp; coupons saved
              </span>
              <span className="text-lg font-extrabold text-emerald-500 tabular-nums">
                {utils.formatMoney(insights.savings_summary.total_saved)}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs pt-2 border-t border-border/60">
              <div className="flex flex-col">
                <span className="text-[0.68rem] text-muted">Item offers</span>
                <span className="font-bold text-main tabular-nums">
                  {utils.formatMoney(insights.savings_summary.item_discounts)}
                </span>
              </div>
              <div className="flex flex-col">
                <span className="text-[0.68rem] text-muted">Pre-tax</span>
                <span className="font-bold text-main tabular-nums">
                  {utils.formatMoney(insights.savings_summary.pre_tax_discounts)}
                </span>
              </div>
              <div className="flex flex-col">
                <span className="text-[0.68rem] text-muted">App coupons</span>
                <span className="font-bold text-main tabular-nums">
                  {utils.formatMoney(insights.savings_summary.post_tax_discounts)}
                </span>
              </div>
            </div>
          </div>

          {/* PRO 2: Personal Tax, S.C. & Category Audit */}
          <div className="surface-card rounded-2xl p-4 flex flex-col gap-4">
            <h2 className="text-xs font-semibold text-muted flex items-center gap-1.5">
              <PieChart size={14} className="text-primary" /> Personal tax &amp; category audit
            </h2>
            {[
              {
                label: 'Food & dining (≤5% GST)',
                val: insights.category_audit.food_base,
                color: 'bg-primary',
              },
              {
                label: 'Drinks & high-tax items (>5%)',
                val: insights.category_audit.liquor_high_tax_base,
                color: 'bg-amber-500',
              },
              {
                label: 'GST, VAT & service charges paid',
                val: insights.category_audit.taxes_and_sc,
                color: 'bg-rose-500',
              },
            ].map((row, idx) => {
              const pct = Math.round((row.val / totalAudited) * 100);
              return (
                <div key={row.label} className="flex flex-col gap-1.5">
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

          {/* PRO 3: Spending Rhythm (GPU scaleX Bar + Mode Split) */}
          <div className="surface-card rounded-2xl p-4 flex flex-col gap-3.5">
            <h2 className="text-xs font-semibold text-muted flex items-center gap-1.5">
              <Calendar size={14} className="text-primary" /> Spending rhythm
            </h2>
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs gap-2">
                <span className="font-medium text-main truncate">
                  Weekdays ({weekdayPct}%) ·{' '}
                  {utils.formatMoney(insights.spending_rhythm.weekday_spend)}
                </span>
                <span className="font-medium text-primary truncate">
                  Weekends ({weekendPct}%) ·{' '}
                  {utils.formatMoney(insights.spending_rhythm.weekend_spend)}
                </span>
              </div>
              <div className="w-full h-2.5 bg-primary rounded-full overflow-hidden">
                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: Math.min(1, Math.max(0, weekdayPct / 100)) }}
                  transition={{ duration: 0.45 }}
                  className="w-full h-full bg-main/60 origin-left"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-border/60 text-xs">
              <div className="bg-page rounded-xl p-2.5 flex flex-col gap-0.5">
                <span className="text-[0.68rem] text-muted">Bills</span>
                <span className="font-bold text-main tabular-nums">
                  {utils.formatMoney(insights.spending_rhythm.bills_spend)}
                </span>
              </div>
              <div className="bg-page rounded-xl p-2.5 flex flex-col gap-0.5">
                <span className="text-[0.68rem] text-muted">Hangouts</span>
                <span className="font-bold text-main tabular-nums">
                  {utils.formatMoney(insights.spending_rhythm.hangouts_spend)}
                </span>
              </div>
              <div className="bg-page rounded-xl p-2.5 flex flex-col gap-0.5">
                <span className="text-[0.68rem] text-muted">Vacations</span>
                <span className="font-bold text-main tabular-nums">
                  {utils.formatMoney(insights.spending_rhythm.vacations_spend)}
                </span>
              </div>
            </div>
          </div>

          {/* PRO 4: Venue Surcharge Intelligence */}
          <div className="surface-card rounded-2xl p-4 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-muted flex items-center gap-1.5">
                <Store size={14} className="text-primary" /> Venue surcharge intelligence
              </h2>
              <span className="text-[0.7rem] text-muted">Spend &amp; tax/S.C. %</span>
            </div>
            {insights.top_venues.length === 0 ? (
              <p className="text-xs text-muted py-4 text-center">
                Lock a few bills to unlock per-venue spend and tax overhead insights.
              </p>
            ) : (
              <div className="flex flex-col gap-3.5">
                {insights.top_venues.map((v, idx) => {
                  const pct = Math.max((v.total_spent / maxVenueSpend) * 100, 6);
                  return (
                    <div key={v.venue_name} className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                        <div className="flex flex-col min-w-0">
                          <span className="font-semibold text-main truncate">{v.venue_name}</span>
                          <span className="text-[0.68rem] text-muted tabular-nums">
                            {v.visits} {v.visits === 1 ? 'visit' : 'visits'} · Avg{' '}
                            {utils.formatMoney(v.avg_spent)}
                            {v.overhead_pct > 0 ? ` · +${v.overhead_pct}% tax/S.C.` : ''}
                          </span>
                        </div>
                        <span className="font-bold text-main tabular-nums shrink-0">
                          {utils.formatMoney(v.total_spent)}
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

          {/* PRO 5: Top Outstanding Balances */}
          {insights.top_debtors.length > 0 && (
            <div className="surface-card rounded-2xl p-4 flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold text-muted flex items-center gap-1.5">
                  <Users size={14} className="text-success" /> Top pending receivables
                </h2>
                <span className="text-[0.7rem] text-muted">Unsettled</span>
              </div>
              <div className="flex flex-col gap-3">
                {insights.top_debtors.map((d, idx) => {
                  const pct = Math.max((d.total_owed / maxDebtor) * 100, 6);
                  return (
                    <div key={d.debtor_name} className="flex flex-col gap-1.5">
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
            </div>
          )}
        </div>
      )}
    </div>
  );
}
