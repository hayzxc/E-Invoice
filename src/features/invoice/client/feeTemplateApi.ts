import { z } from 'zod';
import { feeTemplateInputSchema, type FeeTemplateInput } from '../schema';
import { savedFeeTemplateSchema } from '../storage/feeTemplateStorage';
import type { SavedFeeTemplate } from '../types';

/** The login session ended; the caller should ask for a new login. */
type Unauthenticated = { status: 'unauthenticated' };

export type FetchFeeTemplatesResult =
  { status: 'ok'; items: SavedFeeTemplate[] } | { status: 'failed' } | Unauthenticated;

export type SaveFeeTemplateOutcome =
  | { status: 'created' | 'updated'; template: SavedFeeTemplate }
  /** The account has a package with this name and type: ask, then retry with overwrite. */
  | { status: 'exists' }
  | { status: 'failed'; message: string }
  | Unauthenticated;

export type DeleteFeeTemplateOutcome =
  { status: 'deleted' } | { status: 'failed' } | Unauthenticated;

export type ImportFeeTemplatesOutcome =
  | { status: 'ok'; imported: number; skippedExisting: number; skippedOverLimit: number }
  | { status: 'failed' }
  | Unauthenticated;

const listSchema = z.object({ items: z.array(savedFeeTemplateSchema) });
const savedSchema = z.object({
  status: z.enum(['created', 'updated']),
  template: savedFeeTemplateSchema,
});
const errorSchema = z.object({ error: z.string(), code: z.string().optional() });
const importCountsSchema = z.object({
  imported: z.number().int(),
  skippedExisting: z.number().int(),
  skippedOverLimit: z.number().int(),
});

const SAVE_FAILED_MESSAGE = 'Gagal menyimpan paket rincian biaya ke server.';
const JSON_HEADERS = { 'Content-Type': 'application/json' };

async function readJson(res: Response): Promise<unknown> {
  return res.json().catch(() => undefined);
}

export async function fetchFeeTemplates(
  fetchFn: typeof fetch = fetch,
): Promise<FetchFeeTemplatesResult> {
  try {
    const res = await fetchFn('/api/fee-templates', { cache: 'no-store' });
    if (res.status === 401) {
      return { status: 'unauthenticated' };
    }
    const parsed = listSchema.safeParse(await readJson(res));
    return res.ok && parsed.success
      ? { status: 'ok', items: parsed.data.items }
      : { status: 'failed' };
  } catch {
    return { status: 'failed' };
  }
}

export async function saveFeeTemplateRemote(
  template: FeeTemplateInput,
  { overwrite }: { overwrite: boolean },
  fetchFn: typeof fetch = fetch,
): Promise<SaveFeeTemplateOutcome> {
  try {
    const res = await fetchFn('/api/fee-templates', {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify({ template, overwrite }),
    });
    if (res.status === 401) {
      return { status: 'unauthenticated' };
    }
    const body = await readJson(res);
    if (res.ok) {
      const saved = savedSchema.safeParse(body);
      return saved.success ? saved.data : { status: 'failed', message: SAVE_FAILED_MESSAGE };
    }
    const error = errorSchema.safeParse(body);
    if (error.success && error.data.code === 'FEE_TEMPLATE_EXISTS') {
      return { status: 'exists' };
    }
    return { status: 'failed', message: error.success ? error.data.error : SAVE_FAILED_MESSAGE };
  } catch {
    return { status: 'failed', message: SAVE_FAILED_MESSAGE };
  }
}

export async function deleteFeeTemplateRemote(
  id: string,
  fetchFn: typeof fetch = fetch,
): Promise<DeleteFeeTemplateOutcome> {
  try {
    const res = await fetchFn(`/api/fee-templates/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (res.status === 401) {
      return { status: 'unauthenticated' };
    }
    return res.ok || res.status === 404 ? { status: 'deleted' } : { status: 'failed' };
  } catch {
    return { status: 'failed' };
  }
}

export async function importFeeTemplatesRemote(
  templates: FeeTemplateInput[],
  fetchFn: typeof fetch = fetch,
): Promise<ImportFeeTemplatesOutcome> {
  try {
    const res = await fetchFn('/api/fee-templates/import', {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify({ templates }),
    });
    if (res.status === 401) {
      return { status: 'unauthenticated' };
    }
    const parsed = importCountsSchema.safeParse(await readJson(res));
    return res.ok && parsed.success ? { status: 'ok', ...parsed.data } : { status: 'failed' };
  } catch {
    return { status: 'failed' };
  }
}

/**
 * Turns packages kept in this browser or a backup file into what the import endpoint accepts.
 * Packages it would refuse (a blank name, no lines, ...) are counted instead of failing the
 * whole import.
 */
export function toImportableTemplates(templates: SavedFeeTemplate[]): {
  templates: FeeTemplateInput[];
  invalidCount: number;
} {
  const valid: FeeTemplateInput[] = [];
  for (const template of templates) {
    const parsed = feeTemplateInputSchema.safeParse(template);
    if (parsed.success) {
      valid.push(parsed.data);
    }
  }
  return { templates: valid, invalidCount: templates.length - valid.length };
}

export type ImportSavedTemplatesOutcome =
  | (Extract<ImportFeeTemplatesOutcome, { status: 'ok' }> & { invalidCount: number })
  | Exclude<ImportFeeTemplatesOutcome, { status: 'ok' }>;

/** Imports packages kept in this browser or read from a backup file into the account. */
export async function importSavedTemplates(
  saved: SavedFeeTemplate[],
  fetchFn: typeof fetch = fetch,
): Promise<ImportSavedTemplatesOutcome> {
  const { templates, invalidCount } = toImportableTemplates(saved);
  if (templates.length === 0) {
    return { status: 'ok', imported: 0, skippedExisting: 0, skippedOverLimit: 0, invalidCount };
  }
  const outcome = await importFeeTemplatesRemote(templates, fetchFn);
  return outcome.status === 'ok' ? { ...outcome, invalidCount } : outcome;
}
