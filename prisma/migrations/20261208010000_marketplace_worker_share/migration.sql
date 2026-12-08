ALTER TABLE "SplitRule" ADD COLUMN "isWorker" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "OrderSplitAllocation" ADD COLUMN "isWorker" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "OrderSplitAllocation" ADD COLUMN "workerUnits" INTEGER;
