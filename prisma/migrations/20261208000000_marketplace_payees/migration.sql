CREATE TABLE "Payee" (
    "id" TEXT NOT NULL,
    "coopId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "holderUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Payee_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Payee_coopId_name_key" ON "Payee"("coopId", "name");

ALTER TABLE "SplitRule" ADD COLUMN "payeeId" TEXT;
ALTER TABLE "OrderSplitAllocation" ADD COLUMN "payeeId" TEXT;

ALTER TABLE "Payee" ADD CONSTRAINT "Payee_coopId_fkey" FOREIGN KEY ("coopId") REFERENCES "Coop"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Payee" ADD CONSTRAINT "Payee_holderUserId_fkey" FOREIGN KEY ("holderUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "SplitRule" ADD CONSTRAINT "SplitRule_payeeId_fkey" FOREIGN KEY ("payeeId") REFERENCES "Payee"("id") ON DELETE NO ACTION ON UPDATE CASCADE;
ALTER TABLE "OrderSplitAllocation" ADD CONSTRAINT "OrderSplitAllocation_payeeId_fkey" FOREIGN KEY ("payeeId") REFERENCES "Payee"("id") ON DELETE NO ACTION ON UPDATE CASCADE;
