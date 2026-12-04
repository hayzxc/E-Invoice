import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuthenticatedUser } from '@/features/auth/server/guards';
import { fieldMemoryQuerySchema } from '@/features/invoice/schema';
import { listFieldMemories } from '@/features/invoice/server/fieldMemoryService';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if (!auth.ok) {
    return auth.response;
  }

  const parsed = fieldMemoryQuerySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Pencarian memori tidak valid.' }, { status: 400 });
  }

  try {
    return NextResponse.json({ items: await listFieldMemories(prisma, parsed.data) });
  } catch (error) {
    console.error('GET /api/field-memories failed:', error);
    return NextResponse.json({ error: 'Gagal memuat memori isian.' }, { status: 503 });
  }
}
