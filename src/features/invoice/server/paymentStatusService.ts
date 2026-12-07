import { Prisma, type Invoice, type PrismaClient } from '@/generated/prisma/client';
import { resolvePaymentColumns } from '../logic/paymentStatus';
import type { PaymentState, UpdatePaymentStatusRequest } from '../schema';

export type UpdatePaymentStatusResult =
  | { ok: true; id: string; payment: PaymentState }
  | { ok: false; code: 'NOT_FOUND' }
  | { ok: false; code: 'PAYMENT_VERSION_CONFLICT' };

type PaymentColumns = Pick<
  Invoice,
  'paymentStatus' | 'partialPaidAt' | 'paidAt' | 'paymentVersion'
>;

function brokenPaymentColumns(invoice: PaymentColumns): Error {
  return new Error(
    `Invoice payment columns break Invoice_payment_columns_check: status ${invoice.paymentStatus}, ` +
      `partialPaidAt ${invoice.partialPaidAt ? 'set' : 'null'}, paidAt ${invoice.paidAt ? 'set' : 'null'}`,
  );
}

/**
 * The API form of the payment columns. It runs for every ledger row, so it narrows the
 * independent nullable columns to the union branch of the status by hand instead of running the
 * Zod schema. The CHECK constraint "Invoice_payment_columns_check" keeps the columns consistent;
 * a combination it forbids still throws instead of reaching the client.
 */
export function toPaymentState(invoice: PaymentColumns): PaymentState {
  const { paymentStatus, partialPaidAt, paidAt, paymentVersion } = invoice;
  const partialDate = partialPaidAt ? partialPaidAt.toISOString().slice(0, 10) : null;

  switch (paymentStatus) {
    case 'UNPAID':
      if (partialPaidAt || paidAt) break;
      return { paymentStatus, partialPaidAt: null, paidAt: null, paymentVersion };
    case 'PARTIAL':
      if (!partialDate || paidAt) break;
      return { paymentStatus, partialPaidAt: partialDate, paidAt: null, paymentVersion };
    case 'OVERDUE':
      if (paidAt) break;
      return { paymentStatus, partialPaidAt: partialDate, paidAt: null, paymentVersion };
    case 'PAID':
      if (!paidAt) break;
      return {
        paymentStatus,
        partialPaidAt: partialDate,
        paidAt: paidAt.toISOString(),
        paymentVersion,
      };
    default: {
      const exhaustive: never = paymentStatus;
      return exhaustive;
    }
  }
  throw brokenPaymentColumns(invoice);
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
