import { useState, useEffect, useCallback } from 'react';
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
import { FREE_MONTHLY_AI_SCANS, useUserEntitlement } from '../lib/entitlements';
import { exportOrShareBlob } from '../lib/fileExport';
import { renderBrandWordmarkPngDataUrl } from '../lib/brandCanvas';
import { showToast, utils } from '../lib/utils';
import BrandLoader from './ui/BrandLoader';
import ProUpgradeSheet from './ui/ProUpgradeSheet';
import AnimatedNumber from './ui/AnimatedNumber';

type TimeframeKey = '30d' | '90d' | 'all';

interface MonthlyPoint {
  month_key: string;
  month_label: string;
  total: number;
  count: number;
}

interface VenueInsight {
  venue_name: string;
  visits: number;
  total_spent: number;
  avg_spent: number;
  overhead_pct: number;
}

interface CompanionInsight {
  name: string;
  user_id: string | null;
  shared_bills: number;
}

interface DebtorInsight {
  debtor_name: string;
  total_owed: number;
}

interface InsightsPayload {
  total_spend: number;
  bill_count: number;
  avg_per_bill: number;
  sessions_hosted: number;
  hangouts_count: number;
  vacations_count: number;
  category_audit: {
    food_base: number;
    liquor_high_tax_base: number;
    taxes_and_sc: number;
  };
  savings_summary: {
    item_discounts: number;
    pre_tax_discounts: number;
    post_tax_discounts: number;
    total_saved: number;
  };
  spending_rhythm: {
    weekend_spend: number;
    weekday_spend: number;
    weekend_count: number;
    weekday_count: number;
    bills_spend: number;
    hangouts_spend: number;
    vacations_spend: number;
  };
  monthly_trend: MonthlyPoint[];
  top_venues: VenueInsight[];
  top_companions: CompanionInsight[];
  top_debtors: DebtorInsight[];
}

const EMPTY_INSIGHTS: InsightsPayload = {
  total_spend: 0,
  bill_count: 0,
  avg_per_bill: 0,
  sessions_hosted: 0,
  hangouts_count: 0,
  vacations_count: 0,
  category_audit: { food_base: 0, liquor_high_tax_base: 0, taxes_and_sc: 0 },
  savings_summary: {
    item_discounts: 0,
    pre_tax_discounts: 0,
    post_tax_discounts: 0,
    total_saved: 0,
  },
  spending_rhythm: {
    weekend_spend: 0,
    weekday_spend: 0,
    weekend_count: 0,
    weekday_count: 0,
    bills_spend: 0,
    hangouts_spend: 0,
    vacations_spend: 0,
  },
  monthly_trend: [],
  top_venues: [],
  top_companions: [],
  top_debtors: [],
};

interface Props {
  user: SupabaseUser | null;
  onBack: () => void;
}

function normalizeInsights(raw: unknown): InsightsPayload {
  if (!raw || typeof raw !== 'object') return EMPTY_INSIGHTS;
  const r = raw as Partial<InsightsPayload>;
  return {
    total_spend: Number(r.total_spend || 0),
    bill_count: Number(r.bill_count || 0),
    avg_per_bill: Number(r.avg_per_bill || 0),
    sessions_hosted: Number(r.sessions_hosted || 0),
    hangouts_count: Number(r.hangouts_count || 0),
    vacations_count: Number(r.vacations_count || 0),
    category_audit: {
      food_base: Number(r.category_audit?.food_base || 0),
      liquor_high_tax_base: Number(r.category_audit?.liquor_high_tax_base || 0),
      taxes_and_sc: Number(r.category_audit?.taxes_and_sc || 0),
    },
    savings_summary: {
      item_discounts: Number(r.savings_summary?.item_discounts || 0),
      pre_tax_discounts: Number(r.savings_summary?.pre_tax_discounts || 0),
      post_tax_discounts: Number(r.savings_summary?.post_tax_discounts || 0),
      total_saved: Number(r.savings_summary?.total_saved || 0),
    },
    spending_rhythm: {
      weekend_spend: Number(r.spending_rhythm?.weekend_spend || 0),
      weekday_spend: Number(r.spending_rhythm?.weekday_spend || 0),
      weekend_count: Number(r.spending_rhythm?.weekend_count || 0),
      weekday_count: Number(r.spending_rhythm?.weekday_count || 0),
      bills_spend: Number(r.spending_rhythm?.bills_spend || 0),
      hangouts_spend: Number(r.spending_rhythm?.hangouts_spend || 0),
      vacations_spend: Number(r.spending_rhythm?.vacations_spend || 0),
    },
    monthly_trend: Array.isArray(r.monthly_trend)
      ? r.monthly_trend.map((m) => ({
          month_key: String(m.month_key || ''),
          month_label: String(m.month_label || ''),
          total: Number(m.total || 0),
          count: Number(m.count || 0),
        }))
      : [],
    top_venues: Array.isArray(r.top_venues)
      ? r.top_venues.map((v) => ({
          venue_name: String(v.venue_name || 'Venue'),
          visits: Number(v.visits || 1),
          total_spent: Number(v.total_spent || 0),
          avg_spent: Number(v.avg_spent || 0),
          overhead_pct: Number(v.overhead_pct || 0),
        }))
      : [],
    top_companions: Array.isArray(r.top_companions)
      ? r.top_companions.map((c) => ({
          name: String(c.name || 'Friend'),
          user_id: c.user_id || null,
          shared_bills: Number(c.shared_bills || 0),
        }))
      : [],
    top_debtors: Array.isArray(r.top_debtors)
      ? r.top_debtors.map((d) => ({
          debtor_name: String(d.debtor_name || 'Guest'),
          total_owed: Number(d.total_owed || 0),
        }))
      : [],
  };
}

export default function Analytics({ user }: Props) {
  const [timeframe, setTimeframe] = useState<TimeframeKey>('all');
  const cacheKey = `insights_v2_${user?.id || 'guest'}_${timeframe}`;
  const cached = swrCache.get<InsightsPayload>(cacheKey);
  const entitlement = useUserEntitlement(user && !user.is_anonymous ? user.id : null);

  const [insights, setInsights] = useState<InsightsPayload>(cached || EMPTY_INSIGHTS);
  const [isLoading, setIsLoading] = useState(!cached);
  const [showUpgradeSheet, setShowUpgradeSheet] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const fetchInsights = useCallback(async () => {
    if (!user || user.is_anonymous) {
      setIsLoading(false);
      return;
    }
    const pDays = timeframe === '30d' ? 30 : timeframe === '90d' ? 90 : null;
    const { data, error } = await supabase.rpc('get_personal_insights', { p_days: pDays });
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
  }, [cacheKey, fetchInsights]);

  const handleExportCsv = async () => {
    utils.haptic('light');
    const lines = [
      'Section,Label,Metric,Amount (INR)',
      `Summary,Total Spend,${insights.bill_count} bills,${insights.total_spend.toFixed(2)}`,
      `Summary,Average Per Bill,,${insights.avg_per_bill.toFixed(2)}`,
      `Savings,Total Discounts & Coupons Saved,,${insights.savings_summary.total_saved.toFixed(2)}`,
      `Tax Audit,Food & Dining Base,,${insights.category_audit.food_base.toFixed(2)}`,
      `Tax Audit,Drinks & High-Tax Base,,${insights.category_audit.liquor_high_tax_base.toFixed(2)}`,
      `Tax Audit,GST / VAT & Service Charge,,${insights.category_audit.taxes_and_sc.toFixed(2)}`,
      ...insights.top_venues.map(
        (v) =>
          `Venue,"${v.venue_name.replace(/"/g, '""')}",${v.visits} visits (${v.overhead_pct}% tax/SC),${v.total_spent.toFixed(2)}`
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    await exportOrShareBlob({
      blob,
      fileName: `Ekwly_Spend_Statement_${timeframe}_${new Date().toISOString().slice(0, 10)}.csv`,
      mimeType: 'text/csv',
      mode: 'download',
      downloadToast: 'Spend CSV downloaded.',
    });
  };

  const handleExportPdfStatement = async () => {
    setIsExportingPdf(true);
    utils.haptic('medium');
    try {
      const [{ jsPDF }, { default: autoTable }, wordmarkPng] = await Promise.all([
        import('jspdf'),
        import('jspdf-autotable'),
        renderBrandWordmarkPngDataUrl(),
      ]);
      const doc = new jsPDF();
      const pageWidth = doc.internal.pageSize.getWidth();
      const tfLabel =
        timeframe === '30d' ? 'Last 30 Days' : timeframe === '90d' ? 'Last 90 Days' : 'All Time';

      doc.setFillColor(0, 128, 255);
      doc.rect(0, 0, pageWidth, 4, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(18);
      doc.setTextColor(11, 25, 44);
      doc.text('Personal Spend Statement', 14, 22);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(82, 99, 122);
      doc.text(`${tfLabel}  •  Generated ${new Date().toLocaleDateString()}`, 14, 29);
      if (wordmarkPng) doc.addImage(wordmarkPng, 'PNG', pageWidth - 48, 14, 34, 11);

      autoTable(doc, {
        startY: 38,
        head: [['Metric', 'Value']],
        body: [
          ['Total Personal Spend', `Rs. ${insights.total_spend.toFixed(2)}`],
          ['Average Per Bill', `Rs. ${insights.avg_per_bill.toFixed(2)}`],
          ['Settled Bills Tracked', String(insights.bill_count)],
          [
            'Total Discounts & Coupons Saved',
            `Rs. ${insights.savings_summary.total_saved.toFixed(2)}`,
          ],
          ['Food & Regular Dining Base', `Rs. ${insights.category_audit.food_base.toFixed(2)}`],
          [
            'Drinks & High-Tax Base',
            `Rs. ${insights.category_audit.liquor_high_tax_base.toFixed(2)}`,
          ],
          [
            'GST / VAT & Service Charges Paid',
            `Rs. ${insights.category_audit.taxes_and_sc.toFixed(2)}`,
          ],
        ],
        theme: 'grid',
        headStyles: { fillColor: [230, 242, 255], textColor: [0, 69, 137], fontSize: 9 },
        styles: { fontSize: 9, cellPadding: 3.5 },
        columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } },
      });

      if (insights.top_venues.length > 0) {
        const prevY =
          ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ||
            110) + 10;
        autoTable(doc, {
          startY: prevY,
          head: [['Top Venues', 'Visits', 'Avg / Visit', 'Tax & S.C. %', 'Total']],
          body: insights.top_venues.map((v) => [
            v.venue_name,
            String(v.visits),
            `Rs. ${v.avg_spent.toFixed(2)}`,
            `${v.overhead_pct}%`,
            `Rs. ${v.total_spent.toFixed(2)}`,
          ]),
          theme: 'grid',
          headStyles: { fillColor: [230, 242, 255], textColor: [0, 69, 137], fontSize: 8.5 },
          styles: { fontSize: 8.5, cellPadding: 3.2 },
          columnStyles: {
            1: { halign: 'center' },
            2: { halign: 'right' },
            3: { halign: 'right' },
            4: { halign: 'right', fontStyle: 'bold' },
          },
        });
      }

      const blob = doc.output('blob');
      await exportOrShareBlob({
        blob,
        fileName: `Ekwly_Spend_Statement_${timeframe}.pdf`,
        mimeType: 'application/pdf',
        mode: 'share',
        title: `Ekwly Spend Statement (${tfLabel})`,
        shareToast: 'Spend statement ready!',
        downloadToast: 'Spend PDF downloaded.',
      });
    } catch {
      showToast('Could not generate PDF statement.', 'error');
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
          className="h-8 px-2.5 glass-panel rounded-xl text-xs font-semibold flex items-center gap-1.5 shrink-0 text-main"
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
      <div className="glass-panel rounded-2xl p-1 grid grid-cols-3 gap-1 relative mb-4">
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
        <div className="glass-panel rounded-2xl p-3.5 flex flex-col gap-1">
          <span className="text-[0.7rem] font-medium text-muted">Total spend</span>
          <span className="text-base sm:text-lg font-extrabold text-main tabular-nums leading-tight">
            <AnimatedNumber value={insights.total_spend} />
          </span>
        </div>
        <div className="glass-panel rounded-2xl p-3.5 flex flex-col gap-1">
          <span className="text-[0.7rem] font-medium text-muted">Avg / bill</span>
          <span className="text-base sm:text-lg font-extrabold text-primary tabular-nums leading-tight">
            <AnimatedNumber value={insights.avg_per_bill} />
          </span>
        </div>
        <div className="glass-panel rounded-2xl p-3.5 flex flex-col gap-1">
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
              onClick={handleExportPdfStatement}
              className="h-10 glass-panel hover:border-primary/40 text-main rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60"
            >
              <FileText size={14} className="text-primary" />
              {isExportingPdf ? 'Preparing PDF...' : 'PDF Statement'}
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="h-10 glass-panel hover:border-primary/40 text-main rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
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

          {/* PRO 3: Spending Rhythm (Weekday vs Weekend + Mode Split) */}
          <div className="surface-card rounded-2xl p-4 flex flex-col gap-3.5">
            <h2 className="text-xs font-semibold text-muted flex items-center gap-1.5">
              <Calendar size={14} className="text-primary" /> Spending rhythm
            </h2>
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-main">
                  Weekdays ({weekdayPct}%) ·{' '}
                  {utils.formatMoney(insights.spending_rhythm.weekday_spend)}
                </span>
                <span className="font-medium text-primary">
                  Weekends ({weekendPct}%) ·{' '}
                  {utils.formatMoney(insights.spending_rhythm.weekend_spend)}
                </span>
              </div>
              <div className="w-full h-2.5 bg-primary/25 rounded-full overflow-hidden flex">
                <div
                  className="h-full bg-main/60 origin-left"
                  style={{ width: `${weekdayPct}%` }}
                />
                <div
                  className="h-full bg-primary origin-left"
                  style={{ width: `${weekendPct}%` }}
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
