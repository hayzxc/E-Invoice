import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuthenticatedUser } from '@/features/auth/server/guards';
import { customerRecapQuerySchema } from '@/features/invoice/schema';
import { listCustomerRecap } from '@/features/invoice/server/invoiceRecapService';

/** Per-customer recap of every invoice matching the ledger filters, from one grouped query. */
export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if (!auth.ok) {
    return auth.response;
  }

  const parsed = customerRecapQuerySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Filter rekap tidak valid.', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  try {
    return NextResponse.json(await listCustomerRecap(prisma, parsed.data));
  } catch (error) {
    console.error('GET /api/invoices/recap failed:', error);
    return NextResponse.json(
      { error: 'Database belum terhubung atau belum dimigrasi. Pastikan PostgreSQL berjalan.' },
      { status: 503 },
    );
  }
}
