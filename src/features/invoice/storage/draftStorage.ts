import { z } from 'zod';
import { STORAGE_KEYS } from '../constants';
import { createEmptyDraft, createEmptyPalletsDraft } from '../defaults';
import type { AppSettings, InvoiceDraft, InvoiceTemplateType } from '../types';

const storedLineSchema = z.object({
  id: z.string(),
  description: z.string(),
  showQty: z.boolean(),
  quantity: z.number(),
  unitLabel: z.string(),
  unitPrice: z.number().int(),
  taxable: z.boolean(),
});

export const storedDraftSchema = z.object({
  templateType: z.enum(['fumigation', 'pallets']).optional(),
  invoiceNumber: z.string(),
  invoiceDate: z.string(),
  invoicePlace: z.string(),
  messrs: z.array(z.string()),
  referenceNumber: z.string(),
  identityNumber: z.string().optional(),
  containerCount: z.number().int(),
  containerSize: z.string(),
  extraContainers: z
    .array(
      z.object({
        count: z.number().int(),
        size: z.string(),
      }),
    )
    .optional(),
  consignmentOverride: z.string(),
  commodity: z.string(),
  containerSealNumber: z.string(),
  shipper: z.string(),
  consignee: z.string(),
  vessel: z.string(),
  destination: z.string(),
  fumigationDate: z.string(),
  fumigationPlace: z.string(),
  deliveryDate: z.string().optional(),
  deliveryPlace: z.string().optional(),
  ourFeeTitle: z.string().optional(),
  certificateNumbers: z.array(z.string()),
  certificateDate: z.string(),
  certificateDateLocale: z.enum(['en', 'id']),
  lines: z.array(storedLineSchema),
  ppnEnabled: z.boolean(),
  ppnRateBps: z.number().int(),
  pphEnabled: z.boolean().optional(),
  pphRateBps: z.number().int().optional(),
  documentCodeOverride: z.string(),
  preparerInitials: z.string(),
  bank: z.object({
    bankName: z.string(),
    accountName: z.string(),
    accountNumber: z.string(),
  }),
});

export function isLocalStorageAvailable(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    const testKey = '__einvoice_storage_test__';
    window.localStorage.setItem(testKey, '1');
    window.localStorage.removeItem(testKey);
    return true;
  } catch {
    return false;
  }
}

function draftStorageKey(templateType: InvoiceTemplateType = 'fumigation'): string {
  return templateType === 'pallets' ? STORAGE_KEYS.palletsDraft : STORAGE_KEYS.draft;
}

function emptyDraftForTemplate(
  settings: AppSettings,
  templateType: InvoiceTemplateType = 'fumigation',
): InvoiceDraft {
  return templateType === 'pallets'
    ? createEmptyPalletsDraft(settings)
    : createEmptyDraft(settings);
}

export function loadDraft(
  settings: AppSettings,
  templateType: InvoiceTemplateType = 'fumigation',
): {
  draft: InvoiceDraft;
  corrupted: boolean;
  storageAvailable: boolean;
} {
  if (!isLocalStorageAvailable()) {
    return {
      draft: emptyDraftForTemplate(settings, templateType),
      corrupted: false,
      storageAvailable: false,
    };
  }
  try {
    const raw = window.localStorage.getItem(draftStorageKey(templateType));
    if (!raw) {
      return {
        draft: emptyDraftForTemplate(settings, templateType),
        corrupted: false,
        storageAvailable: true,
      };
    }
    const parsed: unknown = JSON.parse(raw);
    const validated = storedDraftSchema.safeParse(parsed);
    if (!validated.success) {
      return {
        draft: emptyDraftForTemplate(settings, templateType),
        corrupted: true,
        storageAvailable: true,
      };
    }
    return {
      draft: {
        ...emptyDraftForTemplate(settings, templateType),
        ...validated.data,
        templateType,
      },
      corrupted: false,
      storageAvailable: true,
    };
  } catch {
    return {
      draft: emptyDraftForTemplate(settings, templateType),
      corrupted: true,
      storageAvailable: true,
    };
  }
}

export function saveDraft(
  draft: InvoiceDraft,
  templateType: InvoiceTemplateType = draft.templateType ?? 'fumigation',
): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    window.localStorage.setItem(draftStorageKey(templateType), JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function clearDraft(templateType: InvoiceTemplateType = 'fumigation'): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    window.localStorage.removeItem(draftStorageKey(templateType));
    return true;
  } catch {
    return false;
  }
}
