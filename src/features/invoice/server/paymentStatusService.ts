import { Prisma, type Invoice, type PrismaClient } from '@/generated/prisma/client';
import { resolvePaymentColumns } from '../logic/paymentStatus';
import { paymentStateSchema, type PaymentState, type UpdatePaymentStatusRequest } from '../schema';

export type UpdatePaymentStatusResult =
  | { ok: true; id: string; payment: PaymentState }
  | { ok: false; code: 'NOT_FOUND' }
  | { ok: false; code: 'PAYMENT_VERSION_CONFLICT' };

type PaymentColumns = Pick<
  Invoice,
  'paymentStatus' | 'partialPaidAt' | 'paidAt' | 'paymentVersion'
>;

/**
 * The API form of the payment columns. Parsing narrows the independent nullable columns to the
 * union branch of the status; the CHECK constraint "Invoice_payment_columns_check" guarantees it.
 */
export function toPaymentState(invoice: PaymentColumns): PaymentState {
  return paymentStateSchema.parse({
    paymentStatus: invoice.paymentStatus,
    partialPaidAt: invoice.partialPaidAt?.toISOString().slice(0, 10) ?? null,
    paidAt: invoice.paidAt?.toISOString() ?? null,
    paymentVersion: invoice.paymentVersion,
  });
}

/**
 * Changes the payment status only if nobody changed it since `request.paymentVersion`. The
 * version sits in the update filter, so the check and the write are one atomic statement.
 * Content revisions are guarded by `version` and are never affected.
 */
export async function updatePaymentStatus(
  db: PrismaClient,
  id: string,
  request: UpdatePaymentStatusRequest,
  actorUsername: string,
  now: Date = new Date(),
): Promise<UpdatePaymentStatusResult> {
  try {
    const updated = await db.invoice.update({
      where: { id, paymentVersion: request.paymentVersion },
      data: {
        ...resolvePaymentColumns(request, now),
        paymentVersion: { increment: 1 },
        updatedByUsername: actorUsername,
      },
      select: {
        id: true,
        paymentStatus: true,
        partialPaidAt: true,
        paidAt: true,
        paymentVersion: true,
      },
    });
    return { ok: true, id: updated.id, payment: toPaymentState(updated) };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
      const exists = await db.invoice.findUnique({ where: { id }, select: { id: true } });
      return { ok: false, code: exists ? 'PAYMENT_VERSION_CONFLICT' : 'NOT_FOUND' };
    }
    throw error;
  }
}
