import {
  drawBrandWordmarkOnCanvas,
  loadSvgElementAsImage,
  renderBrandWordmarkPngDataUrl,
  renderSvgElementToPngDataUrl,
} from './brandCanvas';
import { drawSkeuomorphicReceiptSheet } from './bentoReceipt';
import { exportOrShareBlob } from './fileExport';
import { showToast, utils } from './utils';
import type { TripAnalyticsSummary } from './tripMath';
import type { DatabaseTrip } from './types';
import type { TripExportQrRefs } from '../components/trips/TripLedgerTab';

function getLastTableY(doc: unknown, fallback: number): number {
  const maybe = doc as { lastAutoTable?: { finalY?: number } };
  return typeof maybe.lastAutoTable?.finalY === 'number' ? maybe.lastAutoTable.finalY : fallback;
}

/**
 * Generates a high-DPI skeuomorphic Trip / Outing Summary Card (PNG)
 * featuring KPIs, per-member net balances, consolidated transfers, and
 * smart per-debtor pre-filled UPI QRs (1-4 transfers) or open-amount creditor QRs (5+).
 */
export async function exportTripBentoCard(params: {
  trip: DatabaseTrip;
  analytics: TripAnalyticsSummary;
  upiMap: Record<string, string>;
  qrRefs: TripExportQrRefs;
  mode?: 'share' | 'download';
}) {
  const { trip, analytics, upiMap, qrRefs, mode = 'share' } = params;
  try {
    const transfers = analytics.consolidatedTransfers;
    const transfersWithUpi = transfers.filter((t) => Boolean(upiMap[t.toKey]));

    const resolvedTransferQrs: Array<{
      fromName: string;
      toName: string;
      upiId: string;
      amount: number;
      img: HTMLImageElement;
    }> = [];

    if (transfersWithUpi.length > 0 && transfersWithUpi.length <= 4) {
      for (const t of transfersWithUpi) {
        const img = await loadSvgElementAsImage(qrRefs.transferQrMap[t.id]);
        const upi = upiMap[t.toKey];
        if (img && upi) {
          resolvedTransferQrs.push({
            fromName: t.fromName,
            toName: t.toName,
            upiId: upi,
            amount: t.amount,
            img,
          });
        }
      }
    }

    const resolvedCreditorQrs: Array<{ name: string; upiId: string; img: HTMLImageElement }> = [];
    if (resolvedTransferQrs.length === 0 && transfersWithUpi.length > 0) {
      const seen = new Set<string>();
      for (const t of transfersWithUpi) {
        if (seen.has(t.toKey)) continue;
        seen.add(t.toKey);
        const img = await loadSvgElementAsImage(qrRefs.creditorQrMap[t.toKey]);
        const upi = upiMap[t.toKey];
        if (img && upi) {
          resolvedCreditorQrs.push({ name: t.toName, upiId: upi, img });
        }
      }
    }

    const width = 1080;
    const membersH = analytics.memberSummaries.length * 78;
    const transfersH = transfers.length > 0 ? 96 + transfers.length * 74 : 0;
    const transferGridRows =
      resolvedTransferQrs.length === 1 ? 1 : Math.ceil(resolvedTransferQrs.length / 2);
    const qrH =
      resolvedTransferQrs.length === 1
        ? 290
        : resolvedTransferQrs.length > 1
          ? 56 + transferGridRows * 384
          : resolvedCreditorQrs.length * 290;

    const sheetH = 620 + membersH + transfersH + qrH;
    const height = sheetH + 120;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas context unavailable');

    ctx.fillStyle = '#070D19';
    ctx.fillRect(0, 0, width, height);

    const sheetX = 56;
    const sheetY = 48;
    const sheetW = width - 112;
    const notchY = sheetY + 468;
    drawSkeuomorphicReceiptSheet(ctx, sheetX, sheetY, sheetW, sheetH, notchY);

    // 1. Header
    drawBrandWordmarkOnCanvas(ctx, sheetX + 52, sheetY + 52, 0.54);
    ctx.fillStyle = '#38BDF8';
    ctx.font = '800 20px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(
      trip.grouping_mode === 'continuous' ? 'OUTING SUMMARY' : 'TRIP SUMMARY',
      sheetX + sheetW - 52,
      sheetY + 76
    );
    ctx.fillStyle = '#94A3B8';
    ctx.font = '700 20px monospace';
    const metaRight = `${analytics.lockedCount} STOPS • ${analytics.memberCount} PEOPLE`;
    ctx.fillText(metaRight, sheetX + sheetW - 52, sheetY + 108);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 42px Inter, system-ui, sans-serif';
    ctx.fillText(trip.name.slice(0, 32), sheetX + 52, sheetY + 186);

    // 2. Hero Total Spend Box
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
    ctx.fillText('TOTAL CONSOLIDATED SPEND', sheetX + 88, heroY + 52);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 72px Inter, system-ui, sans-serif';
    ctx.fillText(utils.formatMoney(analytics.totalSpend), sheetX + 88, heroY + 136);

    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = '600 21px monospace';
    ctx.fillText(
      `Avg/Person: ${utils.formatMoney(analytics.averagePerPerson)}  •  Pending: ${utils.formatMoney(analytics.totalUnsettled)}`,
      sheetX + 88,
      heroY + 180
    );

    // 3. Per-Member Net Breakdown
    let cursorY = notchY + 52;
    ctx.fillStyle = '#38BDF8';
    ctx.font = '800 21px monospace';
    ctx.fillText(`MEMBER SUMMARY (${analytics.memberSummaries.length} CREW)`, sheetX + 52, cursorY);
    cursorY += 22;

    for (const m of analytics.memberSummaries) {
      ctx.fillStyle = '#0B1322';
      ctx.strokeStyle = '#233554';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(sheetX + 52, cursorY, sheetW - 104, 64, 16);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.fillStyle = '#F8FAFC';
      ctx.font = '700 25px Inter, system-ui, sans-serif';
      ctx.fillText(m.name.slice(0, 18), sheetX + 80, cursorY + 41);

      ctx.fillStyle = '#94A3B8';
      ctx.font = '600 19px monospace';
      ctx.fillText(
        `Paid ₹${Math.round(m.totalPaid)} · Share ₹${Math.round(m.fairShare)}`,
        sheetX + 380,
        cursorY + 40
      );

      ctx.textAlign = 'right';
      ctx.fillStyle =
        m.netBalance > 0.05 ? '#10B981' : m.netBalance < -0.05 ? '#FB7185' : '#94A3B8';
      ctx.font = '800 24px monospace';
      const netStr = `${m.netBalance > 0.05 ? '+' : ''}${utils.formatMoney(m.netBalance)}`;
      ctx.fillText(netStr, sheetX + sheetW - 80, cursorY + 41);
      cursorY += 78;
    }

    // 4. Consolidated Transfers
    if (transfers.length > 0) {
      cursorY += 28;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#10B981';
      ctx.font = '800 21px monospace';
      ctx.fillText('CONSOLIDATED TRANSFERS (WHO PAYS WHOM)', sheetX + 52, cursorY);
      cursorY += 22;

      for (const t of transfers) {
        ctx.fillStyle = '#0B1322';
        ctx.strokeStyle = '#233554';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(sheetX + 52, cursorY, sheetW - 104, 62, 16);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 25px Inter, system-ui, sans-serif';
        ctx.fillText(`${t.fromName}  →  ${t.toName}`, sheetX + 80, cursorY + 40);

        ctx.textAlign = 'right';
        ctx.fillStyle = '#F59E0B';
        ctx.font = '800 25px monospace';
        ctx.fillText(utils.formatMoney(t.amount), sheetX + sheetW - 80, cursorY + 40);
        cursorY += 74;
      }
    }

    // 5A. Per-Transfer Pre-Filled UPI QRs (1-4 transfers)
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
      ctx.fillText(`${tq.fromName} → ${tq.toName}`.slice(0, 32), sheetX + 324, cursorY + 120);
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
        ctx.fillText(`${tq.fromName} → ${tq.toName}`.slice(0, 22), cx + cardW / 2, cy + 40);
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
    }

    // 5B. Open-Amount Creditor QRs (5+ transfers)
    for (const cred of resolvedCreditorQrs) {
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
      ctx.drawImage(cred.img, sheetX + 92, cursorY + 36, 188, 188);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#38BDF8';
      ctx.font = '800 20px monospace';
      ctx.fillText('OPEN-AMOUNT UPI QR — ENTER YOUR SHARE', sheetX + 324, cursorY + 72);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 32px Inter, system-ui, sans-serif';
      ctx.fillText(`Pay ${cred.name}`.slice(0, 34), sheetX + 324, cursorY + 120);
      ctx.fillStyle = '#93C5FD';
      ctx.font = '700 24px monospace';
      ctx.fillText(`UPI ID: ${cred.upiId}`, sheetX + 324, cursorY + 166);
      ctx.fillStyle = '#94A3B8';
      ctx.font = '600 19px Inter, system-ui, sans-serif';
      ctx.fillText('Enter your individual transfer amount above', sheetX + 324, cursorY + 210);
      cursorY += 268;
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = '#64748B';
    ctx.font = '700 19px monospace';
    ctx.fillText(
      'GENERATED BY EKWLY • CONSOLIDATED TRIP & OUTING LEDGER',
      width / 2,
      sheetY + sheetH + 44
    );

    const blob: Blob | null = await new Promise((res) => canvas.toBlob(res, 'image/png'));
    if (!blob) throw new Error('Failed to encode Trip PNG');

    const safeName = trip.name.replace(/[^a-z0-9]/gi, '_').toLowerCase() || 'ekwly_trip';
    await exportOrShareBlob({
      blob,
      fileName: `${safeName}_summary.png`,
      mimeType: 'image/png',
      mode,
      title: `${trip.name} — Trip Summary`,
      text: `Consolidated settlement summary for ${trip.name} on Ekwly.`,
      shareToast: 'Trip summary card shared!',
      downloadToast: 'Trip summary card saved!',
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') return;
    console.error(err);
    showToast('Could not generate trip summary card.', 'error');
  }
}

/**
 * Generates an executive multi-page PDF Trip / Outing Statement:
 * - Page 1: KPIs, Member Contribution Table, Consolidated Settlements & Smart UPI QR Cards
 * - Page 2+: Day-grouped (Multi-Day Trip) or Continuous Stop (Outing) Expense Ledger
 */
export async function exportTripToPDF(params: {
  trip: DatabaseTrip;
  analytics: TripAnalyticsSummary;
  upiMap: Record<string, string>;
  qrRefs: TripExportQrRefs;
  mode?: 'download' | 'share';
}) {
  const { trip, analytics, upiMap, qrRefs, mode = 'download' } = params;
  try {
    const [{ jsPDF }, { default: autoTable }, wordmarkPng] = await Promise.all([
      import('jspdf'),
      import('jspdf-autotable'),
      renderBrandWordmarkPngDataUrl(),
    ]);

    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    const primaryColor: [number, number, number] = [0, 128, 255];
    const darkText: [number, number, number] = [11, 25, 44];
    const mutedText: [number, number, number] = [82, 99, 122];
    const accentBlueText: [number, number, number] = [0, 69, 137];
    const emeraldText: [number, number, number] = [5, 150, 105];
    const dangerText: [number, number, number] = [223, 27, 65];
    const borderColor: [number, number, number] = [206, 224, 245];
    const headerFill: [number, number, number] = [234, 242, 251];

    const ensurePageSpace = (neededMm: number, currentY: number): number => {
      if (currentY + neededMm > pageHeight - 20) {
        doc.addPage();
        return 24;
      }
      return currentY;
    };

    const dateStr = new Date().toLocaleDateString(undefined, {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
    const modeLabel =
      trip.grouping_mode === 'continuous' ? 'Outing / Crawl Statement' : 'Multi-Day Trip Statement';

    let y = 22;

    // --- PAGE 1 HEADER ---
    doc.setFontSize(21);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...darkText);
    doc.text(trip.name.slice(0, 34), 14, y + 2);

    doc.setFontSize(9.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...mutedText);
    doc.text(`${modeLabel}  •  Generated ${dateStr}`, 14, y + 9);

    if (wordmarkPng) {
      doc.addImage(wordmarkPng, 'PNG', pageWidth - 14 - 34, y - 6, 34, 11);
    }

    doc.setDrawColor(...borderColor);
    doc.setLineWidth(0.5);
    doc.line(14, y + 15, pageWidth - 14, y + 15);
    y += 22;

    // --- KPI SUMMARY STRIP ---
    const kpiW = (pageWidth - 28 - 9) / 4;
    const kpis = [
      { label: 'TOTAL SPEND', value: `Rs. ${analytics.totalSpend.toFixed(2)}` },
      { label: 'AVG / PERSON', value: `Rs. ${analytics.averagePerPerson.toFixed(2)}` },
      { label: 'STOPS / BILLS', value: `${analytics.lockedCount} locked` },
      { label: 'PENDING', value: `Rs. ${analytics.totalUnsettled.toFixed(2)}` },
    ];
    kpis.forEach((k, idx) => {
      const kx = 14 + idx * (kpiW + 3);
      doc.setFillColor(245, 248, 252);
      doc.setDrawColor(...borderColor);
      doc.roundedRect(kx, y, kpiW, 19, 2.5, 2.5, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(...mutedText);
      doc.text(k.label, kx + 3.5, y + 6.5);
      doc.setFontSize(10);
      doc.setTextColor(...(idx === 0 ? primaryColor : darkText));
      doc.text(k.value, kx + 3.5, y + 14.5);
    });
    y += 27;

    // --- 1. MEMBER CONTRIBUTION TABLE ---
    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...primaryColor);
    doc.text('MEMBER CONTRIBUTION SUMMARY', 14, y);
    y += 4.5;

    autoTable(doc, {
      startY: y,
      head: [['Crew Member', 'Total Paid', 'Fair Share', 'Net Position']],
      body: analytics.memberSummaries.map((m) => [
        m.name,
        `Rs. ${m.totalPaid.toFixed(2)}`,
        `Rs. ${m.fairShare.toFixed(2)}`,
        `${m.netBalance > 0.05 ? '+' : ''}Rs. ${m.netBalance.toFixed(2)}`,
      ]),
      theme: 'grid',
      headStyles: {
        fillColor: headerFill,
        textColor: accentBlueText,
        fontStyle: 'bold',
        fontSize: 8.5,
      },
      bodyStyles: { textColor: darkText, fontSize: 9 },
      styles: { lineColor: borderColor, lineWidth: 0.15, cellPadding: 3.5 },
      columnStyles: {
        0: { fontStyle: 'bold' },
        1: { halign: 'right', cellWidth: 36 },
        2: { halign: 'right', cellWidth: 36 },
        3: { halign: 'right', fontStyle: 'bold', cellWidth: 38 },
      },
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.index === 3) {
          const text = String(data.cell.text[0] || '');
          if (text.startsWith('+')) data.cell.styles.textColor = emeraldText;
          else if (text.includes('-')) data.cell.styles.textColor = dangerText;
        }
      },
      margin: { left: 14, right: 14 },
    });
    y = getLastTableY(doc, y + 30) + 12;

    // --- 2. CONSOLIDATED SETTLEMENT PLAN ---
    y = ensurePageSpace(28 + analytics.consolidatedTransfers.length * 10, y);
    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...primaryColor);
    doc.text('CONSOLIDATED SETTLEMENT TRANSFERS', 14, y);
    y += 4.5;

    if (analytics.consolidatedTransfers.length === 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(...emeraldText);
      doc.text('All balances for this trip are settled.', 14, y + 5);
      y += 14;
    } else {
      autoTable(doc, {
        startY: y,
        head: [['Payer', '', 'Recipient', 'Recipient UPI ID', 'Amount']],
        body: analytics.consolidatedTransfers.map((t) => [
          t.fromName,
          'pays',
          t.toName,
          upiMap[t.toKey] || '—',
          `Rs. ${t.amount.toFixed(2)}`,
        ]),
        theme: 'grid',
        headStyles: {
          fillColor: headerFill,
          textColor: accentBlueText,
          fontStyle: 'bold',
          fontSize: 8.5,
        },
        styles: { lineColor: borderColor, lineWidth: 0.15, cellPadding: 3.5, fontSize: 9 },
        columnStyles: {
          0: { fontStyle: 'bold', textColor: darkText },
          1: { halign: 'center', textColor: mutedText, fontSize: 8, cellWidth: 16 },
          2: { fontStyle: 'bold', textColor: darkText },
          3: { textColor: mutedText, fontSize: 8.5 },
          4: { halign: 'right', fontStyle: 'bold', textColor: primaryColor, cellWidth: 34 },
        },
        margin: { left: 14, right: 14 },
      });
      y = getLastTableY(doc, y + 25) + 10;

      // Smart UPI QR Cards: Per-Transfer (1-4) vs Open-Amount Creditor (5+)
      const withUpi = analytics.consolidatedTransfers.filter((t) => Boolean(upiMap[t.toKey]));
      if (withUpi.length > 0 && withUpi.length <= 4) {
        for (const t of withUpi) {
          const qrPng = await renderSvgElementToPngDataUrl(qrRefs.transferQrMap[t.id]);
          const upi = upiMap[t.toKey];
          if (!qrPng || !upi) continue;
          y = ensurePageSpace(38, y);
          doc.setFillColor(245, 248, 252);
          doc.setDrawColor(...borderColor);
          doc.roundedRect(14, y, pageWidth - 28, 34, 3, 3, 'FD');
          doc.addImage(qrPng, 'PNG', 18, y + 3, 28, 28);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(9.5);
          doc.setTextColor(...emeraldText);
          doc.text(`PRE-FILLED UPI QR: RS. ${t.amount.toFixed(2)}`, 52, y + 11);
          doc.setFontSize(10);
          doc.setTextColor(...darkText);
          doc.text(`${t.fromName} pays ${t.toName}`, 52, y + 19);
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8.5);
          doc.setTextColor(...mutedText);
          doc.text(`UPI ID: ${upi}  •  GPay, PhonePe, Paytm & BHIM`, 52, y + 27);
          y += 39;
        }
      } else if (withUpi.length > 4) {
        const seen = new Set<string>();
        for (const t of withUpi) {
          if (seen.has(t.toKey)) continue;
          seen.add(t.toKey);
          const qrPng = await renderSvgElementToPngDataUrl(qrRefs.creditorQrMap[t.toKey]);
          const upi = upiMap[t.toKey];
          if (!qrPng || !upi) continue;
          y = ensurePageSpace(38, y);
          doc.setFillColor(245, 248, 252);
          doc.setDrawColor(...borderColor);
          doc.roundedRect(14, y, pageWidth - 28, 34, 3, 3, 'FD');
          doc.addImage(qrPng, 'PNG', 18, y + 3, 28, 28);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(9.5);
          doc.setTextColor(...primaryColor);
          doc.text(`OPEN-AMOUNT UPI QR — ENTER YOUR SHARE (${t.toName.toUpperCase()})`, 52, y + 11);
          doc.setFontSize(10);
          doc.setTextColor(...darkText);
          doc.text(`UPI ID: ${upi}`, 52, y + 19);
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8.5);
          doc.setTextColor(...mutedText);
          doc.text('Enter your individual share from the settlement table above', 52, y + 27);
          y += 39;
        }
      }
    }

    // --- PAGE 2+: DAY-GROUPED OR CONTINUOUS STOP TIMELINE BREAKDOWN ---
    if (analytics.timelineGroups.length > 0) {
      doc.addPage();
      y = 24;
      if (wordmarkPng) {
        doc.addImage(wordmarkPng, 'PNG', pageWidth - 14 - 28, y - 5, 28, 9);
      }
      doc.setFontSize(13.5);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...primaryColor);
      doc.text(
        trip.grouping_mode === 'continuous'
          ? 'STOP-BY-STOP EXPENSE LOG'
          : 'DAY-BY-DAY EXPENSE BREAKDOWN',
        14,
        y
      );
      y += 9;

      for (const group of analytics.timelineGroups) {
        y = ensurePageSpace(24 + group.stops.length * 9, y);
        doc.setFontSize(10);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(...darkText);
        doc.text(`${group.label}  (Rs. ${group.totalAmount.toFixed(2)})`, 14, y);
        y += 4;

        autoTable(doc, {
          startY: y,
          head: [['#', 'Time', 'Stop / Expense', 'Type', 'Paid By', 'Amount']],
          body: group.stops.map((s) => {
            const timeStr = new Date(s.timestamp).toLocaleTimeString([], {
              hour: 'numeric',
              minute: '2-digit',
            });
            const payerStr =
              s.payers.length === 0
                ? s.status === 'draft'
                  ? 'Draft'
                  : '—'
                : s.payers.map((p) => `${p.name} (Rs.${Math.round(p.amount)})`).join(', ');
            return [
              String(s.stopNumber),
              timeStr,
              s.title,
              s.kind === 'bill' ? 'Venue Bill' : s.category.toUpperCase(),
              payerStr,
              s.totalAmount > 0 ? `Rs. ${s.totalAmount.toFixed(2)}` : 'Draft',
            ];
          }),
          theme: 'grid',
          headStyles: {
            fillColor: headerFill,
            textColor: accentBlueText,
            fontStyle: 'bold',
            fontSize: 8,
          },
          bodyStyles: { textColor: darkText, fontSize: 8.5 },
          styles: { lineColor: borderColor, lineWidth: 0.15, cellPadding: 3.2 },
          columnStyles: {
            0: { halign: 'center', cellWidth: 10 },
            1: { cellWidth: 20, textColor: mutedText },
            2: { fontStyle: 'bold' },
            3: { cellWidth: 24, textColor: mutedText },
            4: { cellWidth: 46 },
            5: { halign: 'right', fontStyle: 'bold', textColor: primaryColor, cellWidth: 28 },
          },
          margin: { left: 14, right: 14 },
        });
        y = getLastTableY(doc, y + 25) + 10;
      }
    }

    // Global top accent bar & footer page numbers
    const pageCount = doc.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
      doc.setPage(i);
      doc.setFillColor(...primaryColor);
      doc.rect(0, 0, pageWidth, 4, 'F');
      doc.setFontSize(8);
      doc.setTextColor(...mutedText);
      doc.text(`Ekwly ${modeLabel}  •  Page ${i} of ${pageCount}`, pageWidth / 2, pageHeight - 10, {
        align: 'center',
      });
    }

    const safeName = trip.name.replace(/[^a-z0-9]/gi, '_').toLowerCase() || 'ekwly_trip';
    const pdfBlob = doc.output('blob');
    await exportOrShareBlob({
      blob: pdfBlob,
      fileName: `${safeName}_statement.pdf`,
      mimeType: 'application/pdf',
      mode,
      title: `${trip.name} — Statement`,
      text: `Trip expense & settlement statement for ${trip.name} generated via Ekwly.`,
      shareToast: 'Trip PDF shared!',
      downloadToast: 'Trip PDF downloaded!',
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') return;
    console.error(err);
    showToast('Error generating trip PDF.', 'error');
  }
}
