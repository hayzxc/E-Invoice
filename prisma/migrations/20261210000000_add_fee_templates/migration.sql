-- CreateTable
CREATE TABLE "FeeTemplate" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "templateType" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeeTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FeeTemplate_userId_updatedAt_idx" ON "FeeTemplate"("userId", "updatedAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "FeeTemplate_userId_templateType_nameKey_key" ON "FeeTemplate"("userId", "templateType", "nameKey");

-- AddForeignKey
ALTER TABLE "FeeTemplate" ADD CONSTRAINT "FeeTemplate_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Only the two invoice templates have fee packages.
ALTER TABLE "FeeTemplate" ADD CONSTRAINT "FeeTemplate_templateType_check" CHECK ("templateType" IN ('fumigation', 'pallets'));
