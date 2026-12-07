import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuthenticatedUser } from '@/features/auth/server/guards';
import { ledgerFilterQuerySchema } from '@/features/invoice/schema';
import { listInvoiceTotals } from '@/features/invoice/server/invoiceService';

/** Sums of every invoice matching the ledger filters, across all pages, for the table footer. */
export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if (!auth.ok) {
    return auth.response;
  }

  const parsed = ledgerFilterQuerySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Filter total tidak valid.', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  try {
    return NextResponse.json(await listInvoiceTotals(prisma, parsed.data));
  } catch (error) {
    console.error('GET /api/invoices/totals failed:', error);
    return NextResponse.json(
      { error: 'Database belum terhubung atau belum dimigrasi. Pastikan PostgreSQL berjalan.' },
      { status: 503 },
    );
  }
}
