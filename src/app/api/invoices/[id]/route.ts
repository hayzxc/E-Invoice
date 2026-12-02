import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuthenticatedUser } from '@/features/auth/server/guards';
import { patchInvoiceMetadataSchema, reviseInvoiceRequestSchema } from '@/features/invoice/schema';
import {
  deleteInvoice,
  getInvoiceForRevision,
  patchInvoiceMetadata,
  reviseInvoice,
} from '@/features/invoice/server/invoiceService';

type RouteContext = { params: Promise<{ id: string }> };

function notFound() {
  return NextResponse.json({ error: 'Invoice tidak ditemukan.' }, { status: 404 });
}

function invalidInput(details?: unknown) {
  return NextResponse.json({ error: 'Input tidak valid.', details }, { status: 400 });
}

function databaseError(operation: string, error: unknown, message: string) {
  console.error(`${operation} /api/invoices/[id] failed:`, error);
  return NextResponse.json({ error: message }, { status: 503 });
}

export async function GET(req: NextRequest, context: RouteContext) {
  const auth = await requireAuthenticatedUser(req);
  if (!auth.ok) {
    return auth.response;
  }

  try {
    const invoice = await getInvoiceForRevision(prisma, (await context.params).id);
    return invoice ? NextResponse.json(invoice) : notFound();
  } catch (error) {
    return databaseError('GET', error, 'Gagal memuat data invoice.');
  }
}

export async function PUT(req: NextRequest, context: RouteContext) {
  const auth = await requireAuthenticatedUser(req);
  if (!auth.ok) {
    return auth.response;
  }

  const parsed = reviseInvoiceRequestSchema.safeParse(await req.json().catch(() => undefined));
  if (!parsed.success) {
    return invalidInput(parsed.error.flatten());
  }

  try {
    const result = await reviseInvoice(
      prisma,
      (await context.params).id,
      parsed.data,
      auth.user.username,
    );
    if (result.ok) {
      return NextResponse.json({ row: result.row, version: result.version });
    }
    switch (result.code) {
      case 'NOT_FOUND':
        return notFound();
      case 'VERSION_CONFLICT':
        return NextResponse.json(
          {
            code: result.code,
            error:
              'Invoice ini sudah direvisi admin lain. Muat ulang versi terbaru dari Pencatatan sebelum menyimpan.',
          },
          { status: 409 },
        );
      case 'INVOICE_NUMBER_TAKEN':
        return NextResponse.json(
          { code: result.code, error: 'Nomor invoice sudah dipakai invoice lain.' },
          { status: 409 },
        );
    }
  } catch (error) {
    return databaseError('PUT', error, 'Gagal menyimpan revisi ke database.');
  }
}

export async function PATCH(req: NextRequest, context: RouteContext) {
  const auth = await requireAuthenticatedUser(req);
  if (!auth.ok) {
    return auth.response;
  }

  const parsed = patchInvoiceMetadataSchema.safeParse(await req.json().catch(() => undefined));
  if (!parsed.success) {
    return invalidInput();
  }

  try {
    const result = await patchInvoiceMetadata(
      prisma,
      (await context.params).id,
      parsed.data,
      auth.user.username,
    );
    return result.ok ? NextResponse.json({ row: result.row }) : notFound();
  } catch (error) {
    return databaseError('PATCH', error, 'Gagal memperbarui pencatatan.');
  }
}

export async function DELETE(req: NextRequest, context: RouteContext) {
  const auth = await requireAuthenticatedUser(req);
  if (!auth.ok) {
    return auth.response;
  }

  try {
    const result = await deleteInvoice(prisma, (await context.params).id);
    return result.ok ? NextResponse.json({ ok: true }) : notFound();
  } catch (error) {
    return databaseError('DELETE', error, 'Gagal menghapus pencatatan.');
  }
}
