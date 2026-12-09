ALTER TABLE "User" ADD COLUMN "stripeAccountId" TEXT;
ALTER TABLE "User" ADD COLUMN "stripePayoutsReady" BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX "User_stripeAccountId_key" ON "User"("stripeAccountId");
