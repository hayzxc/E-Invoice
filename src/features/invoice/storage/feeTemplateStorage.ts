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

export function saveFeeTemplates(templates: SavedFeeTemplate[]): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    window.localStorage.setItem(STORAGE_KEYS.feeTemplates, JSON.stringify(templates));
    return true;
  } catch {
    return false;
  }
}
