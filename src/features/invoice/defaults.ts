import {
  BANK_PRESETS,
  DEFAULT_INVOICE_PLACE,
  DEFAULT_LETTERHEAD_UNITS,
  DEFAULT_PPH_RATE_BPS,
  DEFAULT_PPN_RATE_BPS,
  DEFAULT_PREPARER_INITIALS,
  NON_PPN_DEFAULT_BANK,
  PPN_DEFAULT_BANK,
} from './constants';
import { DEFAULT_PRESETS, PALLETS_PRESETS } from './presets';
import type { AppSettings, BankInfo, InvoiceDraft } from './types';

function isSameBank(a: BankInfo, b: BankInfo): boolean {
  return (
    a.bankName.trim() === b.bankName.trim() &&
    a.accountName.trim() === b.accountName.trim() &&
    a.accountNumber.trim() === b.accountNumber.trim()
  );
}

export function defaultBankForTax(ppnEnabled: boolean): BankInfo {
  return ppnEnabled ? { ...PPN_DEFAULT_BANK } : { ...NON_PPN_DEFAULT_BANK };
}

export function resolveBankOnTaxChange(currentBank: BankInfo, nextPpnEnabled: boolean): BankInfo {
  const isPreset = BANK_PRESETS.some((preset) => isSameBank(currentBank, preset));
  return isPreset ? defaultBankForTax(nextPpnEnabled) : currentBank;
}

export function getLocalTodayIso(): string {
  const now = new Date();
  const year = String(now.getFullYear());
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function createDefaultSettings(): AppSettings {
  return {
    defaultBank: { ...NON_PPN_DEFAULT_BANK },
    defaultPreparerInitials: DEFAULT_PREPARER_INITIALS,
    ppnRateBps: DEFAULT_PPN_RATE_BPS,
    pphRateBps: DEFAULT_PPH_RATE_BPS,
    paperSize: 'LEGAL',
    letterheadUnits: DEFAULT_LETTERHEAD_UNITS,
    letterheadAndStamp: false,
    presets: DEFAULT_PRESETS.map((preset) => ({
      ...preset,
      suggestedPriceByContainer: preset.suggestedPriceByContainer
        ? { ...preset.suggestedPriceByContainer }
        : undefined,
    })),
    palletsPresets: PALLETS_PRESETS.map((preset) => ({ ...preset })),
  };
}

export function createEmptyDraft(
  settings: AppSettings,
  todayIso = getLocalTodayIso(),
): InvoiceDraft {
  return {
    templateType: 'fumigation',
    invoiceNumber: '',
    invoiceDate: todayIso,
    invoicePlace: DEFAULT_INVOICE_PLACE,
    messrs: [''],
    referenceNumber: '',
    identityNumber: '',
    containerCount: 1,
    containerSize: '20',
    consignmentOverride: '',
    commodity: '',
    containerSealNumber: '',
    shipper: '',
    consignee: '',
    vessel: '',
    destination: '',
    fumigationDate: '',
    fumigationPlace: '',
    deliveryDate: '',
    deliveryPlace: '',
    ourFeeTitle: '',
    certificateNumbers: [],
    certificateDate: '',
    certificateDateLocale: 'en',
    lines: [
      {
        id: 'line-1',
        description: 'Fumigation',
        showQty: true,
        quantity: 1,
        unitLabel: "20'",
        unitPrice: 950_000,
        taxable: true,
      },
    ],
    ppnEnabled: false,
    ppnRateBps: settings.ppnRateBps,
    pphEnabled: false,
    pphRateBps: settings.pphRateBps ?? DEFAULT_PPH_RATE_BPS,
    documentCodeOverride: '',
    preparerInitials: settings.defaultPreparerInitials,
    bank: { ...settings.defaultBank },
  };
}

export function createEmptyPalletsDraft(
  settings: AppSettings,
  todayIso = getLocalTodayIso(),
): InvoiceDraft {
  return {
    ...createEmptyDraft(settings, todayIso),
    templateType: 'pallets',
    consignmentOverride: '100 pcs',
    ourFeeTitle: 'Pallet Kayu Export Quality',
    lines: [
      {
        id: 'line-1',
        description: 'Standar ISPM 15',
        showQty: true,
        quantity: 100,
        unitLabel: 'Pcs',
        unitPrice: 210_000,
        taxable: true,
      },
    ],
    ppnEnabled: true,
    pphEnabled: true,
    pphRateBps: settings.pphRateBps ?? DEFAULT_PPH_RATE_BPS,
    bank: { ...PPN_DEFAULT_BANK },
  };
}
