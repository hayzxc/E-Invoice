import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuthenticatedUser } from '@/features/auth/server/guards';
import { fieldMemoryIdSchema } from '@/features/invoice/schema';
import { deleteFieldMemory } from '@/features/invoice/server/fieldMemoryService';

type RouteContext = { params: Promise<{ id: string }> };

// requireAuthenticatedUser runs assertSameOrigin first, so a cross-origin DELETE is refused (403)
// before the session is even looked up.
export async function DELETE(req: NextRequest, context: RouteContext) {
  const auth = await requireAuthenticatedUser(req);
  if (!auth.ok) {
    return auth.response;
  }

  const id = fieldMemoryIdSchema.safeParse((await context.params).id);
  if (!id.success) {
    return NextResponse.json({ error: 'Input tidak valid.' }, { status: 400 });
  }

  try {
    const result = await deleteFieldMemory(prisma, id.data);
    return result.ok
      ? NextResponse.json({ ok: true })
      : NextResponse.json({ error: 'Memori tidak ditemukan.' }, { status: 404 });
  } catch (error) {
    console.error('DELETE /api/field-memories/[id] failed:', error);
    return NextResponse.json({ error: 'Gagal menghapus memori isian.' }, { status: 503 });
  }
}
