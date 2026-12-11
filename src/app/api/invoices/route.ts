import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAdminUser, requireAuthenticatedUser } from '@/features/auth/server/guards';
import { createInvoiceRequestSchema, listInvoicesQuerySchema } from '@/features/invoice/schema';
import {
  createInvoiceFirstWins,
  listInvoicesPaginated,
} from '@/features/invoice/server/invoiceService';

export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if (!auth.ok) {
    return auth.response;
  }

  const parsed = listInvoicesQuerySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Filter pencatatan tidak valid.', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  try {
    return NextResponse.json(await listInvoicesPaginated(prisma, parsed.data));
  } catch (error) {
    console.error('GET /api/invoices failed:', error);
    return NextResponse.json(
      { error: 'Database belum terhubung atau belum dimigrasi. Pastikan PostgreSQL berjalan.' },
      { status: 503 },
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminUser(req);
  if (!auth.ok) {
    return auth.response;
  }

  const body: unknown = await req.json().catch(() => undefined);
  const parsed = createInvoiceRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Data invoice tidak valid.', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  try {
    return NextResponse.json(
      await createInvoiceFirstWins(prisma, parsed.data, auth.user.username),
      { status: 201 },
    );
  } catch (error) {
    console.error('POST /api/invoices failed:', error);
    return NextResponse.json(
      { error: 'Gagal menyimpan ke database. Pastikan PostgreSQL berjalan.' },
      { status: 503 },
    );
  }
}
