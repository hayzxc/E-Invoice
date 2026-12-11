import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authenticateSessionToken } from '@/features/auth/server/authService';
import * as service from '@/features/invoice/server/feeTemplateService';
import type { SavedFeeTemplate } from '@/features/invoice/types';
import { GET, POST } from './route';
import { DELETE } from './[id]/route';
import { POST as IMPORT } from './import/route';

vi.mock('@/lib/prisma', () => ({ prisma: {} }));
vi.mock('@/features/invoice/server/feeTemplateService');
vi.mock('@/features/auth/server/authService', () => ({ authenticateSessionToken: vi.fn() }));

const EVA = { id: 'u-eva', username: 'eva', displayName: 'Eva', role: 'ADMIN' as const };
const AUTH_HEADERS = { cookie: 'einvoice_session=raw-token', origin: 'http://localhost' };

const TEMPLATE_INPUT = {
  name: 'Indokom',
  templateType: 'fumigation',
  ppnEnabled: true,
  ppnRateBps: 1100,
  pphEnabled: false,
  lines: [
    {
      id: 'line-1',
      description: 'Fumigation',
      showQty: true,
      quantity: 1,
      unitLabel: "20'",
      unitPrice: 950_000,
      taxable: true,
    },
  ],
};

const SAVED: SavedFeeTemplate = {
  id: 'ft-1',
  name: 'Indokom',
  templateType: 'fumigation',
  ppnEnabled: true,
  ppnRateBps: 1100,
  pphEnabled: false,
  lines: TEMPLATE_INPUT.lines,
  updatedAt: 1_765_000_000_000,
};

function request(
  path: string,
  init: { method?: string; body?: unknown } = {},
  headers = AUTH_HEADERS,
) {
  return new NextRequest(`http://localhost/api/fee-templates${path}`, {
    method: init.method ?? 'GET',
    headers: { ...headers, 'content-type': 'application/json' },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
}

function del(id: string, headers = AUTH_HEADERS) {
  return [
    request(`/${id}`, { method: 'DELETE' }, headers),
    { params: Promise.resolve({ id }) },
  ] as const;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.mocked(authenticateSessionToken).mockResolvedValue({ ok: true, user: EVA, sessionId: 's1' });
});

describe('GET /api/fee-templates', () => {
  it("lists the signed-in account's packages", async () => {
    vi.mocked(service.listFeeTemplates).mockResolvedValue([SAVED]);

    const res = await GET(request(''));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ items: [SAVED] });
    expect(service.listFeeTemplates).toHaveBeenCalledWith(expect.anything(), 'u-eva');
  });

  it('returns 401 without a valid session', async () => {
    vi.mocked(authenticateSessionToken).mockResolvedValue({ ok: false, reason: 'MISSING_COOKIE' });

    expect((await GET(request(''))).status).toBe(401);
    expect(service.listFeeTemplates).not.toHaveBeenCalled();
  });

  it('returns 503 without leaking internal details', async () => {
    vi.mocked(service.listFeeTemplates).mockRejectedValue(new Error('relation does not exist'));

    const res = await GET(request(''));

    expect(res.status).toBe(503);
    expect(JSON.stringify(await res.json())).not.toContain('relation');
  });
});

describe('POST /api/fee-templates', () => {
  it('creates a package for the signed-in account only', async () => {
    vi.mocked(service.saveFeeTemplate).mockResolvedValue({ status: 'created', template: SAVED });

    const res = await POST(
      request('', { method: 'POST', body: { template: { ...TEMPLATE_INPUT }, userId: 'u-budi' } }),
    );

    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ status: 'created', template: SAVED });
    expect(service.saveFeeTemplate).toHaveBeenCalledWith(
      expect.anything(),
      'u-eva',
      expect.objectContaining({ name: 'Indokom' }),
      { overwrite: false },
    );
  });

  it('passes overwrite through and answers 200 when a package is replaced', async () => {
    vi.mocked(service.saveFeeTemplate).mockResolvedValue({ status: 'updated', template: SAVED });

    const res = await POST(
      request('', { method: 'POST', body: { template: TEMPLATE_INPUT, overwrite: true } }),
    );

    expect(res.status).toBe(200);
    expect(vi.mocked(service.saveFeeTemplate).mock.calls[0]?.[3]).toEqual({ overwrite: true });
  });

  it('answers 409 FEE_TEMPLATE_EXISTS when the name is taken and overwrite was not asked', async () => {
    vi.mocked(service.saveFeeTemplate).mockResolvedValue({ status: 'exists' });

    const res = await POST(request('', { method: 'POST', body: { template: TEMPLATE_INPUT } }));

    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: 'FEE_TEMPLATE_EXISTS' });
  });

  it('answers 409 FEE_TEMPLATE_LIMIT when the account is full', async () => {
    vi.mocked(service.saveFeeTemplate).mockResolvedValue({ status: 'limit' });

    const res = await POST(request('', { method: 'POST', body: { template: TEMPLATE_INPUT } }));

    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({
      code: 'FEE_TEMPLATE_LIMIT',
      error: 'Paket rincian biaya sudah 50. Hapus salah satu dulu.',
    });
  });

  it('rejects an invalid package with 400', async () => {
    const res = await POST(
      request('', { method: 'POST', body: { template: { ...TEMPLATE_INPUT, lines: [] } } }),
    );

    expect(res.status).toBe(400);
    expect(service.saveFeeTemplate).not.toHaveBeenCalled();
  });

  it('refuses a cross-origin request before touching the session', async () => {
    const res = await POST(
      request(
        '',
        { method: 'POST', body: { template: TEMPLATE_INPUT } },
        { ...AUTH_HEADERS, origin: 'https://evil.example' },
      ),
    );

    expect(res.status).toBe(403);
    expect(service.saveFeeTemplate).not.toHaveBeenCalled();
  });
});

describe('DELETE /api/fee-templates/[id]', () => {
  it('deletes the package only within the signed-in account', async () => {
    vi.mocked(service.deleteFeeTemplate).mockResolvedValue({ ok: true });

    const res = await DELETE(...del('ft-1'));

    expect(res.status).toBe(200);
    expect(service.deleteFeeTemplate).toHaveBeenCalledWith(expect.anything(), 'u-eva', 'ft-1');
  });

  it('answers 404 for a package the account does not have', async () => {
    vi.mocked(service.deleteFeeTemplate).mockResolvedValue({ ok: false, code: 'NOT_FOUND' });

    expect((await DELETE(...del('ft-other'))).status).toBe(404);
  });

  it('returns 401 without a valid session', async () => {
    vi.mocked(authenticateSessionToken).mockResolvedValue({ ok: false, reason: 'MISSING_COOKIE' });

    expect((await DELETE(...del('ft-1'))).status).toBe(401);
    expect(service.deleteFeeTemplate).not.toHaveBeenCalled();
  });
});

describe('POST /api/fee-templates/import', () => {
  it('imports the packages into the signed-in account and reports the counts', async () => {
    const counts = { imported: 1, skippedExisting: 1, skippedOverLimit: 0 };
    vi.mocked(service.importFeeTemplates).mockResolvedValue(counts);

    const res = await IMPORT(
      request('/import', {
        method: 'POST',
        body: { templates: [TEMPLATE_INPUT, { ...TEMPLATE_INPUT, name: 'Arsanta' }] },
      }),
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(counts);
    expect(service.importFeeTemplates).toHaveBeenCalledWith(
      expect.anything(),
      'u-eva',
      expect.arrayContaining([expect.objectContaining({ name: 'Arsanta' })]),
    );
  });

  it('rejects an empty import with 400', async () => {
    const res = await IMPORT(request('/import', { method: 'POST', body: { templates: [] } }));

    expect(res.status).toBe(400);
    expect(service.importFeeTemplates).not.toHaveBeenCalled();
  });

  it('returns 503 when the database fails', async () => {
    vi.mocked(service.importFeeTemplates).mockRejectedValue(new Error('boom'));

    const res = await IMPORT(
      request('/import', { method: 'POST', body: { templates: [TEMPLATE_INPUT] } }),
    );

    expect(res.status).toBe(503);
  });
});
