import { z } from 'zod';
import { storedDraftSchema } from '../storage/draftStorage';
import type { EditorSession, InvoiceDraft } from '../types';

type RevisionSession = Extract<EditorSession, { mode: 'revision' }>;

export type SaveOutcome =
  | {
      status: 'saved';
      session: RevisionSession;
      invoiceNumber: string;
      numberWasBumped: boolean;
      wasRevision: boolean;
    }
  | { status: 'conflict'; message: string }
  | { status: 'failed'; message: string }
  | Unauthenticated;

/** The login session ended; the caller should keep the local draft and ask for a new login. */
type Unauthenticated = { status: 'unauthenticated' };

export type NextNumberResult =
  { status: 'ok'; invoiceNumber: string } | { status: 'failed' } | Unauthenticated;

export type LoadRevisionResult =
  | { status: 'loaded'; draft: InvoiceDraft; session: RevisionSession }
  | { status: 'failed' }
  | Unauthenticated;

const savedRowSchema = z.object({ id: z.string(), invoiceNo: z.string() });
const version = z.number().int().positive();

const createdResponseSchema = z.object({
  row: savedRowSchema,
  assignedInvoiceNumber: z.string(),
  numberWasBumped: z.boolean(),
  version,
});

const revisedResponseSchema = z.object({ row: savedRowSchema, version });

const errorResponseSchema = z.object({ error: z.string(), code: z.string().optional() });

const invoiceForRevisionSchema = z.object({
  id: z.string(),
  invoiceNumber: z.string(),
  version,
  draft: storedDraftSchema,
});

const nextNumberSchema = z.object({ suggestedInvoiceNumber: z.string() });

const UNREACHABLE_MESSAGE = 'Gagal terhubung ke server untuk mencatat invoice.';
const UNEXPECTED_MESSAGE = 'Respons server tidak dikenali.';

async function readJson(res: Response): Promise<unknown> {
  return res.json().catch(() => undefined);
}

function toFailure(body: unknown): SaveOutcome {
  const parsed = errorResponseSchema.safeParse(body);
  if (!parsed.success) {
    return { status: 'failed', message: 'Gagal mencatat invoice ke database.' };
  }
  if (parsed.data.code === 'VERSION_CONFLICT') {
    return { status: 'conflict', message: parsed.data.error };
  }
  return { status: 'failed', message: parsed.data.error };
}

function requestFor(session: EditorSession, draft: InvoiceDraft): [string, RequestInit] {
  const headers = { 'Content-Type': 'application/json' };
  if (session.mode === 'create') {
    return [
      '/api/invoices',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ draft, previewedInvoiceNumber: draft.invoiceNumber || undefined }),
      },
    ];
  }
  return [
    `/api/invoices/${encodeURIComponent(session.invoiceId)}`,
    {
      method: 'PUT',
      headers,
      body: JSON.stringify({ draft, expectedVersion: session.version }),
    },
  ];
}

/**
 * Persists the draft: create mode lets the server assign the number, revision mode
 * only succeeds if nobody else revised the invoice since it was loaded.
 */
export async function saveInvoice(
  session: EditorSession,
  draft: InvoiceDraft,
  fetchFn: typeof fetch = fetch,
): Promise<SaveOutcome> {
  let res: Response;
  try {
    res = await fetchFn(...requestFor(session, draft));
  } catch {
    return { status: 'failed', message: UNREACHABLE_MESSAGE };
  }

  if (res.status === 401) {
    return { status: 'unauthenticated' };
  }
  const body = await readJson(res);
  if (!res.ok) {
    return toFailure(body);
  }

  if (session.mode === 'create') {
    const created = createdResponseSchema.safeParse(body);
    if (!created.success) {
      return { status: 'failed', message: UNEXPECTED_MESSAGE };
    }
    return {
      status: 'saved',
      invoiceNumber: created.data.assignedInvoiceNumber,
      numberWasBumped: created.data.numberWasBumped,
      wasRevision: false,
      session: {
        mode: 'revision',
        invoiceId: created.data.row.id,
        version: created.data.version,
        originalInvoiceNumber: created.data.assignedInvoiceNumber,
      },
    };
  }

  const revised = revisedResponseSchema.safeParse(body);
  if (!revised.success) {
    return { status: 'failed', message: UNEXPECTED_MESSAGE };
  }
  return {
    status: 'saved',
    invoiceNumber: revised.data.row.invoiceNo,
    numberWasBumped: false,
    wasRevision: true,
    session: {
      ...session,
      version: revised.data.version,
      originalInvoiceNumber: revised.data.row.invoiceNo,
    },
  };
}

export async function fetchNextInvoiceNumber(
  fetchFn: typeof fetch = fetch,
): Promise<NextNumberResult> {
  try {
    const res = await fetchFn('/api/invoices/next-number', { cache: 'no-store' });
    if (res.status === 401) {
      return { status: 'unauthenticated' };
    }
    const parsed = nextNumberSchema.safeParse(await readJson(res));
    return res.ok && parsed.success
      ? { status: 'ok', invoiceNumber: parsed.data.suggestedInvoiceNumber }
      : { status: 'failed' };
  } catch {
    return { status: 'failed' };
  }
}

export async function loadInvoiceForRevision(
  invoiceId: string,
  fetchFn: typeof fetch = fetch,
): Promise<LoadRevisionResult> {
  try {
    const res = await fetchFn(`/api/invoices/${encodeURIComponent(invoiceId)}`, {
      cache: 'no-store',
    });
    if (res.status === 401) {
      return { status: 'unauthenticated' };
    }
    const parsed = invoiceForRevisionSchema.safeParse(await readJson(res));
    if (!res.ok || !parsed.success) {
      return { status: 'failed' };
    }
    return {
      status: 'loaded',
      draft: parsed.data.draft,
      session: {
        mode: 'revision',
        invoiceId: parsed.data.id,
        version: parsed.data.version,
        originalInvoiceNumber: parsed.data.invoiceNumber,
      },
    };
  } catch {
    return { status: 'failed' };
  }
}
