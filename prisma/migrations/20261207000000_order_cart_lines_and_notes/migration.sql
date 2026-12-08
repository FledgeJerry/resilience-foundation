-- A cart checkout creates one Order row per cart line, all sharing a Stripe session.
-- DropIndex
DROP INDEX "Order_stripeSessionId_key";

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "lineIndex" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "note" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Order_stripeSessionId_lineIndex_key" ON "Order"("stripeSessionId", "lineIndex");
