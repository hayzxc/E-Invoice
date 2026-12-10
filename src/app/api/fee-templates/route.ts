import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuthenticatedUser } from '@/features/auth/server/guards';
import {
  MAX_FEE_TEMPLATES_PER_USER,
  saveFeeTemplateRequestSchema,
} from '@/features/invoice/schema';
import { listFeeTemplates, saveFeeTemplate } from '@/features/invoice/server/feeTemplateService';

export const dynamic = 'force-dynamic';

// Fee packages are private: the account always comes from the session, never from the request.
export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if (!auth.ok) {
    return auth.response;
  }

  try {
    return NextResponse.json({ items: await listFeeTemplates(prisma, auth.user.id) });
  } catch (error) {
    console.error('GET /api/fee-templates failed:', error);
    return NextResponse.json({ error: 'Gagal memuat paket rincian biaya.' }, { status: 503 });
  }
}

// requireAuthenticatedUser runs assertSameOrigin first, so a cross-origin POST is refused (403).
export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if (!auth.ok) {
    return auth.response;
  }

  const parsed = saveFeeTemplateRequestSchema.safeParse(await req.json().catch(() => undefined));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Paket rincian biaya tidak valid.' }, { status: 400 });
  }

  try {
    const result = await saveFeeTemplate(prisma, auth.user.id, parsed.data.template, {
      overwrite: parsed.data.overwrite,
    });
    switch (result.status) {
      case 'created':
      case 'updated':
        return NextResponse.json(result, { status: result.status === 'created' ? 201 : 200 });
      case 'exists':
        return NextResponse.json(
          { code: 'FEE_TEMPLATE_EXISTS', error: 'Paket dengan nama ini sudah ada.' },
          { status: 409 },
        );
      case 'limit':
        return NextResponse.json(
          {
            code: 'FEE_TEMPLATE_LIMIT',
            error: `Paket rincian biaya sudah ${MAX_FEE_TEMPLATES_PER_USER}. Hapus salah satu dulu.`,
          },
          { status: 409 },
        );
    }
  } catch (error) {
    console.error('POST /api/fee-templates failed:', error);
    return NextResponse.json({ error: 'Gagal menyimpan paket rincian biaya.' }, { status: 503 });
  }
}
