import type { InvoiceDraft } from '../types';

/** One problem the user must fix before the invoice can be saved, in words they recognise. */
export type FormErrorItem = {
  /** The field path, e.g. `lines.1.unitPrice`; unique within one list. */
  key: string;
  /** The form section the field lives in, e.g. "Rincian biaya". */
  section: string;
  /** Which field (and row) is wrong, e.g. "Baris 2 (Biaya Depo 2) · Harga satuan". */
  label: string;
  message: string;
  /** The id of the element to focus when the user picks this item, if there is one. */
  targetId?: string;
};

type FieldInfo = { section: string; label: string; targetId?: string };

// Listed in the order the fields appear on screen, so the summary reads top to bottom.
const FIELD_INFO: Record<string, FieldInfo> = {
  invoiceNumber: { section: 'Invoice', label: 'Nomor invoice', targetId: 'invoiceNumber' },
  invoiceDate: { section: 'Invoice', label: 'Tanggal invoice', targetId: 'invoiceDate' },
  invoicePlace: { section: 'Invoice', label: 'Kota invoice', targetId: 'invoicePlace' },
  messrs: { section: 'Kepada (Messrs)', label: 'Nama dan alamat', targetId: 'messrs' },
  consignmentOverride: {
    section: 'Pengiriman',
    label: 'Consignment',
    targetId: 'consignmentOverride',
  },
  referenceNumber: {
    section: 'Pengiriman',
    label: 'Nomor referensi',
    targetId: 'referenceNumber',
  },
  identityNumber: {
    section: 'Pengiriman',
    label: 'Identity number',
    targetId: 'identityNumber',
  },
  containerCount: {
    section: 'Pengiriman',
    label: 'Jumlah kontainer',
    targetId: 'containerCount',
  },
  containerSize: { section: 'Pengiriman', label: 'Ukuran kontainer', targetId: 'containerSize' },
  extraContainers: { section: 'Pengiriman', label: 'Kontainer tambahan' },
  commodity: { section: 'Pengiriman', label: 'Komoditas', targetId: 'commodity' },
  containerSealNumber: {
    section: 'Pengiriman',
    label: 'Container / seal',
    targetId: 'containerSealNumber',
  },
  shipper: { section: 'Pengiriman', label: 'Shipper', targetId: 'shipper' },
  consignee: { section: 'Pengiriman', label: 'Consignee', targetId: 'consignee' },
  vessel: { section: 'Pengiriman', label: 'Vessel', targetId: 'vessel' },
  destination: { section: 'Pengiriman', label: 'Destination', targetId: 'destination' },
  deliveryDate: { section: 'Pengiriman', label: 'Tanggal pengiriman', targetId: 'deliveryDate' },
  deliveryPlace: {
    section: 'Pengiriman',
    label: 'Lokasi pengiriman',
    targetId: 'deliveryPlace',
  },
  fumigationDate: { section: 'Fumigasi', label: 'Tanggal fumigasi', targetId: 'fumigationDate' },
  fumigationPlace: { section: 'Fumigasi', label: 'Lokasi depo', targetId: 'fumigationPlace' },
  certificateNumbers: {
    section: 'Fumigasi',
    label: 'Nomor sertifikat',
    targetId: 'certificateNumbers',
  },
  certificateDate: {
    section: 'Fumigasi',
    label: 'Tanggal sertifikat',
    targetId: 'certificateDate',
  },
  ourFeeTitle: { section: 'Rincian biaya', label: 'Judul OUR FEE', targetId: 'ourFeeTitle' },
  lines: { section: 'Rincian biaya', label: 'Daftar biaya', targetId: 'line-add' },
  bank: { section: 'Pembayaran', label: 'Rekening bank' },
  preparerInitials: {
    section: 'Pembayaran',
    label: 'Inisial pembuat',
    targetId: 'preparerInitials',
  },
  documentCodeOverride: {
    section: 'Pembayaran',
    label: 'Kode dokumen',
    targetId: 'documentCodeOverride',
  },
};

const FIELD_ORDER = Object.keys(FIELD_INFO);

const LINE_FIELD_LABELS: Record<string, { label: string; idPrefix: string }> = {
  description: { label: 'Deskripsi', idPrefix: 'line-desc' },
  unitPrice: { label: 'Harga satuan', idPrefix: 'line-price' },
  quantity: { label: 'Qty', idPrefix: 'line-qty' },
  unitLabel: { label: 'Ukuran', idPrefix: 'line-unit' },
};

const BANK_FIELD_LABELS: Record<string, string> = {
  bankName: 'Nama bank',
  accountName: 'Nama rekening',
  accountNumber: 'Nomor rekening',
};

// react-hook-form error nodes carry these next to `message`; none of them hold nested errors.
const ERROR_META_KEYS = new Set(['message', 'type', 'types', 'ref']);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === Array.prototype || proto === null;
}

/** Every error message in a react-hook-form error tree, with its dotted field path. */
function flattenErrors(node: unknown, path: string[], out: Array<{ path: string[]; message: string }>) {
  if (!isPlainObject(node)) {
    return;
  }
  const message = (node as { message?: unknown }).message;
  if (typeof message === 'string' && message.length > 0) {
    out.push({ path, message });
  }
  for (const [key, child] of Object.entries(node)) {
    if (ERROR_META_KEYS.has(key)) {
      continue;
    }
    // `root` holds an array-level error (e.g. "Minimal 1 baris biaya"); it belongs to the array.
    flattenErrors(child, key === 'root' ? path : [...path, key], out);
  }
}

function describe(
  path: string[],
  draft: Pick<InvoiceDraft, 'lines'> | undefined,
): Omit<FormErrorItem, 'key' | 'message'> {
  const [field = '', index, subField] = path;
  const info = FIELD_INFO[field] ?? { section: 'Lainnya', label: field };

  if (field === 'lines' && index !== undefined) {
    const rowNumber = Number(index) + 1;
    const line = draft?.lines?.[Number(index)];
    const description = line?.description?.trim();
    const row = description ? `Baris ${rowNumber} (${description})` : `Baris ${rowNumber}`;
    const sub = subField ? LINE_FIELD_LABELS[subField] : undefined;
    return {
      section: info.section,
      label: sub ? `${row} · ${sub.label}` : row,
      targetId: line && sub ? `${sub.idPrefix}-${line.id}` : info.targetId,
    };
  }

  if (field === 'extraContainers' && index !== undefined) {
    const rowNumber = Number(index) + 1;
    const isSize = subField === 'size';
    return {
      section: info.section,
      label: `Kontainer tambahan ${rowNumber} · ${isSize ? 'Ukuran' : 'Jumlah'}`,
      targetId: `extra-container-${isSize ? 'size' : 'count'}-${index}`,
    };
  }

  if (field === 'bank' && index !== undefined) {
    return {
      section: info.section,
      label: BANK_FIELD_LABELS[index] ?? info.label,
      targetId: index,
    };
  }

  if (field === 'messrs' && index !== undefined) {
    return { ...info, label: `${info.label} baris ${Number(index) + 1}` };
  }

  if (field === 'certificateNumbers' && index !== undefined) {
    return { ...info, label: `${info.label} ke-${Number(index) + 1}` };
  }

  return info;
}

function orderOf(path: string[]): [number, number] {
  const fieldIndex = FIELD_ORDER.indexOf(path[0] ?? '');
  const rowIndex = path[1] !== undefined && /^\d+$/.test(path[1]) ? Number(path[1]) : -1;
  return [fieldIndex === -1 ? FIELD_ORDER.length : fieldIndex, rowIndex];
}

/**
 * Turns react-hook-form's error tree into a flat list the user can read and act on, in the order
 * the fields appear on screen. The draft supplies line descriptions and ids for the fee rows.
 */
export function collectFormErrors(
  errors: unknown,
  draft?: Pick<InvoiceDraft, 'lines'>,
): FormErrorItem[] {
  const flat: Array<{ path: string[]; message: string }> = [];
  flattenErrors(errors, [], flat);

  const seen = new Set<string>();
  return flat
    .map((entry, position) => ({ ...entry, position }))
    .sort((a, b) => {
      const [fieldA, rowA] = orderOf(a.path);
      const [fieldB, rowB] = orderOf(b.path);
      return fieldA - fieldB || rowA - rowB || a.position - b.position;
    })
    .flatMap(({ path, message }) => {
      const key = path.join('.');
      if (seen.has(`${key}|${message}`)) {
        return [];
      }
      seen.add(`${key}|${message}`);
      return [{ key, message, ...describe(path, draft) }];
    });
}
