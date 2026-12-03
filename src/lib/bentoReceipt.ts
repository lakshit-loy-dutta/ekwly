import type { CalculationResult, IndividualBreakdown, SessionLedgerRow } from './types';
import { utils, showToast } from './utils';
import { drawBrandWordmarkOnCanvas, loadSvgElementAsImage } from './brandCanvas';
import { exportOrShareBlob } from './fileExport';

export interface CreditorQrEntry {
  creditorName: string;
  upiId: string;
  totalReceivable: number;
  qrSvgElement?: SVGElement | null;
}

export interface TransferQrEntry {
  debtorName: string;
  creditorName: string;
  upiId: string;
  amount: number;
  qrSvgElement?: SVGElement | null;
}

/**
 * Draws a skeuomorphic thermal receipt paper sheet with 28 serrated sawtooth teeth
 * at the top and bottom plus side ticket notches.
 */
export function drawSkeuomorphicReceiptSheet(
  ctx: CanvasRenderingContext2D,
  x: number,
  yTop: number,
  w: number,
  h: number,
  notchY: number
) {
  const teeth = 28;
  const toothW = w / teeth;
  const toothH = 16;
  const yBot = yTop + h;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x, yTop + toothH);

  // Top sawtooth blade edge
  for (let i = 0; i < teeth; i++) {
    const tx = x + i * toothW;
    ctx.lineTo(tx + toothW / 2, yTop);
    ctx.lineTo(tx + toothW, yTop + toothH);
  }

  // Right edge down to bottom sawtooth
  ctx.lineTo(x + w, yBot - toothH);

  // Bottom sawtooth blade edge
  for (let i = teeth - 1; i >= 0; i--) {
    const tx = x + i * toothW;
    ctx.lineTo(tx + toothW / 2, yBot);
    ctx.lineTo(tx, yBot - toothH);
  }

  ctx.closePath();

  // Neutral high-contrast Slate-Paper surface that works in both Light & Dark chat feeds
  const paperGrad = ctx.createLinearGradient(x, yTop, x, yBot);
  paperGrad.addColorStop(0, '#152238');
  paperGrad.addColorStop(1, '#111C2E');
  ctx.fillStyle = paperGrad;
  ctx.fill();

  ctx.strokeStyle = '#2C4263';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Perforated Ticket Notches + Dashed Tear Line
  ctx.fillStyle = '#070D19';
  ctx.beginPath();
  ctx.arc(x, notchY, 18, -Math.PI / 2, Math.PI / 2);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(x + w, notchY, 18, Math.PI / 2, -Math.PI / 2);
  ctx.fill();
  ctx.stroke();

  ctx.setLineDash([10, 10]);
  ctx.strokeStyle = '#3B557D';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + 26, notchY);
  ctx.lineTo(x + w - 26, notchY);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.restore();
}

export async function exportBentoReceiptImage(params: {
  calculationResult: CalculationResult;
  venueName: string;
  receiptTitle: string;
  ledger: SessionLedgerRow[];
  creditorQrList?: CreditorQrEntry[];
  transferQrList?: TransferQrEntry[];
  creditorUpi?: string | null;
  creditorName?: string | null;
  qrSvgElement?: SVGElement | null;
  mode?: 'share' | 'download';
}) {
  try {
    const {
      calculationResult,
      venueName,
      receiptTitle,
      ledger,
      creditorQrList = [],
      transferQrList = [],
      creditorUpi,
      creditorName,
      qrSvgElement,
      mode = 'share',
    } = params;

    const gs = calculationResult.globalSummary;
    const activeMembers = Object.values(calculationResult.individualBreakdowns).filter(
      (b) => b.totalOwed > 0
    );

    // Prefer exact per-debtor pre-filled QRs for 1-4 unsettled transfers;
    // switch to open-amount creditor QRs for 5+ transfers so the ticket stays compact.
    const resolvedTransferQrs: {
      debtorName: string;
      creditorName: string;
      upiId: string;
      amount: number;
      img: HTMLImageElement;
    }[] = [];
    if (transferQrList.length > 0 && transferQrList.length <= 4) {
      for (const entry of transferQrList) {
        const img = await loadSvgElementAsImage(entry.qrSvgElement);
        if (img && entry.upiId) {
          resolvedTransferQrs.push({ ...entry, img });
        }
      }
    }
    const resolvedQrEntries: {
      creditorName: string;
      upiId: string;
      totalReceivable: number;
      img: HTMLImageElement;
    }[] = [];

    if (resolvedTransferQrs.length === 0 && creditorQrList.length > 0) {
      for (const entry of creditorQrList) {
        const img = await loadSvgElementAsImage(entry.qrSvgElement);
        if (img && entry.upiId) {
          resolvedQrEntries.push({
            creditorName: entry.creditorName,
            upiId: entry.upiId,
            totalReceivable: entry.totalReceivable,
            img,
          });
        }
      }
    } else if (resolvedTransferQrs.length === 0 && qrSvgElement && creditorUpi) {
      const img = await loadSvgElementAsImage(qrSvgElement);
      if (img) {
        resolvedQrEntries.push({
          creditorName: creditorName || 'Host',
          upiId: creditorUpi,
          totalReceivable: 0,
          img,
        });
      }
    }

    const width = 1080;
    const memberRowsHeight = activeMembers.length * 82;
    const ledgerRowsHeight = ledger.length > 0 ? 96 + ledger.length * 74 : 0;
    const transferGridRows =
      resolvedTransferQrs.length === 1 ? 1 : Math.ceil(resolvedTransferQrs.length / 2);
    const qrSectionHeight =
      resolvedTransferQrs.length === 1
        ? 290
        : resolvedTransferQrs.length > 1
          ? 56 + transferGridRows * 384
          : resolvedQrEntries.length * 290;
    const sheetH = 620 + memberRowsHeight + ledgerRowsHeight + qrSectionHeight;
    const height = sheetH + 120;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas context unavailable');

    // Outer Backdrop
    ctx.fillStyle = '#070D19';
    ctx.fillRect(0, 0, width, height);

    const sheetX = 56;
    const sheetY = 48;
    const sheetW = width - 112;
    const notchY = sheetY + 468;

    drawSkeuomorphicReceiptSheet(ctx, sheetX, sheetY, sheetW, sheetH, notchY);

    // 1. Top Brand Wordmark & Receipt Date
    drawBrandWordmarkOnCanvas(ctx, sheetX + 52, sheetY + 52, 0.54);

    ctx.fillStyle = '#38BDF8';
    ctx.font = '800 20px monospace';
    ctx.textAlign = 'right';
    ctx.fillText('ITEMIZED BILL SPLIT', sheetX + sheetW - 52, sheetY + 76);

    ctx.fillStyle = '#94A3B8';
    ctx.font = '700 21px monospace';
    const dateStr = new Date().toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
    ctx.fillText(dateStr.toUpperCase(), sheetX + sheetW - 52, sheetY + 108);

    const titleText = receiptTitle.trim() || venueName.trim() || 'Dining Table Bill';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 42px Inter, system-ui, sans-serif';
    ctx.fillText(titleText.slice(0, 32), sheetX + 52, sheetY + 186);

    // 2. Hero Grand Total Box
    const heroY = sheetY + 216;
    const heroGrad = ctx.createLinearGradient(
      sheetX + 52,
      heroY,
      sheetX + sheetW - 52,
      heroY + 206
    );
    heroGrad.addColorStop(0, '#0080FF');
    heroGrad.addColorStop(1, '#0051A8');
    ctx.fillStyle = heroGrad;
    ctx.beginPath();
    ctx.roundRect(sheetX + 52, heroY, sheetW - 104, 206, 28);
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = '700 20px monospace';
    ctx.fillText('GRAND TOTAL (TAXES, S.C. & OFFERS ROUTED)', sheetX + 88, heroY + 52);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 72px Inter, system-ui, sans-serif';
    ctx.fillText(utils.formatMoney(gs.grandTotal), sheetX + 88, heroY + 136);

    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = '600 21px monospace';
    const metaPills = [
      `Base: ${utils.formatMoney(gs.subTotal)}`,
      `Tax: ${utils.formatMoney(gs.totalTax)}`,
      ...(gs.serviceCharge > 0 ? [`S.C.: ${utils.formatMoney(gs.serviceCharge)}`] : []),
      ...(gs.discountAmount > 0 ? [`Saved: -${utils.formatMoney(gs.discountAmount)}`] : []),
    ].join('  •  ');
    ctx.fillText(metaPills, sheetX + 88, heroY + 180);

    // 3. Individual Shares Section (Below the Perforated Tear Line)
    let cursorY = notchY + 52;
    ctx.fillStyle = '#38BDF8';
    ctx.font = '800 21px monospace';
    ctx.fillText(`INDIVIDUAL SHARES (${activeMembers.length} PEOPLE)`, sheetX + 52, cursorY);
    cursorY += 22;

    activeMembers.forEach((member) => {
      ctx.fillStyle = '#0B1322';
      ctx.strokeStyle = '#233554';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(sheetX + 52, cursorY, sheetW - 104, 68, 18);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#F8FAFC';
      ctx.font = '700 27px Inter, system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(member.memberName, sheetX + 80, cursorY + 44);

      ctx.fillStyle = '#94A3B8';
      ctx.font = '600 21px monospace';
      ctx.fillText(`${member.items.length} items`, sheetX + 460, cursorY + 43);

      ctx.fillStyle = '#38BDF8';
      ctx.font = '800 28px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(utils.formatMoney(member.totalOwed), sheetX + sheetW - 80, cursorY + 44);

      cursorY += 82;
    });

    // 4. Settlement Summary (Cash, UPI, or Bank Transfer)
    if (ledger.length > 0) {
      cursorY += 28;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#10B981';
      ctx.font = '800 21px monospace';
      ctx.fillText('SETTLEMENT SUMMARY (WHO PAYS WHOM)', sheetX + 52, cursorY);
      cursorY += 22;

      ledger.forEach((row) => {
        ctx.fillStyle = '#0B1322';
        ctx.strokeStyle = row.settled ? '#059669' : '#233554';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(sheetX + 52, cursorY, sheetW - 104, 62, 16);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 25px Inter, system-ui, sans-serif';
        ctx.fillText(`${row.debtor_name}  →  ${row.creditor_name}`, sheetX + 80, cursorY + 40);

        ctx.textAlign = 'right';
        ctx.fillStyle = row.settled ? '#10B981' : '#F59E0B';
        ctx.font = '800 25px monospace';
        const statusStr = row.settled ? '✓ SETTLED' : utils.formatMoney(Number(row.amount));
        ctx.fillText(statusStr, sheetX + sheetW - 80, cursorY + 40);

        cursorY += 74;
      });
    }

    // 5A. Per-Transfer Pre-Filled UPI QRs (1-4 unsettled transfers)
    if (resolvedTransferQrs.length === 1) {
      const tq = resolvedTransferQrs[0];
      cursorY += 22;
      ctx.fillStyle = '#0B1322';
      ctx.strokeStyle = '#0080FF';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(sheetX + 52, cursorY, sheetW - 104, 260, 24);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.roundRect(sheetX + 78, cursorY + 22, 216, 216, 18);
      ctx.fill();
      ctx.drawImage(tq.img, sheetX + 92, cursorY + 36, 188, 188);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#10B981';
      ctx.font = '800 20px monospace';
      ctx.fillText(`PRE-FILLED FOR ${utils.formatMoney(tq.amount)}`, sheetX + 324, cursorY + 72);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 31px Inter, system-ui, sans-serif';
      ctx.fillText(
        `${tq.debtorName} → ${tq.creditorName}`.slice(0, 32),
        sheetX + 324,
        cursorY + 120
      );
      ctx.fillStyle = '#93C5FD';
      ctx.font = '700 23px monospace';
      ctx.fillText(`UPI: ${tq.upiId}`, sheetX + 324, cursorY + 166);
      ctx.fillStyle = '#94A3B8';
      ctx.font = '600 19px Inter, system-ui, sans-serif';
      ctx.fillText('GPay • PhonePe • Paytm • BHIM', sheetX + 324, cursorY + 210);
      cursorY += 268;
    } else if (resolvedTransferQrs.length > 1) {
      cursorY += 28;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#38BDF8';
      ctx.font = '800 20px monospace';
      ctx.fillText('SCAN YOUR OWN PRE-FILLED UPI QR', sheetX + 52, cursorY);
      cursorY += 22;
      const colGap = 24;
      const cardW = (sheetW - 104 - colGap) / 2;
      const cardH = 362;
      resolvedTransferQrs.forEach((tq, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const cx = sheetX + 52 + col * (cardW + colGap);
        const cy = cursorY + row * (cardH + 22);
        ctx.fillStyle = '#0B1322';
        ctx.strokeStyle = '#0080FF';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(cx, cy, cardW, cardH, 20);
        ctx.fill();
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 24px Inter, system-ui, sans-serif';
        ctx.fillText(`${tq.debtorName} → ${tq.creditorName}`.slice(0, 22), cx + cardW / 2, cy + 40);
        ctx.fillStyle = '#10B981';
        ctx.font = '800 26px monospace';
        ctx.fillText(utils.formatMoney(tq.amount), cx + cardW / 2, cy + 74);
        const qrBox = 200;
        const qrX = cx + (cardW - qrBox) / 2;
        const qrY = cy + 94;
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.roundRect(qrX, qrY, qrBox, qrBox, 14);
        ctx.fill();
        ctx.drawImage(tq.img, qrX + 12, qrY + 12, qrBox - 24, qrBox - 24);
        ctx.fillStyle = '#93C5FD';
        ctx.font = '600 18px monospace';
        ctx.fillText(tq.upiId.slice(0, 28), cx + cardW / 2, cy + 332);
      });
      cursorY += transferGridRows * (cardH + 22);
    }

    // 5B. Fallback Open-Amount Creditor UPI QRs (when 5+ unsettled transfers)
    for (const qrEntry of resolvedQrEntries) {
      cursorY += 22;
      ctx.fillStyle = '#0B1322';
      ctx.strokeStyle = '#0080FF';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(sheetX + 52, cursorY, sheetW - 104, 260, 24);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.roundRect(sheetX + 78, cursorY + 22, 216, 216, 18);
      ctx.fill();
      ctx.drawImage(qrEntry.img, sheetX + 92, cursorY + 36, 188, 188);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#38BDF8';
      ctx.font = '800 20px monospace';
      ctx.fillText('OPEN-AMOUNT UPI QR — ENTER YOUR SHARE', sheetX + 324, cursorY + 72);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 32px Inter, system-ui, sans-serif';
      ctx.fillText(`Pay ${qrEntry.creditorName}`.slice(0, 34), sheetX + 324, cursorY + 120);

      ctx.fillStyle = '#93C5FD';
      ctx.font = '700 24px monospace';
      ctx.fillText(`UPI ID: ${qrEntry.upiId}`, sheetX + 324, cursorY + 166);

      ctx.fillStyle = '#94A3B8';
      ctx.font = '600 19px Inter, system-ui, sans-serif';
      ctx.fillText(
        'Enter your individual share from the summary above',
        sheetX + 324,
        cursorY + 210
      );

      cursorY += 268;
    }

    // 6. Footer Watermark
    ctx.textAlign = 'center';
    ctx.fillStyle = '#64748B';
    ctx.font = '700 19px monospace';
    ctx.fillText(
      'SPLIT WITH EKWLY • lakshit-loy-dutta.github.io/ekwly',
      width / 2,
      sheetY + sheetH + 44
    );

    const safeName = (receiptTitle || venueName || 'Ekwly_Receipt')
      .replace(/[^a-z0-9]/gi, '_')
      .toLowerCase();
    const fileName = `${safeName}_receipt.png`;

    const blob: Blob | null = await new Promise((res) => canvas.toBlob(res, 'image/png'));
    if (!blob) throw new Error('Failed to encode Receipt PNG');

    await exportOrShareBlob({
      blob,
      fileName,
      mimeType: 'image/png',
      mode,
      title: titleText,
      text: `Itemized bill split for ${titleText} on Ekwly.`,
      shareToast: 'Receipt image shared!',
      downloadToast: 'Receipt image saved to device!',
    });
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') return;
    console.error(err);
    showToast('Could not generate Receipt Image.', 'error');
  }
}

/**
 * Generates a personalized 1-on-1 WhatsApp Settlement Ticket (isReminder = false)
 * OR a Friendly Payment Reminder Ticket (isReminder = true) with an embedded pre-filled UPI QR.
 */
export async function exportPersonalNudgeImage(params: {
  debtorName: string;
  creditorName: string;
  amount: number;
  venueName?: string | null;
  upiId?: string | null;
  memberBreakdown?: IndividualBreakdown | null;
  qrSvgElement?: SVGElement | null;
  isReminder?: boolean;
  whatsappTextUrl?: string;
}) {
  const {
    debtorName,
    creditorName,
    amount,
    venueName,
    upiId,
    memberBreakdown,
    qrSvgElement,
    isReminder = false,
  } = params;

  const fallbackWhatsappUrl =
    params.whatsappTextUrl ||
    utils.buildWhatsAppReminderUrl({
      debtorName,
      creditorName,
      amount,
      venueName: venueName || undefined,
      upiId,
      isReminder,
    });

  try {
    const qrImage = await loadSvgElementAsImage(qrSvgElement);
    const items = memberBreakdown?.items || [];
    const visibleItems = items.slice(0, 8);

    const width = 1080;
    const itemsH = visibleItems.length > 0 ? 70 + visibleItems.length * 60 : 0;
    const qrH = qrImage && upiId ? 290 : 0;
    const sheetH = 490 + itemsH + qrH;
    const height = sheetH + 110;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas context unavailable');

    ctx.fillStyle = '#070D19';
    ctx.fillRect(0, 0, width, height);

    const sheetX = 56;
    const sheetY = 44;
    const sheetW = width - 112;
    const notchY = sheetY + 410;

    drawSkeuomorphicReceiptSheet(ctx, sheetX, sheetY, sheetW, sheetH, notchY);

    drawBrandWordmarkOnCanvas(ctx, sheetX + 52, sheetY + 48, 0.52);

    ctx.fillStyle = isReminder ? '#F59E0B' : '#38BDF8';
    ctx.font = '800 20px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(
      isReminder ? 'PAYMENT REMINDER' : 'PERSONAL SETTLEMENT',
      sheetX + sheetW - 52,
      sheetY + 76
    );

    ctx.textAlign = 'left';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 38px Inter, system-ui, sans-serif';
    ctx.fillText(
      (venueName || (isReminder ? 'Pending Balance Reminder' : 'Shared Bill Settlement')).slice(
        0,
        34
      ),
      sheetX + 52,
      sheetY + 166
    );

    // Hero Amount Due Box
    const heroY = sheetY + 194;
    const heroGrad = ctx.createLinearGradient(
      sheetX + 52,
      heroY,
      sheetX + sheetW - 52,
      heroY + 186
    );
    heroGrad.addColorStop(0, '#0080FF');
    heroGrad.addColorStop(1, '#0051A8');
    ctx.fillStyle = heroGrad;
    ctx.beginPath();
    ctx.roundRect(sheetX + 52, heroY, sheetW - 104, 186, 26);
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.font = '700 22px monospace';
    ctx.fillText(
      `${debtorName.toUpperCase()}  →  PAY ${creditorName.toUpperCase()}`,
      sheetX + 84,
      heroY + 52
    );

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 68px Inter, system-ui, sans-serif';
    ctx.fillText(utils.formatMoney(amount), sheetX + 84, heroY + 132);

    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = '600 20px monospace';
    ctx.fillText(
      isReminder
        ? 'Friendly reminder for your pending balance on Ekwly'
        : 'Includes your exact share of dishes, GST/VAT & Service Charge',
      sheetX + 84,
      heroY + 166
    );

    let cursorY = notchY + 48;

    // Itemized Dishes for This Person (when sent from inside a session)
    if (visibleItems.length > 0) {
      ctx.fillStyle = '#38BDF8';
      ctx.font = '800 20px monospace';
      ctx.fillText(`${debtorName.toUpperCase()}'S ITEMIZED SHARE`, sheetX + 52, cursorY);
      cursorY += 22;

      visibleItems.forEach((it) => {
        ctx.fillStyle = '#0B1322';
        ctx.beginPath();
        ctx.roundRect(sheetX + 52, cursorY, sheetW - 104, 50, 12);
        ctx.fill();

        ctx.textAlign = 'left';
        ctx.fillStyle = '#F8FAFC';
        ctx.font = '600 22px Inter, system-ui, sans-serif';
        ctx.fillText(`${it.name} (x${it.qtyString})`, sheetX + 76, cursorY + 33);

        ctx.textAlign = 'right';
        ctx.fillStyle = '#93C5FD';
        ctx.font = '700 22px monospace';
        ctx.fillText(utils.formatMoney(it.cost), sheetX + sheetW - 76, cursorY + 33);

        cursorY += 60;
      });
    }

    // Pre-Filled Exact Amount UPI QR
    if (qrImage && upiId) {
      cursorY += 16;
      ctx.fillStyle = '#0B1322';
      ctx.strokeStyle = '#0080FF';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(sheetX + 52, cursorY, sheetW - 104, 256, 24);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.roundRect(sheetX + 78, cursorY + 20, 216, 216, 18);
      ctx.fill();
      ctx.drawImage(qrImage, sheetX + 92, cursorY + 34, 188, 188);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#10B981';
      ctx.font = '800 20px monospace';
      ctx.fillText(`PRE-FILLED FOR ${utils.formatMoney(amount)}`, sheetX + 324, cursorY + 70);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 32px Inter, system-ui, sans-serif';
      ctx.fillText(`Scan to Pay ${creditorName}`, sheetX + 324, cursorY + 118);

      ctx.fillStyle = '#93C5FD';
      ctx.font = '700 24px monospace';
      ctx.fillText(`UPI: ${upiId}`, sheetX + 324, cursorY + 164);

      ctx.fillStyle = '#94A3B8';
      ctx.font = '600 19px Inter, system-ui, sans-serif';
      ctx.fillText('GPay • PhonePe • Paytm • BHIM', sheetX + 324, cursorY + 206);
    }

    const blob: Blob | null = await new Promise((res) => canvas.toBlob(res, 'image/png'));
    if (!blob) throw new Error('Failed to encode Nudge PNG');

    const fileName =
      `${isReminder ? 'Reminder' : 'Split'}_${creditorName}_${Math.round(amount)}.png`.replace(
        /[^a-z0-9._-]/gi,
        '_'
      );

    // Build the exact context-appropriate message (Session Nudge vs. Friendly Reminder)
    const formattedAmt = `₹${amount.toFixed(2)}`;
    const contextStr = venueName ? ` at *${venueName}*` : '';
    let shareMessage = isReminder
      ? `Hi ${debtorName}, friendly reminder regarding your pending balance of *${formattedAmt}*${contextStr} owed to ${creditorName} on Ekwly.`
      : `Hi ${debtorName}, here is the bill split${contextStr} on Ekwly. Your exact share is *${formattedAmt}* (payable to ${creditorName}).`;

    if (upiId) {
      const upiLink = utils.buildUpiUrl({
        upiId,
        payeeName: creditorName,
        amount,
        note: venueName ? `Ekwly: ${venueName}` : 'Ekwly Split',
      });
      shareMessage += `\n\nScan the UPI QR on the attached card or tap to pay (${upiId}):\n${upiLink}`;
    }
    shareMessage += '\n\nSplit with Ekwly: https://lakshit-loy-dutta.github.io/ekwly';

    const outcome = await exportOrShareBlob({
      blob,
      fileName,
      mimeType: 'image/png',
      mode: 'share',
      title: isReminder
        ? `Payment Reminder: ${formattedAmt} (${creditorName})`
        : `Bill Split: ${formattedAmt} (${creditorName})`,
      text: shareMessage,
    });
    if (outcome === 'downloaded') {
      window.open(fallbackWhatsappUrl, '_blank', 'noopener,noreferrer');
    }
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') return;
    window.open(fallbackWhatsappUrl, '_blank', 'noopener,noreferrer');
  }
}
