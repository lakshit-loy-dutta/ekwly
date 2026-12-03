import { useState, useRef, useEffect } from 'react';
import { Camera, MediaTypeSelection } from '@capacitor/camera';
import { Capacitor } from '@capacitor/core';
import { supabase } from '../../lib/supabase';
import { useSessionContext } from '../../lib/SessionContext';
import { utils, showToast } from '../../lib/utils';
import { invalidateUserEntitlement } from '../../lib/entitlements';
import type { BillItem, TaxPreset } from '../../lib/types';
import BrandLoader from '../ui/BrandLoader';
import ProUpgradeSheet from '../ui/ProUpgradeSheet';
import {
  AlertCircle,
  Camera as CameraIcon,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudOff,
  Copy,
  Image as ImageIcon,
  Plus,
  RotateCcw,
  Sparkles,
  WifiOff,
} from 'lucide-react';

interface Props {
  onScanComplete?: () => void;
  onOpenManualAdd?: () => void;
}

type FaultSource = 'ai_provider' | 'network' | 'receipt_image' | 'auth' | 'quota' | 'app_server';

interface ProviderAttempt {
  provider: string;
  model: string;
  status: number;
  reason: string;
}

interface ScanFailureInfo {
  faultSource: FaultSource;
  errorCode: string;
  message: string;
  attempts: ProviderAttempt[];
  timestamp: string;
}

interface ScanStepLog {
  label: string;
  detail?: string;
}

interface ScannedTaxPresetPayload {
  tempId?: string;
  name?: string;
  rate?: number;
  split?: boolean;
}

interface ScannedItemPayload {
  name?: string;
  qty?: number;
  price?: number;
  unitPrice?: number;
  taxPresetId?: string;
  taxRatePct?: number;
  applySC?: boolean;
  applyDiscount?: boolean;
  discountType?: string;
  discountValue?: number;
}

interface ScannedReceiptResponse {
  error?: string;
  faultSource?: FaultSource;
  errorCode?: string;
  attempts?: ProviderAttempt[];
  modelUsed?: string;
  venueName?: string;
  matchedVenue?: { id: string; name: string } | null;
  verification?: {
    printedGrandTotal: number | null;
    computedGrandTotal: number;
    delta: number;
    matchedPrintedTotal: boolean;
    autoSolvedScTopology: boolean;
  };
  sessionRules?: {
    isScApplicable?: boolean;
    serviceChargeRate?: number;
    scTaxPresetId?: string;
    discountType?: 'none' | 'percentage' | 'flat';
    discountValue?: string;
    discountMode?: 'pre-tax' | 'post-tax';
    postTaxDiscountType?: 'none' | 'percentage' | 'flat';
    postTaxDiscountValue?: string;
    roundOffOverride?: number | null;
  };
  newTaxPresets?: ScannedTaxPresetPayload[];
  items?: ScannedItemPayload[];
}

function getFaultPresentation(fault: FaultSource): {
  badge: string;
  responsibility: string;
  toneClass: string;
} {
  switch (fault) {
    case 'ai_provider':
      return {
        badge: 'External AI servers busy',
        responsibility:
          'This outage is on Google Gemini / OpenRouter cloud servers — not Ekwly. Your scan quota was not charged.',
        toneClass: 'bg-amber-500/12 border-amber-500/35 text-amber-500',
      };
    case 'network':
      return {
        badge: 'Internet connection issue',
        responsibility:
          'Your device could not reach the server. Check your mobile data or Wi-Fi and tap retry.',
        toneClass: 'bg-amber-500/12 border-amber-500/35 text-amber-500',
      };
    case 'receipt_image':
      return {
        badge: 'Receipt photo unreadable',
        responsibility:
          'The photo looked blurry, cropped, or lacked visible item prices. Try shooting straight-on in good light.',
        toneClass: 'bg-primary/12 border-primary/35 text-primary',
      };
    case 'auth':
      return {
        badge: 'Sign-in required',
        responsibility: 'Link a Google or Email account to use AI Magic Scan.',
        toneClass: 'bg-primary/12 border-primary/35 text-primary',
      };
    case 'quota':
      return {
        badge: 'Monthly free limit reached',
        responsibility: 'Upgrade to Pro or a ₹49 7-Day Vacation Pass for unlimited scans.',
        toneClass: 'bg-primary/12 border-primary/35 text-primary',
      };
    default:
      return {
        badge: 'Ekwly server error',
        responsibility:
          'Something went wrong on our side — your scan quota was not charged. Copy the details below to report it.',
        toneClass: 'bg-danger/12 border-danger/35 text-danger',
      };
  }
}

export default function MagicScanner({ onScanComplete, onOpenManualAdd }: Props) {
  const { isHost, taxPresets, sessionRules, currentUserId, actions } = useSessionContext();
  const [isScanning, setIsScanning] = useState(false);
  const [showPaywall, setShowPaywall] = useState(false);
  const [userEmail, setUserEmail] = useState('');
  const [lastCompressedBase64, setLastCompressedBase64] = useState<string | null>(null);
  const [failureInfo, setFailureInfo] = useState<ScanFailureInfo | null>(null);
  const [showTechDetails, setShowTechDetails] = useState(false);
  const [steps, setSteps] = useState<ScanStepLog[]>([]);
  const [elapsedSec, setElapsedSec] = useState(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isScanning) {
      setElapsedSec(0);
      return;
    }
    const started = Date.now();
    const timer = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - started) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isScanning]);

  if (!isHost) return null;

  const pushStep = (label: string, detail?: string) => {
    setSteps((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.label === label && last.detail === detail) return prev;
      return [...prev, { label, detail }];
    });
  };

  /**
   * Preserves crisp horizontal character detail on tall/narrow Indian thermal receipts:
   * - Constrains the SHORT edge up to 1400px (preventing width crushing to ~400px).
   * - Allows tall vertical bills up to 3000px.
   * - Normalizes contrast in grayscale so faint thermal print reads accurately.
   */
  const compressImageToBase64 = (fileOrBlob: Blob): Promise<string> => {
    return new Promise((resolve, reject) => {
      const objectUrl = URL.createObjectURL(fileOrBlob);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(objectUrl);
        const canvas = document.createElement('canvas');
        const MAX_SHORT_EDGE = 1400;
        const MAX_LONG_EDGE = 3000;
        let width = img.width;
        let height = img.height;
        const shortEdge = Math.min(width, height);
        const longEdge = Math.max(width, height);
        let scale = 1;
        if (shortEdge > MAX_SHORT_EDGE) {
          scale = Math.min(scale, MAX_SHORT_EDGE / shortEdge);
        }
        if (longEdge * scale > MAX_LONG_EDGE) {
          scale = MAX_LONG_EDGE / longEdge;
        }
        width = Math.max(1, Math.round(width * scale));
        height = Math.max(1, Math.round(height * scale));
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas context unavailable'));
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        if ('filter' in ctx) {
          ctx.filter = 'grayscale(1) contrast(1.14)';
        }
        ctx.drawImage(img, 0, 0, width, height);
        let dataUrl = canvas.toDataURL('image/jpeg', 0.9);
        let base64Clean = dataUrl.split(',')[1] || '';
        if (base64Clean.length > 3_800_000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.82);
          base64Clean = dataUrl.split(',')[1] || '';
        }
        resolve(base64Clean);
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error('Failed to decode receipt image'));
      };
      img.src = objectUrl;
    });
  };

  const applyScannedReceiptData = async (data: ScannedReceiptResponse) => {
    if (!Array.isArray(data.items) || data.items.length === 0) {
      throw {
        faultSource: 'receipt_image' as FaultSource,
        errorCode: 'NO_ITEMS_FOUND',
        message: 'No line items were detected on this photo.',
        attempts: [],
      };
    }

    pushStep('Saving dishes & tax brackets to bill...', `${data.items.length} items`);

    // 1. Add ONLY new tax brackets without deleting existing ones
    const allPresets: TaxPreset[] = [...taxPresets];
    const onlyNewPresets: TaxPreset[] = [];
    const tempIdToRealId = new Map<string, string>();
    if (Array.isArray(data.newTaxPresets)) {
      for (const tp of data.newTaxPresets) {
        const rateNum = Number(tp.rate);
        const shouldSplit = tp.split !== false;
        const existing = allPresets.find(
          (p) => Math.abs(p.rate - rateNum) < 0.15 && Boolean(p.split) === shouldSplit
        );
        if (existing) {
          if (tp.tempId) tempIdToRealId.set(tp.tempId, existing.id);
        } else if (Number.isFinite(rateNum) && rateNum >= 0) {
          const newRealId = utils.generateId();
          if (tp.tempId) tempIdToRealId.set(tp.tempId, newRealId);
          const created: TaxPreset = {
            id: newRealId,
            name: tp.name?.trim() || `Tax ${rateNum}%`,
            rate: rateNum,
            split: tp.split !== false,
          };
          allPresets.push(created);
          onlyNewPresets.push(created);
        }
      }
    }
    if (onlyNewPresets.length > 0) {
      await actions.addTaxPresetsBatchToDB(onlyNewPresets);
    }

    // 2. Apply extracted sessionRules & detected Venue Name
    const rules = data.sessionRules || {};
    const normScRate = utils.normalizeScRate(rules.serviceChargeRate);
    const isScOn =
      rules.isScApplicable !== undefined ? Boolean(rules.isScApplicable) : normScRate > 0;
    let resolvedScTaxPresetId = rules.scTaxPresetId || 'inherit';
    if (tempIdToRealId.has(resolvedScTaxPresetId)) {
      resolvedScTaxPresetId = tempIdToRealId.get(resolvedScTaxPresetId)!;
    } else if (
      resolvedScTaxPresetId !== 'inherit' &&
      resolvedScTaxPresetId !== 'none' &&
      !allPresets.some((p) => p.id === resolvedScTaxPresetId)
    ) {
      const foodPreset = allPresets.find((t) => Math.abs(t.rate - 5) < 0.5) || allPresets[0];
      resolvedScTaxPresetId = foodPreset ? foodPreset.id : 'inherit';
    }
    const resolvedVenueName = data.matchedVenue?.name || data.venueName;
    await actions.updateSessionRulesInDB({
      ...(!sessionRules.venueName && resolvedVenueName ? { venueName: resolvedVenueName } : {}),
      isScApplicable: isScOn,
      serviceChargeRate: isScOn ? normScRate : 0,
      scTaxPresetId: isScOn ? resolvedScTaxPresetId : 'none',
      ...(rules.roundOffOverride !== undefined ? { roundOffOverride: rules.roundOffOverride } : {}),
      ...(rules.discountType && rules.discountType !== 'none'
        ? {
            discountType: rules.discountType,
            discountValue: String(rules.discountValue || ''),
            discountMode: rules.discountMode || 'pre-tax',
          }
        : {}),
      ...(rules.postTaxDiscountType && rules.postTaxDiscountType !== 'none'
        ? {
            postTaxDiscountType: rules.postTaxDiscountType,
            postTaxDiscountValue: String(rules.postTaxDiscountValue || ''),
          }
        : {}),
    });

    // 3. Map & batch-insert all extracted line items
    const mappedItems: BillItem[] = data.items.map((raw) => {
      const qty = Math.max(0.01, Number(raw.qty) || 1);
      const unitPrice = Math.max(0, Number(raw.price ?? raw.unitPrice ?? 0));
      const rawPresetId = String(raw.taxPresetId || '');
      const mappedPresetId = tempIdToRealId.get(rawPresetId) || rawPresetId;
      const matchedPreset =
        allPresets.find((p) => p.id === mappedPresetId) ||
        (raw.taxRatePct !== undefined
          ? allPresets.find((p) => Math.abs(p.rate - Number(raw.taxRatePct)) < 0.5)
          : undefined) ||
        allPresets[0];
      return {
        id: utils.generateId(),
        name: String(raw.name || 'Item').trim(),
        qty,
        unitPrice,
        taxRate: matchedPreset ? matchedPreset.rate / 100 : 0,
        taxPresetId: matchedPreset ? matchedPreset.id : '',
        applySC: raw.applySC !== false,
        applyDiscount: raw.applyDiscount !== false,
        discountType:
          raw.discountType === 'percentage' || raw.discountType === 'flat'
            ? raw.discountType
            : 'none',
        discountValue: Number(raw.discountValue || 0),
        totalBase: utils.round2(qty * unitPrice),
      };
    });

    if (mappedItems.length > 0) {
      await actions.addItemsBatchToDB(mappedItems);
    }

    setLastCompressedBase64(null);
    setFailureInfo(null);
    invalidateUserEntitlement(currentUserId);
    utils.haptic('heavy');

    const v = data.verification;
    if (v && v.printedGrandTotal !== null && !v.matchedPrintedTotal) {
      showToast(
        `Extracted ${mappedItems.length} items (Bill ₹${v.printedGrandTotal} vs ₹${v.computedGrandTotal} — check smudged lines).`,
        'default'
      );
    } else {
      const venueSuffix = resolvedVenueName ? ` from ${resolvedVenueName}` : '';
      showToast(
        `Verified ${mappedItems.length} items${venueSuffix} to the exact rupee!`,
        'success'
      );
    }
    if (onScanComplete) onScanComplete();
  };

  const processBase64Receipt = async (imageBase64: string, preExistingSteps?: ScanStepLog[]) => {
    setIsScanning(true);
    setFailureInfo(null);
    setShowTechDetails(false);
    setLastCompressedBase64(imageBase64);
    setSteps(preExistingSteps || [{ label: 'Photo ready for scan' }]);

    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setFailureInfo({
          faultSource: 'network',
          errorCode: 'OFFLINE',
          message: 'Your phone is currently offline.',
          attempts: [],
          timestamp: new Date().toISOString(),
        });
        return;
      }

      pushStep('Checking account & scan quota...');
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.access_token || session.user?.is_anonymous) {
        setFailureInfo({
          faultSource: 'auth',
          errorCode: 'ANON_NOT_ALLOWED',
          message: 'Sign in with Google or Email to use AI Magic Scan.',
          attempts: [],
          timestamp: new Date().toISOString(),
        });
        return;
      }
      if (session.user?.email) setUserEmail(session.user.email);

      const supabaseUrl = import.meta.env.PUBLIC_SUPABASE_URL;
      const supabaseAnonKey = import.meta.env.PUBLIC_SUPABASE_ANON_KEY;
      if (!supabaseUrl || !supabaseAnonKey) {
        throw {
          faultSource: 'app_server' as FaultSource,
          errorCode: 'CLIENT_ENV_MISSING',
          message: 'App backend URL is missing in this build.',
          attempts: [],
        };
      }

      pushStep('Uploading receipt to scanner...');
      let response: Response;
      try {
        response = await fetch(`${supabaseUrl}/functions/v1/scan-receipt`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
            apikey: supabaseAnonKey,
          },
          body: JSON.stringify({
            stream: true,
            imageBase64,
            mimeType: 'image/jpeg',
            currentRules: sessionRules,
            currentTaxes: taxPresets,
          }),
        });
      } catch {
        setFailureInfo({
          faultSource: 'network',
          errorCode: 'NETWORK_FETCH_FAILED',
          message: 'Could not connect to the scanner service. Check your internet connection.',
          attempts: [],
          timestamp: new Date().toISOString(),
        });
        return;
      }

      const contentType = response.headers.get('content-type') || '';

      // Non-streaming JSON response (e.g. 401/402/403/413/500 before stream started)
      if (!response.ok || !contentType.includes('application/x-ndjson')) {
        const body = (await response.json().catch(() => ({}))) as ScannedReceiptResponse;
        if (response.status === 402 || String(body.error || '').includes('RATE_LIMIT_REACHED')) {
          setShowPaywall(true);
          return;
        }
        if (response.ok && Array.isArray(body.items)) {
          await applyScannedReceiptData(body);
          return;
        }
        setFailureInfo({
          faultSource:
            body.faultSource ||
            (response.status === 503 || response.status === 504 ? 'ai_provider' : 'app_server'),
          errorCode: body.errorCode || `HTTP_${response.status}`,
          message: body.error || `Scanner returned HTTP ${response.status}.`,
          attempts: Array.isArray(body.attempts) ? body.attempts : [],
          timestamp: new Date().toISOString(),
        });
        return;
      }

      // Live NDJSON stream consumption
      const reader = response.body?.getReader();
      if (!reader) {
        throw {
          faultSource: 'app_server' as FaultSource,
          errorCode: 'STREAM_UNSUPPORTED',
          message: 'Browser could not read live scan stream.',
          attempts: [],
        };
      }

      const decoder = new TextDecoder();
      let buffer = '';
      let finalResult: ScannedReceiptResponse | null = null;
      let streamFailure: ScanFailureInfo | null = null;

      const handleLine = (rawLine: string) => {
        const line = rawLine.trim();
        if (!line) return;
        const evt = JSON.parse(line) as {
          type?: 'status' | 'result' | 'error';
          label?: string;
          detail?: string;
          data?: ScannedReceiptResponse;
          error?: string;
          faultSource?: FaultSource;
          errorCode?: string;
          attempts?: ProviderAttempt[];
          status?: number;
        };
        if (evt.type === 'status' && evt.label) {
          pushStep(evt.label, evt.detail);
        } else if (evt.type === 'result' && evt.data) {
          finalResult = evt.data;
        } else if (evt.type === 'error') {
          streamFailure = {
            faultSource: evt.faultSource || 'ai_provider',
            errorCode: evt.errorCode || `HTTP_${evt.status || 500}`,
            message: evt.error || 'Failed to scan receipt.',
            attempts: Array.isArray(evt.attempts) ? evt.attempts : [],
            timestamp: new Date().toISOString(),
          };
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const l of lines) handleLine(l);
      }
      if (buffer.trim()) handleLine(buffer);

      if (streamFailure) {
        setFailureInfo(streamFailure);
        return;
      }
      if (finalResult) {
        await applyScannedReceiptData(finalResult);
        return;
      }

      setFailureInfo({
        faultSource: 'ai_provider',
        errorCode: 'INCOMPLETE_STREAM',
        message: 'The AI cloud server closed the connection before finishing.',
        attempts: [],
        timestamp: new Date().toISOString(),
      });
    } catch (err: unknown) {
      const structured = err as Partial<ScanFailureInfo>;
      setFailureInfo({
        faultSource: structured?.faultSource || 'app_server',
        errorCode: structured?.errorCode || 'CLIENT_ERROR',
        message:
          structured?.message ||
          (err instanceof Error ? err.message : 'Unexpected error while scanning receipt.'),
        attempts: Array.isArray(structured?.attempts) ? structured.attempts : [],
        timestamp: new Date().toISOString(),
      });
    } finally {
      setIsScanning(false);
    }
  };

  const compressAndRun = async (blob: Blob) => {
    setIsScanning(true);
    setFailureInfo(null);
    setSteps([{ label: 'Optimizing receipt photo on device...' }]);
    try {
      const base64 = await compressImageToBase64(blob);
      await processBase64Receipt(base64, [{ label: 'Optimized receipt photo' }]);
    } catch (err) {
      setIsScanning(false);
      setFailureInfo({
        faultSource: 'receipt_image',
        errorCode: 'IMAGE_DECODE_FAILED',
        message: err instanceof Error ? err.message : 'Could not read this image file.',
        attempts: [],
        timestamp: new Date().toISOString(),
      });
    }
  };

  const handleNativeCamera = async (mode: 'camera' | 'gallery') => {
    try {
      let webPath: string | undefined;
      if (mode === 'camera') {
        const photo = await Camera.takePhoto({ quality: 92 });
        webPath = photo.webPath;
      } else {
        const { results } = await Camera.chooseFromGallery({
          mediaType: MediaTypeSelection.Photo,
          allowMultipleSelection: false,
          quality: 92,
        });
        webPath = results?.[0]?.webPath;
      }
      if (!webPath) return;
      const response = await fetch(webPath);
      const blob = await response.blob();
      await compressAndRun(blob);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('cancelled')) return;
      showToast('Camera capture cancelled or unavailable.', 'default');
    }
  };

  const handleWebFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await compressAndRun(file);
    } finally {
      if (e.target) e.target.value = '';
    }
  };

  const handleCopyDiagnostic = () => {
    if (!failureInfo) return;
    const report = [
      `Ekwly Magic Scan Report (${failureInfo.timestamp})`,
      `Fault Source: ${failureInfo.faultSource}`,
      `Code: ${failureInfo.errorCode}`,
      `Message: ${failureInfo.message}`,
      `Platform: ${Capacitor.getPlatform()}`,
      ...(failureInfo.attempts.length > 0
        ? [
            'Model Trace:',
            ...failureInfo.attempts.map(
              (a) => `  - ${a.provider} (${a.model}): ${a.reason} [HTTP ${a.status}]`
            ),
          ]
        : []),
    ].join('\n');
    navigator.clipboard?.writeText(report);
    showToast('Diagnostic details copied.', 'success');
  };

  const activeStep = steps[steps.length - 1];
  const faultMeta = failureInfo ? getFaultPresentation(failureInfo.faultSource) : null;

  return (
    <div className="flex flex-col gap-4 pb-2">
      <ProUpgradeSheet
        isOpen={showPaywall}
        onClose={() => setShowPaywall(false)}
        userId={currentUserId}
        userEmail={userEmail}
        reasonTitle="No free Magic Scans left this month"
      />
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleWebFileSelect}
        className="hidden"
      />

      {isScanning ? (
        <div className="py-3 flex flex-col items-center gap-4">
          <BrandLoader state="scan" label={activeStep?.label || 'Scanning receipt...'} />
          <div className="w-full bg-page border border-border rounded-2xl p-3.5 flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs pb-1 border-b border-border/60">
              <span className="font-semibold text-muted">Live scan progress</span>
              <span className="font-mono font-semibold text-primary tabular-nums">
                {elapsedSec}s
              </span>
            </div>
            <div className="flex flex-col gap-1.5">
              {steps.map((s, idx) => {
                const isLatest = idx === steps.length - 1;
                return (
                  <div key={`${s.label}-${idx}`} className="flex items-start gap-2 text-xs">
                    {isLatest ? (
                      <span className="w-3.5 h-3.5 mt-0.5 rounded-full border-2 border-primary border-t-transparent animate-spin shrink-0" />
                    ) : (
                      <CheckCircle2 size={14} className="text-emerald-500 mt-0.5 shrink-0" />
                    )}
                    <div className="flex flex-col min-w-0">
                      <span className={isLatest ? 'font-semibold text-main' : 'text-muted'}>
                        {s.label}
                      </span>
                      {s.detail && <span className="text-[0.68rem] text-muted/85">{s.detail}</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <>
          {failureInfo && faultMeta ? (
            <div className="bg-page border border-border rounded-2xl p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${faultMeta.toneClass}`}
                >
                  {failureInfo.faultSource === 'network' ? (
                    <WifiOff size={13} />
                  ) : failureInfo.faultSource === 'ai_provider' ? (
                    <CloudOff size={13} />
                  ) : (
                    <AlertCircle size={13} />
                  )}
                  {faultMeta.badge}
                </span>
                <span className="text-[0.68rem] font-mono text-muted">{failureInfo.errorCode}</span>
              </div>

              <div className="flex flex-col gap-1">
                <p className="text-xs font-semibold text-main leading-relaxed">
                  {failureInfo.message}
                </p>
                <p className="text-xs text-muted leading-relaxed">{faultMeta.responsibility}</p>
              </div>

              {/* Expandable Diagnostic Trace + Copy for Feedback */}
              <div className="border-t border-border/70 pt-2">
                <button
                  type="button"
                  onClick={() => setShowTechDetails(!showTechDetails)}
                  className="w-full flex items-center justify-between text-xs font-semibold text-muted hover:text-main py-1"
                >
                  <span>
                    Technical details
                    {failureInfo.attempts.length > 0
                      ? ` (${failureInfo.attempts.length} AI attempts)`
                      : ''}
                  </span>
                  {showTechDetails ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </button>
                {showTechDetails && (
                  <div className="mt-2 bg-surface border border-border rounded-xl p-3 flex flex-col gap-2 text-[0.7rem] font-mono text-muted">
                    {failureInfo.attempts.length > 0 ? (
                      failureInfo.attempts.map((a, idx) => (
                        <div key={idx} className="flex justify-between gap-2">
                          <span className="truncate text-main">
                            {a.provider} · {a.model}
                          </span>
                          <span className="shrink-0 text-amber-500">HTTP {a.status}</span>
                        </div>
                      ))
                    ) : (
                      <span>Code: {failureInfo.errorCode}</span>
                    )}
                    <button
                      type="button"
                      onClick={handleCopyDiagnostic}
                      className="mt-1 h-8 px-2.5 rounded-lg bg-page border border-border text-primary font-sans font-semibold text-xs flex items-center justify-center gap-1.5"
                    >
                      <Copy size={12} /> Copy report for feedback
                    </button>
                  </div>
                )}
              </div>

              <div className="flex gap-2">
                {lastCompressedBase64 && (
                  <button
                    type="button"
                    onClick={() => {
                      utils.haptic('medium');
                      void processBase64Receipt(lastCompressedBase64);
                    }}
                    className="flex-1 h-10 bg-primary hover:bg-primary-hover text-white rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 active:scale-95 transition-transform"
                  >
                    <RotateCcw size={14} /> Retry same photo
                  </button>
                )}
                {onOpenManualAdd && (
                  <button
                    type="button"
                    onClick={() => {
                      utils.haptic('light');
                      onOpenManualAdd();
                    }}
                    className="h-10 px-3.5 bg-surface hover:bg-subtle text-main border border-border rounded-xl font-semibold text-xs flex items-center justify-center gap-1 shrink-0"
                  >
                    <Plus size={14} className="text-primary" /> Add manually
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="bg-primary/8 border border-primary/20 rounded-2xl p-4 flex items-start gap-3">
              <Sparkles size={20} className="text-primary shrink-0 mt-0.5" />
              <p className="text-xs text-muted leading-relaxed">
                Take a clear photo of your restaurant bill. Ekwly extracts every dish, routes Food
                GST vs. Liquor VAT, verifies Service Charge math, and matches the printed total.
              </p>
            </div>
          )}

          {Capacitor.isNativePlatform() ? (
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => handleNativeCamera('camera')}
                className="h-24 bg-primary hover:bg-primary-hover text-white rounded-2xl font-semibold text-xs flex flex-col items-center justify-center gap-2 shadow-sm active:scale-95 transition-transform"
              >
                <CameraIcon size={24} />
                <span>Take photo</span>
              </button>
              <button
                type="button"
                onClick={() => handleNativeCamera('gallery')}
                className="h-24 bg-page hover:bg-subtle text-main border border-border rounded-2xl font-semibold text-xs flex flex-col items-center justify-center gap-2 active:scale-95 transition-transform"
              >
                <ImageIcon size={24} className="text-primary" />
                <span>Pick from gallery</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full h-13 bg-primary hover:bg-primary-hover text-white rounded-2xl font-semibold text-sm flex items-center justify-center gap-2 shadow-sm active:scale-98 transition-transform"
            >
              <CameraIcon size={19} /> Snap or upload receipt photo
            </button>
          )}
        </>
      )}
    </div>
  );
}
