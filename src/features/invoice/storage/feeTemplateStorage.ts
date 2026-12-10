import { z } from 'zod';
import { STORAGE_KEYS } from '../constants';
import type { SavedFeeTemplate } from '../types';
import { isLocalStorageAvailable } from './draftStorage';

const savedFeeLineSchema = z.object({
  id: z.string(),
  description: z.string(),
  showQty: z.boolean(),
  quantity: z.number(),
  unitLabel: z.string(),
  unitPrice: z.number().int(),
  taxable: z.boolean(),
});

export const savedFeeTemplateSchema = z.object({
  id: z.string(),
  name: z.string(),
  templateType: z.enum(['fumigation', 'pallets']),
  ourFeeTitle: z.string().optional(),
  ppnEnabled: z.boolean(),
  ppnRateBps: z.number().int().min(0).max(10_000).optional(),
  pphEnabled: z.boolean(),
  pphRateBps: z.number().int().min(0).max(10_000).optional(),
  lines: z.array(savedFeeLineSchema),
  updatedAt: z.number(),
});

const feeTemplateListSchema = z.array(savedFeeTemplateSchema);

/**
 * Packages saved in this browser before they were stored per account. Read only to offer their
 * import; nothing writes or removes them any more.
 */
export function loadFeeTemplates(): SavedFeeTemplate[] {
  if (!isLocalStorageAvailable()) {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.feeTemplates);
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    const validated = feeTemplateListSchema.safeParse(parsed);
    if (!validated.success) {
      return [];
    }
    return validated.data;
  } catch {
    return [];
  }
}

const decidedListSchema = z.array(z.string());

function readDecidedAccounts(): string[] {
  try {
    const parsed = decidedListSchema.safeParse(
      JSON.parse(window.localStorage.getItem(STORAGE_KEYS.feeTemplatesImportDecided) ?? '[]'),
    );
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

/**
 * Whether this account already answered (Impor or Lewati) the offer to move the packages kept
 * in this browser into the account. The packages themselves are never removed from the browser.
 */
export function hasDecidedLocalImport(userId: string): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  return readDecidedAccounts().includes(userId);
}

export function markLocalImportDecided(userId: string): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    const decided = readDecidedAccounts();
    if (!decided.includes(userId)) {
      window.localStorage.setItem(
        STORAGE_KEYS.feeTemplatesImportDecided,
        JSON.stringify([...decided, userId]),
      );
    }
  } catch {
    // Storage full or blocked: the offer simply shows again next time.
  }
}
