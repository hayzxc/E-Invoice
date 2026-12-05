import { describe, expect, it, vi } from 'vitest';
import { ALPHA_AGRO_SAMPLE } from '../samples';
import {
  deleteFieldMemoryEntry,
  fetchFieldMemories,
  fetchNextInvoiceNumber,
  loadInvoiceForRevision,
  saveInvoice,
  updateInvoicePaymentStatus,
} from './invoiceApi';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

function fakeFetch(response: Response | Error) {
  return vi.fn<typeof fetch>(async () => {
    if (response instanceof Error) throw response;
    return response;
  });
}

describe('saveInvoice in create mode', () => {
  it('POSTs the draft with the previewed number and switches to a revision session', async () => {
    const fetchFn = fakeFetch(
      jsonResponse(
        {
          row: { id: 'inv-9', invoiceNo: '0002' },
          assignedInvoiceNumber: '0002',
          numberWasBumped: true,
          version: 1,
        },
        201,
      ),
    );
    const draft = { ...ALPHA_AGRO_SAMPLE, invoiceNumber: '0001' };

    const outcome = await saveInvoice({ mode: 'create' }, draft, fetchFn);

    expect(outcome).toEqual({
      status: 'saved',
      invoiceNumber: '0002',
      numberWasBumped: true,
      wasRevision: false,
      session: { mode: 'revision', invoiceId: 'inv-9', version: 1, originalInvoiceNumber: '0002' },
    });
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe('/api/invoices');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toMatchObject({ previewedInvoiceNumber: '0001' });
  });

  it('reports the server error message when the save fails', async () => {
    const fetchFn = fakeFetch(jsonResponse({ error: 'Gagal menyimpan ke database.' }, 503));

    expect(await saveInvoice({ mode: 'create' }, ALPHA_AGRO_SAMPLE, fetchFn)).toEqual({
      status: 'failed',
      message: 'Gagal menyimpan ke database.',
    });
  });

  it('reports a failure when the server is unreachable', async () => {
    const outcome = await saveInvoice(
      { mode: 'create' },
      ALPHA_AGRO_SAMPLE,
      fakeFetch(new TypeError('Failed to fetch')),
    );

    expect(outcome.status).toBe('failed');
  });

  it('reports an expired login session distinctly so the draft can be kept', async () => {
    const fetchFn = fakeFetch(jsonResponse({ code: 'UNAUTHENTICATED', error: 'Sesi' }, 401));

    expect(await saveInvoice({ mode: 'create' }, ALPHA_AGRO_SAMPLE, fetchFn)).toEqual({
      status: 'unauthenticated',
    });
  });

  it('treats an unexpected success payload as a failure instead of trusting it', async () => {
    const outcome = await saveInvoice(
      { mode: 'create' },
      ALPHA_AGRO_SAMPLE,
      fakeFetch(jsonResponse({ row: {} }, 201)),
    );

    expect(outcome.status).toBe('failed');
  });
});

describe('saveInvoice in revision mode', () => {
  const session = {
    mode: 'revision',
    invoiceId: 'inv-1',
    version: 3,
    originalInvoiceNumber: '0001',
  } as const;

  it('PUTs with expectedVersion and advances the session version', async () => {
    const fetchFn = fakeFetch(
      jsonResponse({ row: { id: 'inv-1', invoiceNo: '0001' }, version: 4 }),
    );
    const draft = { ...ALPHA_AGRO_SAMPLE, invoiceNumber: '0001' };

    const outcome = await saveInvoice(session, draft, fetchFn);

    expect(outcome).toEqual({
      status: 'saved',
      invoiceNumber: '0001',
      numberWasBumped: false,
      wasRevision: true,
      session: { ...session, version: 4 },
    });
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe('/api/invoices/inv-1');
    expect(init?.method).toBe('PUT');
    expect(JSON.parse(String(init?.body))).toMatchObject({ expectedVersion: 3 });
  });

  it('reports a conflict when another admin revised the invoice first', async () => {
    const fetchFn = fakeFetch(
      jsonResponse({ code: 'VERSION_CONFLICT', error: 'Sudah direvisi admin lain.' }, 409),
    );

    expect(await saveInvoice(session, ALPHA_AGRO_SAMPLE, fetchFn)).toEqual({
      status: 'conflict',
      message: 'Sudah direvisi admin lain.',
    });
  });

  it('reports a revision of a deleted invoice as a failure, not a conflict', async () => {
    const fetchFn = fakeFetch(jsonResponse({ error: 'Invoice tidak ditemukan.' }, 404));

    expect(await saveInvoice(session, ALPHA_AGRO_SAMPLE, fetchFn)).toEqual({
      status: 'failed',
      message: 'Invoice tidak ditemukan.',
    });
  });
});

describe('fetchNextInvoiceNumber', () => {
  it('returns the suggested number of the requested tax sequence', async () => {
    const fetchFn = fakeFetch(
      jsonResponse({ suggestedInvoiceNumber: '26120042', ppnEnabled: true }),
    );
    const controller = new AbortController();

    expect(await fetchNextInvoiceNumber(true, { fetchFn, signal: controller.signal })).toEqual({
      status: 'ok',
      invoiceNumber: '26120042',
    });
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe('/api/invoices/next-number?ppn=true');
    expect(init?.signal).toBe(controller.signal);
  });

  it('asks for the Non-PPN sequence when PPN is off', async () => {
    const fetchFn = fakeFetch(jsonResponse({ suggestedInvoiceNumber: '26125001' }));

    await fetchNextInvoiceNumber(false, { fetchFn });

    expect(fetchFn.mock.calls[0]?.[0]).toBe('/api/invoices/next-number?ppn=false');
  });

  it('reports failure when the preview is unavailable', async () => {
    expect(
      await fetchNextInvoiceNumber(false, {
        fetchFn: fakeFetch(jsonResponse({ error: 'x' }, 503)),
      }),
    ).toEqual({ status: 'failed' });
    expect(
      await fetchNextInvoiceNumber(false, { fetchFn: fakeFetch(new TypeError('offline')) }),
    ).toEqual({ status: 'failed' });
  });

  it('reports an expired login session', async () => {
    expect(
      await fetchNextInvoiceNumber(false, { fetchFn: fakeFetch(jsonResponse({}, 401)) }),
    ).toEqual({ status: 'unauthenticated' });
  });
});

describe('fetchFieldMemories', () => {
  it('returns the remembered values for the field and query', async () => {
    const items = [{ id: 'm1', value: 'PT. CAFAM\nBLESSING' }];
    const fetchFn = fakeFetch(jsonResponse({ items }));

    expect(await fetchFieldMemories('SHIPPER', 'cafam & co', { fetchFn })).toEqual({
      status: 'ok',
      items,
    });
    expect(fetchFn.mock.calls[0]?.[0]).toBe('/api/field-memories?type=SHIPPER&q=cafam+%26+co');
  });

  it('reports failure for an unavailable or malformed response', async () => {
    expect(
      await fetchFieldMemories('CONSIGNEE', '', { fetchFn: fakeFetch(jsonResponse({}, 503)) }),
    ).toEqual({ status: 'failed' });
    expect(
      await fetchFieldMemories('CONSIGNEE', '', {
        fetchFn: fakeFetch(jsonResponse({ items: [{ id: 1 }] })),
      }),
    ).toEqual({ status: 'failed' });
  });

  it('reports an expired login session', async () => {
    expect(
      await fetchFieldMemories('DESTINATION', '', { fetchFn: fakeFetch(jsonResponse({}, 401)) }),
    ).toEqual({ status: 'unauthenticated' });
  });
});

describe('deleteFieldMemoryEntry', () => {
  it('sends a DELETE for the entry', async () => {
    const fetchFn = fakeFetch(jsonResponse({ ok: true }));

    expect(await deleteFieldMemoryEntry('m 1', fetchFn)).toEqual({ status: 'deleted' });
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe('/api/field-memories/m%201');
    expect(init?.method).toBe('DELETE');
  });

  it('treats an entry another admin already removed as deleted', async () => {
    expect(await deleteFieldMemoryEntry('m1', fakeFetch(jsonResponse({}, 404)))).toEqual({
      status: 'deleted',
    });
  });

  it('reports failures and an expired login session', async () => {
    expect(await deleteFieldMemoryEntry('m1', fakeFetch(new TypeError('offline')))).toEqual({
      status: 'failed',
    });
    expect(await deleteFieldMemoryEntry('m1', fakeFetch(jsonResponse({}, 401)))).toEqual({
      status: 'unauthenticated',
    });
  });
});

describe('loadInvoiceForRevision', () => {
  it('returns the draft and a revision session carrying the version', async () => {
    const fetchFn = fakeFetch(
      jsonResponse({
        id: 'inv-1',
        invoiceNumber: '0001',
        isRevised: false,
        version: 2,
        draft: ALPHA_AGRO_SAMPLE,
      }),
    );

    const loaded = await loadInvoiceForRevision('inv-1', fetchFn);

    expect(loaded.status).toBe('loaded');
    if (loaded.status !== 'loaded') return;
    expect(loaded.session).toEqual({
      mode: 'revision',
      invoiceId: 'inv-1',
      version: 2,
      originalInvoiceNumber: '0001',
    });
    expect(loaded.draft.referenceNumber).toBe(ALPHA_AGRO_SAMPLE.referenceNumber);
  });

  it('reports a missing (deleted) invoice separately from other failures', async () => {
    expect(await loadInvoiceForRevision('x', fakeFetch(jsonResponse({}, 404)))).toEqual({
      status: 'not_found',
    });
  });

  it('reports a server or network error as a retryable failure, not as deleted', async () => {
    expect(await loadInvoiceForRevision('x', fakeFetch(jsonResponse({}, 503)))).toEqual({
      status: 'failed',
    });
    expect(await loadInvoiceForRevision('x', fakeFetch(new TypeError('offline')))).toEqual({
      status: 'failed',
    });
  });

  it('reports an expired login session', async () => {
    expect(await loadInvoiceForRevision('x', fakeFetch(jsonResponse({}, 401)))).toEqual({
      status: 'unauthenticated',
    });
  });
});

describe('updateInvoicePaymentStatus', () => {
  const partial = {
    paymentStatus: 'PARTIAL',
    partialPaidAt: '2026-12-01',
    paymentVersion: 2,
  } as const;
  const partialState = {
    paymentStatus: 'PARTIAL',
    partialPaidAt: '2026-12-01',
    paidAt: null,
    paymentVersion: 3,
  } as const;

  it('PATCHes the status endpoint and returns the new payment state', async () => {
    const fetchFn = fakeFetch(jsonResponse({ id: 'inv/1', payment: partialState }));

    const outcome = await updateInvoicePaymentStatus('inv/1', partial, fetchFn);

    expect(outcome).toEqual({ status: 'updated', payment: partialState });
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe('/api/invoices/inv%2F1/status');
    expect(init?.method).toBe('PATCH');
    expect(JSON.parse(String(init?.body))).toEqual(partial);
  });

  it('reports a version conflict on 409', async () => {
    const fetchFn = fakeFetch(
      jsonResponse({ code: 'PAYMENT_VERSION_CONFLICT', error: 'Bentrok' }, 409),
    );
    expect(await updateInvoicePaymentStatus('inv-1', partial, fetchFn)).toEqual({
      status: 'conflict',
    });
  });

  it('reports not_found on 404', async () => {
    const fetchFn = fakeFetch(jsonResponse({ error: 'Invoice tidak ditemukan.' }, 404));
    expect(await updateInvoicePaymentStatus('inv-1', partial, fetchFn)).toEqual({
      status: 'not_found',
    });
  });

  it('passes the server validation message through on 400', async () => {
    const fetchFn = fakeFetch(jsonResponse({ error: 'Status pembayaran tidak valid.' }, 400));
    expect(await updateInvoicePaymentStatus('inv-1', partial, fetchFn)).toEqual({
      status: 'invalid',
      message: 'Status pembayaran tidak valid.',
    });
  });

  it('falls back to a default message for a 400 without a body', async () => {
    const fetchFn = fakeFetch(new Response('', { status: 400 }));
    expect(await updateInvoicePaymentStatus('inv-1', partial, fetchFn)).toEqual({
      status: 'invalid',
      message: 'Status pembayaran tidak valid.',
    });
  });

  it('reports unauthenticated on 401', async () => {
    const fetchFn = fakeFetch(jsonResponse({ error: 'Sesi berakhir' }, 401));
    expect(await updateInvoicePaymentStatus('inv-1', partial, fetchFn)).toEqual({
      status: 'unauthenticated',
    });
  });

  it('reports failed on a server error or network error', async () => {
    expect(
      await updateInvoicePaymentStatus('inv-1', partial, fakeFetch(jsonResponse({}, 503))),
    ).toEqual({ status: 'failed' });
    expect(
      await updateInvoicePaymentStatus('inv-1', partial, fakeFetch(new TypeError('offline'))),
    ).toEqual({ status: 'failed' });
  });

  it('reports failed when a 200 body does not match the contract', async () => {
    const fetchFn = fakeFetch(
      jsonResponse({ id: 'x', payment: { paymentStatus: 'PAID', paidAt: null } }),
    );
    expect(await updateInvoicePaymentStatus('inv-1', partial, fetchFn)).toEqual({
      status: 'failed',
    });
  });
});
