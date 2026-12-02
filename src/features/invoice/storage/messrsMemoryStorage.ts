import { z } from 'zod';
import type { MessrsMemoryEntry } from '../logic/messrsMemory';
import { isLocalStorageAvailable } from './draftStorage';

const MESSRS_STORAGE_KEY = 'einvoice:messrs:v1';

const messrsMemoryEntrySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  lines: z.array(z.string()).min(1).max(5),
  usageCount: z.number().int().min(1),
  lastUsedAt: z.number().int().min(0),
});

const messrsMemoryListSchema = z.array(messrsMemoryEntrySchema);

export function loadMessrsMemory(): MessrsMemoryEntry[] {
  if (!isLocalStorageAvailable()) {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(MESSRS_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    const validated = messrsMemoryListSchema.safeParse(parsed);
    if (!validated.success) {
      return [];
    }
    return validated.data;
  } catch {
    return [];
  }
}

export function saveMessrsMemory(entries: MessrsMemoryEntry[]): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    window.localStorage.setItem(MESSRS_STORAGE_KEY, JSON.stringify(entries));
    return true;
  } catch {
    return false;
  }
}
