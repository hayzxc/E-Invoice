import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuthenticatedUser } from '@/features/auth/server/guards';
import { nextInvoiceNumberQuerySchema } from '@/features/invoice/schema';
import { previewNextInvoiceNumber } from '@/features/invoice/server/invoiceService';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if (!auth.ok) {
    return auth.response;
  }

  const parsed = nextInvoiceNumberQuerySchema.safeParse(
    Object.fromEntries(req.nextUrl.searchParams),
  );
  if (!parsed.success) {
    return NextResponse.json({ error: 'Jenis pajak invoice tidak valid.' }, { status: 400 });
  }
  const { ppn } = parsed.data;

  try {
    return NextResponse.json({
      suggestedInvoiceNumber: await previewNextInvoiceNumber(prisma, ppn),
      ppnEnabled: ppn,
    });
  } catch (error) {
    console.error('GET /api/invoices/next-number failed:', error);
    return NextResponse.json(
      { error: 'Gagal mengambil nomor invoice berikutnya.' },
      { status: 503 },
    );
  }
}
