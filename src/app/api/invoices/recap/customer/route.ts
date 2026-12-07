import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuthenticatedUser } from '@/features/auth/server/guards';
import { customerInvoicesQuerySchema } from '@/features/invoice/schema';
import { listCustomerInvoices } from '@/features/invoice/server/invoiceRecapService';

/** The invoices of one recap customer within the ledger filters, loaded when its row opens. */
export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if (!auth.ok) {
    return auth.response;
  }

  const parsed = customerInvoicesQuerySchema.safeParse(
    Object.fromEntries(req.nextUrl.searchParams),
  );
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Filter detail customer tidak valid.', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const { customerKey, ...filters } = parsed.data;
  try {
    return NextResponse.json({ rows: await listCustomerInvoices(prisma, filters, customerKey) });
  } catch (error) {
    console.error('GET /api/invoices/recap/customer failed:', error);
    return NextResponse.json(
      { error: 'Database belum terhubung atau belum dimigrasi. Pastikan PostgreSQL berjalan.' },
      { status: 503 },
    );
  }
}
