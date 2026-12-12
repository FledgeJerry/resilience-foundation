CREATE TYPE "PlanetTag" AS ENUM ('LOCAL', 'RECYCLED', 'NEW', 'SHIPPED_FAR');
CREATE TYPE "ExpenseSource" AS ENUM ('MANUAL', 'STRIPE', 'BANK');

CREATE TABLE "Expense" (
    "id" TEXT NOT NULL,
    "coopId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "category" TEXT NOT NULL,
    "vendor" TEXT,
    "description" TEXT,
    "receiptUrl" TEXT,
    "listingId" TEXT,
    "planetTag" "PlanetTag",
    "planetQty" DOUBLE PRECISION,
    "planetUnit" TEXT,
    "source" "ExpenseSource" NOT NULL DEFAULT 'MANUAL',
    "externalId" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Expense_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TimeEntry" (
    "id" TEXT NOT NULL,
    "coopId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "hours" DOUBLE PRECISION NOT NULL,
    "activity" TEXT NOT NULL,
    "notes" TEXT,
    "orderId" TEXT,
    "listingId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TimeEntry_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Expense_coopId_source_externalId_key" ON "Expense"("coopId", "source", "externalId");
CREATE INDEX "Expense_coopId_date_idx" ON "Expense"("coopId", "date");
CREATE INDEX "TimeEntry_coopId_date_idx" ON "TimeEntry"("coopId", "date");

ALTER TABLE "Expense" ADD CONSTRAINT "Expense_coopId_fkey" FOREIGN KEY ("coopId") REFERENCES "Coop"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TimeEntry" ADD CONSTRAINT "TimeEntry_coopId_fkey" FOREIGN KEY ("coopId") REFERENCES "Coop"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TimeEntry" ADD CONSTRAINT "TimeEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
