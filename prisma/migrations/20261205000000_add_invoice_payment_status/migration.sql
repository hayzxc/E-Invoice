-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('UNPAID', 'PARTIAL', 'PAID', 'OVERDUE');

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "paidAt" TIMESTAMP(3),
ADD COLUMN     "partialPaidAt" DATE,
ADD COLUMN     "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'UNPAID',
ADD COLUMN     "paymentVersion" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "Invoice_paymentStatus_idx" ON "Invoice"("paymentStatus");

-- Keeps the column combination of each payment status valid (see PaymentState).
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_payment_columns_check" CHECK (
  ("paymentStatus" = 'UNPAID'  AND "partialPaidAt" IS NULL AND "paidAt" IS NULL) OR
  ("paymentStatus" = 'PARTIAL' AND "partialPaidAt" IS NOT NULL AND "paidAt" IS NULL) OR
  ("paymentStatus" = 'OVERDUE' AND "paidAt" IS NULL) OR
  ("paymentStatus" = 'PAID'    AND "paidAt" IS NOT NULL)
);
