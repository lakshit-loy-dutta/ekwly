// deno-lint-ignore no-import-prefix
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_BASE64_LENGTH = 4_500_000; // ~3.3 MB binary cap
const PIPELINE_BUDGET_MS = 45_000; // Strictly below Edge Function wall-clock ceiling

const EXACT_ALLOWED_ORIGINS = new Set([
  'https://lakshit-loy-dutta.github.io',
  'https://localhost',
  'capacitor://localhost',
]);

function resolveAllowedOrigin(req: Request): string {
  const origin = req.headers.get('Origin') || '';
  if (
    EXACT_ALLOWED_ORIGINS.has(origin) ||
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)
  ) {
    return origin;
  }
  return 'https://lakshit-loy-dutta.github.io';
}

function buildCorsHeaders(req: Request): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': resolveAllowedOrigin(req),
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

function createLinkedController(parentSignal: AbortSignal, timeoutMs: number) {
  const controller = new AbortController();
  const onParentAbort = () => controller.abort();
  if (parentSignal.aborted) {
    controller.abort();
  } else {
    parentSignal.addEventListener('abort', onParentAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), Math.max(1_000, timeoutMs));
  const cleanup = () => {
    clearTimeout(timer);
    parentSignal.removeEventListener('abort', onParentAbort);
  };
  return { controller, cleanup };
}

interface ExistingTaxPreset {
  id: string;
  name: string;
  rate: number;
  split: boolean;
}
interface MatchedVenueRecord {
  id: string;
  name: string;
  service_charge_rate?: number;
  tax_presets?: Array<{ name: string; rate: number; split?: boolean }>;
  similarity?: number;
}
interface RawExtractedItem {
  name?: string;
  qty?: number;
  price?: number;
  taxCategory?: string;
  taxRatePct?: number;
  isGstSplit?: boolean;
  taxPresetId?: string;
  applySC?: boolean;
  applyDiscount?: boolean;
  discountType?: string;
  discountValue?: number;
}
interface RawExtractedRules {
  isScApplicable?: boolean;
  serviceChargeRate?: number;
  scTaxPresetId?: string;
  discountType?: string;
  discountValue?: string;
  discountMode?: string;
  postTaxDiscountType?: string;
  postTaxDiscountValue?: string;
  roundOffOverride?: number | null;
}
interface RawExtractedReceipt {
  reasoning?: string;
  venueName?: string;
  printedSummary?: {
    subTotal?: number;
    serviceChargeAmount?: number;
    serviceChargeRatePct?: number;
    taxLines?: Array<{ name?: string; ratePct?: number; amount?: number }>;
    discountAmount?: number;
    roundOff?: number;
    grandTotal?: number;
  };
  sessionRules?: RawExtractedRules;
  newTaxPresets?: Array<{
    tempId?: string;
    name?: string;
    rate?: number;
    split?: boolean;
  }>;
  items?: RawExtractedItem[];
}
type FaultSource = 'ai_provider' | 'receipt_image' | 'auth' | 'quota' | 'app_server';
interface ProviderAttempt {
  provider: 'Google Gemini' | 'OpenRouter';
  model: string;
  status: number;
  reason: string;
}
class UpstreamAiError extends Error {
  status: number;
  faultSource: FaultSource;
  errorCode: string;
  attempts: ProviderAttempt[];
  constructor(
    message: string,
    status: number,
    options?: {
      faultSource?: FaultSource;
      errorCode?: string;
      attempts?: ProviderAttempt[];
    }
  ) {
    super(message);
    this.status = status;
    this.faultSource = options?.faultSource ?? 'ai_provider';
    this.errorCode = options?.errorCode ?? 'AI_ERROR';
    this.attempts = options?.attempts ?? [];
  }
}

const MODEL_FALLBACK_CHAIN = [
  { model: 'gemini-3.5-flash-lite', thinkingLevel: 'LOW', timeoutMs: 14_000 },
  { model: 'gemini-3.1-flash-lite', thinkingLevel: 'LOW', timeoutMs: 12_000 },
  { model: 'gemini-4-hydrogen', thinkingLevel: 'LOW', timeoutMs: 10_000 },
  { model: 'gemini-3.8-flash', thinkingLevel: 'LOW', timeoutMs: 10_000 },
] as const;

const RECEIPT_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    reasoning: {
      type: 'STRING',
      description: 'One-line note of tax/SC/discount rule applied (max 25 words).',
    },
    venueName: {
      type: 'STRING',
      description:
        'Brand/restaurant/pub name at the top of the bill (prefer brand name over legal Pvt Ltd entity if both appear).',
    },
    printedSummary: {
      type: 'OBJECT',
      description: 'Exact summary figures printed at the bottom of the paper bill.',
      properties: {
        subTotal: { type: 'NUMBER' },
        serviceChargeAmount: { type: 'NUMBER' },
        serviceChargeRatePct: { type: 'NUMBER' },
        taxLines: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              name: { type: 'STRING' },
              ratePct: { type: 'NUMBER' },
              amount: { type: 'NUMBER' },
            },
          },
        },
        discountAmount: { type: 'NUMBER' },
        roundOff: { type: 'NUMBER' },
        grandTotal: { type: 'NUMBER' },
      },
    },
    sessionRules: {
      type: 'OBJECT',
      properties: {
        isScApplicable: { type: 'BOOLEAN' },
        serviceChargeRate: { type: 'NUMBER' },
        scTaxPresetId: { type: 'STRING' },
        discountType: { type: 'STRING' },
        discountValue: { type: 'STRING' },
        discountMode: { type: 'STRING' },
        postTaxDiscountType: { type: 'STRING' },
        postTaxDiscountValue: { type: 'STRING' },
      },
    },
    newTaxPresets: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          tempId: { type: 'STRING' },
          name: { type: 'STRING' },
          rate: { type: 'NUMBER' },
          split: { type: 'BOOLEAN' },
        },
      },
    },
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          qty: { type: 'NUMBER' },
          price: { type: 'NUMBER' },
          taxCategory: { type: 'STRING' },
          taxRatePct: { type: 'NUMBER' },
          isGstSplit: { type: 'BOOLEAN' },
          taxPresetId: { type: 'STRING' },
          applySC: { type: 'BOOLEAN' },
          applyDiscount: { type: 'BOOLEAN' },
          discountType: { type: 'STRING' },
          discountValue: { type: 'NUMBER' },
        },
        required: ['name', 'qty', 'price'],
      },
    },
  },
  required: ['printedSummary', 'items'],
};

function jsonResponse(req: Request, body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    headers: {
      ...buildCorsHeaders(req),
      'Content-Type': 'application/json',
    },
    status,
  });
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function sanitizeExistingTaxes(rawTaxes: unknown): ExistingTaxPreset[] {
  if (!Array.isArray(rawTaxes)) return [];
  return rawTaxes.slice(0, 15).flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return [];
    const t = entry as Record<string, unknown>;
    const id = typeof t.id === 'string' ? t.id.slice(0, 64) : '';
    const name =
      typeof t.name === 'string'
        ? t.name
            .replace(/[\r\n`]/g, ' ')
            .trim()
            .slice(0, 40)
        : '';
    const rate = Number(t.rate);
    if (!id || !name || !Number.isFinite(rate) || rate < 0 || rate > 100) return [];
    return [{ id, name, rate, split: Boolean(t.split) }];
  });
}

function simulateBillTotal(params: {
  items: RawExtractedItem[];
  presetsById: Map<string, { name: string; rate: number; split: boolean }>;
  rules: RawExtractedRules;
  scTaxPresetIdOverride?: string;
}) {
  const { items, presetsById, rules } = params;
  const scTaxId = params.scTaxPresetIdOverride ?? (rules.scTaxPresetId || 'inherit');
  const rawScRate = Number(rules.serviceChargeRate ?? 0);
  const scRate = rules.isScApplicable ? (rawScRate >= 0.5 ? rawScRate / 100 : rawScRate) : 0;
  let eligiblePreTaxBase = 0;
  const afterItemBases = items.map((item) => {
    const rawBase = Math.max(0.01, Number(item.qty) || 1) * Math.max(0, Number(item.price) || 0);
    const dVal = Number(item.discountValue || 0);
    let itemDisc = 0;
    if (item.discountType === 'percentage' && dVal > 0) {
      itemDisc = Math.min(rawBase, rawBase * (dVal / 100));
    } else if (item.discountType === 'flat' && dVal > 0) {
      itemDisc = Math.min(rawBase, dVal);
    }
    const postItem = Math.max(0, rawBase - itemDisc);
    if (item.applyDiscount !== false) eligiblePreTaxBase += postItem;
    return postItem;
  });
  const preTaxVal = parseFloat(String(rules.discountValue || '0')) || 0;
  let preTaxDisc = 0;
  if (
    rules.discountType &&
    rules.discountType !== 'none' &&
    (rules.discountMode === 'pre-tax' || !rules.discountMode) &&
    preTaxVal > 0 &&
    eligiblePreTaxBase > 0
  ) {
    preTaxDisc =
      rules.discountType === 'percentage'
        ? eligiblePreTaxBase * (preTaxVal / 100)
        : Math.min(eligiblePreTaxBase, preTaxVal);
  }
  const preTaxMultiplier =
    eligiblePreTaxBase > 0
      ? Math.max(0, (eligiblePreTaxBase - preTaxDisc) / eligiblePreTaxBase)
      : 1;
  let subTotal = 0;
  let serviceCharge = 0;
  let totalTax = 0;
  const itemTaxableBases: number[] = [];
  items.forEach((item, idx) => {
    const effBase =
      item.applyDiscount !== false ? afterItemBases[idx] * preTaxMultiplier : afterItemBases[idx];
    const itemSc = scRate > 0 && item.applySC !== false ? effBase * scRate : 0;
    const preset = presetsById.get(String(item.taxPresetId || ''));
    const itemRate = preset ? preset.rate / 100 : (Number(item.taxRatePct) || 0) / 100;
    let itemTax = effBase * itemRate;
    if (scTaxId === 'inherit') {
      itemTax += itemSc * itemRate;
      itemTaxableBases.push(effBase + itemSc);
    } else {
      itemTaxableBases.push(effBase);
      if (scTaxId !== 'none' && itemSc > 0) {
        const scPreset = presetsById.get(scTaxId);
        if (scPreset) itemTax += itemSc * (scPreset.rate / 100);
      }
    }
    subTotal += effBase;
    serviceCharge += itemSc;
    totalTax += itemTax;
  });
  const grossTotal = subTotal + serviceCharge + totalTax;
  const hasExplicitPostTax =
    rules.postTaxDiscountType &&
    rules.postTaxDiscountType !== 'none' &&
    (parseFloat(String(rules.postTaxDiscountValue || '0')) || 0) > 0;
  const activePostType = hasExplicitPostTax
    ? rules.postTaxDiscountType
    : rules.discountType && rules.discountType !== 'none' && rules.discountMode === 'post-tax'
      ? rules.discountType
      : 'none';
  const postTaxVal = hasExplicitPostTax
    ? parseFloat(String(rules.postTaxDiscountValue || '0')) || 0
    : rules.discountMode === 'post-tax'
      ? parseFloat(String(rules.discountValue || '0')) || 0
      : 0;
  let postTaxDisc = 0;
  if (activePostType && activePostType !== 'none' && postTaxVal > 0 && grossTotal > 0) {
    postTaxDisc =
      activePostType === 'percentage'
        ? grossTotal * (postTaxVal / 100)
        : Math.min(grossTotal, postTaxVal);
  }
  return {
    subTotal: round2(subTotal),
    serviceCharge: round2(serviceCharge),
    totalTax: round2(totalTax),
    rawTotal: round2(grossTotal - postTaxDisc),
    grandTotal: Math.round(grossTotal - postTaxDisc),
    itemTaxableBases,
  };
}

function reconcileTaxSubsetWithPrintedLines(params: {
  items: RawExtractedItem[];
  presetsById: Map<string, { name: string; rate: number; split: boolean }>;
  rules: RawExtractedRules;
  printedTaxTotal: number;
  printedGrandTotal: number;
}): boolean {
  const { items, presetsById, rules, printedTaxTotal, printedGrandTotal } = params;
  if (items.length === 0 || items.length > 24 || printedTaxTotal <= 0 || printedGrandTotal <= 0) {
    return false;
  }
  let zeroPresetId: string | null = null;
  const positivePresets: Array<{ id: string; rate: number }> = [];
  for (const [id, spec] of presetsById.entries()) {
    if (Math.abs(spec.rate) < 0.01) {
      if (!zeroPresetId) zeroPresetId = id;
    } else if (spec.rate > 0) {
      positivePresets.push({ id, rate: spec.rate });
    }
  }
  if (!zeroPresetId || positivePresets.length !== 1) return false;
  const taxedPreset = positivePresets[0];
  const taxRate = taxedPreset.rate / 100;
  const initialSim = simulateBillTotal({ items, presetsById, rules });
  if (
    Math.abs(initialSim.totalTax - printedTaxTotal) <= 0.15 &&
    Math.abs(initialSim.grandTotal - printedGrandTotal) <= 1.0
  ) {
    return false;
  }
  const scTaxId = rules.scTaxPresetId || 'inherit';
  let fixedScTax = 0;
  if (scTaxId === taxedPreset.id) {
    fixedScTax = initialSim.serviceCharge * taxRate;
  }
  const targetItemTaxSum = printedTaxTotal - fixedScTax;
  if (targetItemTaxSum <= 0) return false;
  const itemTaxIfTaxed = initialSim.itemTaxableBases.map((base) => base * taxRate);
  const initialBits = items.map((it) => (it.taxPresetId === taxedPreset.id ? 1 : 0));
  const mid = Math.floor(items.length / 2);
  const leftCount = mid;
  const rightCount = items.length - mid;
  interface HalfEntry {
    mask: number;
    taxSum: number;
    flips: number;
  }
  const buildHalf = (startIdx: number, count: number): HalfEntry[] => {
    const total = 1 << count;
    const out: HalfEntry[] = new Array(total);
    for (let mask = 0; mask < total; mask++) {
      let taxSum = 0;
      let flips = 0;
      for (let bit = 0; bit < count; bit++) {
        const chosen = (mask >> bit) & 1;
        if (chosen === 1) taxSum += itemTaxIfTaxed[startIdx + bit];
        if (chosen !== initialBits[startIdx + bit]) flips++;
      }
      out[mask] = { mask, taxSum, flips };
    }
    return out;
  };
  const leftList = buildHalf(0, leftCount);
  const rightList = buildHalf(mid, rightCount).sort((a, b) => a.taxSum - b.taxSum);
  let bestSolution: { leftMask: number; rightMask: number; flips: number; taxErr: number } | null =
    null;
  const tolerance = 0.08;
  for (const left of leftList) {
    const needed = targetItemTaxSum - left.taxSum;
    let lo = 0;
    let hi = rightList.length - 1;
    let firstIdx = rightList.length;
    while (lo <= hi) {
      const m = (lo + hi) >> 1;
      if (rightList[m].taxSum >= needed - tolerance) {
        firstIdx = m;
        hi = m - 1;
      } else {
        lo = m + 1;
      }
    }
    for (let j = firstIdx; j < rightList.length; j++) {
      const right = rightList[j];
      const taxErr = Math.abs(left.taxSum + right.taxSum - targetItemTaxSum);
      if (taxErr > tolerance) break;
      const totalFlips = left.flips + right.flips;
      if (
        !bestSolution ||
        totalFlips < bestSolution.flips ||
        (totalFlips === bestSolution.flips && taxErr < bestSolution.taxErr)
      ) {
        bestSolution = { leftMask: left.mask, rightMask: right.mask, flips: totalFlips, taxErr };
      }
    }
  }
  if (!bestSolution) return false;
  const candidateItems = items.map((it, idx) => {
    const isTaxed =
      idx < mid
        ? ((bestSolution!.leftMask >> idx) & 1) === 1
        : ((bestSolution!.rightMask >> (idx - mid)) & 1) === 1;
    return {
      ...it,
      taxPresetId: isTaxed ? taxedPreset.id : zeroPresetId!,
      taxRatePct: isTaxed ? taxedPreset.rate : 0,
    };
  });
  const verifiedSim = simulateBillTotal({ items: candidateItems, presetsById, rules });
  if (Math.abs(verifiedSim.grandTotal - printedGrandTotal) > 1.0) {
    return false;
  }
  for (let i = 0; i < items.length; i++) {
    items[i] = candidateItems[i];
  }
  return true;
}

function reconcileAndVerifyReceipt(params: {
  raw: RawExtractedReceipt;
  existingTaxes: ExistingTaxPreset[];
  matchedVenue: MatchedVenueRecord | null;
}) {
  const { raw, existingTaxes, matchedVenue } = params;
  const items = Array.isArray(raw.items) ? raw.items : [];
  const rawNewPresets = Array.isArray(raw.newTaxPresets) ? raw.newTaxPresets : [];
  const isHalfGst = (name: string) =>
    /\b(c\.?g\.?s\.?t|s\.?g\.?s\.?t|u\.?t\.?g\.?s\.?t)\b/i.test(name);
  const tempIdRemap = new Map<string, string>();
  const finalNewPresets: Array<{ tempId: string; name: string; rate: number; split: boolean }> = [];
  const allPresetsMap = new Map<string, { name: string; rate: number; split: boolean }>();
  for (const t of existingTaxes) {
    allPresetsMap.set(t.id, { name: t.name, rate: t.rate, split: t.split });
  }
  const halfPresets = rawNewPresets.filter(
    (p) => typeof p.name === 'string' && isHalfGst(p.name) && Number(p.rate) > 0
  );
  const fullPresets = rawNewPresets.filter(
    (p) => !(typeof p.name === 'string' && isHalfGst(p.name) && Number(p.rate) > 0)
  );
  for (const fp of fullPresets) {
    const rate = round2(Math.min(100, Math.max(0, Number(fp.rate) || 0)));
    const name = String(fp.name || `Tax ${rate}%`)
      .trim()
      .slice(0, 40);
    const split = Boolean(fp.split);
    const tid = String(fp.tempId || `tax_${rate}_${finalNewPresets.length}`);
    const existingMatch = existingTaxes.find(
      (t) => Math.abs(t.rate - rate) < 0.15 && Boolean(t.split) === split
    );
    if (existingMatch) {
      tempIdRemap.set(tid, existingMatch.id);
    } else {
      finalNewPresets.push({ tempId: tid, name, rate, split });
      allPresetsMap.set(tid, { name, rate, split });
    }
  }
  const halfGroups = new Map<number, typeof halfPresets>();
  for (const hp of halfPresets) {
    const r = round2(Number(hp.rate));
    const arr = halfGroups.get(r) || [];
    arr.push(hp);
    halfGroups.set(r, arr);
  }
  for (const [halfRate, group] of halfGroups.entries()) {
    const combinedRate = round2(halfRate * 2);
    const existingMatch = existingTaxes.find((t) => Math.abs(t.rate - combinedRate) < 0.15);
    if (existingMatch) {
      for (const g of group) if (g.tempId) tempIdRemap.set(g.tempId, existingMatch.id);
      continue;
    }
    const alreadyCreated = finalNewPresets.find(
      (t) => Math.abs(Number(t.rate) - combinedRate) < 0.15
    );
    if (alreadyCreated?.tempId) {
      alreadyCreated.split = true;
      for (const g of group) if (g.tempId) tempIdRemap.set(g.tempId, alreadyCreated.tempId);
      continue;
    }
    const venuePresetMatch = matchedVenue?.tax_presets?.find(
      (vp) => Math.abs(Number(vp.rate) - combinedRate) < 0.15
    );
    const canonicalTempId = group[0]?.tempId || `gst_${combinedRate}`;
    const label =
      venuePresetMatch?.name || (combinedRate === 5 ? 'Food GST' : `GST ${combinedRate}%`);
    finalNewPresets.push({ tempId: canonicalTempId, name: label, rate: combinedRate, split: true });
    allPresetsMap.set(canonicalTempId, { name: label, rate: combinedRate, split: true });
    for (const g of group) if (g.tempId) tempIdRemap.set(g.tempId, canonicalTempId);
  }
  const normalizedItems = items
    .filter((it) => it && typeof it.name === 'string' && it.name.trim().length > 0)
    .map((it) => {
      const rawId = String(it.taxPresetId || '');
      let resolvedId = tempIdRemap.get(rawId) || rawId;
      if (!allPresetsMap.has(resolvedId)) {
        const rawRate = Number(it.taxRatePct ?? 0);
        const targetRate =
          it.taxCategory === 'food_gst' && rawRate > 0 && rawRate < 4
            ? round2(rawRate * 2)
            : rawRate;
        let matchedId: string | null = null;
        for (const [id, spec] of allPresetsMap.entries()) {
          if (Math.abs(spec.rate - targetRate) < 0.15) {
            matchedId = id;
            break;
          }
        }
        if (!matchedId && targetRate >= 0) {
          const newId = `auto_tax_${targetRate}_${finalNewPresets.length}`;
          const isSplit =
            it.taxCategory === 'food_gst' ||
            it.taxCategory === 'tobacco_sin' ||
            Boolean(it.isGstSplit);
          const autoName =
            it.taxCategory === 'exempt_mrp' || targetRate === 0
              ? 'Exempt'
              : it.taxCategory === 'alcohol_vat'
                ? `Alcohol VAT ${targetRate}%`
                : targetRate === 5
                  ? 'Food GST'
                  : `Tax ${targetRate}%`;
          finalNewPresets.push({
            tempId: newId,
            name: autoName,
            rate: targetRate,
            split: isSplit,
          });
          allPresetsMap.set(newId, { name: autoName, rate: targetRate, split: isSplit });
          matchedId = newId;
        }
        resolvedId = matchedId || existingTaxes[0]?.id || '';
      }
      return {
        ...it,
        name: it.name!.trim(),
        qty: Math.max(0.01, Number(it.qty) || 1),
        price: Math.max(0, Number(it.price) || 0),
        taxPresetId: resolvedId,
        applySC: it.taxCategory === 'exempt_mrp' ? false : it.applySC !== false,
        applyDiscount: it.taxCategory === 'exempt_mrp' ? false : it.applyDiscount !== false,
      };
    });
  const rules: RawExtractedRules = { ...(raw.sessionRules || {}) };
  if (rules.scTaxPresetId && tempIdRemap.has(rules.scTaxPresetId)) {
    rules.scTaxPresetId = tempIdRemap.get(rules.scTaxPresetId);
  }
  let sim = simulateBillTotal({ items: normalizedItems, presetsById: allPresetsMap, rules });
  const printedGrand = Number(raw.printedSummary?.grandTotal || 0);
  const printedTaxTotal = Array.isArray(raw.printedSummary?.taxLines)
    ? round2(
        raw.printedSummary!.taxLines!.reduce(
          (sum, line) => sum + Math.max(0, Number(line?.amount || 0)),
          0
        )
      )
    : 0;
  let autoSolvedScTopology = false;

  if (printedGrand > 0 && Math.abs(sim.grandTotal - printedGrand) > 2.0 && rules.isScApplicable) {
    let foodPresetId: string | null = null;
    for (const [id, spec] of allPresetsMap.entries()) {
      if (/food|gst/i.test(spec.name) && spec.rate > 0) {
        foodPresetId = id;
        break;
      }
    }
    const candidates = ['inherit', ...(foodPresetId ? [foodPresetId] : []), 'none'];
    let bestMode = rules.scTaxPresetId || 'inherit';
    let bestDiff = Math.abs(sim.grandTotal - printedGrand);
    for (const candidate of candidates) {
      const testSim = simulateBillTotal({
        items: normalizedItems,
        presetsById: allPresetsMap,
        rules,
        scTaxPresetIdOverride: candidate,
      });
      const diff = Math.abs(testSim.grandTotal - printedGrand);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestMode = candidate;
        sim = testSim;
      }
    }
    if (bestMode !== (rules.scTaxPresetId || 'inherit') && bestDiff <= 2.0) {
      rules.scTaxPresetId = bestMode;
      autoSolvedScTopology = true;
    }
  }

  if (printedGrand > 0 && printedTaxTotal > 0 && Math.abs(sim.grandTotal - printedGrand) > 1.0) {
    const solvedSubset = reconcileTaxSubsetWithPrintedLines({
      items: normalizedItems,
      presetsById: allPresetsMap,
      rules,
      printedTaxTotal,
      printedGrandTotal: printedGrand,
    });
    if (solvedSubset) {
      sim = simulateBillTotal({ items: normalizedItems, presetsById: allPresetsMap, rules });
    }
  }

  let computedGrand = sim.grandTotal;
  if (printedGrand > 0 && Math.abs(printedGrand - sim.rawTotal) <= 1.05) {
    if (Math.abs(sim.grandTotal - printedGrand) > 0.01) {
      rules.roundOffOverride = round2(printedGrand - sim.rawTotal);
      computedGrand = printedGrand;
    }
  }
  const delta = printedGrand > 0 ? round2(computedGrand - printedGrand) : 0;
  return {
    normalized: {
      reasoning: raw.reasoning,
      venueName:
        matchedVenue?.name ||
        (typeof raw.venueName === 'string' && raw.venueName.trim()
          ? raw.venueName.trim()
          : undefined),
      sessionRules: rules,
      newTaxPresets: finalNewPresets,
      items: normalizedItems,
    },
    verification: {
      printedGrandTotal: printedGrand > 0 ? printedGrand : null,
      computedGrandTotal: computedGrand,
      delta,
      matchedPrintedTotal: printedGrand > 0 ? Math.abs(delta) <= 2.0 : true,
      autoSolvedScTopology,
    },
  };
}

async function callSingleGeminiModel(params: {
  geminiApiKey: string;
  model: string;
  thinkingLevel: string;
  timeoutMs: number;
  parentSignal: AbortSignal;
  mimeType: string;
  imageBase64: string;
  prompt: string;
}): Promise<
  | { ok: true; parsed: RawExtractedReceipt; modelUsed: string }
  | { ok: false; retryable: boolean; status: number; detail: string }
> {
  const { controller, cleanup } = createLinkedController(params.parentSignal, params.timeoutMs);
  let response: Response;
  try {
    response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${params.model}:generateContent`,
      {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': params.geminiApiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { inlineData: { mimeType: params.mimeType, data: params.imageBase64 } },
                { text: params.prompt },
              ],
            },
          ],
          generationConfig: {
            maxOutputTokens: 32768,
            mediaResolution: 'MEDIA_RESOLUTION_HIGH',
            thinkingConfig: { thinkingLevel: params.thinkingLevel },
            responseMimeType: 'application/json',
            responseSchema: RECEIPT_RESPONSE_SCHEMA,
          },
        }),
      }
    );
  } catch (err) {
    if (params.parentSignal.aborted) {
      throw new UpstreamAiError('Scan cancelled by client.', 499, {
        faultSource: 'app_server',
        errorCode: 'CLIENT_ABORTED',
      });
    }
    if (err instanceof Error && err.name === 'AbortError') {
      return { ok: false, retryable: true, status: 504, detail: 'Timeout' };
    }
    throw err;
  } finally {
    cleanup();
  }

  if (!response.ok) {
    const errDetail = await response.text();
    console.error(`Gemini upstream error (${params.model}, HTTP ${response.status}):`, errDetail);
    const retryable = [429, 500, 502, 503, 504].includes(response.status);
    return { ok: false, retryable, status: response.status, detail: errDetail };
  }

  const geminiData = await response.json();
  const candidate = geminiData?.candidates?.[0];
  if (candidate?.finishReason === 'MAX_TOKENS') {
    return { ok: false, retryable: true, status: 502, detail: 'MAX_TOKENS' };
  }
  const parts = candidate?.content?.parts;
  const textPart = Array.isArray(parts)
    ? parts.find(
        (p: { text?: string; thought?: boolean }) => typeof p.text === 'string' && !p.thought
      ) || parts.find((p: { text?: string }) => typeof p.text === 'string')
    : null;
  if (!textPart?.text) {
    throw new UpstreamAiError(
      'Could not read text from this receipt photo. Try a clearer shot.',
      422,
      { faultSource: 'receipt_image', errorCode: 'UNREADABLE_RECEIPT' }
    );
  }
  let parsed: RawExtractedReceipt;
  try {
    parsed = JSON.parse(textPart.text) as RawExtractedReceipt;
  } catch {
    return { ok: false, retryable: true, status: 502, detail: 'Malformed JSON output' };
  }
  if (!Array.isArray(parsed.items) || parsed.items.length === 0) {
    throw new UpstreamAiError('No line items detected on this receipt.', 422, {
      faultSource: 'receipt_image',
      errorCode: 'NO_ITEMS_FOUND',
    });
  }
  return { ok: true, parsed, modelUsed: params.model };
}

function extractJsonObject(rawText: string): string {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return cleaned.slice(firstBrace, lastBrace + 1);
  }
  return cleaned;
}

async function callOpenRouterFreeVision(params: {
  openRouterApiKey: string;
  model: string;
  mimeType: string;
  imageBase64: string;
  prompt: string;
  parentSignal: AbortSignal;
  timeoutMs: number;
}): Promise<
  | { ok: true; parsed: RawExtractedReceipt; modelUsed: string }
  | { ok: false; retryable: boolean; status: number; detail: string }
> {
  const { controller, cleanup } = createLinkedController(params.parentSignal, params.timeoutMs);
  let response: Response;
  const jsonContractNote = `${params.prompt}
RETURN STRICT RAW JSON ONLY (no markdown fences, no commentary) matching this shape:
{
  "reasoning": "short note",
  "venueName": "string",
  "printedSummary": {
    "subTotal": 0,
    "serviceChargeAmount": 0,
    "serviceChargeRatePct": 0,
    "taxLines": [{ "name": "CGST", "ratePct": 2.5, "amount": 0 }],
    "discountAmount": 0,
    "roundOff": 0,
    "grandTotal": 0
  },
  "sessionRules": {
    "isScApplicable": false,
    "serviceChargeRate": 0,
    "scTaxPresetId": "inherit",
    "discountType": "none",
    "discountValue": "",
    "discountMode": "pre-tax",
    "postTaxDiscountType": "none",
    "postTaxDiscountValue": ""
  },
  "newTaxPresets": [{ "tempId": "gst_5", "name": "Food GST", "rate": 5, "split": true }],
  "items": [{ "name": "Dish", "qty": 1, "price": 100, "taxCategory": "food_gst", "taxRatePct": 5, "isGstSplit": true, "taxPresetId": "gst_5", "applySC": true, "applyDiscount": true, "discountType": "none", "discountValue": 0 }]
}`;

  try {
    response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${params.openRouterApiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://lakshit-loy-dutta.github.io/ekwly/',
        'X-Title': 'Ekwly Receipt Scanner',
      },
      body: JSON.stringify({
        model: params.model,
        temperature: 0.1,
        max_tokens: 4096,
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'image_url',
                image_url: { url: `data:${params.mimeType};base64,${params.imageBase64}` },
              },
              { type: 'text', text: jsonContractNote },
            ],
          },
        ],
      }),
    });
  } catch (err) {
    if (params.parentSignal.aborted) {
      throw new UpstreamAiError('Scan cancelled by client.', 499, {
        faultSource: 'app_server',
        errorCode: 'CLIENT_ABORTED',
      });
    }
    if (err instanceof Error && err.name === 'AbortError') {
      return { ok: false, retryable: true, status: 504, detail: 'OpenRouter timeout' };
    }
    throw err;
  } finally {
    cleanup();
  }

  if (!response.ok) {
    const errDetail = await response.text();
    console.error(
      `OpenRouter upstream error (${params.model}, HTTP ${response.status}):`,
      errDetail
    );
    const retryable = [429, 500, 502, 503, 504].includes(response.status);
    return { ok: false, retryable, status: response.status, detail: errDetail };
  }
  const data = await response.json();
  const rawContent = data?.choices?.[0]?.message?.content;
  const textContent =
    typeof rawContent === 'string'
      ? rawContent
      : Array.isArray(rawContent)
        ? rawContent
            .map((part: { text?: string }) => (typeof part?.text === 'string' ? part.text : ''))
            .join('\n')
        : '';
  if (!textContent.trim()) {
    return { ok: false, retryable: true, status: 502, detail: 'Empty OpenRouter output' };
  }
  let parsed: RawExtractedReceipt;
  try {
    parsed = JSON.parse(extractJsonObject(textContent)) as RawExtractedReceipt;
  } catch {
    return { ok: false, retryable: true, status: 502, detail: 'Malformed JSON from OpenRouter' };
  }
  if (!Array.isArray(parsed.items) || parsed.items.length === 0) {
    return { ok: false, retryable: true, status: 422, detail: 'No line items from OpenRouter' };
  }
  const resolvedModel =
    typeof data?.model === 'string' ? `openrouter:${data.model}` : `openrouter:${params.model}`;
  return { ok: true, parsed, modelUsed: resolvedModel };
}

function summarizeAttemptReason(status: number, detail: string): string {
  if (status === 503) return 'Cloud servers busy (HTTP 503)';
  if (status === 429) return 'Free-tier rate limit reached (HTTP 429)';
  if (status === 504) return 'AI server timed out (HTTP 504)';
  if (status === 502) {
    return detail === 'Malformed JSON output' ? 'Invalid JSON output' : 'Gateway error (HTTP 502)';
  }
  if (status === 422) return 'Could not read items from photo';
  return `HTTP ${status}`;
}

function friendlyModelName(model: string): string {
  if (model === 'openrouter/free') return 'Backup Vision AI';
  return model.replace(/^gemini-/, 'Gemini ');
}

async function callGeminiWithFallback(params: {
  geminiApiKey: string;
  openRouterApiKey?: string;
  openRouterModel?: string;
  mimeType: string;
  imageBase64: string;
  prompt: string;
  parentSignal: AbortSignal;
  deadlineMs: number;
  preferredModel?: string;
  onProgress?: (label: string, detail?: string) => void;
}) {
  const preferredIsOpenRouter = Boolean(params.preferredModel?.startsWith('openrouter:'));
  const startIdx =
    params.preferredModel && !preferredIsOpenRouter
      ? Math.max(
          0,
          MODEL_FALLBACK_CHAIN.findIndex((m) => m.model === params.preferredModel)
        )
      : 0;
  const chain = preferredIsOpenRouter ? [] : MODEL_FALLBACK_CHAIN.slice(startIdx);
  let lastStatus = 503;
  const attempts: ProviderAttempt[] = [];

  for (let i = 0; i < chain.length; i++) {
    const remainingMs = params.deadlineMs - Date.now();
    if (remainingMs < 3_500 || params.parentSignal.aborted) {
      lastStatus = 504;
      break;
    }
    const spec = chain[i];
    const effectiveTimeout = Math.min(spec.timeoutMs, remainingMs - 500);
    params.onProgress?.(
      i === 0
        ? 'Reading receipt with Google Gemini...'
        : `Switching to ${friendlyModelName(spec.model)}...`,
      i === 0 ? friendlyModelName(spec.model) : `Previous model returned HTTP ${lastStatus}`
    );
    const res = await callSingleGeminiModel({
      geminiApiKey: params.geminiApiKey,
      model: spec.model,
      thinkingLevel: spec.thinkingLevel,
      timeoutMs: effectiveTimeout,
      parentSignal: params.parentSignal,
      mimeType: params.mimeType,
      imageBase64: params.imageBase64,
      prompt: params.prompt,
    });
    if (res.ok) {
      return { parsed: res.parsed, modelUsed: res.modelUsed };
    }
    lastStatus = res.status;
    attempts.push({
      provider: 'Google Gemini',
      model: spec.model,
      status: res.status,
      reason: summarizeAttemptReason(res.status, res.detail),
    });
    if (!res.retryable) {
      throw new UpstreamAiError(
        `Google Gemini rejected the request (HTTP ${res.status}).`,
        res.status >= 400 && res.status < 500 ? 502 : 503,
        { faultSource: 'ai_provider', errorCode: `GEMINI_HTTP_${res.status}`, attempts }
      );
    }
    console.warn(`Falling back from ${spec.model} after HTTP ${res.status}...`);
  }

  // Cross-provider ₹0 failsafe via OpenRouter free vision router within remaining wall-clock budget
  if (params.openRouterApiKey) {
    const orModel = params.openRouterModel || 'openrouter/free';
    for (let attempt = 1; attempt <= 2; attempt++) {
      const remainingMs = params.deadlineMs - Date.now();
      if (remainingMs < 4_000 || params.parentSignal.aborted) {
        lastStatus = 504;
        break;
      }
      params.onProgress?.(
        attempt === 1
          ? 'Google Gemini is busy — trying backup AI...'
          : 'Retrying backup AI provider...',
        `OpenRouter free vision (${attempt}/2)`
      );
      const orRes = await callOpenRouterFreeVision({
        openRouterApiKey: params.openRouterApiKey,
        model: orModel,
        mimeType: params.mimeType,
        imageBase64: params.imageBase64,
        prompt: params.prompt,
        parentSignal: params.parentSignal,
        timeoutMs: Math.min(14_000, remainingMs - 500),
      });
      if (orRes.ok) {
        return { parsed: orRes.parsed, modelUsed: orRes.modelUsed };
      }
      lastStatus = orRes.status;
      attempts.push({
        provider: 'OpenRouter',
        model: orModel,
        status: orRes.status,
        reason: summarizeAttemptReason(orRes.status, orRes.detail),
      });
      if (!orRes.retryable) break;
    }
  } else {
    console.warn('OPENROUTER_API_KEY not configured; skipping cross-provider free fallback.');
  }

  if (lastStatus === 429) {
    throw new UpstreamAiError(
      'External AI cloud servers hit their free-tier rate limit. Please wait a minute and retry.',
      503,
      { faultSource: 'ai_provider', errorCode: 'AI_RATE_LIMITED', attempts }
    );
  }
  const code = lastStatus === 504 ? 'AI_TIMEOUT' : 'AI_OVERLOADED';
  throw new UpstreamAiError(
    'External AI vision servers (Google Gemini / OpenRouter) are experiencing high demand right now.',
    503,
    { faultSource: 'ai_provider', errorCode: code, attempts }
  );
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: buildCorsHeaders(req) });
  }
  if (req.method !== 'POST') {
    return jsonResponse(req, { error: 'Method Not Allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const geminiApiKey = Deno.env.get('GEMINI_API_KEY') ?? '';
  const openRouterApiKey = Deno.env.get('OPENROUTER_API_KEY') ?? '';
  const openRouterModel = Deno.env.get('OPENROUTER_FREE_MODEL') ?? 'openrouter/free';

  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey || !geminiApiKey) {
    return jsonResponse(
      req,
      {
        error: 'Server configuration incomplete.',
        faultSource: 'app_server',
        errorCode: 'CONFIG_MISSING',
      },
      500
    );
  }

  let quotaConsumedForUserId: string | null = null;
  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return jsonResponse(
        req,
        {
          error: 'Sign in with Google or Email to use AI Magic Scan.',
          faultSource: 'auth',
          errorCode: 'UNAUTHORIZED',
        },
        401
      );
    }

    const token = authHeader.slice('Bearer '.length).trim();
    const supabaseUserClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user },
      error: userError,
    } = await supabaseUserClient.auth.getUser(token);
    if (userError || !user) {
      return jsonResponse(
        req,
        {
          error: 'Your login session expired. Sign in again to scan.',
          faultSource: 'auth',
          errorCode: 'SESSION_EXPIRED',
        },
        401
      );
    }
    if (user.is_anonymous) {
      return jsonResponse(
        req,
        {
          error: 'Link a Google or Email account to use AI Magic Scan.',
          faultSource: 'auth',
          errorCode: 'ANON_NOT_ALLOWED',
        },
        403
      );
    }

    const body = (await req.json()) as Record<string, unknown>;
    const wantsStream = body.stream === true;
    const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim() : 'image/jpeg';

    if (!imageBase64) {
      return jsonResponse(
        req,
        {
          error: 'No receipt image was received.',
          faultSource: 'receipt_image',
          errorCode: 'NO_IMAGE',
        },
        400
      );
    }
    if (imageBase64.length > MAX_BASE64_LENGTH) {
      return jsonResponse(
        req,
        {
          error: 'Receipt image is too large. Move closer to the bill and retake.',
          faultSource: 'receipt_image',
          errorCode: 'IMAGE_TOO_LARGE',
        },
        413
      );
    }
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      return jsonResponse(
        req,
        {
          error: 'Unsupported image format. Use JPEG, PNG, or WebP.',
          faultSource: 'receipt_image',
          errorCode: 'BAD_MIME',
        },
        400
      );
    }

    const existingTaxes = sanitizeExistingTaxes(body.currentTaxes);
    const rawRules =
      body.currentRules && typeof body.currentRules === 'object'
        ? (body.currentRules as Record<string, unknown>)
        : {};
    const clientVenueName =
      typeof rawRules.venueName === 'string' ? rawRules.venueName.trim().slice(0, 80) : '';

    let matchedVenue: MatchedVenueRecord | null = null;
    if (clientVenueName.length >= 2) {
      const { data: venueRows } = await supabaseAdmin.rpc('search_venues', {
        search_term: clientVenueName,
      });
      if (
        Array.isArray(venueRows) &&
        venueRows.length > 0 &&
        Number(venueRows[0].similarity || 0) >= 0.45
      ) {
        matchedVenue = venueRows[0] as MatchedVenueRecord;
      }
    }

    const { data: quotaRows, error: quotaError } = await supabaseAdmin.rpc(
      'consume_ai_scan_quota',
      { p_user_id: user.id, p_monthly_limit: 3 }
    );
    if (quotaError) {
      console.error('Quota RPC error:', quotaError);
      return jsonResponse(
        req,
        {
          error: 'Could not verify your scan quota right now.',
          faultSource: 'app_server',
          errorCode: 'QUOTA_RPC_ERROR',
        },
        500
      );
    }
    const quota = Array.isArray(quotaRows) ? quotaRows[0] : quotaRows;
    if (!quota?.allowed) {
      return jsonResponse(
        req,
        {
          error: 'RATE_LIMIT_REACHED',
          faultSource: 'quota',
          errorCode: 'RATE_LIMIT_REACHED',
        },
        402
      );
    }
    quotaConsumedForUserId = user.id;

    const runPipeline = async (emitStatus: (label: string, detail?: string) => void) => {
      const deadlineMs = Date.now() + PIPELINE_BUDGET_MS;
      const baseSystemPrompt = `You are a forensic Indian restaurant, pub, and retail receipt OCR & POS tax accountant. Extract every line item, tax bracket, service charge rule, discount, venue name, and bottom-of-bill printed summary into the JSON schema.
EXISTING SESSION TAX PRESETS:
${JSON.stringify(existingTaxes)}
${
  matchedVenue
    ? `COMMUNITY-VERIFIED VENUE TAX PROFILE (${matchedVenue.name}):
- Service Charge Rate: ${Number(matchedVenue.service_charge_rate || 0) * 100}%
- Verified Tax Brackets: ${JSON.stringify(matchedVenue.tax_presets)}
(Use this as a strong prior, while still verifying against the printed numbers on this specific bill.)`
    : ''
}
CRITICAL INDIAN POS EXTRACTION & TAX RULES:
1. CHARACTER-ACCURATE TRANSCRIPTION: Read every dish, cocktail, beer, spirit, smoke, and MRP item carefully character-by-character. Do NOT include Subtotal, Tax, Service Charge, Discount, or Round-Off summary lines as items.
2. UNIT PRICE & QTY: Set 'qty' and per-unit 'price' (before item discount) so qty * price equals the line's pre-discount amount.
3. COMBINING INDIAN CGST + SGST & MULTI-TAX ROUTING:
   - Indian receipts print CGST and SGST on separate lines (e.g., "CGST 2.5%" + "SGST 2.5%", or "CGST 9%" + "SGST 9%").
   - NEVER output separate CGST-only or SGST-only brackets! Always combine CGST X% + SGST X% into ONE combined rate 2X% with "isGstSplit": true and "split": true.
   - Classify each item's 'taxCategory':
     * "food_gst": Food dishes, starters, burgers, platters, and non-alcoholic mixers/juices/water taxed at 5% or 18% split CGST+SGST.
     * "alcohol_vat": Beer, draught, wine, IMFL, spirits, AND house cocktails (if the bill only prints Food CGST/SGST with NO separate alcohol VAT line, liquor & cocktails have 0% extra tax — map them to the 0% Exempt preset!).
     * "tobacco_sin": Cigarettes, smokes, hookah, tobacco (28% or 40% split CGST+SGST).
     * "exempt_mrp": Tax-inclusive bar liquor/cocktails (when no separate VAT line is printed) or 0% MRP items.
   - Use the printed CGST/SGST amount at the bottom of the bill as a mathematical check.
4. SERVICE CHARGE (SC) — PARTIAL APPLICABILITY & TAX TOPOLOGY:
   - Set 'serviceChargeRate' as a decimal (e.g. 0.075 for 7.5%, 0.1 for 10%).
   - 'scTaxPresetId': "inherit" (GST/VAT on Base + SC), "<food-gst-id-or-tempId>" (SC taxed under one bracket), or "none" (untaxed SC).
5. 3-LAYER DISCOUNTS:
   - Item/Category discount -> 'discountType' and 'discountValue' on the specific item(s).
   - Pre-Tax restaurant discount -> sessionRules 'discountType', 'discountValue', 'discountMode': "pre-tax".
   - Post-Tax coupon/app discount -> sessionRules 'postTaxDiscountType' and 'postTaxDiscountValue'.
6. PRINTED SUMMARY ANCHORS: Populate 'printedSummary' with exact printed SubTotal, Service Charge, every printed Tax line + amount, Discount, Round-Off, and Grand Total.`;

      const pass1 = await callGeminiWithFallback({
        geminiApiKey,
        openRouterApiKey,
        openRouterModel,
        mimeType,
        imageBase64,
        prompt: baseSystemPrompt,
        parentSignal: req.signal,
        deadlineMs,
        onProgress: emitStatus,
      });

      let extracted = pass1.parsed;
      let modelUsed = pass1.modelUsed;
      emitStatus(
        'Verifying GST/VAT, service charge & Grand Total...',
        `${extracted.items?.length || 0} items found`
      );

      if (!matchedVenue && extracted.venueName && extracted.venueName.length >= 2) {
        const { data: venueRows } = await supabaseAdmin.rpc('search_venues', {
          search_term: extracted.venueName,
        });
        if (
          Array.isArray(venueRows) &&
          venueRows.length > 0 &&
          Number(venueRows[0].similarity || 0) >= 0.5
        ) {
          matchedVenue = venueRows[0] as MatchedVenueRecord;
        }
      }

      let reconciled = reconcileAndVerifyReceipt({
        raw: extracted,
        existingTaxes,
        matchedVenue,
      });

      // Targeted Pass 2 self-correction strictly within remaining budget
      if (
        deadlineMs - Date.now() >= 12_000 &&
        !req.signal.aborted &&
        reconciled.verification.printedGrandTotal !== null &&
        !reconciled.verification.matchedPrintedTotal
      ) {
        emitStatus(
          'Double-checking bill math against printed total...',
          `Diff ₹${Math.abs(reconciled.verification.delta).toFixed(2)}`
        );
        const correctionPrompt = `${baseSystemPrompt}
SELF-CORRECTION AUDIT ALERT (PREVIOUS PASS MISMATCH):
- Printed Grand Total on receipt: ₹${reconciled.verification.printedGrandTotal}
- Your previous extraction computed: ₹${reconciled.verification.computedGrandTotal} (Difference: ₹${reconciled.verification.delta})
- Previous items extracted: ${JSON.stringify(extracted.items)}
- Previous sessionRules: ${JSON.stringify(extracted.sessionRules)}
Re-examine the image carefully to find the exact cause of the ₹${Math.abs(reconciled.verification.delta)} difference and fix items, tax brackets, or sessionRules so computed Grand Total matches ₹${reconciled.verification.printedGrandTotal} within ₹1.`;
        try {
          const pass2 = await callGeminiWithFallback({
            geminiApiKey,
            openRouterApiKey,
            openRouterModel,
            mimeType,
            imageBase64,
            prompt: correctionPrompt,
            parentSignal: req.signal,
            deadlineMs,
            preferredModel: modelUsed,
          });
          const reVerified = reconcileAndVerifyReceipt({
            raw: pass2.parsed,
            existingTaxes,
            matchedVenue,
          });
          if (Math.abs(reVerified.verification.delta) <= Math.abs(reconciled.verification.delta)) {
            extracted = pass2.parsed;
            modelUsed = pass2.modelUsed;
            reconciled = reVerified;
          }
        } catch {
          // Keep Pass 1 result if Pass 2 fails transiently
        }
      }

      quotaConsumedForUserId = null;
      return {
        ...reconciled.normalized,
        modelUsed,
        matchedVenue: matchedVenue ? { id: matchedVenue.id, name: matchedVenue.name } : null,
        verification: reconciled.verification,
      };
    };

    if (wantsStream) {
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        async start(controller) {
          const send = (event: Record<string, unknown>) => {
            try {
              controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
            } catch {
              // Stream already closed by client
            }
          };
          try {
            const result = await runPipeline((label, detail) =>
              send({ type: 'status', label, detail })
            );
            send({ type: 'result', data: result });
          } catch (error) {
            if (quotaConsumedForUserId) {
              await supabaseAdmin.rpc('refund_ai_scan_quota', {
                p_user_id: quotaConsumedForUserId,
              });
              quotaConsumedForUserId = null;
            }
            const isAiErr = error instanceof UpstreamAiError;
            send({
              type: 'error',
              status: isAiErr ? error.status : 500,
              error:
                error instanceof Error
                  ? error.message
                  : 'Failed to process receipt. Please try again.',
              faultSource: isAiErr ? error.faultSource : 'app_server',
              errorCode: isAiErr ? error.errorCode : 'UNEXPECTED_ERROR',
              attempts: isAiErr ? error.attempts : [],
            });
          } finally {
            try {
              controller.close();
            } catch {
              // Ignore double close
            }
          }
        },
      });
      return new Response(stream, {
        status: 200,
        headers: {
          ...buildCorsHeaders(req),
          'Content-Type': 'application/x-ndjson',
          'Cache-Control': 'no-cache',
        },
      });
    }

    const result = await runPipeline(() => {});
    return jsonResponse(req, result, 200);
  } catch (error) {
    if (quotaConsumedForUserId) {
      await supabaseAdmin.rpc('refund_ai_scan_quota', {
        p_user_id: quotaConsumedForUserId,
      });
    }
    const isAiErr = error instanceof UpstreamAiError;
    const errMessage =
      error instanceof Error ? error.message : 'Failed to process receipt. Please try again.';
    const status = isAiErr ? error.status : 500;
    return jsonResponse(
      req,
      {
        error: errMessage,
        faultSource: isAiErr ? error.faultSource : 'app_server',
        errorCode: isAiErr ? error.errorCode : 'UNEXPECTED_ERROR',
        attempts: isAiErr ? error.attempts : [],
      },
      status
    );
  }
});
