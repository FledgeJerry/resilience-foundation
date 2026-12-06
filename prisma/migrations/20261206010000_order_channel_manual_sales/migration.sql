-- CreateEnum
CREATE TYPE "OrderChannel" AS ENUM ('STRIPE', 'MANUAL');

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "channel" "OrderChannel" NOT NULL DEFAULT 'STRIPE',
ALTER COLUMN "buyerName" DROP NOT NULL,
ALTER COLUMN "buyerEmail" DROP NOT NULL,
ALTER COLUMN "stripeSessionId" DROP NOT NULL;

