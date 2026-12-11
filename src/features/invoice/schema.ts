import { z } from 'zod';
import { MemoryFieldType, PaymentStatus } from '@/generated/prisma/enums';
import { MONEY_LIMIT } from './constants';
import { containerSealIssue } from './logic/containerSeal';
import { isValidIsoDate } from './logic/dates';
import { computeTotals } from './logic/totals';

function countLines(value: string): number {
  if (value === '') {
    return 0;
  }
  return value.split(/\r?\n/).length;
}

function maxLineLength(value: string): number {
  if (value === '') {
    return 0;
  }
  return value.split(/\r?\n/).reduce((max, line) => Math.max(max, line.length), 0);
}

const optionalIsoDateSchema = z.string().refine((val) => val === '' || isValidIsoDate(val), {
  message: 'Tanggal tidak valid',
});

export const invoiceLineSchema = z.object({
  id: z.string().min(1),
  description: z
    .string()
    .trim()
    .min(1, 'Deskripsi biaya wajib diisi')
    .max(60, 'Deskripsi biaya maksimal 60 karakter'),
  showQty: z.boolean(),
  quantity: z
    .number({ invalid_type_error: 'Qty harus berupa angka' })
    .gt(0, 'Qty harus lebih dari 0')
    .max(1_000_000, 'Qty maksimal 1.000.000')
    .refine((value) => Math.abs(value * 1000 - Math.round(value * 1000)) < 1e-6, {
      message: 'Qty maksimal 3 angka desimal',
    }),
  unitLabel: z.string().max(6, 'Satuan maksimal 6 karakter'),
  unitPrice: z
    .number({ invalid_type_error: 'Harga harus berupa angka bulat' })
    .int('Harga harus berupa angka bulat')
    .min(-MONEY_LIMIT, 'Harga di luar batas aman')
    .max(MONEY_LIMIT, 'Harga di luar batas aman')
    // A preset without a suggested price adds its row at 0: a price still to be filled in.
    // Discounts stay possible as negative prices.
    .refine((value) => value !== 0, { message: 'Harga biaya belum diisi' }),
  taxable: z.boolean(),
});

export const bankInfoSchema = z.object({
  bankName: z.string().max(60, 'Nama bank maksimal 60 karakter'),
  accountName: z.string().max(80, 'Nama rekening maksimal 80 karakter'),
  accountNumber: z.string().max(40, 'Nomor rekening maksimal 40 karakter'),
});

const invoiceDraftObjectSchema = z.object({
  templateType: z.enum(['fumigation', 'pallets']).optional(),
  invoiceNumber: z
    .string()
    .trim()
    .min(1, 'Nomor invoice wajib diisi')
    .max(20, 'Nomor invoice maksimal 20 karakter'),
  invoiceDate: z
    .string()
    .min(1, 'Tanggal invoice wajib diisi')
    .refine(isValidIsoDate, { message: 'Tanggal invoice tidak valid' }),
  invoicePlace: z
    .string()
    .trim()
    .min(1, 'Kota invoice wajib diisi')
    .max(30, 'Kota invoice maksimal 30 karakter'),
  messrs: z
    .array(z.string().max(80, 'Tiap baris Messrs maksimal 80 karakter'))
    .min(1, 'Baris pertama Messrs wajib diisi')
    .max(5, 'Maksimal 5 baris Messrs')
    .refine((lines) => (lines[0] ?? '').trim().length > 0, {
      message: 'Baris pertama Messrs wajib diisi',
    }),
  referenceNumber: z.string().trim().max(20, 'Nomor referensi maksimal 20 karakter'),
  // Any letters, digits or symbols the customer asks for; only capped so it prints on one line.
  identityNumber: z.string().trim().max(50, 'Identity number maksimal 50 karakter').optional(),
  containerCount: z
    .number({ invalid_type_error: 'Jumlah kontainer harus berupa angka bulat' })
    .int('Jumlah kontainer harus berupa angka bulat')
    .min(1, 'Jumlah kontainer minimal 1')
    .max(99, 'Jumlah kontainer maksimal 99'),
  // Empty is allowed: some shippers keep a separate container recap, so no consignment is printed.
  containerSize: z.string().trim().max(6, 'Ukuran kontainer maksimal 6 karakter'),
  extraContainers: z
    .array(
      z.object({
        count: z
          .number({ invalid_type_error: 'Jumlah kontainer harus berupa angka bulat' })
          .int('Jumlah kontainer harus berupa angka bulat')
          .min(1, 'Jumlah kontainer minimal 1')
          .max(99, 'Jumlah kontainer maksimal 99'),
        size: z
          .string()
          .trim()
          .min(1, 'Ukuran kontainer wajib diisi')
          .max(6, 'Ukuran kontainer maksimal 6 karakter'),
      }),
    )
    .max(10, 'Maksimal 10 jenis kontainer tambahan')
    .optional(),
  consignmentOverride: z.string().max(60, 'Consignment maksimal 60 karakter'),
  commodity: z
    .string()
    .refine((val) => countLines(val) <= 12, {
      message: 'Komoditas / spesifikasi maksimal 12 baris',
    })
    .refine((val) => maxLineLength(val) <= 100, {
      message: 'Tiap baris komoditas maksimal 100 karakter',
    }),
  // Up to 60 lines; more than 5 print in columns, which caps each line (see logic/containerSeal).
  containerSealNumber: z.string().superRefine((val, ctx) => {
    const issue = containerSealIssue(val);
    if (issue) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: issue });
    }
  }),
  shipper: z
    .string()
    .max(250, 'Shipper maksimal 250 karakter')
    .refine((val) => countLines(val) <= 4, { message: 'Shipper maksimal 4 baris' }),
  consignee: z.string().max(100, 'Consignee maksimal 100 karakter'),
  vessel: z.string().max(60, 'Vessel maksimal 60 karakter'),
  destination: z.string().max(60, 'Destination maksimal 60 karakter'),
  fumigationDate: optionalIsoDateSchema,
  fumigationPlace: z.string().max(60, 'Lokasi fumigasi maksimal 60 karakter'),
  deliveryDate: optionalIsoDateSchema.optional(),
  deliveryPlace: z.string().max(60, 'Lokasi pengiriman maksimal 60 karakter').optional(),
  ourFeeTitle: z.string().max(80, 'Judul biaya maksimal 80 karakter').optional(),
  certificateNumbers: z
    .array(
      z
        .string()
        .trim()
        .min(1, 'Nomor sertifikat tidak boleh kosong')
        .max(20, 'Nomor sertifikat maksimal 20 karakter'),
    )
    .max(10, 'Maksimal 10 nomor sertifikat'),
  certificateDate: optionalIsoDateSchema,
  certificateDateLocale: z.enum(['en', 'id']),
  lines: z
    .array(invoiceLineSchema)
    .min(1, 'Minimal 1 baris biaya')
    .max(20, 'Maksimal 20 baris biaya'),
  ppnEnabled: z.boolean(),
  ppnRateBps: z.number().int().min(0).max(10_000),
  pphEnabled: z.boolean().optional(),
  pphRateBps: z.number().int().min(0).max(10_000).optional(),
  documentCodeOverride: z.string().max(40, 'Kode dokumen maksimal 40 karakter'),
  preparerInitials: z.string().max(10, 'Inisial pembuat maksimal 10 karakter'),
  bank: bankInfoSchema,
});

function refineInvoiceDraft(
  draft: z.infer<typeof invoiceDraftObjectSchema>,
  ctx: z.RefinementCtx,
): void {
  if (draft.templateType !== 'pallets' && draft.referenceNumber.trim().length === 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['referenceNumber'],
      message: 'Nomor referensi wajib diisi',
    });
  }

  const totals = computeTotals(draft);
  const outOfRange =
    Math.abs(totals.taxableSubtotal) > MONEY_LIMIT ||
    Math.abs(totals.nonTaxableSubtotal) > MONEY_LIMIT ||
    Math.abs(totals.ppnAmount) > MONEY_LIMIT ||
    Math.abs(totals.pphAmount) > MONEY_LIMIT ||
    Math.abs(totals.grandTotal) > MONEY_LIMIT;

  if (outOfRange) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['lines'],
      message: 'Total melebihi batas aman (-999.999.999.999 sampai 999.999.999.999)',
    });
  }
}

/** A persisted invoice (revision): the invoice number is mandatory. */
export const invoiceSchema = invoiceDraftObjectSchema.superRefine(refineInvoiceDraft);

/** A new invoice: the server assigns the final number, so the field may still be empty. */
export const createInvoiceDraftSchema = invoiceDraftObjectSchema
  .extend({
    invoiceNumber: invoiceDraftObjectSchema.shape.invoiceNumber.or(z.literal('')),
  })
  .superRefine(refineInvoiceDraft);

const ledgerNoteFields = {
  ket: z.string().trim().max(120),
  tbk: z.string().trim().max(200),
};

export const createInvoiceRequestSchema = z.object({
  draft: createInvoiceDraftSchema,
  previewedInvoiceNumber: z.string().trim().max(20).optional(),
  ket: ledgerNoteFields.ket.optional(),
  tbk: ledgerNoteFields.tbk.optional(),
});

export const reviseInvoiceRequestSchema = z.object({
  expectedVersion: z.number().int().positive(),
  draft: invoiceSchema,
  ket: ledgerNoteFields.ket.optional(),
  tbk: ledgerNoteFields.tbk.optional(),
});

export const patchInvoiceMetadataSchema = z.object({
  customerName: z.string().trim().max(120).optional(),
  ket: ledgerNoteFields.ket.optional(),
  tbk: ledgerNoteFields.tbk.optional(),
});

export const paymentStatusSchema = z.nativeEnum(PaymentStatus);

export const paymentStatusFilterSchema = z.union([z.literal('ALL'), paymentStatusSchema]);

const EARLIEST_PAYMENT_DATE = '2000-01-01';

/** Today's UTC date plus one day: admins in WIB are a calendar day ahead of UTC until 07:00. */
function latestPaymentDate(): string {
  return new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

// Exact YYYY-MM-DD: isValidIsoDate alone would accept surrounding whitespace.
const strictIsoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal harus YYYY-MM-DD')
  .refine(isValidIsoDate, { message: 'Tanggal tidak valid' });

/** A date the admin picks: the date of a partial payment or the date the invoice was paid off. */
const paymentDateInputSchema = strictIsoDateSchema
  .refine((date) => date >= EARLIEST_PAYMENT_DATE, {
    message: 'Tanggal pembayaran terlalu lampau',
  })
  .refine((date) => date <= latestPaymentDate(), {
    message: 'Tanggal pembayaran tidak boleh di masa depan',
  });

const paymentVersionSchema = z.number().int().min(0);

export const updatePaymentStatusRequestSchema = z.discriminatedUnion('paymentStatus', [
  z.object({
    paymentStatus: z.literal(PaymentStatus.UNPAID),
    paymentVersion: paymentVersionSchema,
  }),
  z.object({
    paymentStatus: z.literal(PaymentStatus.PARTIAL),
    partialPaidAt: paymentDateInputSchema,
    paymentVersion: paymentVersionSchema,
  }),
  z.object({
    paymentStatus: z.literal(PaymentStatus.PAID),
    paidAt: paymentDateInputSchema,
    paymentVersion: paymentVersionSchema,
  }),
  z.object({
    paymentStatus: z.literal(PaymentStatus.OVERDUE),
    paymentVersion: paymentVersionSchema,
  }),
]);

/**
 * Payment columns of one invoice as the API sends them. Each branch mirrors the CHECK constraint
 * "Invoice_payment_columns_check": UNPAID has no dates, PARTIAL always has its payment date,
 * PAID always has paidAt, and PAID / OVERDUE keep the date of an earlier partial payment.
 */
export const paymentStateSchema = z.discriminatedUnion('paymentStatus', [
  z.object({
    paymentStatus: z.literal(PaymentStatus.UNPAID),
    partialPaidAt: z.null(),
    paidAt: z.null(),
    paymentVersion: paymentVersionSchema,
  }),
  z.object({
    paymentStatus: z.literal(PaymentStatus.PARTIAL),
    partialPaidAt: strictIsoDateSchema,
    paidAt: z.null(),
    paymentVersion: paymentVersionSchema,
  }),
  z.object({
    paymentStatus: z.literal(PaymentStatus.OVERDUE),
    partialPaidAt: strictIsoDateSchema.nullable(),
    paidAt: z.null(),
    paymentVersion: paymentVersionSchema,
  }),
  z.object({
    paymentStatus: z.literal(PaymentStatus.PAID),
    partialPaidAt: strictIsoDateSchema.nullable(),
    paidAt: z.string().datetime(),
    paymentVersion: paymentVersionSchema,
  }),
]);

export const paymentStatusUpdateResponseSchema = z.object({
  id: z.string(),
  payment: paymentStateSchema,
});

export const MAX_INVOICE_PAGE_SIZE = 100;

const yearMonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Format bulan harus YYYY-MM');

/**
 * Fields of the ledger list query, without the cross-field rules: the URL-state parser reuses each
 * field's own rule to drop a single invalid value instead of rejecting the whole link.
 */
export const listInvoicesQueryFieldsSchema = z.object({
  /** Legacy single month, kept for bookmarks and API clients from before the range filters. */
  month: yearMonthSchema.optional(),
  monthFrom: yearMonthSchema.optional(),
  monthTo: yearMonthSchema.optional(),
  dateFrom: strictIsoDateSchema.optional(),
  dateTo: strictIsoDateSchema.optional(),
  ppn: z.enum(['all', 'ppn', 'non-ppn']).default('all'),
  status: paymentStatusFilterSchema.default('ALL'),
  q: z.string().trim().max(80).default(''),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(MAX_INVOICE_PAGE_SIZE).default(50),
});

type LedgerPeriodFields = Pick<
  z.infer<typeof listInvoicesQueryFieldsSchema>,
  'month' | 'monthFrom' | 'monthTo' | 'dateFrom' | 'dateTo'
>;

/** Period filter: at most one of `month`, `monthFrom`/`monthTo` or `dateFrom`/`dateTo`. */
function refineLedgerPeriod(query: LedgerPeriodFields, ctx: z.RefinementCtx): void {
  const periodKinds = [
    query.month !== undefined,
    query.monthFrom !== undefined || query.monthTo !== undefined,
    query.dateFrom !== undefined || query.dateTo !== undefined,
  ].filter(Boolean).length;
  if (periodKinds > 1) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Gunakan satu jenis filter periode: bulan, rentang bulan, atau rentang tanggal.',
    });
  }
  if (query.monthFrom && query.monthTo && query.monthFrom > query.monthTo) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['monthTo'],
      message: 'Bulan akhir tidak boleh sebelum bulan awal.',
    });
  }
  if (query.dateFrom && query.dateTo && query.dateFrom > query.dateTo) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['dateTo'],
      message: 'Tanggal akhir tidak boleh sebelum tanggal awal.',
    });
  }
}

export const listInvoicesQuerySchema =
  listInvoicesQueryFieldsSchema.superRefine(refineLedgerPeriod);

/** The ledger filters without pagination: period, tax, payment status and search. */
const ledgerFilterFieldsSchema = listInvoicesQueryFieldsSchema.omit({ page: true, pageSize: true });

/** The ledger filters, never paginated: GET /api/invoices/totals and GET /api/invoices/recap. */
export const ledgerFilterQuerySchema = ledgerFilterFieldsSchema.superRefine(refineLedgerPeriod);

/** Query of GET /api/invoices/recap: every customer of the filter. */
export const customerRecapQuerySchema = ledgerFilterQuerySchema;

/** Query of GET /api/invoices/recap/customer: the invoices of one recap customer. */
export const customerInvoicesQuerySchema = ledgerFilterFieldsSchema
  .extend({ customerKey: z.string().trim().min(1).max(120) })
  .superRefine(refineLedgerPeriod);

const recapCountsSchema = z.object({
  invoiceCount: z.number().int().nonnegative(),
  count20: z.number().int().nonnegative(),
  count40: z.number().int().nonnegative(),
  countLcl: z.number().int().nonnegative(),
  grandTotal: z.number(),
});

/** Response of GET /api/invoices/recap, checked by the client before it is shown. */
export const customerRecapResponseSchema = z.object({
  groups: z.array(
    recapCountsSchema.extend({
      customerKey: z.string(),
      customerName: z.string(),
      paymentStatuses: z.array(paymentStatusSchema),
    }),
  ),
  summary: recapCountsSchema.extend({ customerCount: z.number().int().nonnegative() }),
});

const amountSchema = z.number().int();

/** Response of GET /api/invoices/totals, checked by the client before it is shown. */
export const ledgerTotalsResponseSchema = z.object({
  feeColumns: z.array(z.string()),
  fees: z.record(z.string(), amountSchema),
  count20: z.number().int().nonnegative(),
  count40: z.number().int().nonnegative(),
  countLcl: z.number().int().nonnegative(),
  ppnAmount: amountSchema,
  pphAmount: amountSchema,
  grandTotal: amountSchema,
  showPpnCol: z.boolean(),
  showPphCol: z.boolean(),
});

export const nextInvoiceNumberQuerySchema = z.object({
  ppn: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});

export const MAX_FIELD_MEMORY_RESULTS = 25;

export const fieldMemoryQuerySchema = z.object({
  type: z.nativeEnum(MemoryFieldType),
  q: z.string().trim().max(100).default(''),
  limit: z.coerce.number().int().min(1).max(MAX_FIELD_MEMORY_RESULTS).default(15),
});

export const fieldMemoryEntrySchema = z.object({ id: z.string(), value: z.string() });

export const fieldMemoryIdSchema = z.string().min(1).max(64);

export type CreateInvoiceRequest = z.infer<typeof createInvoiceRequestSchema>;
export type ReviseInvoiceRequest = z.infer<typeof reviseInvoiceRequestSchema>;
export type PatchInvoiceMetadata = z.infer<typeof patchInvoiceMetadataSchema>;
export type ListInvoicesQuery = z.infer<typeof listInvoicesQuerySchema>;
export type LedgerFilterQuery = z.infer<typeof ledgerFilterQuerySchema>;
export type CustomerInvoicesQuery = z.infer<typeof customerInvoicesQuerySchema>;
export type PaymentStatusFilter = z.infer<typeof paymentStatusFilterSchema>;
export type UpdatePaymentStatusRequest = z.infer<typeof updatePaymentStatusRequestSchema>;
export type PaymentState = z.infer<typeof paymentStateSchema>;
export type FieldMemoryQuery = z.infer<typeof fieldMemoryQuerySchema>;
export type FieldMemoryEntry = z.infer<typeof fieldMemoryEntrySchema>;

export const chargePresetSchema = z.object({
  id: z.string().min(1),
  label: z.string().trim().min(1, 'Nama preset wajib diisi').max(60),
  showQty: z.boolean(),
  unitLabelFromContainer: z.boolean(),
  defaultUnitLabel: z.string().max(6).optional(),
  suggestedPrice: z.number().int().min(-MONEY_LIMIT).max(MONEY_LIMIT).nullable(),
  suggestedPriceByContainer: z.record(z.string(), z.number().int()).optional(),
  taxable: z.boolean(),
});

export const appSettingsSchema = z.object({
  defaultBank: bankInfoSchema,
  defaultPreparerInitials: z.string().max(10),
  ppnRateBps: z.number().int().min(0).max(10_000),
  pphRateBps: z.number().int().min(0).max(10_000).optional(),
  paperSize: z.enum(['LEGAL', 'A4']),
  letterheadUnits: z.number().int().min(0).max(20),
  letterheadAndStamp: z.boolean().optional(),
  presets: z.array(chargePresetSchema).max(30),
  palletsPresets: z.array(chargePresetSchema).max(30).optional(),
});

export const MAX_FEE_TEMPLATES_PER_USER = 50;
export const MAX_FEE_TEMPLATE_LINES = 20;

const collapsedText = (max: number) =>
  z
    .string()
    .transform((value) => value.trim().replace(/\s+/g, ' '))
    .pipe(z.string().max(max));

// A saved package may hold lines the invoice form would still flag (a blank description or a
// price yet to be filled in), so its lines are only bounded, not validated like an invoice line.
const feeTemplateLineSchema = z.object({
  id: z.string().min(1).max(100),
  description: z.string().max(200),
  showQty: z.boolean(),
  quantity: z.number().finite().min(-1_000_000).max(1_000_000),
  unitLabel: z.string().max(20),
  unitPrice: z.number().int().min(-MONEY_LIMIT).max(MONEY_LIMIT),
  taxable: z.boolean(),
});

const rateBpsSchema = z.number().int().min(0).max(10_000);

export const feeTemplateInputSchema = z.object({
  name: collapsedText(60).pipe(z.string().min(1, 'Nama paket wajib diisi')),
  templateType: z.enum(['fumigation', 'pallets']),
  ourFeeTitle: collapsedText(200).optional(),
  ppnEnabled: z.boolean(),
  ppnRateBps: rateBpsSchema.optional(),
  pphEnabled: z.boolean(),
  pphRateBps: rateBpsSchema.optional(),
  lines: z.array(feeTemplateLineSchema).min(1).max(MAX_FEE_TEMPLATE_LINES),
});

export type FeeTemplateInput = z.infer<typeof feeTemplateInputSchema>;

export const saveFeeTemplateRequestSchema = z.object({
  template: feeTemplateInputSchema,
  overwrite: z.boolean().default(false),
});

export const importFeeTemplatesRequestSchema = z.object({
  templates: z.array(feeTemplateInputSchema).min(1).max(MAX_FEE_TEMPLATES_PER_USER),
});

export const feeTemplateIdSchema = z.string().min(1).max(64);
