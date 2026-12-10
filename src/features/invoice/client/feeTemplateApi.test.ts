import { describe, expect, it, vi } from 'vitest';
import type { SavedFeeTemplate } from '../types';
import {
  deleteFeeTemplateRemote,
  fetchFeeTemplates,
  importFeeTemplatesRemote,
  importSavedTemplates,
  saveFeeTemplateRemote,
  toImportableTemplates,
} from './feeTemplateApi';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

function fakeFetch(response: Response | Error) {
  return vi.fn<typeof fetch>(async () => {
    if (response instanceof Error) throw response;
    return response;
  });
}

const LINE = {
  id: 'line-1',
  description: 'Fumigation',
  showQty: true,
  quantity: 1,
  unitLabel: "20'",
  unitPrice: 950_000,
  taxable: true,
};

const SAVED: SavedFeeTemplate = {
  id: 'ft-1',
  name: 'Indokom',
  templateType: 'fumigation',
  ppnEnabled: true,
  ppnRateBps: 1100,
  pphEnabled: false,
  lines: [LINE],
  updatedAt: 1_765_000_000_000,
};

const INPUT = {
  name: 'Indokom',
  templateType: 'fumigation' as const,
  ppnEnabled: true,
  ppnRateBps: 1100,
  pphEnabled: false,
  lines: [LINE],
};

describe('fetchFeeTemplates', () => {
  it("returns the account's packages", async () => {
    const fetchFn = fakeFetch(jsonResponse({ items: [SAVED] }));

    expect(await fetchFeeTemplates(fetchFn)).toEqual({ status: 'ok', items: [SAVED] });
    expect(fetchFn.mock.calls[0]?.[0]).toBe('/api/fee-templates');
  });

  it('reports an ended session', async () => {
    expect(await fetchFeeTemplates(fakeFetch(jsonResponse({}, 401)))).toEqual({
      status: 'unauthenticated',
    });
  });

  it.each([
    ['a server error', jsonResponse({ error: 'x' }, 503)],
    ['a malformed body', jsonResponse({ items: [{ id: 1 }] })],
    ['a network error', new Error('offline')],
  ])('fails on %s', async (_label, response) => {
    expect(await fetchFeeTemplates(fakeFetch(response))).toEqual({ status: 'failed' });
  });
});

describe('saveFeeTemplateRemote', () => {
  it('POSTs the package with the overwrite flag', async () => {
    const fetchFn = fakeFetch(jsonResponse({ status: 'created', template: SAVED }, 201));

    expect(await saveFeeTemplateRemote(INPUT, { overwrite: false }, fetchFn)).toEqual({
      status: 'created',
      template: SAVED,
    });
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe('/api/fee-templates');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ template: INPUT, overwrite: false });
  });

  it('reports a replaced package', async () => {
    const fetchFn = fakeFetch(jsonResponse({ status: 'updated', template: SAVED }));

    expect((await saveFeeTemplateRemote(INPUT, { overwrite: true }, fetchFn)).status).toBe(
      'updated',
    );
  });

  it('reports a taken name so the caller can ask before overwriting', async () => {
    const fetchFn = fakeFetch(jsonResponse({ code: 'FEE_TEMPLATE_EXISTS', error: 'x' }, 409));

    expect(await saveFeeTemplateRemote(INPUT, { overwrite: false }, fetchFn)).toEqual({
      status: 'exists',
    });
  });

  it("reports the server's message for any other refusal", async () => {
    const fetchFn = fakeFetch(
      jsonResponse({ code: 'FEE_TEMPLATE_LIMIT', error: 'Paket sudah 50.' }, 409),
    );

    expect(await saveFeeTemplateRemote(INPUT, { overwrite: false }, fetchFn)).toEqual({
      status: 'failed',
      message: 'Paket sudah 50.',
    });
  });

  it('falls back to a generic message on a network error', async () => {
    expect(
      await saveFeeTemplateRemote(INPUT, { overwrite: false }, fakeFetch(new Error('offline'))),
    ).toEqual({ status: 'failed', message: 'Gagal menyimpan paket rincian biaya ke server.' });
  });

  it('reports an ended session', async () => {
    expect(
      await saveFeeTemplateRemote(INPUT, { overwrite: false }, fakeFetch(jsonResponse({}, 401))),
    ).toEqual({ status: 'unauthenticated' });
  });
});

describe('deleteFeeTemplateRemote', () => {
  it('DELETEs the package', async () => {
    const fetchFn = fakeFetch(jsonResponse({ ok: true }));

    expect(await deleteFeeTemplateRemote('ft/1', fetchFn)).toEqual({ status: 'deleted' });
    expect(fetchFn.mock.calls[0]?.[0]).toBe('/api/fee-templates/ft%2F1');
    expect(fetchFn.mock.calls[0]?.[1]?.method).toBe('DELETE');
  });

  it('treats a package that is already gone as deleted', async () => {
    expect(await deleteFeeTemplateRemote('ft-1', fakeFetch(jsonResponse({}, 404)))).toEqual({
      status: 'deleted',
    });
  });

  it('fails on a server error', async () => {
    expect(await deleteFeeTemplateRemote('ft-1', fakeFetch(jsonResponse({}, 503)))).toEqual({
      status: 'failed',
    });
  });
});

describe('importFeeTemplatesRemote', () => {
  it('POSTs the packages and returns the counts', async () => {
    const counts = { imported: 2, skippedExisting: 1, skippedOverLimit: 0 };
    const fetchFn = fakeFetch(jsonResponse(counts));

    expect(await importFeeTemplatesRemote([INPUT], fetchFn)).toEqual({ status: 'ok', ...counts });
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe('/api/fee-templates/import');
    expect(JSON.parse(String(init?.body))).toEqual({ templates: [INPUT] });
  });

  it('fails on a server error', async () => {
    expect(await importFeeTemplatesRemote([INPUT], fakeFetch(jsonResponse({}, 503)))).toEqual({
      status: 'failed',
    });
  });
});

describe('toImportableTemplates', () => {
  it('keeps the package content and counts the packages the server would refuse', () => {
    const result = toImportableTemplates([
      SAVED,
      { ...SAVED, id: 'ft-2', name: '   ' },
      { ...SAVED, id: 'ft-3', lines: [] },
    ]);

    expect(result).toEqual({ templates: [INPUT], invalidCount: 2 });
  });
});

describe('importSavedTemplates', () => {
  it('imports the valid packages and reports the invalid ones', async () => {
    const fetchFn = fakeFetch(
      jsonResponse({ imported: 1, skippedExisting: 0, skippedOverLimit: 0 }),
    );

    expect(
      await importSavedTemplates([SAVED, { ...SAVED, id: 'ft-2', lines: [] }], fetchFn),
    ).toEqual({
      status: 'ok',
      imported: 1,
      skippedExisting: 0,
      skippedOverLimit: 0,
      invalidCount: 1,
    });
    expect(JSON.parse(String(fetchFn.mock.calls[0]?.[1]?.body))).toEqual({ templates: [INPUT] });
  });

  it('does not call the server when no package is valid', async () => {
    const fetchFn = fakeFetch(new Error('should not be called'));

    expect(await importSavedTemplates([{ ...SAVED, lines: [] }], fetchFn)).toEqual({
      status: 'ok',
      imported: 0,
      skippedExisting: 0,
      skippedOverLimit: 0,
      invalidCount: 1,
    });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('passes a failure through', async () => {
    expect(await importSavedTemplates([SAVED], fakeFetch(jsonResponse({}, 401)))).toEqual({
      status: 'unauthenticated',
    });
  });
});
