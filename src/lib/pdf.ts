import { showToast } from './utils';
import { mathEngine } from './mathEngine';
import { renderBrandWordmarkPngDataUrl, renderSvgElementToPngDataUrl } from './brandCanvas';
import { exportOrShareBlob } from './fileExport';
import type { RowInput } from 'jspdf-autotable';
import type { CalculationResult, BillItem, TaxPreset, SessionLedgerRow } from './types';
import type { DBMember } from './useSession';

function getLastAutoTableY(doc: unknown, fallback: number): number {
  const maybe = doc as { lastAutoTable?: { finalY?: number } };
  return typeof maybe.lastAutoTable?.finalY === 'number' ? maybe.lastAutoTable.finalY : fallback;
}

export const exportToPDF = async (
  calculationResult: CalculationResult | null,
  receiptTitle: string,
  items: BillItem[],
  taxPresets: TaxPreset[],
  scTaxPresetId: string,
  serviceChargeRate: number,
  members: DBMember[],
  ledger: SessionLedgerRow[],
  mode: 'download' | 'share' = 'download',
  upiMap: Record<string, string> = {},
  qrSvgMap: Record<string, SVGElement | null> = {},
  transferQrSvgMap: Record<string, SVGElement | null> = {}
) => {
  try {
    if (!calculationResult) return showToast('Calculate split first.', 'error');

    const [{ jsPDF }, { default: autoTable }, wordmarkPng] = await Promise.all([
      import('jspdf'),
      import('jspdf-autotable'),
      renderBrandWordmarkPngDataUrl(),
    ]);

    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const { globalSummary: gs, individualBreakdowns } = calculationResult;

    const preTaxMultiplier = mathEngine.computePreTaxMultiplier(items, gs.preTaxDiscountAmount);

    const customTitle = receiptTitle.trim();
    const dateStr = new Date().toLocaleDateString(undefined, {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
    const docTitle = customTitle ? customTitle : 'Settlement Receipt';

    const primaryColor: [number, number, number] = [0, 128, 255];
    const primaryLight: [number, number, number] = [216, 235, 255];
    const darkText: [number, number, number] = [0, 30, 59];
    const mutedText: [number, number, number] = [71, 85, 105];
    const accentBlueText: [number, number, number] = [0, 69, 137];
    const emeraldText: [number, number, number] = [5, 150, 105];
    const borderColor: [number, number, number] = [186, 218, 255];
    const headerFill: [number, number, number] = [230, 242, 255];

    // Helper: Ensures a logical section (heading + table) fits on the current page without splitting
    const ensurePageSpace = (neededHeightMm: number, currentY: number): number => {
      if (currentY + neededHeightMm > pageHeight - 20) {
        doc.addPage();
        return 25;
      }
      return currentY;
    };

    let startY = 22;

    // --- HEADER (With True v3 [E=]kwly Brand Wordmark on Right) ---
    doc.setFontSize(22);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...darkText);
    doc.text(docTitle.slice(0, 34), 14, startY + 2);

    doc.setFontSize(9.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...mutedText);
    doc.text(
      `Generated on ${dateStr}  •  ${members.length} ${members.length === 1 ? 'Person' : 'People'}  •  ${items.length} ${items.length === 1 ? 'Item' : 'Items'}`,
      14,
      startY + 9
    );

    if (wordmarkPng) {
      // Aspect ratio of 354 x 114 is 3.105:1 -> 34mm wide x 10.95mm tall at top-right
      doc.addImage(wordmarkPng, 'PNG', pageWidth - 14 - 34, startY - 6, 34, 11);
    }

    doc.setDrawColor(...borderColor);
    doc.setLineWidth(0.5);
    doc.line(14, startY + 15, pageWidth - 14, startY + 15);
    startY += 25;

    // --- 1. MASTER BILL BREAKDOWN ---
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...primaryColor);
    doc.text('MASTER BILL BREAKDOWN', 14, startY);
    startY += 5;

    const masterTableData = items.map((i) => {
      const breakdown = mathEngine.calculateItemBreakdown(i, {
        taxPresets,
        serviceChargeRate,
        scTaxPresetId,
        preTaxMultiplier,
      });

      const discLabel =
        breakdown.itemDiscountAmount > 0 ? ` (-Rs.${breakdown.itemDiscountAmount.toFixed(0)})` : '';

      const ratePct = (breakdown.dynamicTaxRate * 100).toFixed(1).replace(/\.0$/, '');
      const taxNameStr = breakdown.preset
        ? `${breakdown.preset.name} (${ratePct}%)`
        : `${ratePct}%`;
      const scStr = i.applySC && serviceChargeRate > 0 ? ' + S.C.' : '';

      return [
        `${i.name}${discLabel}`,
        i.qty.toString(),
        `Rs. ${i.unitPrice.toFixed(2)}`,
        `${taxNameStr}${scStr}`,
        `Rs. ${breakdown.finalTotal.toFixed(2)}`,
      ];
    });

    autoTable(doc, {
      startY,
      head: [['Item', 'Qty', 'Unit Price', 'Tax & Fees', 'Total']],
      body: masterTableData,
      theme: 'grid',
      headStyles: {
        fillColor: headerFill,
        textColor: accentBlueText,
        fontStyle: 'bold',
        fontSize: 8.5,
      },
      bodyStyles: { textColor: darkText, fontSize: 9 },
      styles: { lineColor: borderColor, lineWidth: 0.15, cellPadding: 3.8 },
      columnStyles: {
        0: { fontStyle: 'bold' },
        1: { halign: 'center', cellWidth: 18 },
        2: { halign: 'right', cellWidth: 32 },
        3: { halign: 'center', cellWidth: 44 },
        4: { halign: 'right', fontStyle: 'bold', textColor: primaryColor, cellWidth: 34 },
      },
      margin: { left: 14, right: 14 },
    });

    startY = getLastAutoTableY(doc, startY + 20) + 8;

    // --- 2. SUMMARY SUB-TABLE (Right-Aligned Accounting Block) ---
    const computedGrossTotal = gs.grossTotal;
    const summaryData: string[][] = [];

    if (gs.itemDiscountAmount > 0 || gs.preTaxDiscountAmount > 0) {
      summaryData.push(['Raw Subtotal:', `Rs. ${gs.rawSubTotal.toFixed(2)}`]);
    }
    if (gs.itemDiscountAmount > 0) {
      summaryData.push(['Item / Category Discounts:', `- Rs. ${gs.itemDiscountAmount.toFixed(2)}`]);
    }
    if (gs.preTaxDiscountAmount > 0) {
      summaryData.push([
        'Restaurant Discount (Pre-Tax):',
        `- Rs. ${gs.preTaxDiscountAmount.toFixed(2)}`,
      ]);
    }

    summaryData.push(['Taxable Base Subtotal:', `Rs. ${gs.subTotal.toFixed(2)}`]);

    for (const [taxName, amount] of Object.entries(gs.taxBreakdown)) {
      if (amount > 0) summaryData.push([`${taxName}:`, `Rs. ${amount.toFixed(2)}`]);
    }

    if (gs.serviceCharge > 0) {
      const scPct = Number((serviceChargeRate * 100).toFixed(2));
      summaryData.push([`Service Charge (${scPct}%):`, `Rs. ${gs.serviceCharge.toFixed(2)}`]);
    }

    if (gs.postTaxDiscountAmount > 0) {
      summaryData.push(['Gross Total:', `Rs. ${computedGrossTotal.toFixed(2)}`]);
      summaryData.push([
        'Coupon / App Discount (Post-Tax):',
        `- Rs. ${gs.postTaxDiscountAmount.toFixed(2)}`,
      ]);
    }

    if (gs.roundOff !== 0) {
      summaryData.push([
        'POS Round Off:',
        `${gs.roundOff > 0 ? '+' : ''} Rs. ${gs.roundOff.toFixed(2)}`,
      ]);
    }

    summaryData.push(['GRAND TOTAL:', `Rs. ${gs.grandTotal.toFixed(2)}`]);

    startY = ensurePageSpace(summaryData.length * 7 + 10, startY);

    autoTable(doc, {
      startY,
      body: summaryData,
      theme: 'plain',
      styles: { fontSize: 9, textColor: mutedText, cellPadding: 2.5 },
      columnStyles: {
        0: { cellWidth: 62, halign: 'right' },
        1: { cellWidth: 36, halign: 'right', textColor: darkText, fontStyle: 'bold' },
      },
      didParseCell: (data) => {
        const label = Array.isArray(data.row.raw) ? String(data.row.raw[0] || '') : '';
        if (label.includes('Discount')) {
          data.cell.styles.textColor = emeraldText;
        }
        if (label === 'GRAND TOTAL:') {
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.fontSize = 11;
          data.cell.styles.fillColor = primaryLight;
          data.cell.styles.textColor = data.column.index === 1 ? primaryColor : darkText;
          data.cell.styles.cellPadding = 4;
        }
      },
      margin: { left: pageWidth - 14 - 98, right: 14 },
    });

    startY = getLastAutoTableY(doc, startY + 20) + 14;

    // --- 3. WHO PAID THE RESTAURANT ---
    const payers = members.filter((m) => (m.paid_amount || 0) > 0);
    if (payers.length > 0) {
      startY = ensurePageSpace(20 + payers.length * 10, startY);

      doc.setFontSize(11);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...primaryColor);
      doc.text('PAYMENTS TO RESTAURANT', 14, startY);
      startY += 5;

      autoTable(doc, {
        startY,
        head: [['Member Who Paid Cashier', 'Amount Paid']],
        body: payers.map((m) => [m.name, `Rs. ${Number(m.paid_amount).toFixed(2)}`]),
        theme: 'grid',
        headStyles: {
          fillColor: headerFill,
          textColor: accentBlueText,
          fontStyle: 'bold',
          fontSize: 8.5,
        },
        bodyStyles: { textColor: darkText, fontSize: 9 },
        styles: { lineColor: borderColor, lineWidth: 0.15, cellPadding: 3.8 },
        columnStyles: {
          0: { fontStyle: 'bold' },
          1: { halign: 'right', fontStyle: 'bold', textColor: accentBlueText },
        },
        margin: { left: 14, right: 14 },
      });
      startY = getLastAutoTableY(doc, startY + 20) + 14;
    }

    // --- 4. SETTLEMENT TRANSACTIONS (WHO OWES WHOM + UPI ID & QR) ---
    if (ledger.length > 0) {
      startY = ensurePageSpace(24 + ledger.length * 11, startY);

      doc.setFontSize(11);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...primaryColor);
      doc.text('SETTLEMENT TRANSACTIONS', 14, startY);
      startY += 5;

      const ledgerTableData = ledger.map((l) => {
        const cKey = l.creditor_id || `fallback:${l.creditor_name}`;
        const upi = upiMap[cKey];
        const statusStr = l.settled ? 'PAID' : upi ? `UPI: ${upi}` : 'Pending';
        return [
          l.debtor_name,
          'owes',
          l.creditor_name,
          statusStr,
          `Rs. ${Number(l.amount).toFixed(2)}`,
        ];
      });

      autoTable(doc, {
        startY,
        head: [['Payer', '', 'Recipient', 'UPI ID / Status', 'Amount']],
        body: ledgerTableData,
        theme: 'grid',
        headStyles: {
          fillColor: headerFill,
          textColor: accentBlueText,
          fontStyle: 'bold',
          fontSize: 8.5,
        },
        styles: { lineColor: borderColor, lineWidth: 0.15, cellPadding: 3.8, fontSize: 9 },
        columnStyles: {
          0: { fontStyle: 'bold', textColor: darkText },
          1: { halign: 'center', textColor: mutedText, fontSize: 8, cellWidth: 16 },
          2: { fontStyle: 'bold', textColor: darkText },
          3: { textColor: mutedText, fontSize: 8.5 },
          4: { halign: 'right', fontStyle: 'bold', textColor: primaryColor, cellWidth: 34 },
        },
        margin: { left: 14, right: 14 },
      });

      startY = getLastAutoTableY(doc, startY + 20) + 10;

      // Embed per-debtor pre-filled UPI QR cards (1-4 unsettled transfers) or open-amount creditor QRs (5+)
      const unsettledWithUpi = ledger.filter((l) => {
        if (l.settled) return false;
        const cKey = l.creditor_id || `fallback:${l.creditor_name}`;
        return Boolean(upiMap[cKey]);
      });
      if (unsettledWithUpi.length > 0 && unsettledWithUpi.length <= 4) {
        for (const row of unsettledWithUpi) {
          const cKey = row.creditor_id || `fallback:${row.creditor_name}`;
          const upi = upiMap[cKey];
          const qrDataUrl = await renderSvgElementToPngDataUrl(transferQrSvgMap[row.id]);
          if (!qrDataUrl || !upi) continue;
          startY = ensurePageSpace(38, startY);
          doc.setFillColor(242, 248, 255);
          doc.setDrawColor(...borderColor);
          doc.roundedRect(14, startY, pageWidth - 28, 34, 3, 3, 'FD');
          doc.addImage(qrDataUrl, 'PNG', 18, startY + 3, 28, 28);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(9.5);
          doc.setTextColor(...emeraldText);
          doc.text(`PRE-FILLED UPI QR: RS. ${Number(row.amount).toFixed(2)}`, 52, startY + 11);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(10);
          doc.setTextColor(...darkText);
          doc.text(`${row.debtor_name} pays ${row.creditor_name}`, 52, startY + 19);
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8.5);
          doc.setTextColor(...mutedText);
          doc.text(`UPI ID: ${upi}  •  GPay, PhonePe, Paytm & BHIM`, 52, startY + 27);
          startY += 40;
        }
      } else {
        const uniqueCreditors: { key: string; name: string; upi: string }[] = [];
        const seenKeys = new Set<string>();
        for (const l of unsettledWithUpi) {
          const cKey = l.creditor_id || `fallback:${l.creditor_name}`;
          const upi = upiMap[cKey];
          if (upi && !seenKeys.has(cKey)) {
            seenKeys.add(cKey);
            uniqueCreditors.push({ key: cKey, name: l.creditor_name, upi });
          }
        }
        for (const cred of uniqueCreditors) {
          const qrDataUrl = await renderSvgElementToPngDataUrl(qrSvgMap[cred.key]);
          if (!qrDataUrl) continue;
          startY = ensurePageSpace(38, startY);
          doc.setFillColor(242, 248, 255);
          doc.setDrawColor(...borderColor);
          doc.roundedRect(14, startY, pageWidth - 28, 34, 3, 3, 'FD');
          doc.addImage(qrDataUrl, 'PNG', 18, startY + 3, 28, 28);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(9.5);
          doc.setTextColor(...primaryColor);
          doc.text(
            `OPEN-AMOUNT UPI QR — ENTER YOUR SHARE (${cred.name.toUpperCase()})`,
            52,
            startY + 11
          );
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(10);
          doc.setTextColor(...darkText);
          doc.text(`UPI ID: ${cred.upi}`, 52, startY + 19);
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8.5);
          doc.setTextColor(...mutedText);
          doc.text(
            'Scan and enter your individual share from the settlement table above',
            52,
            startY + 27
          );
          startY += 40;
        }
      }
    }

    // --- 5. INDIVIDUAL SETTLEMENTS (NEW PAGE — KEEPING EACH PERSON'S BLOCK TOGETHER) ---
    doc.addPage();
    startY = 24;

    if (wordmarkPng) {
      doc.addImage(wordmarkPng, 'PNG', pageWidth - 14 - 28, startY - 5, 28, 9);
    }

    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...primaryColor);
    doc.text('INDIVIDUAL SETTLEMENTS', 14, startY);
    startY += 10;

    Object.keys(individualBreakdowns).forEach((person) => {
      const b = individualBreakdowns[person];
      if (b.totalOwed === 0) return;

      // Calculate exact height needed for this person's heading + table so it never splits across a page break
      const rowCount = b.items.length + (b.serviceCharge > 0 ? 1 : 0) + 1;
      const estimatedBlockHeight = 16 + rowCount * 8.5;
      if (startY + estimatedBlockHeight > pageHeight - 18 && startY > 35) {
        doc.addPage();
        startY = 25;
      }

      doc.setFontSize(11.5);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...darkText);
      doc.text(b.memberName || person, 14, startY);
      startY += 4;

      const tableData: RowInput[] = b.items.map((i) => [
        i.name,
        i.qtyString,
        `Rs. ${i.cost.toFixed(2)}`,
      ]);
      if (b.serviceCharge > 0) {
        tableData.push([
          {
            content: 'Service Charge (inc. Tax)',
            styles: { textColor: mutedText, fontStyle: 'normal' },
          },
          '-',
          {
            content: `Rs. ${b.serviceCharge.toFixed(2)}`,
            styles: { textColor: mutedText, fontStyle: 'normal' },
          },
        ]);
      }

      tableData.push([
        {
          content: 'Total Owed:',
          colSpan: 2,
          styles: {
            halign: 'right',
            fontStyle: 'bold',
            fillColor: primaryLight,
            textColor: primaryColor,
            fontSize: 10,
          },
        },
        {
          content: `Rs. ${b.totalOwed.toFixed(2)}`,
          styles: {
            halign: 'right',
            fontStyle: 'bold',
            fillColor: primaryLight,
            textColor: primaryColor,
            fontSize: 10,
          },
        },
      ]);

      autoTable(doc, {
        startY,
        head: [['Item Consumed', 'Qty', 'Allocated Cost']],
        body: tableData,
        theme: 'grid',
        headStyles: {
          fillColor: headerFill,
          textColor: accentBlueText,
          fontStyle: 'bold',
          fontSize: 8.5,
        },
        bodyStyles: { textColor: darkText, fontSize: 9 },
        styles: { lineColor: borderColor, lineWidth: 0.15, cellPadding: 3.8 },
        columnStyles: {
          0: { fontStyle: 'bold' },
          1: { halign: 'center', cellWidth: 28 },
          2: { halign: 'right', cellWidth: 42 },
        },
        margin: { left: 14, right: 14 },
      });
      startY = getLastAutoTableY(doc, startY + 20) + 12;
    });

    // --- GLOBAL DECORATIONS (Top Accent Bar & Page Numbers) ---
    const pageCount = doc.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
      doc.setPage(i);
      doc.setFillColor(...primaryColor);
      doc.rect(0, 0, pageWidth, 4, 'F');
      doc.setFontSize(8);
      doc.setTextColor(...mutedText);
      doc.text(
        `Ekwly Settlement Receipt  •  Page ${i} of ${pageCount}`,
        pageWidth / 2,
        pageHeight - 10,
        {
          align: 'center',
        }
      );
    }

    const safeFilename = customTitle
      ? customTitle.replace(/[^a-z0-9]/gi, '_').toLowerCase()
      : `Settlement_${new Date().toISOString().slice(0, 10)}`;
    const fileNameWithExt = `${safeFilename}.pdf`;

    const pdfBlob = doc.output('blob');
    await exportOrShareBlob({
      blob: pdfBlob,
      fileName: fileNameWithExt,
      mimeType: 'application/pdf',
      mode,
      title: docTitle,
      text: `Bill split receipt for ${docTitle} generated via Ekwly.`,
      shareToast: 'Receipt PDF shared!',
      downloadToast: 'PDF downloaded to device!',
    });
  } catch (error: unknown) {
    if (error instanceof Error && error.name === 'AbortError') return;
    console.error(error);
    showToast('Error generating PDF.', 'error');
  }
};

// Alias for compatibility if any module imports generatePDF
export const generatePDF = exportToPDF;
