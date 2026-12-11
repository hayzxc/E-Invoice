import { DEFAULT_PPH_RATE_BPS, SIGNER_LINES, TEMPLATE_LABELS } from '../constants';
import type {
  AppSettings,
  InvoiceDetailRow,
  InvoiceDraft,
  InvoiceFeeRow,
  InvoiceView,
} from '../types';
import {
  buildCertificateText,
  buildConsignmentText,
  buildDocumentCode,
  formatPphRateLabel,
  formatPpnRateLabel,
} from './codes';
import { containerSealGrid } from './containerSeal';
import { formatLongDate, formatShortDate } from './dates';
import { formatAccountingNumber, formatAccountingParentheses } from './formatRupiah';
import { formatQuantityText } from './quantity';
import { terbilangRupiah } from './terbilang';
import { computeTotals } from './totals';
import { LETTERHEAD_PRINTED_UNITS, STAMP_HEIGHT_PT } from '../pdf/stationery';

const ROW_UNIT_PT = 15;
const VERTICAL_MARGINS_PT = 2 * 0.75 * 72; // 108 pt
const PAPER_HEIGHT_PT: Record<'LEGAL' | 'A4', number> = {
  LEGAL: 14 * 72, // 1008 pt
  A4: 841.89,
};

function splitMultiline(text: string): string[] {
  const trimmed = text.trim();
  if (!trimmed) {
    return [];
  }
  return text.split(/\r?\n/).map((line) => line.trimEnd());
}

/** Printed lines of a detail value: a grid takes its rows plus one blank line between blocks. */
function valueUnits(row: InvoiceDetailRow): number {
  if (row.valueGrid) {
    return row.valueGrid.reduce((sum, block) => sum + block.length, row.valueGrid.length - 1);
  }
  return Math.max(1, row.valueLines.length);
}

function singleRow(key: keyof typeof TEMPLATE_LABELS, valueLines: string[]): InvoiceDetailRow {
  return {
    key,
    label: TEMPLATE_LABELS[key],
    labelSize: 11,
    valueLines,
    valueSize: 11,
    gapAfter: 1,
  };
}

function datePlaceRow(
  key: 'fumigationDatePlace' | 'deliveryDatePlace',
  dateText: string,
  place: string,
  gapAfter: number,
): InvoiceDetailRow | null {
  const placeText = place.trim();
  if (!dateText && !placeText) {
    return null;
  }
  return {
    key,
    label: TEMPLATE_LABELS[key],
    labelSize: 10,
    valueLines: [dateText],
    valueSize: 11,
    ...(placeText ? { extra: { text: placeText, startsAtColumn: 'H' as const } } : {}),
    gapAfter,
  };
}

export function buildInvoiceView(draft: InvoiceDraft, settings: AppSettings): InvoiceView {
  const isPallets = draft.templateType === 'pallets';
  const totals = computeTotals(draft);
  const messrs = draft.messrs.map((line) => line.trim()).filter(Boolean);
  const commodityLines = splitMultiline(draft.commodity);
  const sealLines = splitMultiline(draft.containerSealNumber);
  const shipperLines = splitMultiline(draft.shipper);
  const certificateText = buildCertificateText(
    draft.certificateNumbers,
    draft.certificateDate,
    draft.certificateDateLocale,
  );

  const consignmentText = isPallets
    ? draft.consignmentOverride.trim()
    : buildConsignmentText(
        draft.containerCount,
        draft.containerSize,
        draft.consignmentOverride,
        draft.extraContainers,
      );

  // Empty fields are left out entirely so the PDF never prints a label without a value.
  const detailRows: InvoiceDetailRow[] = [];
  const pushTextRow = (key: keyof typeof TEMPLATE_LABELS, value: string) => {
    const text = value.trim();
    if (text) {
      detailRows.push(singleRow(key, [text]));
    }
  };
  const pushLinesRow = (key: keyof typeof TEMPLATE_LABELS, lines: string[]) => {
    if (lines.length > 0) {
      detailRows.push(singleRow(key, lines));
    }
  };

  pushTextRow('referenceNumber', draft.referenceNumber);
  pushTextRow('identityNumber', draft.identityNumber ?? '');

  if (consignmentText) {
    detailRows.push({
      key: 'consignment',
      label: TEMPLATE_LABELS.consignment,
      labelSize: 12,
      valueLines: [consignmentText],
      valueSize: 11,
      gapAfter: commodityLines.length > 0 ? 0 : 1,
    });
  }

  if (commodityLines.length > 0) {
    // Without a printed consignment, the commodity carries the CONSIGMENT label itself.
    const carriesLabel = consignmentText === '';
    detailRows.push({
      key: 'commodity',
      label: carriesLabel ? TEMPLATE_LABELS.consignment : '',
      labelSize: carriesLabel ? 12 : 11,
      valueLines: commodityLines,
      valueSize: 11,
      gapAfter: 1,
    });
  }

  if (isPallets) {
    pushLinesRow('shipper', shipperLines);
    const deliveryRow = datePlaceRow(
      'deliveryDatePlace',
      formatShortDate(draft.deliveryDate ?? ''),
      draft.deliveryPlace ?? '',
      1,
    );
    if (deliveryRow) {
      detailRows.push(deliveryRow);
    }
  } else {
    const sealGrid = containerSealGrid(draft.containerSealNumber);
    if (sealGrid) {
      detailRows.push({ ...singleRow('containerSeal', sealLines), valueGrid: sealGrid });
    } else {
      pushLinesRow('containerSeal', sealLines);
    }
    pushLinesRow('shipper', shipperLines);
    pushTextRow('consignee', draft.consignee);
    pushTextRow('vessel', draft.vessel);
    pushTextRow('destination', draft.destination);
    const fumigationRow = datePlaceRow(
      'fumigationDatePlace',
      formatLongDate(draft.fumigationDate, 'en'),
      draft.fumigationPlace,
      0,
    );
    if (fumigationRow) {
      detailRows.push(fumigationRow);
    }
    if (certificateText) {
      detailRows.push({
        ...singleRow('certificateNo', [certificateText]),
        valueSize: certificateText.length > 45 ? 10 : 11,
      });
    }
  }

  const pushLineFeeRows = (target: InvoiceFeeRow[], line: InvoiceDraft['lines'][number]) => {
    const amount = totals.lineAmounts[line.id] ?? 0;
    const desc = line.description.trim();
    if (isPallets && line.showQty) {
      if (desc) {
        target.push({
          kind: 'heading',
          description: desc,
          qtyText: '',
          unitLabel: '',
          priceText: '',
          amountText: '',
        });
      }
      target.push({
        kind: 'line',
        description: '',
        qtyPrefix: '@',
        qtyText: formatQuantityText(line.quantity),
        unitLabel: line.unitLabel.trim(),
        priceText: formatAccountingNumber(line.unitPrice),
        amountText: formatAccountingNumber(amount),
      });
      return;
    }

    target.push({
      kind: 'line',
      description: desc,
      qtyText: line.showQty ? formatQuantityText(line.quantity) : '',
      unitLabel: line.showQty ? line.unitLabel.trim() : '',
      priceText: formatAccountingNumber(line.unitPrice),
      amountText: formatAccountingNumber(amount),
    });
  };

  const feeRows: InvoiceFeeRow[] = [];
  const pushPphRow = () => {
    if (draft.pphEnabled && totals.pphAmount !== 0) {
      feeRows.push({
        kind: 'pph',
        description: formatPphRateLabel(draft.pphRateBps ?? DEFAULT_PPH_RATE_BPS),
        qtyText: '',
        unitLabel: '',
        priceText: formatAccountingNumber(totals.pphAmount),
        amountText: formatAccountingParentheses(-totals.pphAmount),
      });
    }
  };

  if (draft.ppnEnabled) {
    for (const line of draft.lines) {
      if (line.taxable) {
        pushLineFeeRows(feeRows, line);
      }
    }
    pushPphRow();
    if (totals.hasTaxableBase) {
      const ppnFormatted = formatAccountingNumber(totals.ppnAmount);
      feeRows.push({
        kind: 'ppn',
        description: formatPpnRateLabel(draft.ppnRateBps),
        qtyText: '',
        unitLabel: '',
        priceText: ppnFormatted,
        amountText: ppnFormatted,
      });
    }
    for (const line of draft.lines) {
      if (!line.taxable) {
        pushLineFeeRows(feeRows, line);
      }
    }
  } else {
    for (const line of draft.lines) {
      pushLineFeeRows(feeRows, line);
    }
    pushPphRow();
  }

  let say = '';
  try {
    say = terbilangRupiah(totals.grandTotal);
  } catch {
    say = '';
  }

  const warnings: string[] = [];
  if (draft.ppnEnabled && !totals.hasTaxableBase) {
    warnings.push('Tidak ada baris kena PPN, PPN tidak ditambahkan.');
  }

  const headerUnits = Math.max(4, messrs.length) + 1;
  const detailUnits = detailRows.reduce((sum, row) => sum + valueUnits(row) + row.gapAfter, 0);
  const feeUnits = 1 + feeRows.length + 1;
  const totalUnits = 2;
  const sayUnits = Math.max(1, Math.ceil(say.length / 65)) + 2;
  const bankRows = [
    { label: TEMPLATE_LABELS.bankName, value: draft.bank.bankName.trim() },
    { label: TEMPLATE_LABELS.accountName, value: draft.bank.accountName.trim() },
    { label: TEMPLATE_LABELS.accountNo, value: draft.bank.accountNumber.trim() },
  ].filter((row) => row.value !== '');

  const letterheadAndStamp = settings.letterheadAndStamp === true;
  // A printed letterhead brings its own height; the adjustable space is for pre-printed paper.
  const letterheadUnits = letterheadAndStamp ? LETTERHEAD_PRINTED_UNITS : settings.letterheadUnits;

  const signerUnits = 2;
  let footerUnits = 3;
  let bankUnits = bankRows.length > 0 ? bankRows.length + 1 : 0;
  if (letterheadAndStamp) {
    // The stamp hangs below the signer lines, beside the bank rows, and needs at least its height.
    const belowSignerUnits = footerUnits - signerUnits + bankUnits;
    const stampUnits = Math.ceil(STAMP_HEIGHT_PT / ROW_UNIT_PT);
    footerUnits = signerUnits + Math.max(belowSignerUnits, stampUnits);
    bankUnits = 0;
  }

  const estimatedUnits =
    letterheadUnits +
    headerUnits +
    detailUnits +
    feeUnits +
    totalUnits +
    sayUnits +
    footerUnits +
    bankUnits;

  const availablePt = PAPER_HEIGHT_PT[settings.paperSize] - VERTICAL_MARGINS_PT;
  if (estimatedUnits * ROW_UNIT_PT > availablePt) {
    warnings.push('Isi melebihi satu halaman.');
  }

  const invoiceNumber = draft.invoiceNumber.trim();
  const invoicePlace = draft.invoicePlace.trim();
  const ourFeeTitle = (draft.ourFeeTitle ?? '').trim();

  return {
    page: {
      size: settings.paperSize,
      letterheadUnits,
      letterheadAndStamp,
    },
    header: {
      messrs,
      numberText: invoiceNumber ? `NO. ${invoiceNumber}` : 'NO.',
      place: invoicePlace ? `${invoicePlace},` : '',
      dateText: formatLongDate(draft.invoiceDate, 'en'),
    },
    detailRows,
    ...(ourFeeTitle ? { ourFeeTitle } : {}),
    feeRows,
    total: {
      labelText: TEMPLATE_LABELS.dueToUs,
      amountText: formatAccountingNumber(totals.grandTotal),
    },
    say,
    footer: {
      documentCode: buildDocumentCode(
        draft.referenceNumber,
        draft.invoiceDate,
        draft.documentCodeOverride,
      ),
      initials: draft.preparerInitials.trim(),
      signerLines: SIGNER_LINES,
    },
    bank: { rows: bankRows },
    warnings,
  };
}
