import { describe, expect, it, vi } from 'vitest';
import { saveMyPreparerInitials } from './profileApi';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

function fakeFetch(response: Response | Error) {
  return vi.fn<typeof fetch>(async () => {
    if (response instanceof Error) throw response;
    return response;
  });
}

describe('saveMyPreparerInitials', () => {
  it('PATCHes the value and returns the saved initials', async () => {
    const fetchFn = fakeFetch(jsonResponse({ preparerInitials: 'hr', effectiveInitials: 'hr' }));

    const result = await saveMyPreparerInitials('hr', fetchFn);

    expect(result).toEqual({ status: 'ok', preparerInitials: 'hr' });
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe('/api/auth/profile');
    expect(init?.method).toBe('PATCH');
    expect(JSON.parse(String(init?.body))).toEqual({ preparerInitials: 'hr' });
  });

  it('returns invalid with the server message on 400', async () => {
    const fetchFn = fakeFetch(jsonResponse({ error: 'Inisial maksimal 10 karakter' }, 400));

    expect(await saveMyPreparerInitials('abcdefghijk', fetchFn)).toEqual({
      status: 'invalid',
      message: 'Inisial maksimal 10 karakter',
    });
  });

  it('returns unauthenticated on 401', async () => {
    const fetchFn = fakeFetch(jsonResponse({ code: 'UNAUTHENTICATED', error: 'x' }, 401));

    expect(await saveMyPreparerInitials('ev', fetchFn)).toEqual({ status: 'unauthenticated' });
  });

  it('returns failed when the request throws', async () => {
    const fetchFn = fakeFetch(new Error('offline'));

    expect(await saveMyPreparerInitials('ev', fetchFn)).toEqual({ status: 'failed' });
  });

  it('returns failed on a server error', async () => {
    const fetchFn = fakeFetch(jsonResponse({ error: 'Gagal menyimpan inisial.' }, 503));

    expect(await saveMyPreparerInitials('ev', fetchFn)).toEqual({ status: 'failed' });
  });
});
