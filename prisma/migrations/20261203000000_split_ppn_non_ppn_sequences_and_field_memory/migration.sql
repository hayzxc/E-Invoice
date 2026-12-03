-- CreateEnum
CREATE TYPE "MemoryFieldType" AS ENUM ('SHIPPER', 'CONSIGNEE', 'DESTINATION');

-- CreateTable
CREATE TABLE "FieldMemory" (
    "id" TEXT NOT NULL,
    "fieldType" "MemoryFieldType" NOT NULL,
    "value" TEXT NOT NULL,
    "normValue" TEXT NOT NULL,
    "usageCount" INTEGER NOT NULL DEFAULT 1,
    "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FieldMemory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FieldMemory_fieldType_lastUsedAt_idx" ON "FieldMemory"("fieldType", "lastUsedAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "FieldMemory_fieldType_normValue_key" ON "FieldMemory"("fieldType", "normValue");

-- Split the single continuous numerator into independent PPN and Non-PPN sequences. The PPN
-- sequence carries forward any progress of the legacy "default" row that already passed its
-- starting number; the "default" row itself is left untouched.
INSERT INTO "InvoiceSequence" ("id", "nextSeq", "prefix", "padLength", "updatedAt")
VALUES (
    'ppn',
    GREATEST(
        COALESCE((SELECT "nextSeq" FROM "InvoiceSequence" WHERE "id" = 'default'), 26120001),
        26120001
    ),
    '',
    8,
    NOW()
)
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "InvoiceSequence" ("id", "nextSeq", "prefix", "padLength", "updatedAt")
VALUES ('non-ppn', 26125001, '', 8, NOW())
ON CONFLICT ("id") DO NOTHING;
