import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuthenticatedUser } from '@/features/auth/server/guards';
import { feeTemplateIdSchema } from '@/features/invoice/schema';
import { deleteFeeTemplate } from '@/features/invoice/server/feeTemplateService';

type RouteContext = { params: Promise<{ id: string }> };

// Deletes only within the session's account: another account's package answers 404.
export async function DELETE(req: NextRequest, context: RouteContext) {
  const auth = await requireAuthenticatedUser(req);
  if (!auth.ok) {
    return auth.response;
  }

  const id = feeTemplateIdSchema.safeParse((await context.params).id);
  if (!id.success) {
    return NextResponse.json({ error: 'Input tidak valid.' }, { status: 400 });
  }

  try {
    const result = await deleteFeeTemplate(prisma, auth.user.id, id.data);
    return result.ok
      ? NextResponse.json({ ok: true })
      : NextResponse.json({ error: 'Paket tidak ditemukan.' }, { status: 404 });
  } catch (error) {
    console.error('DELETE /api/fee-templates/[id] failed:', error);
    return NextResponse.json({ error: 'Gagal menghapus paket rincian biaya.' }, { status: 503 });
  }
}
