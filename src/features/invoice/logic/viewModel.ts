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
import { formatLongDate, formatShortDate } from './dates';
import { formatAccountingNumber, formatAccountingParentheses } from './formatRupiah';
import { terbilangRupiah } from './terbilang';
import { computeTotals } from './totals';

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

  const detailRows: InvoiceDetailRow[] = [
    {
      key: 'referenceNumber',
      label: TEMPLATE_LABELS.referenceNumber,
      labelSize: 11,
      valueLines: [draft.referenceNumber.trim()],
      valueSize: 11,
      gapAfter: 1,
    },
    {
      key: 'consignment',
      label: TEMPLATE_LABELS.consignment,
      labelSize: 12,
      valueLines: [
        isPallets
          ? draft.consignmentOverride.trim()
          : buildConsignmentText(
              draft.containerCount,
              draft.containerSize,
              draft.consignmentOverride,
              draft.extraContainers,
            ),
      ],
      valueSize: 11,
      gapAfter: commodityLines.length > 0 ? 0 : 1,
    },
  ];

  if (commodityLines.length > 0) {
    detailRows.push({
      key: 'commodity',
      label: '',
      labelSize: 11,
      valueLines: commodityLines,
      valueSize: 11,
      gapAfter: 1,
    });
  }

  if (isPallets) {
    const deliveryPlace = (draft.deliveryPlace ?? '').trim();
    detailRows.push(
      {
        key: 'shipper',
        label: TEMPLATE_LABELS.shipper,
        labelSize: 11,
        valueLines: shipperLines.length > 0 ? shipperLines : [''],
        valueSize: 11,
        gapAfter: 1,
      },
      {
        key: 'deliveryDatePlace',
        label: TEMPLATE_LABELS.deliveryDatePlace,
        labelSize: 10,
        valueLines: [formatShortDate(draft.deliveryDate ?? '')],
        valueSize: 11,
        ...(deliveryPlace
          ? {
              extra: {
                text: deliveryPlace,
                startsAtColumn: 'H' as const,
              },
            }
          : {}),
        gapAfter: 1,
      },
    );
  } else {
    detailRows.push(
      {
        key: 'containerSeal',
        label: TEMPLATE_LABELS.containerSeal,
        labelSize: 11,
        valueLines: sealLines.length > 0 ? sealLines : [''],
        valueSize: 11,
        gapAfter: 1,
      },
      {
        key: 'shipper',
        label: TEMPLATE_LABELS.shipper,
        labelSize: 11,
        valueLines: shipperLines.length > 0 ? shipperLines : [''],
        valueSize: 11,
        gapAfter: 1,
      },
      {
        key: 'consignee',
        label: TEMPLATE_LABELS.consignee,
        labelSize: 11,
        valueLines: [draft.consignee.trim()],
        valueSize: 11,
        gapAfter: 1,
      },
      {
        key: 'vessel',
        label: TEMPLATE_LABELS.vessel,
        labelSize: 11,
        valueLines: [draft.vessel.trim()],
        valueSize: 11,
        gapAfter: 1,
      },
      {
        key: 'destination',
        label: TEMPLATE_LABELS.destination,
        labelSize: 11,
        valueLines: [draft.destination.trim()],
        valueSize: 11,
        gapAfter: 1,
      },
      {
        key: 'fumigationDatePlace',
        label: TEMPLATE_LABELS.fumigationDatePlace,
        labelSize: 10,
        valueLines: [formatLongDate(draft.fumigationDate, 'en')],
        valueSize: 11,
        extra: {
          text: draft.fumigationPlace.trim(),
          startsAtColumn: 'H',
        },
        gapAfter: 0,
      },
      {
        key: 'certificateNo',
        label: TEMPLATE_LABELS.certificateNo,
        labelSize: 11,
        valueLines: [certificateText],
        valueSize: certificateText.length > 45 ? 10 : 11,
        gapAfter: 1,
      },
    );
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
        qtyText: String(line.quantity),
        unitLabel: line.unitLabel.trim(),
        priceText: formatAccountingNumber(line.unitPrice),
        amountText: formatAccountingNumber(amount),
      });
      return;
    }

    target.push({
      kind: 'line',
      description: desc,
      qtyText: line.showQty ? String(line.quantity) : '',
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
  const detailUnits = detailRows.reduce(
    (sum, row) => sum + Math.max(1, row.valueLines.length) + row.gapAfter,
    0,
  );
  const feeUnits = 1 + feeRows.length + 1;
  const totalUnits = 2;
  const sayUnits = Math.max(1, Math.ceil(say.length / 65)) + 2;
  const footerUnits = 3;
  const bankUnits = 4;

  const estimatedUnits =
    settings.letterheadUnits +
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
      letterheadUnits: settings.letterheadUnits,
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
    bank: {
      rows: [
        { label: TEMPLATE_LABELS.bankName, value: draft.bank.bankName.trim() },
        { label: TEMPLATE_LABELS.accountName, value: draft.bank.accountName.trim() },
        { label: TEMPLATE_LABELS.accountNo, value: draft.bank.accountNumber.trim() },
      ],
    },
    warnings,
  };
}
