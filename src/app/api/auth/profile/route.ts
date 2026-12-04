import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { effectivePreparerInitials, preparerInitialsInputSchema } from '@/features/auth/profile';
import { requireAuthenticatedUser } from '@/features/auth/server/guards';
import { setSavedPreparerInitials } from '@/features/auth/server/profileService';

// requireAuthenticatedUser runs assertSameOrigin first, so a cross-origin PATCH is refused (403).
// The user is always the session's owner: nobody can change another user's initials.
export async function PATCH(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if (!auth.ok) {
    return auth.response;
  }

  const body: unknown = await req.json().catch(() => undefined);
  const parsed = preparerInitialsInputSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues.find((i) => i.path[0] === 'preparerInitials');
    const message = issue?.code === 'custom' ? issue.message : 'Input tidak valid.';
    return NextResponse.json({ error: message }, { status: 400 });
  }

  const { preparerInitials } = parsed.data;
  try {
    await setSavedPreparerInitials(prisma, auth.user.id, preparerInitials);
  } catch (error) {
    console.error('PATCH /api/auth/profile failed:', error);
    return NextResponse.json({ error: 'Gagal menyimpan inisial.' }, { status: 503 });
  }

  return NextResponse.json({
    preparerInitials,
    effectiveInitials: effectivePreparerInitials(preparerInitials, auth.user.username),
  });
}
