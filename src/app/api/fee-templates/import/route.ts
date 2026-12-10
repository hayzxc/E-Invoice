import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuthenticatedUser } from '@/features/auth/server/guards';
import { importFeeTemplatesRequestSchema } from '@/features/invoice/schema';
import { importFeeTemplates } from '@/features/invoice/server/feeTemplateService';

// Adds packages from this browser or a backup file to the session's account; names the account
// already has are skipped, never overwritten.
export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if (!auth.ok) {
    return auth.response;
  }

  const parsed = importFeeTemplatesRequestSchema.safeParse(await req.json().catch(() => undefined));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Daftar paket rincian biaya tidak valid.' }, { status: 400 });
  }

  try {
    return NextResponse.json(await importFeeTemplates(prisma, auth.user.id, parsed.data.templates));
  } catch (error) {
    console.error('POST /api/fee-templates/import failed:', error);
    return NextResponse.json({ error: 'Gagal mengimpor paket rincian biaya.' }, { status: 503 });
  }
}
