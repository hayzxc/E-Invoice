import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuthenticatedUser } from '@/features/auth/server/guards';
import { updatePaymentStatusRequestSchema } from '@/features/invoice/schema';
import { updatePaymentStatus } from '@/features/invoice/server/paymentStatusService';

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, context: RouteContext) {
  const auth = await requireAuthenticatedUser(req);
  if (!auth.ok) {
    return auth.response;
  }

  const body: unknown = await req.json().catch(() => undefined);
  const parsed = updatePaymentStatusRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Status pembayaran tidak valid.', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const result = await updatePaymentStatus(
      prisma,
      (await context.params).id,
      parsed.data,
      auth.user.username,
    );
    if (result.ok) {
      return NextResponse.json({ id: result.id, payment: result.payment });
    }
    switch (result.code) {
      case 'NOT_FOUND':
        return NextResponse.json({ error: 'Invoice tidak ditemukan.' }, { status: 404 });
      case 'PAYMENT_VERSION_CONFLICT':
        return NextResponse.json(
          {
            code: result.code,
            error: 'Status invoice ini baru saja diperbarui admin lain.',
          },
          { status: 409 },
        );
      default: {
        const exhaustive: never = result;
        return exhaustive;
      }
    }
  } catch (error) {
    console.error('PATCH /api/invoices/[id]/status failed:', error);
    return NextResponse.json({ error: 'Gagal memperbarui status pembayaran.' }, { status: 503 });
  }
}
