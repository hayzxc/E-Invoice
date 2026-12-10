import type { BankInfo } from './types';

export const MONEY_LIMIT = 999_999_999_999;
export const TERBILANG_MAX = 999_999_999_999_999;

export const TERBILANG_STYLE = {
  fuseBelas: true,
  unitNames: ['', 'ribu', 'juta', 'milyar', 'trilyun'] as const,
};

export const TEMPLATE_LABELS = {
  messrs: 'Messrs .',
  referenceNumber: 'REFERENCE NUMBER',
  identityNumber: 'IDENTITY NUMBER',
  consignment: 'CONSIGMENT',
  containerSeal: 'CONTAINER / SEAL NUMBER',
  shipper: 'SHIPPER',
  consignee: 'CONSIGNEE',
  vessel: 'VESSEL',
  destination: 'DESTINATION',
  fumigationDatePlace: 'DATE/PLACE OF FUMIGATION',
  deliveryDatePlace: 'DATE/PLACE OF DELIVERY',
  certificateNo: 'CERTIFICATE NO',
  ourFee: 'OUR FEE',
  dueToUs: 'DUE TO US',
  say: 'Say',
  paymentSentTo: 'Payment sent to',
  bankName: 'Bank Name',
  accountName: 'Account Name',
  accountNo: 'Account No',
} as const;

export const SIGNER_LINES: string[] = ['PRANA ARGENTUM CORPORATION', 'SURABAYA'];
export const DOCUMENT_CODE_MIDDLE = 'PACS';

export const NON_PPN_DEFAULT_BANK: BankInfo = {
  bankName: 'Bank Central Asia',
  accountName: 'Juniardi Damar Permanajati',
  accountNumber: '4680496434',
};

export const PPN_DEFAULT_BANK: BankInfo = {
  bankName: 'Bank Central Asia',
  accountName: 'PT. PRANA ARGENTUM',
  accountNumber: '4656888989',
};

export const DEFAULT_BANK: BankInfo = NON_PPN_DEFAULT_BANK;

export const BANK_PRESETS: readonly BankInfo[] = [NON_PPN_DEFAULT_BANK, PPN_DEFAULT_BANK];

export const DEFAULT_PREPARER_INITIALS = 'ev';
export const DEFAULT_PPN_RATE_BPS = 1100;
export const DEFAULT_PPH_RATE_BPS = 200;
export const DEFAULT_LETTERHEAD_UNITS = 4;
export const DEFAULT_INVOICE_PLACE = 'Surabaya';
export const FUMIGATION_PLACE_OPTIONS = ['DEPO DSS', 'DEPO PATRIOT', 'DEPO SPP'] as const;

export const STORAGE_KEYS = {
  draft: 'einvoice:draft:v1',
  palletsDraft: 'einvoice:draft:pallets:v1',
  settings: 'einvoice:settings:v1',
  feeTemplates: 'einvoice:fee-templates:v1',
  /** Ids of the accounts that answered the offer to import this browser's fee packages. */
  feeTemplatesImportDecided: 'einvoice:fee-templates:import-decided:v1',
} as const;
