export type PaperSize = 'LEGAL' | 'A4';
export type CertificateDateLocale = 'en' | 'id';
export type InvoiceTemplateType = 'fumigation' | 'pallets';

export type InvoiceLine = {
  id: string;
  description: string;
  showQty: boolean;
  quantity: number;
  unitLabel: string;
  unitPrice: number;
  taxable: boolean;
};

export type BankInfo = {
  bankName: string;
  accountName: string;
  accountNumber: string;
};

export type ContainerEntry = {
  count: number;
  size: string;
};

export type InvoiceDraft = {
  templateType?: InvoiceTemplateType;
  invoiceNumber: string;
  invoiceDate: string;
  invoicePlace: string;
  messrs: string[];
  referenceNumber: string;
  /** Free-text marker a customer asks for; printed below the reference number when filled. */
  identityNumber?: string;
  containerCount: number;
  containerSize: string;
  extraContainers?: ContainerEntry[];
  consignmentOverride: string;
  commodity: string;
  containerSealNumber: string;
  shipper: string;
  consignee: string;
  vessel: string;
  destination: string;
  fumigationDate: string;
  fumigationPlace: string;
  deliveryDate?: string;
  deliveryPlace?: string;
  ourFeeTitle?: string;
  certificateNumbers: string[];
  certificateDate: string;
  certificateDateLocale: CertificateDateLocale;
  lines: InvoiceLine[];
  ppnEnabled: boolean;
  ppnRateBps: number;
  pphEnabled?: boolean;
  pphRateBps?: number;
  documentCodeOverride: string;
  preparerInitials: string;
  bank: BankInfo;
};

/** Create assigns a fresh server number; revision updates one persisted invoice. */
export type EditorSession =
  | { mode: 'create' }
  | { mode: 'revision'; invoiceId: string; version: number; originalInvoiceNumber: string };

export type ChargePreset = {
  id: string;
  label: string;
  showQty: boolean;
  unitLabelFromContainer: boolean;
  defaultUnitLabel?: string;
  suggestedPrice: number | null;
  suggestedPriceByContainer?: Record<string, number>;
  taxable: boolean;
};

export type AppSettings = {
  defaultBank: BankInfo;
  defaultPreparerInitials: string;
  ppnRateBps: number;
  pphRateBps?: number;
  paperSize: PaperSize;
  letterheadUnits: number;
  /** Print the letterhead (kop surat) and the stamp (stempel) on the invoice PDF. */
  letterheadAndStamp?: boolean;
  presets: ChargePreset[];
  palletsPresets?: ChargePreset[];
};

export type SavedFeeTemplate = {
  id: string;
  name: string;
  templateType: InvoiceTemplateType;
  ourFeeTitle?: string;
  ppnEnabled: boolean;
  ppnRateBps?: number;
  pphEnabled: boolean;
  pphRateBps?: number;
  lines: InvoiceLine[];
  updatedAt: number;
};

export type InvoiceTotals = {
  lineAmounts: Record<string, number>;
  taxableSubtotal: number;
  nonTaxableSubtotal: number;
  ppnAmount: number;
  pphAmount: number;
  grandTotal: number;
  hasTaxableBase: boolean;
};

export type InvoiceDetailRow = {
  key: string;
  label: string;
  labelSize: 10 | 11 | 12;
  valueLines: string[];
  /**
   * Set when the value prints as a grid instead of valueLines (more than 5 container / seal
   * entries): blocks of up to 5 rows, each row 3 cells, '' for an empty cell.
   */
  valueGrid?: string[][][];
  valueSize: 10 | 11;
  extra?: { text: string; startsAtColumn: 'H' };
  gapAfter: number;
};

export type InvoiceFeeRow = {
  kind: 'line' | 'heading' | 'ppn' | 'pph';
  description: string;
  qtyPrefix?: string;
  qtyText: string;
  unitLabel: string;
  priceText: string;
  amountText: string;
};

export type InvoiceView = {
  page: { size: PaperSize; letterheadUnits: number; letterheadAndStamp: boolean };
  header: { messrs: string[]; numberText: string; place: string; dateText: string };
  detailRows: InvoiceDetailRow[];
  ourFeeTitle?: string;
  feeRows: InvoiceFeeRow[];
  total: { labelText: string; amountText: string };
  say: string;
  footer: { documentCode: string; initials: string; signerLines: string[] };
  bank: { rows: Array<{ label: string; value: string }> };
  warnings: string[];
};
