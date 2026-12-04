import { z } from 'zod';

export type SavePreparerInitialsResult =
  | { status: 'ok'; preparerInitials: string | null }
  | { status: 'invalid'; message: string }
  | { status: 'failed' }
  | { status: 'unauthenticated' };

const savedSchema = z.object({ preparerInitials: z.string().nullable() });
const errorSchema = z.object({ error: z.string() });

/** Saves "Inisial saya" on the signed-in user's account; blank resets to automatic initials. */
export async function saveMyPreparerInitials(
  value: string,
  fetchFn: typeof fetch = fetch,
): Promise<SavePreparerInitialsResult> {
  let res: Response;
  try {
    res = await fetchFn('/api/auth/profile', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ preparerInitials: value }),
    });
  } catch {
    return { status: 'failed' };
  }

  const body: unknown = await res.json().catch(() => undefined);
  if (res.status === 401) {
    return { status: 'unauthenticated' };
  }
  if (res.status === 400) {
    const parsed = errorSchema.safeParse(body);
    return parsed.success
      ? { status: 'invalid', message: parsed.data.error }
      : { status: 'failed' };
  }
  const parsed = savedSchema.safeParse(body);
  return res.ok && parsed.success
    ? { status: 'ok', preparerInitials: parsed.data.preparerInitials }
    : { status: 'failed' };
}
