import { exportOrShareBlob } from './fileExport';
import { renderBrandWordmarkPngDataUrl } from './brandCanvas';
import { showToast } from './utils';

export type TimeframeKey = '30d' | '90d' | 'all';

export interface MonthlyPoint {
  month_key: string;
  month_label: string;
  total: number;
  count: number;
}

export interface VenueInsight {
  venue_name: string;
  visits: number;
  total_spent: number;
  avg_spent: number;
  overhead_pct: number;
}

export interface CompanionInsight {
  name: string;
  user_id: string | null;
  shared_bills: number;
}

export interface DebtorInsight {
  debtor_name: string;
  total_owed: number;
}

export interface InsightsPayload {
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

export const EMPTY_INSIGHTS: InsightsPayload = {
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

export function normalizeInsights(raw: unknown): InsightsPayload {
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

export async function exportInsightsCsv(
  insights: InsightsPayload,
  timeframe: TimeframeKey
): Promise<void> {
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
}

export async function exportInsightsPdf(
  insights: InsightsPayload,
  timeframe: TimeframeKey
): Promise<void> {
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
        ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 110) +
        10;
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
  }
}
